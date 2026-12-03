// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0

/**
 * A part's output without the sentences the output before it already holds, so a line every writer of one run is handed - the
 * one `AgentwhyInvocation.forWriting` gives where no copy could be used (`2026-11-25-what-a-hook-runs.md` WR4) - is said once.
 * Only a sentence: a blank line or an indented line of a plan is the part's own layout and stays.
 */
export function saidOnce(part: string, before: string): string {
  const said = new Set(before.split('\n').filter((line) => line !== '' && !/^\s/.test(line)));
  return part.split('\n').filter((line) => !said.has(line)).join('\n');
}
