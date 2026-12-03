// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { constants } from 'node:fs';
import { access, readFile, realpath, stat } from 'node:fs/promises';
import { delimiter, dirname, join, sep } from 'node:path';
import type { AgentwhyCopier, CopyPlaced } from '../ports/agentwhy-copier.ts';
import type { ForWriting } from '../ports/agentwhy-invocation.ts';
import type { AgentwhyInvocation } from '../ports/agentwhy-invocation.ts';
import { copyCommand } from '../shared/agentwhy-copy.ts';
import { parseJsonObject } from '../shared/json.ts';
import { PACKAGE } from '../shared/package-name.ts';
import { plainVersion } from '../shared/plain-version.ts';

/** The installed way, and the name of the bin a hook's shell looks up on `PATH`. */
const INSTALLED = 'agentwhy';

export interface NodeAgentwhyInvocationOptions {
  /** The script this process runs, as it was started: `argv[1]`, a symlink's path where a bin ran (JB1). */
  readonly script: string | undefined;
  /** The process's `PATH`, as the shell read it. */
  readonly path: string | undefined;
  readonly platform: string;
  /**
   * The project this run works in - the working directory unless it is the home folder or a disk's root, which the caller
   * leaves out (`notAProject`). A Node inside it is the project's and never this run's Node (WRD4); `forWriting` and
   * `wouldCopy` ask about it where no project is given, so every writer and `copyNode()` agree.
   */
  readonly workingDirectory?: string | undefined;
  /**
   * The copier for the package this process runs from (its folder, or `undefined` where none was found), asked by
   * `forWriting` alone (`2026-11-25-what-a-hook-runs.md` WR4). Absent, no copy is placed and writing is `published()`.
   */
  readonly copier?: (packageRoot: string | undefined) => AgentwhyCopier;
}

/**
 * `agentwhy` where the first `agentwhy` on `PATH` belongs to the package this process runs from, and the published way
 * everywhere else (`a-hook-runs-what-you-ran.md` J2, J3): `npx @agentwhy/cli@<version>`, pinned to this package's own
 * version where it is a release, so no hook runs a version nobody chose (`nothing-updates-by-itself.md` U1).
 *
 * `PATH` is read without the entries `npx` adds for the length of its run - its cache, a `node_modules/.bin` for every
 * directory up to `/`, npm's `node-gyp-bin` - each of which has a `node_modules` segment (JB2). Read with them, the
 * answer inside `npx` is always "installed", and a hook written from it fails as soon as `npx` has exited.
 */
export class NodeAgentwhyInvocation implements AgentwhyInvocation {
  readonly #options: NodeAgentwhyInvocationOptions;

  constructor(options: NodeAgentwhyInvocationOptions) {
    this.#options = options;
  }

  find(): Promise<string> {
    return this.published();
  }

