// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import type { DirectoryReader } from '../../../ports/directory-reader.ts';
import { copyHead, copyOf } from '../../../shared/agentwhy-copy.ts';
import type { JsonObject } from '../../../shared/json.ts';
import { copyInvocationsIn, withoutCopies } from './hook-entries.ts';

/**
 * `2026-11-25-what-a-hook-runs.md` WR10: whether the copy of agentwhy a hook's command starts with is there - its Node and its
 * `dist/cli.js` both files. A hook whose copy is gone fails, and Claude Code lets the call through, where `npx` would have
 * fetched again; so whoever reads a hook's text as *a check runs here* - a page, `check`, the plugin stepping aside (AP5) - asks
 * this too. Two looks and no hashing: `watch` and `refuse --everywhere --plugin` ask it on every call. A command that is not a
 * copy kept in `home` is not asked about, and reads as there, as every form did before.
 */
export async function copyPresent(command: string, home: string, directories: DirectoryReader): Promise<boolean> {
  const head = copyHead(command);
  const copy = head === undefined ? undefined : copyOf(head.invocation, home);
  if (copy === undefined) return true;
  for (const path of [copy.node, copy.script]) {
    if ((await directories.kindOf(path).catch(() => undefined)) !== 'file') return false;
  }
  return true;
}

/** WR10: the copies these settings' hooks run that are gone, by their invocation. */
export async function goneCopies(settings: JsonObject, home: string, directories: DirectoryReader): Promise<ReadonlySet<string>> {
  const gone = new Set<string>();
  for (const invocation of copyInvocationsIn(settings)) {
    if (!(await copyPresent(invocation, home, directories))) gone.add(invocation);
  }
  return gone;
}

/**
 * WR10: the settings as they run - every hook command whose copy is gone taken out, since it checks nothing. What a reader of
 * *a check runs here* reads, so the plugin's copy never steps aside for a check that does not run. The same object where none is.
 */
export async function withoutGoneCopies(settings: JsonObject, home: string, directories: DirectoryReader): Promise<JsonObject> {
  return withoutCopies(settings, await goneCopies(settings, home, directories));
}
