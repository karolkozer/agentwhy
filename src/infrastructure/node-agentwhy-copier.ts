// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { chmod, copyFile, lstat, mkdir, mkdtemp, readdir, readFile, realpath, rename, rm } from 'node:fs/promises';
import { userInfo } from 'node:os';
import { join, sep } from 'node:path';
import type { AgentwhyCopier, CopyPlaced } from '../ports/agentwhy-copier.ts';
import { copyCommand, copyFolderName, copyOf, copyScript } from '../shared/agentwhy-copy.ts';
import { PACKAGE } from '../shared/package-name.ts';
import { parseJsonObject } from '../shared/json.ts';
import { plainVersion } from '../shared/plain-version.ts';

export interface NodeAgentwhyCopierOptions {
  /** The running package's folder, the one holding its `package.json`; `undefined` where none was found. */
  readonly packageRoot: string | undefined;
  /** The Node running this. */
  readonly execPath: string;
  readonly home: string;
  readonly platform: string;
  /** Who this process is: the folders from `~/.agentwhy` down are to be this user's own. By default the system's answer. */
  readonly user?: number | undefined;
  /** A path's real path, or `undefined` where it leads nowhere: asked of the Nodes a hook could run (WRD4) and nothing else. */
  readonly realPath?: (path: string) => Promise<string | undefined>;
  /**
   * The files a hook of the person's own may name a copy in - Claude Code's, Codex's and Copilot's, and `project`'s own
   * settings - read by `takeBack` before it takes one away. Absent: none.
   */
  readonly hookFiles?: (project: string | undefined) => readonly string[];
}

type Refusal = Extract<CopyPlaced, { kind: 'refused' }>['reason'];

/** One file or folder of a package, by its path inside it with `/` between parts. */
interface Entry {
  readonly relative: string;
  readonly path: string;
  readonly folder: boolean;
}

/** The stable links to a Node (WRD4): Homebrew's on Apple silicon, then the one Intel Macs and installers use. */
const STABLE_NODES = ['/opt/homebrew/bin/node', '/usr/local/bin/node'] as const;

/** The folders from the home down to the copies', each to be the person's own and none a link (WR1). */
const CHAIN = ['.agentwhy', 'versions', ...PACKAGE.split('/')] as const;

/** A folder's name `copyOf` would read back, used only to ask whether a home's command would read back. */
const PROBE_FOLDER = copyFolderName('0.0.0', '00000000');
const PROBE_NODE = '/usr/bin/node';
const PROBE_CONTENT = '00000000';

const SCRIPT = 'dist/cli.js';
/** The start of a draft's folder name, and how old one must be to be taken for abandoned (WR11). */
const DRAFT = '.placing-';
/** A copy this young is never taken away by Uninstall. */
const YOUNG = 60 * 60 * 1000;
const ABANDONED_AFTER = 24 * 60 * 60 * 1000;
const RELEASE_AND_CONTENT = /^(.+)-([0-9a-f]{8})$/;

/**
 * Copies of the running agentwhy, under `~/.agentwhy/versions/@agentwhy/cli/<version>-<content>/`
 * (`2026-11-25-what-a-hook-runs.md` WR1, WR3, WRD4, WRD8). A copy is written into a folder of its own beside the place
 * it is to take and renamed there, so a hook or a server running from a copy never meets a half-written one, and none
 * is ever written over: the same content is the same folder, left as it is, and one whose files no longer match its
 * name is refused and left for the person to see.
 */
export class NodeAgentwhyCopier implements AgentwhyCopier {
  readonly #packageRoot: string | undefined;
  readonly #execPath: string;
  readonly #home: string;
  readonly #platform: string;
  readonly #user: number | undefined;
  readonly #realPath: (path: string) => Promise<string | undefined>;
  readonly #hookFiles: (project: string | undefined) => readonly string[];

  constructor(options: NodeAgentwhyCopierOptions) {
    this.#packageRoot = options.packageRoot;
    this.#execPath = options.execPath;
    this.#home = options.home;
    this.#platform = options.platform;
    this.#user = options.user ?? systemUser();
    this.#realPath = options.realPath ?? realOrNothing;
    this.#hookFiles = options.hookFiles ?? (() => []);
  }