  async published(): Promise<string> {
    return (await this.#look()).invoke;
  }

  async forWriting(given?: string): Promise<ForWriting> {
    const project = given ?? this.#options.workingDirectory;
    const { invoke, running } = await this.#look();
    const { copier } = this.#options;
    // J2's `agentwhy` stands (WR4): only the npx form becomes the copy.
    if (invoke === INSTALLED || copier === undefined) return { invoke, undo: NOTHING, kept: NOTHING };
    const placing = copier(running);
    let placed: CopyPlaced;
    try {
      placed = await placing.place(project);
    } catch {
      // `place` says a refusal rather than throwing; anything it did not foresee keeps today's form all the same.
      placed = { kind: 'refused', reason: 'unwritable' };
    }
    if (placed.kind === 'refused') return { invoke, said: fellBack(placed.reason), undo: NOTHING, kept: NOTHING };
    // WR3 as amended: only a copy this call made is taken back, once - one that was there may be another run's.
    let undone = placed.kind !== 'placed';
    const { script } = placed;
    const undo = async (): Promise<void> => {
      if (undone) return;
      undone = true;
      await placing.takeBack(script, project).catch(() => undefined);
    };
    // The final review's I2: another run may have taken this copy back between `place` and the write - its own undo, or
    // Uninstall. Placed again, the same content is the same folder (WR3): there already, or made again under its name.
    const kept = async (): Promise<void> => {
      undone = true;
      await placing.place(project).catch(() => undefined);
    };
    return { invoke: copyCommand(placed.node, placed.script), undo, kept };
  }

  async wouldCopy(given?: string): Promise<boolean> {
    const project = given ?? this.#options.workingDirectory;
    const { copier } = this.#options;
    if (copier === undefined) return false;
    try {
      const { invoke, running } = await this.#look();
      // J2's `agentwhy` stands (WR4): only the npx form becomes the copy.
      return invoke !== INSTALLED && (await copier(running).wouldPlace(project));
    } catch {
      return false;
    }
  }

  async copyNode(): Promise<string | undefined> {
    const { copier } = this.#options;
    if (copier === undefined) return undefined;
    try {
      return await copier((await this.#look()).running).node(this.#options.workingDirectory);
    } catch {
      return undefined;
    }
  }

  /** J2's answer, with the package this process runs from. */
  async #look(): Promise<{ readonly invoke: string; readonly running: string | undefined }> {
    const { script, path, platform } = this.#options;
    const running = script === undefined ? undefined : await packageOf(script);
    const npx = published(running === undefined ? undefined : await versionIn(running));
    if (running === undefined || path === undefined) return { invoke: npx, running };

    for (const directory of path.split(delimiter)) {
      if (directory === '' || directory.split(sep).includes('node_modules')) continue;
      if (platform === 'win32') {
        const shim = await shimmed(directory);
        if (shim !== undefined) return { invoke: shim === running ? INSTALLED : npx, running };
        continue;
      }
      const bin = await executable(join(directory, INSTALLED));
      // The first one found is the one a hook's shell runs, whichever package it is.
      if (bin !== undefined) return { invoke: (await packageOf(bin)) === running ? INSTALLED : npx, running };
    }
    return { invoke: npx, running };
  }

  async version(): Promise<string | undefined> {
    const { script } = this.#options;
    const running = script === undefined ? undefined : await packageOf(script);
    return running === undefined ? undefined : versionIn(running);
  }
}

/** No copy was placed by this call: nothing to take back or to keep. */
const NOTHING = async (): Promise<void> => {};

/** Why a writer fell back to the `npx` form, in plain words, for the line it prints (WR3, WR7). */
const REFUSED: Readonly<Record<Extract<CopyPlaced, { kind: 'refused' }>['reason'], string>> = {
  'not-a-release': 'this agentwhy is not a release it can copy',
  'not-served': 'this agentwhy, or the Node running it, belongs to this project or was not installed by npm or the plugin',
  'unsafe-home': 'a folder under ~/.agentwhy is a link, not yours, or others can write to it',
  mismatch: 'the copy of this version there no longer matches it, and is left as it is',
  unwritable: 'the copy could not be written',
  unquotable: 'its path cannot be written into a hook safely on this computer',
};

/** The line a writer prints where no copy is used. */
function fellBack(reason: Extract<CopyPlaced, { kind: 'refused' }>['reason']): string {
  return `agentwhy could not keep its own copy in your home folder (${REFUSED[reason]}), so this hook runs it through npx as before.`;
}

/**
 * The published way, written without `--yes`: a hook's first run installs without asking (JB5). Pinned to a release;
 * a version that is not one (`0.0.0-dev`) is on no registry, and is left out rather than written (U1).
 */
function published(version: string | undefined): string {
  return version !== undefined && plainVersion(version) !== undefined ? `npx ${PACKAGE}@${version}` : `npx ${PACKAGE}`;
}

/** What a package's `package.json` names as its version, or `undefined` where it cannot be read. */
async function versionIn(packageRoot: string): Promise<string | undefined> {
  try {
    const version = parseJsonObject(await readFile(join(packageRoot, 'package.json'), 'utf8'))?.version;
    return typeof version === 'string' ? version : undefined;
  } catch {
    return undefined;
  }
}

/** The file a path leads to, where it exists and may be run; `undefined` for a broken link or anything else. */
async function executable(path: string): Promise<string | undefined> {
  try {
    const file = await realpath(path);
    // A directory passes X_OK, and a shell looking a command up skips it. Found by a review: a checkout named
    // agentwhy earlier on PATH hid the bin after it.
    if (!(await stat(file)).isFile()) return undefined;
    await access(file, constants.X_OK);
    return file;
  } catch {
    return undefined;
  }
}

/**
 * J3 as amended 2026-10-14 (JB6): on Windows npm's global bin is no link but three shims in one folder - `agentwhy`, which
 * the Git Bash Claude Code runs its hooks in finds, `agentwhy.cmd` and `agentwhy.ps1` - each starting
 * `<that folder>/node_modules/@agentwhy/cli/dist/cli.js`, a folder `npm link` makes a junction to a checkout. The package
 * such a shim starts; `null` where the `agentwhy` here is anything else, which a hook's shell would run all the same;
 * `undefined` where there is none to read.
 */
async function shimmed(directory: string): Promise<string | null | undefined> {
  let text: string;
  try {
    text = await readFile(join(directory, INSTALLED), 'utf8');
  } catch {
    return undefined;
  }
  if (!text.includes(`node_modules/${PACKAGE}/`)) return null;
  return (await packageOf(join(directory, 'node_modules', ...PACKAGE.split('/'), 'package.json'))) ?? null;
}

/** The nearest directory above a file's real path that holds a `package.json`: the package it belongs to. */
async function packageOf(file: string): Promise<string | undefined> {
  let directory: string;
  try {
    directory = dirname(await realpath(file));
  } catch {
    return undefined;
  }
  for (;;) {
    try {
      await access(join(directory, 'package.json'));
      return directory;
    } catch {
      const parent = dirname(directory);
      if (parent === directory) return undefined;
      directory = parent;
    }
  }
}
