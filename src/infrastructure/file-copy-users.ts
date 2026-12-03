// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { appendFile, mkdir, readFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { CopyUsers } from '../ports/copy-users.ts';
import { parseJsonObject } from '../shared/json.ts';

/**
 * `~/.agentwhy/copy-users.jsonl`: `{"folder": "...", "script": "..."}` per line, in the person's own home, appended to and
 * never rewritten. A line that is not that shape makes the whole list unreadable - Uninstall then keeps every copy.
 */
export class FileCopyUsers implements CopyUsers {
  readonly #file: string;

  constructor(file: string) {
    this.#file = file;
  }

  async record(folder: string, scripts: readonly string[]): Promise<boolean> {
    if (scripts.length === 0) return true;
    try {
      await mkdir(dirname(this.#file), { recursive: true, mode: 0o700 });
      await appendFile(this.#file, scripts.map((script) => `${JSON.stringify({ folder, script })}\n`).join(''), { mode: 0o600 });
      return true;
    } catch {
      // A copy a project runs that is not listed is one Uninstall could take away: the writer says so.
      return false;
    }
  }

  async folders(): Promise<readonly string[] | undefined> {
    let text: string;
    try {
      text = await readFile(this.#file, 'utf8');
    } catch (error) {
      return error instanceof Error && (error as NodeJS.ErrnoException).code === 'ENOENT' ? [] : undefined;
    }
    const folders = new Set<string>();
    for (const line of text.split('\n')) {
      if (line.trim() === '') continue;
      const folder = parseJsonObject(line)?.folder;
      if (typeof folder !== 'string' || folder === '') return undefined;
      folders.add(folder);
    }
    return [...folders];
  }
}
