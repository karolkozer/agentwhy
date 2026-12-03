// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
/**
 * How a hook written now should run agentwhy, judged from how this process runs (`a-hook-runs-what-you-ran.md` J2):
 * `agentwhy`, or `npx @agentwhy/cli@<version>` (`nothing-updates-by-itself.md` U1) - or, for a file of the person's own,
 * a copy of agentwhy kept in their home folder (`2026-11-25-what-a-hook-runs.md` WR4).
 */
export interface AgentwhyInvocation {
  /**
   * Never throws: whatever cannot be looked at gives the form that works wherever `npx` does (J3). Asked on every turn
   * of `watch`, so it never hashes or copies anything: it is `published()`.
   */
  find(): Promise<string>;
  /**
   * J2's answer, always - `agentwhy` or the `npx` form - and never a path under a home: for the shared
   * `.claude/settings.json` and anything another computer reads (WR6). Never throws, and never places a copy.
   */
  published(): Promise<string>;
  /**
   * What a hook in a file of the person's own runs (WR4): `published()`, except that where that is the `npx` form a copy
   * of agentwhy is placed in the home folder and its command returned. `project` is the one being set up, whose own
   * package is never copied. Where no copy can be used, `published()` and `said`, the line the writer prints. Never throws.
   * `undo` takes back a copy this call placed (never one that was there) where no hook names it: a writer calls it when its
   * run writes no hook with `invoke` - declined, a preview, nothing to change, refused, a write that failed (WR3 as amended).
   */
  forWriting(project?: string): Promise<ForWriting>;
  /**
   * The Node a copy's command written now would name (WRD4), `undefined` where no copy is ever placed: a copy already in a
   * file of the person's own is repeated only with this Node (WR5), since a project's files could name another.
   */
  copyNode(): Promise<string | undefined>;
  /**
   * Whether `forWriting(project)` would give a copy - placed now or one already there - asked by the copier's checks without
   * placing anything (`2026-11-25-what-a-hook-runs.md` WR9): what a page asks before it offers to move a hook to the copy.
   * Never throws.
   */
  wouldCopy(project?: string): Promise<boolean>;
  /** The version of the agentwhy this process runs, as its `package.json` says; `undefined` where it cannot be read. */
  version(): Promise<string | undefined>;
}

/** What a hook in a file of the person's own is written with (WR4), and how to take back a copy placed for it. */
export interface ForWriting {
  readonly invoke: string;
  readonly said?: string;
  undo(): Promise<void>;
  /**
   * A writer calls it after a write that names `invoke`: a copy another run's `undo`, or Uninstall, took away since this call is
   * placed again - the same content under the same name - so the folder the hook names is there. Nothing where `invoke` is no
   * copy. After it, `undo` takes nothing back. Never throws.
   */
  kept(): Promise<void>;
}
