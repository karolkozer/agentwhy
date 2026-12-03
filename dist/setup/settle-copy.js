// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
/**
 * `2026-11-25-what-a-hook-runs.md` WR3 as amended: at the end of a writer's run - in a `finally`, so a run cut short by an error
 * settles it too - a copy placed for it is kept where a hook was written with it, and placed again where another run took it back
 * meanwhile (`kept`); where no hook was written with it, it is taken back (`undo`).
 */
export async function settleCopy(writing, wrote) {
    if (writing === undefined)
        return;
    await (wrote ? writing.kept?.() : writing.undo?.());
}
