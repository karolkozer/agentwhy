// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0

/**
 * `2026-11-25-what-a-hook-runs.md` WR11: the project folders whose own settings run a copy of agentwhy kept in the home folder,
 * as every writer of such a hook records them. Append-only; Uninstall reads it to know every project that may still run one.
 */
export interface CopyUsers {
  /**
   * One line for the folder and each script, after the hook was written. Whether every line was appended - true where there was
   * none to append - so a writer can say a project it could not note. Never throws.
   */
  record(folder: string, scripts: readonly string[]): Promise<boolean>;
  /** The folders listed; `[]` where the list is not there yet; `undefined` where it could not be read whole. Never throws. */
  folders(): Promise<readonly string[] | undefined>;
}
