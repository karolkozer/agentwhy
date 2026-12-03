// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import type { DetachedAnswer } from '../ports/detached-run.ts';
import type { FetchedRun } from '../ports/fetched-run.ts';
import { ADDRESS, NO_CONVERSATION, UNSERVED, WRITTEN } from './open-from-chat.ts';
import { noConversationWords, writtenWords } from './render/open-words.ts';
import { fetchingWords, notFetchedWords, pluginFailedWords, updatedWords, type UpdateSaid } from './render/update-words.ts';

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
export const PLUGIN_UPDATES_ITSELF: boolean = false;

/** README's *Ask your AI* for Claude Code, measured (`2026-09-30-run-from-another-app.md` §5): a test holds it equal to README. */
export const README_SENTENCE = 'please run/install this npm package npx @agentwhy/cli and run agentwhy';
/** README's *Ask your AI* for Codex or the ChatGPT desktop app, likewise. */
export const README_CODEX_SENTENCE = 'please run/install this npm package npx --yes @agentwhy/cli start --detach and run agentwhy';

/** A person's *update agentwhy*, and where it is answered. */
export interface UpdateAsk {
  /** RO4's folder, which `start` is for: the project's, else the home folder, whose page is the computer's own (UFD10). */
  readonly folder: string;
  /**
   * The folder the fetch keeps off (`FetchedRun.latest`): the set-up project, else the conversation's own folder - never the home
   * for being the computer's page (UFD10 as amended). `undefined` where none is known.
   */
  readonly keptOff: string | undefined;
  /** The plugin's copy answers (UF8). */
  readonly plugin: boolean;
  /** Codex asked, so a failure hands over Codex's README sentence. */
  readonly codex: boolean;
  /**
   * UFD9: a copy of the project's own - on any event - runs a release before the phrase. Any copy that answers may set it, the
   * computer's as well as the plugin's; it is read together with `plugin` alone (the plan's Task 7), so the plugin's copy, once
   * updated, opens the project's page.
   */
  readonly olderCopy: boolean;
}

/** What answers a person who asked for the newest agentwhy: what to tell the AI, never nothing (UFD5). */
export interface ChatUpdater {
  /** Within `waitMs`, what is left of the hook's 15 s (UFD6). */
  answer(ask: UpdateAsk, waitMs: number): Promise<string>;
}

/** UF3: the one line `start --update-asked` says. Never changed by a later release, which only adds a kind. */
const UPDATE_LINE = /^update: (?:(\S+) -> (\S+)|newer (\S+) (\S+)|([a-z]+) (\S+))$/;
/** A line that sets out to be that line; one that does not hold its grammar is no answer. */
const UPDATE_START = /^update:/;
/** What a version slot may hold to be said: a release's characters, `unknown` aside. Anything else is said as not read. */
const VERSION = /^[0-9A-Za-z][0-9A-Za-z.+-]{0,63}$/;

/** UF3's kinds this release knows, as `start` prints them: `level` is printed `none`. */
const KINDS = new Set(['form', 'gone', 'setup', 'computer', 'none', 'unpinned', 'absent', 'held', 'unknown'] as const);
type Kind = typeof KINDS extends Set<infer K> ? K : never;

/**
 * *update agentwhy* answered (`2026-11-25-update-agentwhy-from-the-chat.md` UF3, UF5): the newest agentwhy fetched apart from the
 * hook (`FetchedRun`), whose `start` opens the project's page and says on its `update:` line what that page offers; that line
 * becomes one sentence for the AI. Unlike *open agentwhy*, a failure is said (UFD5) - as could not be fetched, never why.
 */
export class UpdateFromChat implements ChatUpdater {
  readonly #fetch: FetchedRun;
  /** For the time left once the plugin's copy has updated the plugin (UFD9), which the plan's Task 7 adds. */
  readonly #clock: () => number;

  constructor(dependencies: { readonly fetch: FetchedRun; readonly clock: () => number }) {
    this.#fetch = dependencies.fetch;
    this.#clock = dependencies.clock;
  }

  async answer(ask: UpdateAsk, waitMs: number): Promise<string> {
    // UF8: until the plugin updates itself, its copy fetches nothing and says where the plugin is updated - but beside a project's
    // own copy pinned before the phrase, which this fetch moves, it fetches as any copy does and adds that (UFD9, 2026-11-28).
    if (ask.plugin && (PLUGIN_UPDATES_ITSELF || !ask.olderCopy)) return pluginFailedWords();
    const failed = notFetchedWords(ask.codex ? README_CODEX_SENTENCE : README_SENTENCE);
    try {
      const args = ['start', '--detach', '--setup-first', '--quiet', '--update-asked', '--project', ask.folder];
      const keptOff = ask.keptOff === undefined ? [] : [ask.keptOff];
      return toldOf(await this.#fetch.latest(args, keptOff, waitMs), ask.plugin) ?? failed;
    } catch {
      return failed;
    }
  }
}

/**
 * What `start`'s answer tells the AI; `undefined` where it could not be fetched - not started, any exit but 0, no line. `plugin`: the
 * plugin's copy answered, so a row also says where the plugin itself is updated (UFD9).
 */
function toldOf(answer: DetachedAnswer | undefined, plugin: boolean): string | undefined {
  if (answer === undefined) return undefined;
  if (!answer.ended) return fetchingWords();
  if (answer.exitCode !== 0) return undefined;
  const lines = answer.output.split('\n');
  const at = lines.findIndex((line) => UPDATE_START.test(line));
  const said = at === -1 ? undefined : updateSaid(lines[at] ?? '');
  if (said === undefined) return undefined;
  // The rest is what `start` says without the flag: the address is never taken from the line itself.
  const rest = lines.filter((_, index) => index !== at).join('\n');
  const address = ADDRESS.exec(rest)?.[0];
  if (address !== undefined) return updatedWords(said, address, plugin);
  // RO6, PF4: with no address there is nothing to press, so these are said as *open agentwhy* says them.
  if (UNSERVED.test(rest) || WRITTEN.test(rest)) return writtenWords(rest.trim().replace(/\s+/g, ' '));
  return NO_CONVERSATION.test(rest) ? noConversationWords() : undefined;
}

/** UF3's grammar, and nothing else; a kind of a later release is `other`, said with the page's address alone. */
function updateSaid(line: string): UpdateSaid | undefined {
  const match = UPDATE_LINE.exec(line);
  if (match === null) return undefined;
  const [, from, to, newerTo, pinned, kind, kindTo] = match;
  if (to !== undefined) return { kind: 'behind', from: version(from), to: version(to) };
  if (newerTo !== undefined) return { kind: 'newer', to: version(newerTo), pinned: version(pinned) };
  return { kind: KINDS.has(kind as Kind) ? (kind as Kind) : 'other', to: version(kindTo) };
}

/** `unknown`, or what is no version, is said as not read - never as a number, never as text of the line's own. */
function version(slot: string | undefined): string | undefined {
  return slot === undefined || slot === 'unknown' || !VERSION.test(slot) ? undefined : slot;
}
