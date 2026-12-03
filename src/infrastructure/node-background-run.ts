// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { spawn } from 'node:child_process';
import type { BackgroundRun } from '../ports/page-server.ts';
import { withoutNodeOptions } from './child-environment.ts';

/**
 * agentwhy started again as a process of its own (`2026-10-02-a-page-not-a-file.md` PF3): detached, its streams closed,
 * not waited for - so the command that started it returns at once, and the page server it runs outlives it. Measured on
 * 2026-10-02 (PFB1): such a process outlived its command in Claude Code in VS Code and in the desktop app, and in Codex
 * when the command ran outside its sandbox.
 */
export class NodeBackgroundRun implements BackgroundRun {
  readonly #node: string;
  readonly #script: string | undefined;
  readonly #environment: Readonly<Record<string, string | undefined>> | undefined;
  /**
   * The processes this started that have ended, as Node says when it reaps one: an ended child's id may be given to
   * another process, so asking the system by id would not tell them apart.
   */
  readonly #ended = new Set<number>();

  /**
   * `variables`: this process's environment, handed on without `NODE_OPTIONS` (`2026-11-25-what-a-hook-runs.md` WR13); `undefined`
   * where none was given, and then nothing is started, as the Codex trial starts nothing - never a child with an empty environment.
   */
  constructor(node: string, script: string | undefined, variables: Readonly<Record<string, string | undefined>> | undefined) {
    this.#node = node;
    this.#script = script;
    this.#environment = variables === undefined ? undefined : withoutNodeOptions(variables);
  }

  start(args: readonly string[]): Promise<number | undefined> {
    const environment = this.#environment;
    if (this.#script === undefined || environment === undefined) return Promise.resolve(undefined);
    return new Promise((resolve) => {
      try {
        const child = spawn(this.#node, [this.#script as string, ...args], { detached: true, stdio: 'ignore', env: environment });
        child.once('error', () => resolve(undefined));
        child.once('spawn', () => {
          const { pid } = child;
          if (pid !== undefined) child.once('exit', () => this.#ended.add(pid));
          child.unref();
          resolve(pid);
        });
      } catch {
        resolve(undefined);
      }
    });
  }

  running(pid: number): boolean {
    return !this.#ended.has(pid);
  }
}
