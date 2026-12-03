// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { movesOnUpdate, pinnedOf, pinnedVersions, runsUnpinnedHook } from '../adapter/claude-code/settings/hook-entries.ts';
import type { JsonObject } from '../shared/json.ts';
import { isOlder, plainVersion } from '../shared/plain-version.ts';

/** Where an update writes (`2026-11-25-what-a-hook-runs.md` WR9): the project's own file, its shared one, the computer's, Codex's. */
export type UpdatePlace = 'project' | 'shared' | 'computer' | 'codex';

/** That the project's hooks run an older release than the agentwhy serving the page, and which (`nothing-updates-by-itself.md` U2). */
export interface Behind {
  /** The lowest release a hook is pinned to: the serving one where only the form moves. */
  readonly from: string;
  /** The release serving the page. */
  readonly to: string;
  /** Whether the hooks pinned to `from` run from the shared file, so an update reaches everyone on the project. */
  readonly shared: boolean;
  /**
   * `version`: a hook runs an older release. `form`: none does, and a hook of the person's own runs this one through `npx`
   * where agentwhy can keep its own copy in the home folder (`2026-11-25-what-a-hook-runs.md` WR9).
   */
  readonly moves: 'version' | 'form';
  /**
   * Every place the update writes, in the order it writes them, where one is outside the project - the person's own Claude Code
   * settings for every project, or Codex's - so its window can say so. Absent where it writes the project's files alone.
   */
  readonly places?: readonly UpdatePlace[];
}

/**
 * Every place an agentwhy hook a page's Update moves runs from, as read: the project's two settings files and the computer's,
 * parsed; and the invocations of Codex's check, its key swap and its card (WR9). Copilot's is moved from its own window alone.
 */
export interface HookFiles {
  readonly local?: JsonObject;
  readonly shared?: JsonObject;
  /** `~/.claude/settings.json`. */
  readonly computer?: JsonObject;
  /** What agentwhy's check in `~/.codex/hooks.json` runs. */
  readonly codex?: string;
  /** What the switch's hook that hides keys in `~/.codex/hooks.json` runs. */
  readonly codexKeys?: string;
  /** What agentwhy's card in `~/.codex/config.toml` runs, as a hook's invocation would name it. */
  readonly card?: string;
  /**
   * That the update rewrites one of Codex's three, decided by the caller, who can ask which Node a copy is written with
   * (`keptByUpdate`): it lists Codex among the places, and draws no notice on its own.
   */
  readonly codexRewritten?: boolean;
}

/**
 * U2 over every place the update writes (WR9): behind where a hook runs the pinned published way at a release older than
 * `serving`, or - with the home folder - a copy kept there (WR8). The shared file is read by its own form alone: a copy is never
 * agentwhy's there (WR6). Where `copies` says the update would get a copy - asked of the copier, never assumed - a hook of the
 * person's own that runs `serving` through `npx` moves too, and where nothing is older that is a form to move. A serving version
 * that is not a release, a hook newer than it, and hooks in any other form are never behind.
 */
export function behind(files: HookFiles, serving: string | undefined, home?: string, copies: boolean = home !== undefined): Behind | undefined {
  if (serving === undefined || plainVersion(serving) === undefined) return undefined;
  const { places, computer, local, codex, shared } = assessed(files, serving, home, copies);
  if (places.length === 0) return undefined;
  const beyond = places.includes('computer') || places.includes('codex') ? { places } : {};
  const [first, ...rest] = [...computer.older, ...local.older, ...codex.older, ...shared];
  if (first === undefined) return { from: serving, to: serving, shared: false, moves: 'form', ...beyond };
  const from = rest.reduce((lowest, version) => (isOlder(version, lowest) ? version : lowest), first);
  return { from, to: serving, shared: shared.includes(from), moves: 'version', ...beyond };
}

/**
 * `2026-11-25-what-a-hook-runs.md` WR10: every place an update by `serving` writes, as `behind` reads them, in the order it writes
 * them - whether or not one is outside the project. What Put it back's window lists beside the places whose copy is gone, since
 * it is the same write. None where `serving` is not a release.
 */
export function updatePlaces(files: HookFiles, serving: string | undefined, home?: string, copies: boolean = home !== undefined): readonly UpdatePlace[] {
  if (serving === undefined || plainVersion(serving) === undefined) return [];
  return assessed(files, serving, home, copies).places;
}

