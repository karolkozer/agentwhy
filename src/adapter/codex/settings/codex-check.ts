// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { join } from 'node:path';
import type { DirectoryReader } from '../../../ports/directory-reader.ts';
import { textOrUndefined, type FileReader } from '../../../ports/file-reader.ts';
import { copyHead, copyOf } from '../../../shared/agentwhy-copy.ts';
import { parseJsonObject, type JsonObject } from '../../../shared/json.ts';
import { PROJECT_HOOKS, USER_HOOKS } from '../contract/hooks.ts';
import { approvedCodexEntries } from './codex-hooks.ts';
import { approvalKey, approvalOf, entryHash } from './hook-approval.ts';

/**
 * Whether agentwhy's check runs in Codex without asking (`2026-10-02-codex-approves-its-own-hook.md` AO3): `on` where
 * its entries are in the person's `~/.codex/hooks.json` and each one's approval holds the hash of the entry as it
 * stands, none disabled; `stale` where its entries are there and that does not hold - a drifted key, a recipe a newer
 * Codex changed, a person's `enabled = false` - so Codex may ask, or skip them; `absent` where they are not there at
 * all. Read, never assumed: a page says `on` only on `on`.
 */
export type CodexCheckState = 'on' | 'stale' | 'absent';

/**
 * `2026-11-25-what-a-hook-runs.md` WR10: what a check that runs a copy of agentwhy is held to - where the copy's files are looked
 * for, and the Node this run writes (`copyNode()`, `undefined` where it writes no copy).
 */
export interface CopyVouch {
  readonly directories: DirectoryReader;
  readonly node: string | undefined;
}

/**
 * `copies`: WR10 - an entry that runs a copy reads `on` only where that copy is in `home`, its Node and script both files, and its
 * Node is this run's: one whose files are gone fails and Codex lets the call through, and agentwhy never vouches for a Node it did
 * not write, whatever approval Codex holds for it. Every caller gives it, so no page or line reads `on` for such a check.
 */
export async function codexCheckState(files: FileReader, home: string, copies: CopyVouch): Promise<CodexCheckState> {
  const userPath = join(home, USER_HOOKS.directory, USER_HOOKS.file);
  const file = parseJsonObject((await textOrUndefined(files, userPath)) ?? '');
  if (file === undefined) return 'absent';
  // The entries setup approves, not every entry of agentwhy's: one left sharing a group with another tool's (AO4) is
  // never approved, so demanding an approval for it too would pin the state at `stale` with no repair to reach.
  const placed = approvedCodexEntries(file);
  if (placed.length === 0) return 'absent';
  const config = await textOrUndefined(files, join(home, USER_HOOKS.directory, USER_HOOKS.config));
  if (config === undefined) return 'stale';
  const verified = placed.every((entry) => {
    const hash = entryHash(entry);
    const approval = approvalOf(config, approvalKey(userPath, entry));
    return hash !== undefined && approval !== undefined && approval.hash === hash && !approval.disabled;
  });
  if (!verified) return 'stale';
  return (await copyTrouble(placed, home, copies)) === undefined ? 'on' : 'stale';
}

/**
 * WR10: why agentwhy's check in Codex, where it runs a copy, does not run as agentwhy set it up - `gone`, the copy's Node or script is
 * no file (Put it back rewrites it); `unvouched`, the copy is there but runs on a Node this run would not write, or lies outside the
 * home folder, so agentwhy cannot say it blocks anything (set Codex up again). `undefined` where every entry is vouched for. What a
 * report asks before it promises Codex a block.
 */
export type CopyTrouble = 'gone' | 'unvouched';

export async function codexCopyTrouble(files: FileReader, home: string, copies: CopyVouch): Promise<CopyTrouble | undefined> {
  const file = parseJsonObject((await textOrUndefined(files, join(home, USER_HOOKS.directory, USER_HOOKS.file))) ?? '');
  return file === undefined ? undefined : copyTrouble(approvedCodexEntries(file), home, copies);
}

/** The first trouble of the entries' copies, a gone one before an unvouched one: what is gone is put back whatever its Node. */
async function copyTrouble(placed: readonly { readonly entry: JsonObject }[], home: string, copies: CopyVouch): Promise<CopyTrouble | undefined> {
  let found: CopyTrouble | undefined;
  for (const { entry } of placed) {
    const trouble = await troubleOf(entry[PROJECT_HOOKS.command], home, copies);
    if (trouble === 'gone') return 'gone';
    found ??= trouble;
  }
  return found;
}

/** An entry's command, read for WR10: any form but a copy's has none; a copy is `gone` where a file is missing, else `unvouched` unless its Node is this run's. */
async function troubleOf(command: unknown, home: string, copies: CopyVouch): Promise<CopyTrouble | undefined> {
  const head = typeof command === 'string' ? copyHead(command) : undefined;
  if (head === undefined) return undefined;
  const copy = copyOf(head.invocation, home);
  if (copy === undefined) return 'unvouched';
  for (const path of [copy.node, copy.script]) {
    if ((await copies.directories.kindOf(path).catch(() => undefined)) !== 'file') return 'gone';
  }
  return copies.node === undefined || copy.node !== copies.node ? 'unvouched' : undefined;
}
