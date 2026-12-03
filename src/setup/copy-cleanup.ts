// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { join } from 'node:path';
import { SETTINGS_FILES } from '../adapter/claude-code/contract/settings.ts';
import { USER_HOOKS as CODEX_USER_HOOKS } from '../adapter/codex/contract/hooks.ts';
import { USER_HOOKS as COPILOT_USER_HOOKS } from '../adapter/copilot/contract/hooks.ts';
import type { AgentwhyCopier } from '../ports/agentwhy-copier.ts';
import type { CopyUsers } from '../ports/copy-users.ts';
import type { DirectoryReader } from '../ports/directory-reader.ts';
import { FileAccessError } from '../ports/file-access-error.ts';
import type { FileReader } from '../ports/file-reader.ts';
import { copiesNamed } from '../shared/agentwhy-copy.ts';

export interface CopyCleanupOptions {
  readonly copier: AgentwhyCopier;
  /** Reads the files that may name a copy, and asks whether each listed folder is there. */
  readonly files: FileReader & DirectoryReader;
  readonly home: string;
  /** WR11: the project folders whose own settings run a copy, as every writer recorded them. */
  readonly users: CopyUsers;
  /** A folder the system guards and agentwhy does not look into (`which-project` V10b): one listed there keeps every copy. */
  readonly leaveAlone?: (folder: string) => boolean;
}

/**
 * The files a hook of the person's own may name a copy in (`2026-11-25-what-a-hook-runs.md` WR10, WR11): the computer's Claude
 * Code settings, Codex's hooks and card, Copilot's file, then each project's two settings files. One list for what takes a copy
 * back after a run (`takeBack`) and what Uninstall reads before it takes copies away.
 */
export function copyHookFiles(home: string, projects: Iterable<string>): string[] {
  const paths = [
    join(home, SETTINGS_FILES.directory, SETTINGS_FILES.shared),
    join(home, CODEX_USER_HOOKS.directory, CODEX_USER_HOOKS.file),
    join(home, CODEX_USER_HOOKS.directory, CODEX_USER_HOOKS.config),
    join(home, ...COPILOT_USER_HOOKS.folder, COPILOT_USER_HOOKS.file),
  ];
  for (const project of projects) {
    for (const file of [SETTINGS_FILES.local, SETTINGS_FILES.shared]) paths.push(join(project, SETTINGS_FILES.directory, file));
  }
  return paths;
}

/** Why every copy was kept, each said in its own words. */
type KeptAll = 'unreadable-file' | 'unreadable-list' | 'guarded' | 'not-there';

const KEPT_ALL: Readonly<Record<KeptAll, string>> = {
  'unreadable-file': 'a file that names one could not be read.',
  'unreadable-list': 'the list of projects that run one, ~/.agentwhy/copy-users.jsonl, could not be read.',
  guarded: 'a project that may run one is in a folder agentwhy does not look into.',
  'not-there': 'a project that may run one is in a folder that is not there now - on a disk that is not connected, perhaps.',
};

/**
 * `2026-11-25-what-a-hook-runs.md` WR11, WRD5: after Uninstall has taken a project's hooks out, the copies kept in the
 * home folder that no hook named in a file agentwhy reads runs are taken away. Every project listed in
 * `~/.agentwhy/copy-users.jsonl`, the computer's `~/.claude`, Codex's check and card and Copilot's file are read; a file that
 * cannot be read, a list that cannot be read, a listed folder that is guarded or not there keeps every copy. A project
 * agentwhy does not know of is not read, and may still run one (WRD5).
 */
export class CopyCleanup {
  readonly #options: CopyCleanupOptions;

  constructor(options: CopyCleanupOptions) {
    this.#options = options;
  }

  /** Never throws; says what was taken away and what was kept, and `''` where there was nothing of either. */
  async run(project?: string): Promise<string> {
    try {
      const keep = await this.#named(project);
      if (typeof keep === 'string') return `Copies of agentwhy kept in your home folder were all kept: ${KEPT_ALL[keep]}`;
      const { removed, kept } = await this.#options.copier.remove(keep);
      const name = (folder: string): string => folder.slice(folder.lastIndexOf('/') + 1);
      const lines: string[] = [];
      if (removed.length > 0) lines.push(`Took away the copies of agentwhy kept in your home folder that no hook runs: ${removed.map(name).join(', ')}.`);
      if (kept.length > 0) lines.push(`Kept ${kept.map(name).join(', ')}: a hook of another project, of Claude Code, Codex or Copilot still runs ${kept.length === 1 ? 'it' : 'them'}.`);
      return lines.join('\n');
    } catch {
      return '';
    }
  }

  /** The scripts the files name, through `copyOf`; else why every copy is kept. */
  async #named(project: string | undefined): Promise<ReadonlySet<string> | KeptAll> {
    const { home, files, users, leaveAlone } = this.#options;
    const keep = new Set<string>();
    // Only a missing list means nothing is listed; any other failure keeps every copy.
    const listed = await users.folders();
    if (listed === undefined) return 'unreadable-list';
    const folders = new Set<string>([...listed, ...(project === undefined ? [] : [project])]);
    for (const folder of folders) {
      if (leaveAlone?.(folder) === true) return 'guarded';
      // I3: a folder that is not there - a disk not connected - may run a copy again once it is back.
      try {
        if ((await files.kindOf(folder)) !== 'directory') return 'not-there';
      } catch (error) {
        if (error instanceof FileAccessError && error.failure === 'not-found') return 'not-there';
        return 'unreadable-file';
      }
    }
    for (const path of copyHookFiles(home, folders)) {
      let text: string;
      try {
        text = await files.readText(path);
      } catch (error) {
        if (error instanceof FileAccessError && error.failure === 'not-found') continue;
        return 'unreadable-file';
      }
      for (const script of copiesNamed(text, home)) keep.add(script);
    }
    return keep;
  }
}
