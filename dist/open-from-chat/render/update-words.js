// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { translator } from '../../report/render/report-copy.js';
import { NOTHING_ELSE, WHO } from './open-words.js';
/** `undefined`: a version the line could not read (`unknown`), never said as a number. */
const agentwhy = (version, otherwise) => (version === undefined ? otherwise : `agentwhy ${version}`);
/**
 * A button as the page names it, in each of its languages, so the AI names the one the person sees (glossary §7). `to`: the version
 * `upd.update` names - `…` where the line could not read it, the label's place for it left open.
 */
function button(key, to) {
    const [en, pl, de] = ['en', 'pl', 'de'].map((lang) => translator(lang)(key, to === undefined ? {} : { to }));
    return `the ${en} button (${pl} on a page in Polish, ${de} in German)`;
}
/** UFD9: what the plugin's copy adds where it fetched beside an older copy of the project's - where the plugin itself is updated. */
const PLUGIN_TOO = ', and that agentwhy\'s Claude Code plugin itself is updated in Claude Code - the Plugins window in the desktop app, or /plugin in a terminal';
const tellOf = (address, what, plugin) => `${WHO} fetched its newest release and opened its page at ${address} for them. Tell the user, in one sentence in their language, ` +
    `${what}${plugin ? PLUGIN_TOO : ''}, giving the address as a link. ${NOTHING_ELSE}`;
/**
 * UF5's rows with an address: `address` is the page `start` served, `said` its `update:` line. `plugin`: the plugin's copy fetched
 * (UFD9), so the sentence also says where the plugin itself is updated.
 */
export function updatedWords(said, address, plugin = false) {
    const tell = (place, what) => tellOf(place, what, plugin);
    const to = agentwhy(said.to, 'the newest agentwhy');
    const page = said.to === undefined ? 'the page of the newest agentwhy' : `the page of agentwhy ${said.to}`;
    switch (said.kind) {
        case 'behind':
            return tell(address, `that ${to} is ready at that address, that this project still uses ${agentwhy(said.from, 'an older agentwhy')}, and to press ${button('upd.update', said.to ?? '…')} there`);
        case 'form':
            return tell(address, `that ${to} is at that address, and that ${button('upd.confirm.do')} there moves this project to its own copy of agentwhy`);
        case 'gone':
            return tell(address, `that ${to} is at that address, that agentwhy's check does not run in this project, and that ${button('gone.do')} there sets it up again`);
        case 'setup':
            return tell(address, `that ${to} is at that address, to finish setting it up for this project`);
        case 'computer':
            // UFD10: this computer's page updates no project, so it promises nothing to press.
            return tell(address, `that ${to} is at that address, this computer's page, and that to update a project they open the project they work in and write "update agentwhy" there`);
        case 'none':
            return tell(address, `that ${to} is the newest there is, and this project uses it already`);
        case 'newer':
            return tell(address, `that this project uses ${agentwhy(said.pinned, 'a newer agentwhy')}, newer than ${said.to ?? 'the release'}, which npm named as the newest, so there is nothing to do`);
        case 'unpinned':
            return tell(address, `that ${page} is at that address, and that what runs here was not set up through npx, so it is updated where it was installed`);
        case 'absent':
            return tell(address, `that ${page} is at that address, and that agentwhy does not run in this project yet, and the page sets it up`);
        case 'held':
            return tell(address, `that ${page} is at that address, and that this project runs an older agentwhy that this one cannot move by itself`);
        case 'unknown':
            return tell(address, `that ${page} is at that address, and that it could not tell which agentwhy this project uses`);
        case 'other':
            return tell(address, `that ${said.to === undefined ? 'the newest agentwhy\'s page' : `agentwhy ${said.to}'s page`} is at that address`);
    }
}
/** UFD6: the fetch still running when the wait ends - which, with the network away, may not be true, so it says *if*. */
export const fetchingWords = () => `${WHO} is fetching its newest release; its page opens in their browser by itself if the fetch works. ` +
    `Tell the user so, in one sentence in their language. ${NOTHING_ELSE}`;
/**
 * UF5, UFD5: the person asked for something that did not happen, so it is said, with nothing of why, and with the README's
 * sentence (`readme`) to paste and try by hand - kept as written, since it is the one measured (`run-from-another-app` §5).
 */
export const notFetchedWords = (readme) => `${WHO} could not fetch its newest release from here. Tell the user so, in one sentence in their language, and give them this ` +
    `request unchanged, to paste into this chat to try it by hand: "${readme}". ${NOTHING_ELSE}`;
/** UF8, AP13's way: the plugin's copy, until it updates the plugin itself. */
export const pluginFailedWords = () => `${WHO} could not update its Claude Code plugin from here. Tell the user to update it in Claude Code - the Plugins window in ` +
    `the desktop app, or /plugin in a terminal - and to start a new conversation after it, in one sentence in their language. ${NOTHING_ELSE}`;
