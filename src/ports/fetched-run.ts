// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import type { DetachedAnswer } from './detached-run.ts';

/**
 * The newest agentwhy, fetched from npm and run apart from this process (`2026-11-25-update-agentwhy-from-the-chat.md` UF3,
 * UFD4): `npx --yes @agentwhy/cli@latest <args>`, started in a folder of agentwhy's own under the person's home and never in
 * the project, with an environment and a `PATH` the project cannot shape (UFD8, UFD11). One that takes longer than it is
 * waited for goes on by itself after this process has ended.
 */
export interface FetchedRun {
  /**
   * `keptOff`: the folders the run keeps off its `PATH` and its certificate file, and whose Node starts nothing - a set-up
   * project, else the conversation's own folder (UFD10 as amended). The folder the run is for is named in `args` alone, and the run
   * never runs in either. A folder kept off that is the person's home, holds it, or leads to it keeps nothing off: the home is never
   * a project, and its `node_modules` is UFD11's. Waited for at most `waitMs`, its own checks included. `undefined` where it was not
   * started: its folder is not safe, the Node lies in a folder kept off or under a `node_modules`, no `npx` lies beside it, Windows
   * (UFB7), or the checks outlasted `waitMs` - a check that ends after it starts nothing.
   */
  latest(args: readonly string[], keptOff: readonly string[], waitMs: number): Promise<DetachedAnswer | undefined>;
}
