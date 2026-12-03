// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { translator, type Lang } from '../../report/render/report-copy.ts';
import { NOTHING_ELSE, WHO } from './open-words.ts';

/**
 * What the AI is told after a person wrote *update agentwhy* (`2026-11-25-update-agentwhy-from-the-chat.md` UF5, UFD5, UFD10):
 * one English paragraph, as RO5's, asking for one sentence in the person's language and for nothing to be opened or run. Each
 * says only what the opened page shows - a button is promised only where that page draws it - and a failure never says why.
 */

/** What `start --update-asked` said, read from its one line (UF3): a kind this release does not know is `other`. */
export type UpdateSaid =
  | { readonly kind: 'behind'; readonly from: string | undefined; readonly to: string | undefined }
  | { readonly kind: 'newer'; readonly to: string | undefined; readonly pinned: string | undefined }
  | {
    readonly kind: 'form' | 'gone' | 'setup' | 'computer' | 'none' | 'unpinned' | 'absent' | 'held' | 'unknown' | 'other';
    readonly to: string | undefined;
  };

/** `undefined`: a version the line could not read (`unknown`), never said as a number. */
const agentwhy = (version: string | undefined, otherwise: string): string => (version === undefined ? otherwise : `agentwhy ${version}`);

/**
 * A button as the page names it, in each of its languages, so the AI names the one the person sees (glossary §7). `to`: the version
 * `upd.update` names - `…` where the line could not read it, the label's place for it left open.
 */
function button(key: 'upd.confirm.do' | 'upd.update' | 'gone.do', to?: string): string {
  const [en, pl, de] = (['en', 'pl', 'de'] as const satisfies readonly Lang[]).map((lang) => translator(lang)(key, to === undefined ? {} : { to }));
  return `the ${en} button (${pl} on a page in Polish, ${de} in German)`;
}

/** UFD9: what the plugin's copy adds where it fetched beside an older copy of the project's - where the plugin itself is updated. */
const PLUGIN_TOO = ', and that agentwhy\'s Claude Code plugin itself is updated in Claude Code - the Plugins window in the desktop app, or /plugin in a terminal';

const tellOf = (address: string, what: string, plugin: boolean): string =>
  `${WHO} fetched its newest release and opened its page at ${address} for them. Tell the user, in one sentence in their language, ` +
  `${what}${plugin ? PLUGIN_TOO : ''}, giving the address as a link. ${NOTHING_ELSE}`;

/**
 * UF5's rows with an address: `address` is the page `start` served, `said` its `update:` line. `plugin`: the plugin's copy fetched
 * (UFD9), so the sentence also says where the plugin itself is updated.
 */
export function updatedWords(said: UpdateSaid, address: string, plugin = false): string {
  const tell = (place: string, what: string): string => tellOf(place, what, plugin);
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
export const fetchingWords = (): string =>
  `${WHO} is fetching its newest release; its page opens in their browser by itself if the fetch works. ` +
  `Tell the user so, in one sentence in their language. ${NOTHING_ELSE}`;

/**
 * UF5, UFD5: the person asked for something that did not happen, so it is said, with nothing of why, and with the README's
 * sentence (`readme`) to paste and try by hand - kept as written, since it is the one measured (`run-from-another-app` §5).
 */
export const notFetchedWords = (readme: string): string =>
  `${WHO} could not fetch its newest release from here. Tell the user so, in one sentence in their language, and give them this ` +
  `request unchanged, to paste into this chat to try it by hand: "${readme}". ${NOTHING_ELSE}`;

/** UF8, AP13's way: the plugin's copy, until it updates the plugin itself. */
export const pluginFailedWords = (): string =>
  `${WHO} could not update its Claude Code plugin from here. Tell the user to update it in Claude Code - the Plugins window in ` +
  `the desktop app, or /plugin in a terminal - and to start a new conversation after it, in one sentence in their language. ${NOTHING_ELSE}`;
