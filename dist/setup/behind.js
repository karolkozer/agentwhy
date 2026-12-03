// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { movesOnUpdate, pinnedOf, pinnedVersions, runsUnpinnedHook } from '../adapter/claude-code/settings/hook-entries.js';
import { isOlder, plainVersion } from '../shared/plain-version.js';
/**
 * U2 over every place the update writes (WR9): behind where a hook runs the pinned published way at a release older than
 * `serving`, or - with the home folder - a copy kept there (WR8). The shared file is read by its own form alone: a copy is never
 * agentwhy's there (WR6). Where `copies` says the update would get a copy - asked of the copier, never assumed - a hook of the
 * person's own that runs `serving` through `npx` moves too, and where nothing is older that is a form to move. A serving version
 * that is not a release, a hook newer than it, and hooks in any other form are never behind.
 */
export function behind(files, serving, home, copies = home !== undefined) {
    if (serving === undefined || plainVersion(serving) === undefined)
        return undefined;
    const { places, computer, local, codex, shared } = assessed(files, serving, home, copies);
    if (places.length === 0)
        return undefined;
    const beyond = places.includes('computer') || places.includes('codex') ? { places } : {};
    const [first, ...rest] = [...computer.older, ...local.older, ...codex.older, ...shared];
    if (first === undefined)
        return { from: serving, to: serving, shared: false, moves: 'form', ...beyond };
    const from = rest.reduce((lowest, version) => (isOlder(version, lowest) ? version : lowest), first);
    return { from, to: serving, shared: shared.includes(from), moves: 'version', ...beyond };
}
/**
 * `2026-11-25-what-a-hook-runs.md` WR10: every place an update by `serving` writes, as `behind` reads them, in the order it writes
 * them - whether or not one is outside the project. What Put it back's window lists beside the places whose copy is gone, since
 * it is the same write. None where `serving` is not a release.
 */
export function updatePlaces(files, serving, home, copies = home !== undefined) {
    if (serving === undefined || plainVersion(serving) === undefined)
        return [];
    return assessed(files, serving, home, copies).places;
}
/** What `behind` and `updatePlaces` read: the places written, and each file's older releases. */
function assessed(files, serving, home, copies) {
    const copy = home !== undefined && copies;
    // An older copy is moved only to another copy: read as a release only where one can be had.
    const copyHome = copy ? home : undefined;
    const older = (versions) => versions.filter((version) => isOlder(version, serving));
    /** A file of the person's own: its older releases, and whether the update moves anything in it. */
    const own = (settings) => {
        const lower = older(pinnedVersions(settings ?? {}, copyHome));
        return { older: lower, moves: lower.length > 0 || (copy && pinnedVersions(settings ?? {}).includes(serving)) };
    };
    const local = own(files.local);
    const computer = own(files.computer);
    const codexRuns = [files.codex, files.codexKeys, files.card].filter((invoke) => invoke !== undefined);
    const codex = {
        older: older(codexRuns.flatMap((invoke) => pinnedOf(invoke, copyHome) ?? [])),
        moves: codexRuns.some((invoke) => movesOnUpdate(invoke, serving, home, copy)),
    };
    const shared = older(pinnedVersions(files.shared ?? {}));
    const places = [
        ...(computer.moves ? ['computer'] : []),
        ...(local.moves ? ['project'] : []),
        ...(shared.length > 0 ? ['shared'] : []),
        ...(codex.moves ? ['codex'] : []),
    ];
    // Codex rewritten is listed only beside a place that moves: it draws no notice on its own.
    if (places.length > 0 && files.codexRewritten === true && !places.includes('codex'))
        places.push('codex');
    return { places, computer, local, codex, shared };
}
/**
 * UF3 over the places `behind` reads: the person's own files with a copy read with its home (WR8), the shared file by its own form
 * alone (WR6), and Codex's three invocations.
 */
export function pinsOf(files, serving, home) {
    const codexRuns = [files.codex, files.codexKeys, files.card].filter((invoke) => invoke !== undefined);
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
    const newer = above.reduce((highest, version) => (highest === undefined || isOlder(highest, version) ? version : highest), undefined);
    return { pinned: [...new Set(pinned)], level: release !== undefined && pinned.includes(release), ...(newer === undefined ? {} : { newer }), other };
}
/** AP13 over the same two files: a hook pinned to a plain release newer than `serving`, the highest named; a copy's with its home (WR8). */
export function pluginBehind(files, serving, home) {
    if (serving === undefined || plainVersion(serving) === undefined)
        return undefined;
    const newer = [files.local, files.shared].flatMap((settings) => pinnedVersions(settings ?? {}, home)).filter((version) => isOlder(serving, version));
    const [first, ...rest] = newer;
    if (first === undefined)
        return undefined;
    return { running: serving, newer: rest.reduce((highest, version) => (isOlder(highest, version) ? version : highest), first) };
}
