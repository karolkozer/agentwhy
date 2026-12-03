// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { isOlder, plainVersion } from '../../shared/plain-version.ts';
import { goneNotice, pluginUpdateNotice, updateNotice } from '../render/ui/update-notice.ts';
import type { IndexHooks } from './session-index.ts';

/**
 * What a notice is drawn from: the page's scope and its hooks. A `SessionIndex` is one, and `start --update-asked` builds one with
 * no more than this (`2026-11-25-update-agentwhy-from-the-chat.md` UF3), so its answer and the page cannot read different things.
 */
export interface NoticeModel {
  readonly scope?: 'computer';
  readonly settings?: { readonly hooks?: IndexHooks };
}

/**
 * What a page `start` serves draws over its content, from the model it is written with: that a check does not run, where a hook
 * of the person's own runs a copy of agentwhy that is gone (`2026-11-25-what-a-hook-runs.md` WR10); the update notice, where the
 * project's hooks run an older release than this agentwhy (`nothing-updates-by-itself.md` U4), or, in a run of the agentwhy
 * plugin, a newer one (`agentwhy-as-a-plugin.md` AP13), and nothing otherwise.
 * The onboarding does not ask for it: the hooks it writes are this release's.
 */
export function pageNotice(index: NoticeModel): { readonly notice?: string } {
  // The computer's page updates no project's hooks, and is served no route that would (`everything-on-this-computer` GD19).
  if (index.scope === 'computer') return {};
  const hooks = index.settings?.hooks;
  // `2026-11-25-what-a-hook-runs.md` WR10: a check that does not run comes first - its Put it back is the update's write.
  if (hooks?.gone !== undefined) return { notice: goneNotice(hooks.gone) };
  if (hooks?.behind !== undefined) return { notice: updateNotice(hooks.behind) };
  // AP13: the plugin serving the page is the older one - said where it is updated, with nothing that writes.
  return hooks?.pluginBehind === undefined ? {} : { notice: pluginUpdateNotice(hooks.pluginBehind) };
}

/**
 * `2026-11-25-update-agentwhy-from-the-chat.md` UF3 as amended: what `start --update-asked` found, named by what the opened page
 * shows. `to` is the release serving it. A later release may add a kind, never change one.
 */
export type UpdateFound =
  | { readonly kind: 'behind'; readonly from: string; readonly to: string }
  | { readonly kind: 'newer'; readonly to: string; readonly pinned: string }
  | { readonly kind: 'gone' | 'form' | 'held' | 'level' | 'unpinned' | 'absent' | 'setup' | 'computer' | 'unknown'; readonly to: string };

/** UF3: the release named where this run cannot read its own version - a word, never a guessed number. */
export const UNKNOWN_RELEASE = 'unknown';

/**
 * UF3: what the page opened for `index` offers about updating, in `pageNotice`'s order - the computer's page, which draws nothing
 * (UFD10); the welcome, which draws no notice; Put it back; Update over hooks behind, or over hooks whose form it moves; and where no
 * notice is drawn, what the hooks are pinned to - `unknown` where they were not read, a settings file the kinds read not parsing
 * (L021: what could not be read is never said as nothing there), or where a hook is pinned and the serving agentwhy is no release
 * to compare it with; `newer`; `held`, an older release no Update here moves (a copy, where none can be placed); `level`;
 * `unpinned`; and `absent` only where no agentwhy hook is there at all. `setupOpens` is whether the address opens the welcome.
 */
export function updateFoundOf(index: NoticeModel, setupOpens: boolean, serving: string): UpdateFound {
  if (index.scope === 'computer') return { kind: 'computer', to: serving };
  if (setupOpens) return { kind: 'setup', to: serving };
  const hooks = index.settings?.hooks;
  if (hooks?.gone !== undefined) return { kind: 'gone', to: serving };
  if (hooks?.behind !== undefined) {
    return hooks.behind.moves === 'version' ? { kind: 'behind', from: hooks.behind.from, to: hooks.behind.to } : { kind: 'form', to: serving };
  }
  const pins = hooks?.pins;
  if (pins === undefined) return { kind: 'unknown', to: serving };
  const release = plainVersion(serving) !== undefined;
  if (!release && pins.pinned.length > 0) return { kind: 'unknown', to: serving };
  if (pins.newer !== undefined) return { kind: 'newer', to: serving, pinned: pins.newer };
  // Behind is not drawn, so an older pin is one the page's Update does not move.
  if (release && pins.pinned.some((version) => isOlder(version, serving))) return { kind: 'held', to: serving };
  if (pins.level) return { kind: 'level', to: serving };
  if (pins.other) return { kind: 'unpinned', to: serving };
  return { kind: 'absent', to: serving };
}

/**
 * UF3: the one line `start --update-asked` prints before its address. Its grammar is read by hooks of earlier releases and never
 * changes: `update: <from> -> <to>`, `update: newer <to> <pinned>`, or `update: <kind> <to>` - `level` said as `none`.
 */
export function updateLine(found: UpdateFound): string {
  switch (found.kind) {
    case 'behind':
      return `update: ${word(found.from)} -> ${word(found.to)}\n`;
    case 'newer':
      return `update: newer ${word(found.to)} ${word(found.pinned)}\n`;
    case 'level':
      return `update: none ${word(found.to)}\n`;
    default:
      return `update: ${found.kind} ${word(found.to)}\n`;
  }
}

/** A version as the line prints it: one word, or `unknown` - anything else would break the grammar a hook reads. */
function word(version: string): string {
  return /^\S+$/.test(version) ? version : UNKNOWN_RELEASE;
}
