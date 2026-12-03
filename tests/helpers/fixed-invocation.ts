// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import type { AgentwhyInvocation, ForWriting } from '../../src/ports/agentwhy-invocation.ts';

/** The Node a test's copy names: Homebrew's link, as `tests/helpers/agentwhy-copy.ts` writes it. */
export const COPY_NODE = '/opt/homebrew/bin/node';

/**
 * An invocation that answers `invoke` to every question - found, published and for writing - and `version` as its version.
 * A copy's command written now would name `COPY_NODE`, and one would be given (`wouldCopy`).
 */
export function fixedInvocation(invoke: string, version?: string): AgentwhyInvocation {
  return {
    find: async () => invoke,
    published: async () => invoke,
    forWriting: async () => ({ invoke, undo: async () => {}, kept: async () => {} }),
    copyNode: async () => COPY_NODE,
    wouldCopy: async () => true,
    version: async () => version,
  };
}

/** What a writing fake was asked: the projects it placed a copy for, and how many times a run took one back or kept it. */
export interface Writing {
  readonly invocation: AgentwhyInvocation;
  readonly placedFor: (string | undefined)[];
  readonly undone: () => number;
  readonly kept: () => number;
}

/**
 * An invocation that finds and publishes `found`, and for writing answers what `writing` gives - a copy's command and its `said`
 * - counting each `undo` and each `kept` a writer calls (WR3 as amended).
 */
export function writingInvocation(found: string, writing: (project?: string) => { readonly invoke: string; readonly said?: string }, version?: string): Writing {
  const placedFor: (string | undefined)[] = [];
  let undone = 0;
  let kept = 0;
  const invocation: AgentwhyInvocation = {
    ...fixedInvocation(found, version),
    forWriting: async (project?: string): Promise<ForWriting> => {
      placedFor.push(project);
      return { ...writing(project), undo: async () => { undone += 1; }, kept: async () => { kept += 1; } };
    },
  };
  return { invocation, placedFor, undone: () => undone, kept: () => kept };
}
