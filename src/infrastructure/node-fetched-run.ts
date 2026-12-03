// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { constants } from 'node:fs';
import { access, lstat, mkdir, realpath, stat } from 'node:fs/promises';
import { userInfo } from 'node:os';
import { dirname, join, sep } from 'node:path';
import type { DetachedAnswer } from '../ports/detached-run.ts';
import type { FetchedRun } from '../ports/fetched-run.ts';
import { PACKAGE } from '../shared/package-name.ts';
import { fetchEnvironment } from './child-environment.ts';
import { runApart } from './run-apart.ts';

export interface NodeFetchedRunOptions {
  /** The Node running this: `npx` is the one beside its real path, never one found on `PATH`. */
  readonly execPath: string;
  /** The system's answer for the person's home (`os.userInfo().homedir`), never `HOME`, which a project's `env` can set (UFD8). */
  readonly systemHome: string;
  readonly platform: string;
  /** This process's environment; `undefined` where none was given, and then nothing is started - never a child with an empty one. */
  readonly variables: Readonly<Record<string, string | undefined>> | undefined;
  /** Where the file the run prints into is kept while it is waited for. */
  readonly temporary: string;
  /** Who this process is: the folders from `~/.agentwhy` down are to be this user's own. By default the system's answer. */
  readonly user?: number | undefined;
  /** A path's real path, or `undefined` where it leads nowhere. By default the system's answer; a test hands one that is slow. */
  readonly realPath?: (path: string) => Promise<string | undefined>;
}

/** What the checks found a fetch may be started with. */
interface Ready {
  readonly npx: string;
  readonly folder: string;
  readonly environment: Readonly<Record<string, string | undefined>>;
}

/** UFD4: the folder the fetch runs in, under the home, each part the person's own. */
const FOLDERS = ['.agentwhy', 'fetch'] as const;
/** UFD11: what npm would read as a project's, held by neither of them. */
const NOT_IN_THEM = ['.npmrc', 'package.json', 'node_modules'] as const;
/**
 * UFD11: what refuses the fetch at the home or a folder above it - an agentwhy under `node_modules`, and, as amended after Task 4's
 * review, a `node` in `node_modules/.bin`.
 */
const PICKED = [join('node_modules', PACKAGE.split('/')[0] ?? '@agentwhy'), join('node_modules', '.bin', 'node')] as const;

/**
 * `npx --yes @agentwhy/cli@latest <args>` for `update agentwhy` (`2026-11-25-update-agentwhy-from-the-chat.md` UF3, UFD4, UFD8,
 * UFD11), run apart from this process by `runApart`. It runs in `<system home>/.agentwhy/fetch`, never in the project, so npm
 * reads no `.npmrc`, `package.json` or `node_modules` of the project's (UFB6, `what-a-hook-runs` WRB1); with `fetchEnvironment`'s
 * environment, which holds no npm setting and keeps the project's folders off `PATH` (UFD8); and by the `npx` beside the running
 * Node. Anything it cannot make sure of starts nothing.
 */
export class NodeFetchedRun implements FetchedRun {
  readonly #execPath: string;
  readonly #systemHome: string;
  readonly #platform: string;
  readonly #variables: Readonly<Record<string, string | undefined>> | undefined;
  readonly #temporary: string;
  readonly #user: number | undefined;
  readonly #realPath: (path: string) => Promise<string | undefined>;

  /** Touches nothing: the system is asked when a fetch is started, so a hook that starts none reads nothing. */
  constructor(options: NodeFetchedRunOptions) {
    this.#execPath = options.execPath;
    this.#systemHome = options.systemHome;
    this.#platform = options.platform;
    this.#variables = options.variables;
    this.#temporary = options.temporary;
    this.#user = options.user;
    this.#realPath = options.realPath ?? realOrNothing;
  }

