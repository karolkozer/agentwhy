// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0

/**
 * What placing a copy of agentwhy came to (`2026-11-25-what-a-hook-runs.md` WR1, WR3): a copy made now (`placed`) or one
 * of the same content already there (`there`), each with the Node and the script a hook runs it with - or why none is
 * used:
 *
 * - `not-a-release`: no package, no `dist/cli.js`, or a version that is not a plain release;
 * - `not-served`: a package neither npm nor the plugin served - a checkout, or one inside the project being set up;
 * - `unsafe-home`: a folder from `~/.agentwhy` down is a link, not the person's own, or writable by others;
 * - `mismatch`: a copy under the name this content takes whose files no longer match it (WRD8), left as it is;
 * - `unwritable`: the copy could not be written;
 * - `unquotable`: a command naming it could not be read back as written (WR7) - on Windows, for one.
 */
export type CopyPlaced =
  | { readonly kind: 'placed' | 'there'; readonly node: string; readonly script: string }
  | { readonly kind: 'refused'; readonly reason: 'not-a-release' | 'not-served' | 'unsafe-home' | 'mismatch' | 'unwritable' | 'unquotable' };

/** Keeps copies of the running agentwhy under the person's home folder, never over one that is there. */
export interface AgentwhyCopier {
  /** A copy of the running package, beside every other; `project` is the one being set up, whose own package is never copied. */
  place(project?: string): Promise<CopyPlaced>;
  /**
   * Takes away every copy whose script is not in `keep`, and nothing outside the copies' folder. Says the folders it
   * removed and the copies' folders it kept.
   */
  remove(keep: ReadonlySet<string>): Promise<{ readonly removed: readonly string[]; readonly kept: readonly string[] }>;
  /**
   * WR3 as amended: takes away the copy whose script this is - one under this home's copies' folder, and nothing else - unless
   * a file a hook of the person's own is written in names it (`project`'s own among them), or one of them cannot be read.
   * For a copy `place` made now, for a trial before the yes, in a run that then wrote no hook. Never throws.
   */
  takeBack(script: string, project?: string): Promise<void>;
  /**
   * The Node a copy's command names for this run (WRD4): what `place` would answer with. `undefined` where `place` refuses
   * before it reads anything - Windows, or a home or Node whose command would not read back (WR7) - so no copy is ever placed
   * here. Never throws.
   */
  node(project?: string): Promise<string | undefined>;
  /**
   * `2026-11-25-what-a-hook-runs.md` WR9: whether `place(project)` would place a copy or use the one there - a release, served
   * from outside `project`, a Node and a home whose command reads back, `~/.agentwhy` the person's own and not on Windows - asked
   * by the checks `place` makes before it writes, and writing nothing. A copy whose files no longer match its name is not hashed
   * here: `place` refuses it then. Never throws.
   */
  wouldPlace(project?: string): Promise<boolean>;
}