/** What `behind` and `updatePlaces` read: the places written, and each file's older releases. */
function assessed(files: HookFiles, serving: string, home: string | undefined, copies: boolean) {
  const copy = home !== undefined && copies;
  // An older copy is moved only to another copy: read as a release only where one can be had.
  const copyHome = copy ? home : undefined;
  const older = (versions: readonly string[]): string[] => versions.filter((version) => isOlder(version, serving));
  /** A file of the person's own: its older releases, and whether the update moves anything in it. */
  const own = (settings: JsonObject | undefined): { readonly older: string[]; readonly moves: boolean } => {
    const lower = older(pinnedVersions(settings ?? {}, copyHome));
    return { older: lower, moves: lower.length > 0 || (copy && pinnedVersions(settings ?? {}).includes(serving)) };
  };
  const local = own(files.local);
  const computer = own(files.computer);
  const codexRuns = [files.codex, files.codexKeys, files.card].filter((invoke): invoke is string => invoke !== undefined);
  const codex = {
    older: older(codexRuns.flatMap((invoke) => pinnedOf(invoke, copyHome) ?? [])),
    moves: codexRuns.some((invoke) => movesOnUpdate(invoke, serving, home, copy)),
  };
  const shared = older(pinnedVersions(files.shared ?? {}));

  const places: UpdatePlace[] = [
    ...(computer.moves ? ['computer' as const] : []),
    ...(local.moves ? ['project' as const] : []),
    ...(shared.length > 0 ? ['shared' as const] : []),
    ...(codex.moves ? ['codex' as const] : []),
  ];
  // Codex rewritten is listed only beside a place that moves: it draws no notice on its own.
  if (places.length > 0 && files.codexRewritten === true && !places.includes('codex')) places.push('codex');
  return { places, computer, local, codex, shared };
}

/**
 * `2026-11-25-update-agentwhy-from-the-chat.md` UF3 as amended: what the hooks here are pinned to besides what is behind - for what
 * `start --update-asked` says where the page draws no notice.
 */
export interface Pins {
  /** Every release a hook is pinned to, each once, in the order read: none where every agentwhy hook is in another form, or none is. */
  readonly pinned: readonly string[];
  /** A hook is pinned to the release serving. */
  readonly level: boolean;
  /** The highest release a hook is pinned to above the one serving; absent where none is, or where the serving one is no release. */
  readonly newer?: string;
  /** An agentwhy hook pinned to no release: `agentwhy`, a path, `npx` unpinned. */
  readonly other: boolean;
}

/**
 * UF3 over the places `behind` reads: the person's own files with a copy read with its home (WR8), the shared file by its own form
 * alone (WR6), and Codex's three invocations.
 */
export function pinsOf(files: HookFiles, serving: string | undefined, home?: string): Pins {
  const codexRuns = [files.codex, files.codexKeys, files.card].filter((invoke): invoke is string => invoke !== undefined);
  const pinned = [
    ...pinnedVersions(files.local ?? {}, home),
    ...pinnedVersions(files.computer ?? {}, home),
    ...pinnedVersions(files.shared ?? {}),
    ...codexRuns.flatMap((invoke) => pinnedOf(invoke, home) ?? []),
  ];
  const other = runsUnpinnedHook(files.local ?? {}, home) || runsUnpinnedHook(files.computer ?? {}, home) || runsUnpinnedHook(files.shared ?? {})
    || codexRuns.some((invoke) => pinnedOf(invoke, home) === undefined);
  const release = serving !== undefined && plainVersion(serving) !== undefined ? serving : undefined;
  const above = release === undefined ? [] : pinned.filter((version) => isOlder(release, version));
  const newer = above.reduce<string | undefined>((highest, version) => (highest === undefined || isOlder(highest, version) ? version : highest), undefined);
  return { pinned: [...new Set(pinned)], level: release !== undefined && pinned.includes(release), ...(newer === undefined ? {} : { newer }), other };
}

/**
 * `agentwhy-as-a-plugin.md` AP13 (as decided 2026-10-20): the agentwhy plugin serving the page runs an older release than
 * the project's hooks are pinned to. Nothing asks the internet (U3): the newer release is the one the project's own
 * hooks name.
 */
export interface PluginBehind {
  /** The release serving the page: the plugin's. */
  readonly running: string;
  /** The highest release a hook of the project is pinned to. */
  readonly newer: string;
}

/** AP13 over the same two files: a hook pinned to a plain release newer than `serving`, the highest named; a copy's with its home (WR8). */
export function pluginBehind(files: { readonly local?: JsonObject; readonly shared?: JsonObject }, serving: string | undefined, home?: string): PluginBehind | undefined {
  if (serving === undefined || plainVersion(serving) === undefined) return undefined;
  const newer = [files.local, files.shared].flatMap((settings) => pinnedVersions(settings ?? {}, home)).filter((version) => isOlder(serving, version));
  const [first, ...rest] = newer;
  if (first === undefined) return undefined;
  return { running: serving, newer: rest.reduce((highest, version) => (isOlder(highest, version) ? version : highest), first) };
}
