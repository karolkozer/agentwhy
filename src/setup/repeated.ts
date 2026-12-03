// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { copyPresent } from '../adapter/claude-code/settings/copy-present.ts';
import { movesOnUpdate, pinnedNewerThan } from '../adapter/claude-code/settings/hook-entries.ts';
import type { AgentwhyInvocation } from '../ports/agentwhy-invocation.ts';
import type { DirectoryReader } from '../ports/directory-reader.ts';
import { copyOf } from '../shared/agentwhy-copy.ts';
import { isRepeatable } from '../shared/plain-invocation.ts';

/**
 * `2026-11-25-what-a-hook-runs.md` WR5: whether setup repeats an invocation already in a file of the person's own - `agentwhy`,
 * the pinned `npx` form, or a copy in their own home (`isRepeatable`) whose Node is the one this run would write. `copyOf` takes
 * any absolute `…/node`, and a file the AI can write could name one of a project's - `node_modules/.bin/node` - or any other:
 * such a command is not repeated, and the writer writes `forWriting()`'s answer.
 *
 * WR10: nor, where `directories` is given, a copy that is gone - its Node or its script no file - which fails as a hook and lets
 * every call through. Such a hook is rewritten with `forWriting()`'s answer: what Put it back does.
 */
export async function repeated(invocation: string, home: string, agentwhy: Pick<AgentwhyInvocation, 'copyNode'>, directories?: DirectoryReader): Promise<boolean> {
  if (!isRepeatable(invocation, home)) return false;
  const copy = copyOf(invocation, home);
  if (copy === undefined) return true;
  if (copy.node !== (await agentwhy.copyNode())) return false;
  return directories === undefined || (await copyPresent(invocation, home, directories));
}

/**
 * `2026-11-25-what-a-hook-runs.md` WR9: whether an update by `version` keeps an invocation in a file of the person's own as it is -
 * one of a newer release, whatever its Node (focus 4), or one in a form it repeats (`repeated`) that the update does not move
 * (`movesOnUpdate`; `copy`: whether the update has a copy to move to). Anything else is rewritten: what a window lists.
 *
 * WR10: a copy that is gone is never kept, a newer one included - it runs nothing, and a hook that runs this release is better.
 */
export async function keptByUpdate(
  invocation: string, version: string, home: string, agentwhy: Pick<AgentwhyInvocation, 'copyNode'>, copy: boolean, directories?: DirectoryReader,
): Promise<boolean> {
  if (directories !== undefined && !(await copyPresent(invocation, home, directories))) return false;
  if (pinnedNewerThan(invocation, version, home)) return true;
  return (await repeated(invocation, home, agentwhy, directories)) && !movesOnUpdate(invocation, version, home, copy);
}