  async place(project?: string): Promise<CopyPlaced> {
    // WR7: Windows' shells are not measured, and a home whose command would not read back as written keeps today's
    // form - both answered before anything is read or written.
    if (this.#platform === 'win32' || !this.#readsBack(PROBE_NODE, PROBE_FOLDER)) return refused('unquotable');
    const node = await this.#node();
    if (!this.#readsBack(node, PROBE_FOLDER)) return refused('unquotable');

    const root = this.#packageRoot === undefined ? undefined : await realOrNothing(this.#packageRoot);
    if (root === undefined) return refused('not-a-release');
    // WRB1: a project can hold a package of that name of its own making; it is never what a hook runs.
    const projectRoot = project === undefined ? undefined : await realOrNothing(project);
    if (projectRoot !== undefined && within(root, projectRoot)) return refused('not-served');
    if (heldByProject(node, projectRoot)) return refused('not-served');

    const copies = join((await realOrNothing(this.#home)) ?? this.#home, ...CHAIN);
    if (parentOf(root) === copies) return this.#itself(node, root);
    if (!served(root)) return refused('not-served');

    const version = await versionOf(root);
    if (version === undefined || !(await isFile(join(root, SCRIPT)))) return refused('not-a-release');

    const home = await this.#homeReady(true);
    if (home !== 'ready') return refused(home);

    const entries = await entriesOf(root, true);
    if (entries === undefined) return refused('not-served');
    const content = await contentOf(entries);
    // A file of the package that cannot be read - unreadable, or taken away by npm while this read it - is no package
    // npm served whole.
    if (content === undefined) return refused('not-served');
    const folder = copyFolderName(version, content);
    if (!this.#readsBack(node, folder)) return refused('unquotable');
    const script = copyScript(this.#home, folder);
    const target = join(this.#home, ...CHAIN, folder);

    const existing = await lstat(target).then(
      () => true,
      (error: unknown) => (isCode(error, 'ENOENT') ? false : undefined),
    );
    if (existing === undefined) return refused('unwritable');
    // A copy under this name is never written over: its files are this content, or it is a mismatch (WRD8).
    if (existing) return this.#there(node, script, target, content);
    return this.#copy(node, script, entries, target, content);
  }

  async wouldPlace(project?: string): Promise<boolean> {
    try {
      if (this.#platform === 'win32' || !this.#readsBack(PROBE_NODE, PROBE_FOLDER)) return false;
      const node = await this.#node();
      if (!this.#readsBack(node, PROBE_FOLDER)) return false;
      const root = this.#packageRoot === undefined ? undefined : await realOrNothing(this.#packageRoot);
      if (root === undefined) return false;
      const projectRoot = project === undefined ? undefined : await realOrNothing(project);
      if (projectRoot !== undefined && within(root, projectRoot)) return false;
      if (heldByProject(node, projectRoot)) return false;
      const copies = join((await realOrNothing(this.#home)) ?? this.#home, ...CHAIN);
      if (parentOf(root) === copies) {
        const name = root.slice(root.lastIndexOf(sep) + 1);
        return releaseAndContent(name) !== undefined && this.#readsBack(node, name) && (await this.#homeReady(false)) === 'ready';
      }
      if (!served(root)) return false;
      const version = await versionOf(root);
      if (version === undefined || !(await isFile(join(root, SCRIPT)))) return false;
      // The content is 8 hex letters whatever it hashes to: the folder's name reads back as any content's would.
      if (!this.#readsBack(node, copyFolderName(version, PROBE_CONTENT))) return false;
      return (await this.#homeChecked()) === 'ready';
    } catch {
      return false;
    }
  }

  async remove(keep: ReadonlySet<string>): Promise<{ readonly removed: readonly string[]; readonly kept: readonly string[] }> {
    const removed: string[] = [];
    const kept: string[] = [];
    if ((await this.#homeReady(false)) !== 'ready') return { removed, kept };
    const copies = join(this.#home, ...CHAIN);
    let names: string[];
    try {
      names = (await readdir(copies)).sort();
    } catch {
      return { removed, kept };
    }
    for (const name of names) {
      // WR11, ruled: a draft a writer abandoned - older than a day, where a live writer's is minutes old - is taken away; a
      // younger one is another writer's, and a link of that name is never followed.
      if (name.startsWith(DRAFT)) {
        const draft = join(copies, name);
        const entry = await lstat(draft).catch(() => undefined);
        if (entry === undefined || !entry.isDirectory() || Date.now() - entry.mtimeMs <= ABANDONED_AFTER) continue;
        try {
          await rm(draft, { recursive: true });
          removed.push(draft);
        } catch {
          kept.push(draft);
        }
        continue;
      }
      // Only a copy's own folder: a link of that name is not followed.
      if (releaseAndContent(name) === undefined) continue;
      const folder = join(copies, name);
      if (!(await lstat(folder).then((entry) => entry.isDirectory(), () => false))) continue;
      // M3: a copy younger than an hour may be one a run is placing now, whose hook is not written yet.
      const entry = await lstat(folder).catch(() => undefined);
      if (keep.has(copyScript(this.#home, name)) || entry === undefined || Date.now() - entry.mtimeMs < YOUNG) {
        kept.push(folder);
        continue;
      }
      try {
        // `rm` takes a link inside away as a link, never what it leads to.
        await rm(folder, { recursive: true });
        removed.push(folder);
      } catch {
        kept.push(folder);
      }
    }
    return { removed, kept };
  }

  async takeBack(script: string, project?: string): Promise<void> {
    try {
      // Only a copy of this home's own, named as `copyScript` names one - the one reader of a copy's path.
      const copy = copyOf(copyCommand(PROBE_NODE, script), this.#home);
      if (copy === undefined || (await this.#homeReady(false)) !== 'ready') return;
      const name = copyFolderName(copy.version, copy.content);
      for (const file of this.#hookFiles(project)) {
        const text = await readFile(file, 'utf8').catch((error: unknown) => (isCode(error, 'ENOENT') || isCode(error, 'ENOTDIR') ? '' : undefined));
        // A file that cannot be read may name it: kept.
        if (text === undefined || text.replaceAll('\\/', '/').includes(`/${PACKAGE}/${name}/`)) return;
      }
      const folder = join(this.#home, ...CHAIN, name);
      if (!(await lstat(folder).then((entry) => entry.isDirectory(), () => false))) return;
      await rm(folder, { recursive: true });
    } catch {
      // Never thrown: a copy left behind is what Uninstall takes away (WR11).
    }
  }

  async node(project?: string): Promise<string | undefined> {
    // WR7, WR9: where `place` refuses before reading anything, no copy is ever placed, and so none has a Node.
    if (this.#platform === 'win32' || !this.#readsBack(PROBE_NODE, PROBE_FOLDER)) return undefined;
    const node = await this.#node();
    const projectRoot = project === undefined ? undefined : await realOrNothing(project);
    if (heldByProject(node, projectRoot)) return undefined;
    return this.#readsBack(node, PROBE_FOLDER) ? node : undefined;
  }

  /** The running package is a copy in this home's own folder: there where its files match its name. */
  async #itself(node: string, root: string): Promise<CopyPlaced> {
    const name = root.slice(root.lastIndexOf(sep) + 1);
    const parts = releaseAndContent(name);
    if (parts === undefined) return refused('not-served');
    const home = await this.#homeReady(false);
    if (home !== 'ready') return refused(home);
    if (!this.#readsBack(node, name)) return refused('unquotable');
    return this.#there(node, copyScript(this.#home, name), root, parts.content);
  }

  /** A copy under the name `content` takes: used where its files are still that content (WR3), refused where not (WRD8). */
  async #there(node: string, script: string, folder: string, content: string): Promise<CopyPlaced> {
    const entries = await entriesOf(folder, false, ownerOnly);
    if (entries === undefined || (await contentOf(entries)) !== content) return refused('mismatch');
    return { kind: 'there', node, script };
  }

  /** Written beside the target and renamed into it, so it appears whole or not at all (WR3). */
  async #copy(node: string, script: string, entries: readonly Entry[], target: string, content: string): Promise<CopyPlaced> {
    let draft: string;
    try {
      // Made 0700 by `mkdtemp`, in the copies' own folder, so the rename stays on one disk.
      draft = await mkdtemp(join(this.#home, ...CHAIN, DRAFT));
    } catch {
      return refused('unwritable');
    }
    try {
      for (const entry of entries) {
        const to = join(draft, entry.relative);
        if (entry.folder) {
          await mkdir(to, { mode: 0o700 });
          await chmod(to, 0o700);
        } else {
          await copyFile(entry.path, to, constants.COPYFILE_EXCL);
          await chmod(to, entry.relative === SCRIPT ? 0o755 : 0o644);
        }
      }
      // A package changed while it was copied - npm updating it, for one - would give a copy whose name lies.
      const copied = await entriesOf(draft, false, ownerOnly);
      if (copied === undefined || (await contentOf(copied)) !== content) {
        await rm(draft, { recursive: true, force: true });
        return refused('unwritable');
      }
    } catch {
      await rm(draft, { recursive: true, force: true }).catch(() => undefined);
      return refused('unwritable');
    }
    try {
      await rename(draft, target);
      return { kind: 'placed', node, script };
    } catch (error) {
      await rm(draft, { recursive: true, force: true }).catch(() => undefined);
      // Another writer placed it first: theirs is used where it is the same content.
      if (isCode(error, 'EEXIST') || isCode(error, 'ENOTEMPTY')) return this.#there(node, script, target, content);
      return refused('unwritable');
    }
  }

  /**
   * WR1: each folder from `~/.agentwhy` down a folder, not a link, the person's own and writable by them alone. With
   * `create`, one that is not there is made, 0700.
   */
  async #homeReady(create: boolean): Promise<'ready' | 'unsafe-home' | 'unwritable'> {
    let folder = this.#home;
    for (const part of CHAIN) {
      folder = join(folder, part);
      let entry = await lstat(folder).catch((error: unknown) => (isCode(error, 'ENOENT') ? undefined : null));
      if (entry === null) return 'unsafe-home';
      if (entry === undefined) {
        if (!create) return 'unsafe-home';
        try {
          await mkdir(folder, { mode: 0o700 });
        } catch (error) {
          if (!isCode(error, 'EEXIST')) return 'unwritable';
        }
        entry = await lstat(folder).catch(() => undefined);
        if (entry === undefined) return 'unwritable';
      }
      if (!entry.isDirectory()) return 'unsafe-home';
      if (this.#user === undefined || entry.uid !== this.#user || (entry.mode & 0o022) !== 0) return 'unsafe-home';
    }
    return 'ready';
  }

  /**
   * `#homeReady` as `place` would meet it, making nothing: a folder that is not there yet is one `place` would make, the person's
   * own and 0700, so the folders under it are too.
   */
  async #homeChecked(): Promise<'ready' | 'unsafe-home'> {
    let folder = this.#home;
    for (const part of CHAIN) {
      folder = join(folder, part);
      const entry = await lstat(folder).catch((error: unknown) => (isCode(error, 'ENOENT') ? undefined : null));
      if (entry === undefined) return 'ready';
      if (entry === null || !entry.isDirectory()) return 'unsafe-home';
      if (this.#user === undefined || entry.uid !== this.#user || (entry.mode & 0o022) !== 0) return 'unsafe-home';
    }
    return 'ready';
  }

  /** Whether the command naming this Node and the copy `folder` in this home reads back as written (WR7). */
  #readsBack(node: string, folder: string): boolean {
    return copyOf(copyCommand(node, copyScript(this.#home, folder)), this.#home) !== undefined;
  }

  /**
   * WRD4: Node by its whole path, a stable link where one leads to the Node running - Homebrew's, then `/usr/local/bin`'s -
   * else the Node running by its own real path. `PATH` is never asked: npx puts a project's `node_modules/.bin` first,
   * and a version manager's folder may be one shell's alone, so a `node` found there could be the project's own.
   */
  async #node(): Promise<string> {
    const running = await this.#realPath(this.#execPath);
    if (running === undefined) return this.#execPath;
    for (const candidate of STABLE_NODES) {
      if ((await this.#realPath(candidate)) === running) return candidate;
    }
    return running;
  }
}

/** Whether a file or folder of a copy is writable by its owner alone, as the folders above it (WR1). */
function ownerOnly(mode: number): boolean {
  return (mode & 0o022) === 0;
}

function refused(reason: Refusal): CopyPlaced {
  return { kind: 'refused', reason };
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

/**
 * WR1: a package npm or the plugin served, by where it lies - under a `node_modules` (a global install, a project's,
 * npx's), npx's cache, or the plugin's - and never by its version, which a checkout's is too.
 */
function served(root: string): boolean {
  const parts = root.split(sep);
  if (parts.includes('node_modules') || parts.includes('_npx')) return true;
  return `${root}${sep}`.includes(`${sep}${['.claude', 'plugins', 'cache'].join(sep)}${sep}`);
}

/** WRD4: a Node under a `node_modules`, or inside the project's folder, is the project's own and never a copy's. */
function heldByProject(node: string, projectRoot: string | undefined): boolean {
  return node.split(sep).includes('node_modules') || (projectRoot !== undefined && within(node, projectRoot));
}

function within(path: string, folder: string): boolean {
  return path === folder || path.startsWith(folder.endsWith(sep) ? folder : `${folder}${sep}`);
}

function parentOf(path: string): string {
  return path.slice(0, path.lastIndexOf(sep));
}

function releaseAndContent(name: string): { readonly version: string; readonly content: string } | undefined {
  const match = RELEASE_AND_CONTENT.exec(name);
  if (match === null || match[1] === undefined || match[2] === undefined || plainVersion(match[1]) === undefined) return undefined;
  return { version: match[1], content: match[2] };
}

/** The package's version where it is a plain release (WR1). */
async function versionOf(root: string): Promise<string | undefined> {
  try {
    const version = parseJsonObject(await readFile(join(root, 'package.json'), 'utf8'))?.version;
    return typeof version === 'string' && plainVersion(version) !== undefined ? version : undefined;
  } catch {
    return undefined;
  }
}

async function isFile(path: string): Promise<boolean> {
  return lstat(path).then((entry) => entry.isFile(), () => false);
}

/**
 * Every file and folder under `root`, each folder before what it holds; with `leaveOutDependencies`, the package's own
 * `node_modules` left out. `undefined` where one is neither a file nor a folder - a link, which a copy would follow out
 * of the package - or, with `owned`, where a mode fails it, or where it could not be read.
 */
async function entriesOf(root: string, leaveOutDependencies: boolean, owned?: (mode: number) => boolean): Promise<readonly Entry[] | undefined> {
  const entries: Entry[] = [];
  try {
    const top = await lstat(root);
    if (!top.isDirectory() || (owned !== undefined && !owned(top.mode))) return undefined;
    const walk = async (folder: string, prefix: string): Promise<boolean> => {
      for (const name of (await readdir(folder)).sort()) {
        if (leaveOutDependencies && prefix === '' && name === 'node_modules') continue;
        const path = join(folder, name);
        const relative = prefix === '' ? name : `${prefix}/${name}`;
        const entry = await lstat(path);
        if (owned !== undefined && !owned(entry.mode)) return false;
        if (entry.isDirectory()) {
          entries.push({ relative, path, folder: true });
          if (!(await walk(path, relative))) return false;
        } else if (entry.isFile()) {
          entries.push({ relative, path, folder: false });
        } else {
          return false;
        }
      }
      return true;
    };
    return (await walk(root, '')) ? entries : undefined;
  } catch {
    return undefined;
  }
}

/**
 * WR1's `<content>`: the first 8 hex letters of SHA-256 over each file, in sorted order of its path inside the package -
 * the path, its length in bytes and its bytes, each part closed by a zero byte so no two packages run together alike.
 * `undefined` where a file cannot be read: never thrown, so `place()` always answers with a refusal.
 */
async function contentOf(entries: readonly Entry[]): Promise<string | undefined> {
  const hash = createHash('sha256');
  const files = entries.filter((entry) => !entry.folder).sort((a, b) => (a.relative < b.relative ? -1 : a.relative > b.relative ? 1 : 0));
  for (const file of files) {
    let bytes: Buffer;
    try {
      bytes = await readFile(file.path);
    } catch {
      // Unreadable, or gone since it was listed: no content can be named, which each caller refuses in its own words.
      return undefined;
    }
    hash.update(file.relative, 'utf8');
    hash.update('\0');
    hash.update(String(bytes.length));
    hash.update('\0');
    hash.update(bytes);
  }
  return hash.digest('hex').slice(0, 8);
}

function isCode(error: unknown, code: string): boolean {
  return error instanceof Error && (error as NodeJS.ErrnoException).code === code;
}