  async latest(args: readonly string[], keptOff: readonly string[], waitMs: number): Promise<DetachedAnswer | undefined> {
    const began = Date.now();
    // UFB7: `npx` is `npx.cmd` on Windows, which needs a shell to start - not measured, so not started.
    if (this.#platform === 'win32' || this.#variables === undefined) return undefined;
    // UFD6: one budget, the checks' share of it included - a real path asked of a share that does not answer is waited for no
    // longer than the rest. Checks that end after it are said as not started, and `late` keeps them from starting npx then.
    let late = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const outOfTime = new Promise<undefined>((resolve) => {
      timer = setTimeout(() => {
        late = true;
        resolve(undefined);
      }, waitMs);
    });
    const ready = await Promise.race([this.#checked(keptOff, () => !late).catch(() => undefined), outOfTime]);
    clearTimeout(timer);
    if (late || ready === undefined) return undefined;
    const left = Math.max(0, waitMs - (Date.now() - began));
    return runApart(ready.npx, ['--yes', `${PACKAGE}@latest`, ...args], ready.folder, ready.environment, left, this.#temporary);
  }

  /** Everything a fetch is started only after, in order; `undefined` where one fails. Past the budget, no folder is made. */
  async #checked(keptOff: readonly string[], inTime: () => boolean): Promise<Ready | undefined> {
    const variables = this.#variables;
    if (variables === undefined) return undefined;
    const node = await this.#realPath(this.#execPath);
    if (node === undefined) return undefined;
    const home = await this.#realPath(this.#systemHome);
    if (home === undefined) return undefined;
    const away = await this.#awayFrom(keptOff, home);
    // WRB6: a Node under a `node_modules`, or in a folder kept off, fetches nothing.
    if (node.split(sep).includes('node_modules') || away.some((folder) => within(node, folder))) return undefined;
    const npx = join(dirname(node), 'npx');
    if (!(await runnable(npx))) return undefined;

    if ((await pickedAbove(home)) || !inTime()) return undefined;
    const folder = await this.#folderReady(home);
    if (folder === undefined) return undefined;
    return { npx, folder, environment: fetchEnvironment(variables, this.#systemHome, dirname(node), away, this.#platform) };
  }

  /**
   * UFD10 as amended: each folder kept off, as given and by its real path; none of a folder that is the home, holds it, or leads to
   * it - outside a project at the home, the person's own folders under it stay, and UFD11's rule applies alone.
   */
  async #awayFrom(keptOff: readonly string[], home: string): Promise<readonly string[]> {
    const homes = home === this.#systemHome ? [home] : [this.#systemHome, home];
    const away: string[] = [];
    for (const folder of keptOff) {
      const real = await this.#realPath(folder);
      const forms = real === undefined || real === folder ? [folder] : [folder, real];
      if (forms.some((form) => homes.some((one) => within(one, form)))) continue;
      away.push(...forms);
    }
    return away;
  }

  /**
   * UFD4, UFD11: `~/.agentwhy/fetch`, each folder made 0700 where it is not there, then a folder and no link, the person's own,
   * writable by them alone, and holding no `.npmrc`, `package.json` or `node_modules`. `undefined` where one is not, or where it
   * could not be told.
   */
  async #folderReady(home: string): Promise<string | undefined> {
    const user = this.#user ?? systemUser();
    if (user === undefined) return undefined;
    let folder = home;
    for (const part of FOLDERS) {
      folder = join(folder, part);
      let entry = await lstat(folder).catch((error: unknown) => (isCode(error, 'ENOENT') ? undefined : null));
      if (entry === null) return undefined;
      if (entry === undefined) {
        await mkdir(folder, { mode: 0o700 }).catch(() => undefined);
        entry = await lstat(folder).catch(() => null);
        if (entry === null) return undefined;
      }
      if (!entry.isDirectory() || entry.uid !== user || (entry.mode & 0o022) !== 0) return undefined;
      for (const name of NOT_IN_THEM) {
        if (!(await absent(join(folder, name)))) return undefined;
      }
    }
    return folder;
  }
}

/**
 * UFD11: whether the home or a folder above it holds `node_modules/@agentwhy` or `node_modules/.bin/node` (a file or a link), or
 * could not be told not to.
 */
async function pickedAbove(home: string): Promise<boolean> {
  let folder = home;
  for (;;) {
    for (const picked of PICKED) {
      if (!(await absent(join(folder, picked)))) return true;
    }
    const parent = dirname(folder);
    if (parent === folder) return false;
    folder = parent;
  }
}

/** Nothing there, a link included: any other answer - or none - is not absent. */
async function absent(path: string): Promise<boolean> {
  return lstat(path).then(
    () => false,
    (error: unknown) => isCode(error, 'ENOENT') || isCode(error, 'ENOTDIR'),
  );
}

async function runnable(path: string): Promise<boolean> {
  try {
    if (!(await stat(path)).isFile()) return false;
    await access(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/** Whether `path` is `folder` or lies in it; a folder given with a closing separator, `/` included, is the same folder. */
function within(path: string, folder: string): boolean {
  const plain = folder.endsWith(sep) ? folder.replace(/[\\/]+$/, '') : folder;
  return path === plain || path.startsWith(`${plain}${sep}`);
}

function systemUser(): number | undefined {
  try {
    return userInfo().uid;
  } catch {
    return undefined;
  }
}

async function realOrNothing(path: string): Promise<string | undefined> {
  try {
    return await realpath(path);
  } catch {
    return undefined;
  }
}

function isCode(error: unknown, code: string): boolean {
  return error instanceof Error && (error as NodeJS.ErrnoException).code === code;
}
