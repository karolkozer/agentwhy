// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { join } from 'node:path';
import { everywhereInvocationIn } from '../adapter/claude-code/settings/hook-entries.ts';
import { SETTINGS_FILES } from '../adapter/claude-code/contract/settings.ts';
import { USER_HOOKS as CODEX_HOOKS } from '../adapter/codex/contract/hooks.ts';
import { codexInvocationIn } from '../adapter/codex/settings/codex-hooks.ts';
import { USER_HOOKS as COPILOT_HOOKS } from '../adapter/copilot/contract/hooks.ts';
import { copilotInvocationIn, copilotRefuseIn } from '../adapter/copilot/settings/copilot-hooks.ts';
import { textOrUndefined, type FileReader } from '../ports/file-reader.ts';
import { parseJsonObject } from '../shared/json.ts';

/**
 * `2026-11-26-a-check-that-names-no-agentwhy.md` NA1: the invocations the computer's own checks run, as `init` wrote them -
 * Codex's in `~/.codex/hooks.json`, Copilot's in `~/.copilot/hooks/agentwhy.json`, Claude Code's `refuse --everywhere` in
 * `~/.claude/settings.json`. `init --command` writes a project's `refuse` with the same text, so a project is known by it
 * where the text names agentwhy nowhere - as `init` itself knows it (`installedHooks`), never by a guess at its shape.
 */
export async function ownInvocations(files: FileReader, home: string): Promise<readonly string[]> {
  const read = async (path: string) => parseJsonObject((await textOrUndefined(files, path)) ?? '');
  const codex = await read(join(home, CODEX_HOOKS.directory, CODEX_HOOKS.file));
  const copilot = await read(join(home, ...COPILOT_HOOKS.folder, COPILOT_HOOKS.file));
  const claude = await read(join(home, SETTINGS_FILES.directory, SETTINGS_FILES.shared));
  const copilotCommand = copilot === undefined ? undefined : copilotRefuseIn(copilot);
  const found = [
    codex === undefined ? undefined : codexInvocationIn(codex),
    copilotCommand === undefined ? undefined : copilotInvocationIn(copilotCommand),
    claude === undefined ? undefined : everywhereInvocationIn(claude),
  ];
  return [...new Set(found.filter((invoke): invoke is string => invoke !== undefined))];
}
