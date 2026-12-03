// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { join } from 'node:path';
import { textOrUndefined } from '../../../ports/file-reader.js';
import { copyHead, copyOf } from '../../../shared/agentwhy-copy.js';
import { parseJsonObject } from '../../../shared/json.js';
import { PROJECT_HOOKS, USER_HOOKS } from '../contract/hooks.js';
import { approvedCodexEntries } from './codex-hooks.js';
import { approvalKey, approvalOf, entryHash } from './hook-approval.js';
/**
 * `copies`: WR10 - an entry that runs a copy reads `on` only where that copy is in `home`, its Node and script both files, and its
 * Node is this run's: one whose files are gone fails and Codex lets the call through, and agentwhy never vouches for a Node it did
 * not write, whatever approval Codex holds for it. Every caller gives it, so no page or line reads `on` for such a check.
 */
export async function codexCheckState(files, home, copies) {
    const userPath = join(home, USER_HOOKS.directory, USER_HOOKS.file);
    const file = parseJsonObject((await textOrUndefined(files, userPath)) ?? '');
    if (file === undefined)
        return 'absent';
    // The entries setup approves, not every entry of agentwhy's: one left sharing a group with another tool's (AO4) is
    // never approved, so demanding an approval for it too would pin the state at `stale` with no repair to reach.
    const placed = approvedCodexEntries(file);
    if (placed.length === 0)
        return 'absent';
    const config = await textOrUndefined(files, join(home, USER_HOOKS.directory, USER_HOOKS.config));
    if (config === undefined)
        return 'stale';
    const verified = placed.every((entry) => {
        const hash = entryHash(entry);
        const approval = approvalOf(config, approvalKey(userPath, entry));
        return hash !== undefined && approval !== undefined && approval.hash === hash && !approval.disabled;
    });
    if (!verified)
        return 'stale';
    return (await copyTrouble(placed, home, copies)) === undefined ? 'on' : 'stale';
}
export async function codexCopyTrouble(files, home, copies) {
    const file = parseJsonObject((await textOrUndefined(files, join(home, USER_HOOKS.directory, USER_HOOKS.file))) ?? '');
    return file === undefined ? undefined : copyTrouble(approvedCodexEntries(file), home, copies);
}
/** The first trouble of the entries' copies, a gone one before an unvouched one: what is gone is put back whatever its Node. */
async function copyTrouble(placed, home, copies) {
    let found;
    for (const { entry } of placed) {
        const trouble = await troubleOf(entry[PROJECT_HOOKS.command], home, copies);
        if (trouble === 'gone')
            return 'gone';
        found ??= trouble;
    }
    return found;
}
/** An entry's command, read for WR10: any form but a copy's has none; a copy is `gone` where a file is missing, else `unvouched` unless its Node is this run's. */
async function troubleOf(command, home, copies) {
    const head = typeof command === 'string' ? copyHead(command) : undefined;
    if (head === undefined)
        return undefined;
    const copy = copyOf(head.invocation, home);
    if (copy === undefined)
        return 'unvouched';
    for (const path of [copy.node, copy.script]) {
        if ((await copies.directories.kindOf(path).catch(() => undefined)) !== 'file')
            return 'gone';
    }
    return copies.node === undefined || copy.node !== copies.node ? 'unvouched' : undefined;
}
