// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { join } from 'node:path';
import { SETTINGS_FILES } from '../adapter/claude-code/contract/settings.ts';
import { copyPresent, goneCopies, withoutGoneCopies } from '../adapter/claude-code/settings/copy-present.ts';
import { installedHooks, runsEverywhereRefuse } from '../adapter/claude-code/settings/hook-entries.ts';
import { refuseProjectAbove } from '../adapter/claude-code/settings/refuse-project.ts';
import { USER_HOOKS as CODEX_HOOKS } from '../adapter/codex/contract/hooks.ts';
import { cardInvocation, cardServerIn } from '../adapter/codex/settings/card-server.ts';
import { codexInvocationIn, codexKeySwapInvocationIn } from '../adapter/codex/settings/codex-hooks.ts';
import type { DirectoryReader } from '../ports/directory-reader.ts';
import { textOrUndefined, type FileReader } from '../ports/file-reader.ts';
import { parseJsonObject } from '../shared/json.ts';

/** A file of the person's own whose hooks Put it back rewrites: the computer's Claude Code settings, the project's own, Codex's. */
export type GonePlace = 'computer' | 'project' | 'codex';

/**
 * `2026-11-25-what-a-hook-runs.md` WR10: the files of the person's own whose agentwhy hooks run a copy of agentwhy that is gone -
 * its Node or its `dist/cli.js` no file. Such a hook fails, and the AI's call goes through unchecked, where `npx` would have
 * fetched again; so Settings and `check` say so, and Put it back rewrites these. In the order an update writes them: the
 * computer's first, then the project's own (`project` absent: none is read), then Codex's check, key swap and card. The shared
 * file is never one: no copy is agentwhy's there (WR6). Copilot's is its own line, `stale` (CB10). A file that cannot be read
 * gives nothing: nothing is said from a guess.
 */
export async function goneChecks(files: FileReader, directories: DirectoryReader, home: string, project: string | undefined): Promise<readonly GonePlace[]> {
  const json = async (path: string) => parseJsonObject((await textOrUndefined(files, path)) ?? '');
  const settingsGone = async (path: string): Promise<boolean> => {
    const settings = await json(path);
    return settings !== undefined && (await goneCopies(settings, home, directories)).size > 0;
  };
  const codex = await json(join(home, CODEX_HOOKS.directory, CODEX_HOOKS.file));
  const config = await textOrUndefined(files, join(home, CODEX_HOOKS.directory, CODEX_HOOKS.config));
  const card = config === undefined ? undefined : cardServerIn(config);
  const codexRuns = [
    codex === undefined ? undefined : codexInvocationIn(codex),
    codex === undefined ? undefined : codexKeySwapInvocationIn(codex),
    card?.kind === 'own' ? cardInvocation(card) : undefined,
  ].filter((invoke): invoke is string => invoke !== undefined);
  let codexGone = false;
  for (const invoke of codexRuns) codexGone ||= !(await copyPresent(invoke, home, directories));

  return [
    ...((await settingsGone(join(home, SETTINGS_FILES.directory, SETTINGS_FILES.shared))) ? ['computer' as const] : []),
    ...(project !== undefined && (await settingsGone(join(project, SETTINGS_FILES.directory, SETTINGS_FILES.local))) ? ['project' as const] : []),
    ...(codexGone ? ['codex' as const] : []),
  ];
}

/**
 * `2026-11-25-what-a-hook-runs.md` WR10: whether a report about a Claude Code conversation held in `folder` may not promise a
 * block - every `refuse` of agentwhy's that would check it, the project's (the nearest folder above whose settings run one, AO5)
 * and the computer's own, runs a copy of agentwhy that is gone. Such a hook fails and the call goes on. False where any of them
 * is there, and where none is written at all: that page says what it said before. The plugin's own copy is the caller's to ask.
 */
export async function claudeCodeCheckGone(files: FileReader, directories: DirectoryReader, home: string, folder: string): Promise<boolean> {
  const json = async (path: string) => parseJsonObject((await textOrUndefined(files, path)) ?? '');
  const project = await refuseProjectAbove(files, folder, home);
  const computer = join(home, SETTINGS_FILES.directory, SETTINGS_FILES.shared);
  const places = [
    ...(project === undefined ? [] : [SETTINGS_FILES.local, SETTINGS_FILES.shared].map((name) => join(project.project, SETTINGS_FILES.directory, name))),
    computer,
  ];
  let held = false;
  for (const path of places) {
    const settings = await json(path);
    if (settings === undefined) continue;
    const refuses = (one: typeof settings): boolean => (path === computer ? runsEverywhereRefuse(one) : installedHooks(one).has('refuse'));
    if (!refuses(settings)) continue;
    held = true;
    if (refuses(await withoutGoneCopies(settings, home, directories))) return false;
  }
  return held;
}
