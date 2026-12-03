import { ADDRESS, NO_CONVERSATION, UNSERVED, WRITTEN } from './open-from-chat.js';
import { noConversationWords, writtenWords } from './render/open-words.js';
import { fetchingWords, notFetchedWords, pluginFailedWords, updatedWords } from './render/update-words.js';
/**
 * The release that first answers *update agentwhy* (`2026-11-25-update-agentwhy-from-the-chat.md` UF2): a copy steps aside only
 * for one pinned to it or later. Set to the version it ships in, before `npm run release` (RELEASING.md).
 */
export const UPDATE_FROM_CHAT_SINCE = '0.11.0';
/**
 * UF8, UF9: whether the plugin's own copy updates the plugin when asked, so that a page may name *update agentwhy* where the
 * plugin alone answers it. While false the plugin's copy says where the plugin is updated (`pluginFailedWords`) and no page
 * names the phrase for it - but beside a project's own copy pinned before the phrase it fetches as any copy does, and adds where
 * the plugin is updated (UFD9 as decided 2026-11-28). The plan's Task 7 sets it only for the apps UFB9 measured to run `claude
 * plugin update` from a hook.
 */
export const PLUGIN_UPDATES_ITSELF = false;
/** README's *Ask your AI* for Claude Code, measured (`2026-09-30-run-from-another-app.md` §5): a test holds it equal to README. */
export const README_SENTENCE = 'please run/install this npm package npx @agentwhy/cli and run agentwhy';
/** README's *Ask your AI* for Codex or the ChatGPT desktop app, likewise. */
export const README_CODEX_SENTENCE = 'please run/install this npm package npx --yes @agentwhy/cli start --detach and run agentwhy';
/** UF3: the one line `start --update-asked` says. Never changed by a later release, which only adds a kind. */
const UPDATE_LINE = /^update: (?:(\S+) -> (\S+)|newer (\S+) (\S+)|([a-z]+) (\S+))$/;
/** A line that sets out to be that line; one that does not hold its grammar is no answer. */
const UPDATE_START = /^update:/;
/** What a version slot may hold to be said: a release's characters, `unknown` aside. Anything else is said as not read. */
const VERSION = /^[0-9A-Za-z][0-9A-Za-z.+-]{0,63}$/;
/** UF3's kinds this release knows, as `start` prints them: `level` is printed `none`. */
const KINDS = new Set(['form', 'gone', 'setup', 'computer', 'none', 'unpinned', 'absent', 'held', 'unknown']);
/**
 * *update agentwhy* answered (`2026-11-25-update-agentwhy-from-the-chat.md` UF3, UF5): the newest agentwhy fetched apart from the
 * hook (`FetchedRun`), whose `start` opens the project's page and says on its `update:` line what that page offers; that line
 * becomes one sentence for the AI. Unlike *open agentwhy*, a failure is said (UFD5) - as could not be fetched, never why.
 */
export class UpdateFromChat {
    #fetch;
    /** For the time left once the plugin's copy has updated the plugin (UFD9), which the plan's Task 7 adds. */
    #clock;
    constructor(dependencies) {
        this.#fetch = dependencies.fetch;
        this.#clock = dependencies.clock;
    }
    async answer(ask, waitMs) {
        // UF8: until the plugin updates itself, its copy fetches nothing and says where the plugin is updated - but beside a project's
        // own copy pinned before the phrase, which this fetch moves, it fetches as any copy does and adds that (UFD9, 2026-11-28).
        if (ask.plugin && (PLUGIN_UPDATES_ITSELF || !ask.olderCopy))
            return pluginFailedWords();
        const failed = notFetchedWords(ask.codex ? README_CODEX_SENTENCE : README_SENTENCE);
        try {
            const args = ['start', '--detach', '--setup-first', '--quiet', '--update-asked', '--project', ask.folder];
            const keptOff = ask.keptOff === undefined ? [] : [ask.keptOff];
            return toldOf(await this.#fetch.latest(args, keptOff, waitMs), ask.plugin) ?? failed;
        }
        catch {
            return failed;
        }
    }
}
/**
 * What `start`'s answer tells the AI; `undefined` where it could not be fetched - not started, any exit but 0, no line. `plugin`: the
 * plugin's copy answered, so a row also says where the plugin itself is updated (UFD9).
 */
function toldOf(answer, plugin) {
    if (answer === undefined)
        return undefined;
    if (!answer.ended)
        return fetchingWords();
    if (answer.exitCode !== 0)
        return undefined;
    const lines = answer.output.split('\n');
    const at = lines.findIndex((line) => UPDATE_START.test(line));
    const said = at === -1 ? undefined : updateSaid(lines[at] ?? '');
    if (said === undefined)
        return undefined;
    // The rest is what `start` says without the flag: the address is never taken from the line itself.
    const rest = lines.filter((_, index) => index !== at).join('\n');
    const address = ADDRESS.exec(rest)?.[0];
    if (address !== undefined)
        return updatedWords(said, address, plugin);
    // RO6, PF4: with no address there is nothing to press, so these are said as *open agentwhy* says them.
    if (UNSERVED.test(rest) || WRITTEN.test(rest))
        return writtenWords(rest.trim().replace(/\s+/g, ' '));
    return NO_CONVERSATION.test(rest) ? noConversationWords() : undefined;
}
/** UF3's grammar, and nothing else; a kind of a later release is `other`, said with the page's address alone. */
function updateSaid(line) {
    const match = UPDATE_LINE.exec(line);
    if (match === null)
        return undefined;
    const [, from, to, newerTo, pinned, kind, kindTo] = match;
    if (to !== undefined)
        return { kind: 'behind', from: version(from), to: version(to) };
    if (newerTo !== undefined)
        return { kind: 'newer', to: version(newerTo), pinned: version(pinned) };
    return { kind: KINDS.has(kind) ? kind : 'other', to: version(kindTo) };
}
/** `unknown`, or what is no version, is said as not read - never as a number, never as text of the line's own. */
function version(slot) {
    return slot === undefined || slot === 'unknown' || !VERSION.test(slot) ? undefined : slot;
}
