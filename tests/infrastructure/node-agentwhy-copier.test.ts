// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { test, type TestContext } from 'node:test';
import { strict as assert } from 'node:assert';
import { execFile } from 'node:child_process';
import { chmod, lstat, mkdir, mkdtemp, readdir, readFile, realpath, rm, stat, symlink, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { promisify } from 'node:util';
import { NodeAgentwhyCopier } from '../../src/infrastructure/node-agentwhy-copier.ts';
import { copyCommand, copyOf } from '../../src/shared/agentwhy-copy.ts';

// `2026-11-25-what-a-hook-runs.md` WR1, WR3, WRD4, WRD8: the copy placed on a real disk, in temporary folders standing
// for a home and for the packages npm and a checkout leave.

const run = promisify(execFile);

interface Place {
  readonly root: string;
  readonly home: string;
  readonly versions: string;
}

async function place(t: TestContext): Promise<Place> {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'agentwhy-copier-')));
  t.after(async () => {
    // A test that took a folder's write away gives it back, or the folder cannot be removed.
    await chmod(join(root, 'home'), 0o700).catch(() => undefined);
    await rm(root, { recursive: true, force: true });
  });
  const home = join(root, 'home');
  await mkdir(home, { mode: 0o700 });
  return { root, home, versions: join(home, '.agentwhy', 'versions', '@agentwhy', 'cli') };
}

const CLI = "process.stdout.write('agentwhy ran ' + process.argv.slice(2).join(' '));\n";

/** A package as npm leaves one: `package.json`, `dist/`, and its own `node_modules`. */
async function packageAt(folder: string, options: { version?: string; cli?: string; extra?: string } = {}): Promise<string> {
  await mkdir(join(folder, 'dist', 'core'), { recursive: true });
  await mkdir(join(folder, 'node_modules', 'some-dependency'), { recursive: true });
  await writeFile(join(folder, 'package.json'), JSON.stringify({ name: '@agentwhy/cli', version: options.version ?? '0.11.0' }));
  await writeFile(join(folder, 'dist', 'cli.js'), options.cli ?? CLI);
  await writeFile(join(folder, 'dist', 'core', 'reader.js'), options.extra ?? 'export const reader = 1;\n');
  await writeFile(join(folder, 'README.md'), '# agentwhy\n');
  await writeFile(join(folder, 'node_modules', 'some-dependency', 'index.js'), 'module.exports = 1;\n');
  return folder;
}

const npmPackage = (where: Place, name = 'npm'): Promise<string> =>
  packageAt(join(where.root, name, 'lib', 'node_modules', '@agentwhy', 'cli'));

/** Node as this test runs it, and no Homebrew or PATH to find a link to it by. */
function copier(where: Place, packageRoot: string | undefined, options: Partial<ConstructorParameters<typeof NodeAgentwhyCopier>[0]> = {}): NodeAgentwhyCopier {
  return new NodeAgentwhyCopier({
    packageRoot,
    execPath: process.execPath,
    home: where.home,
    platform: 'darwin',
    realPath: async (path) => (path === process.execPath ? process.execPath : undefined),
    ...options,
  });
}

/** Every file and folder under `folder`, with its mode and contents: what "changes nothing" is compared by. */
async function tree(folder: string, options: { contents?: boolean } = {}): Promise<readonly string[]> {
  const out: string[] = [];
  async function walk(at: string): Promise<void> {
    let names: string[];
    try {
      names = (await readdir(at)).sort();
    } catch {
      return;
    }
    for (const name of names) {
      const path = join(at, name);
      const entry = await lstat(path);
      const line = `${relative(folder, path)} ${(entry.mode & 0o7777).toString(8)}`;
      if (entry.isDirectory()) {
        out.push(`${line}/`);
        await walk(path);
      } else if (entry.isFile()) {
        out.push(options.contents === false ? line : `${line} ${await readFile(path, 'utf8')}`);
      } else {
        out.push(`${line} link`);
      }
    }
  }
  await walk(folder);
  return out;
}

const mode = async (path: string): Promise<number> => (await stat(path)).mode & 0o777;

test('WR1: a package npm served is placed without its node_modules, folders 0700, and its script runs from the command', async (t) => {
  const where = await place(t);
  const served = await npmPackage(where);

  const placed = await copier(where, served).place();

  assert.equal(placed.kind, 'placed');
  if (placed.kind !== 'placed') return;
  assert.equal(placed.node, process.execPath);
  const copy = copyOf(copyCommand(placed.node, placed.script), where.home);
  assert.ok(copy !== undefined, 'the command reads back as a copy in this home');
  assert.equal(copy.version, '0.11.0');
  const folder = join(where.versions, `0.11.0-${copy.content}`);
  assert.equal(placed.script, join(folder, 'dist', 'cli.js'));
  assert.deepEqual((await readdir(folder)).sort(), ['README.md', 'dist', 'package.json']);
  assert.deepEqual(await readdir(where.versions), [`0.11.0-${copy.content}`], 'nothing left beside it');
  for (const each of [join(where.home, '.agentwhy'), join(where.home, '.agentwhy', 'versions'), where.versions, folder, join(folder, 'dist')]) {
    assert.equal(await mode(each), 0o700, each);
  }
  assert.equal(await mode(placed.script), 0o755);

  const { stdout } = await run('/bin/sh', ['-c', `${copyCommand(placed.node, placed.script)} refuse`]);
  assert.equal(stdout, 'agentwhy ran refuse');
});

test('WR3: placed twice, or from another package of the same content, it is there - the same script, nothing written', async (t) => {
  const where = await place(t);
  const first = await copier(where, await npmPackage(where)).place();
  const before = await tree(where.home);

  const again = await copier(where, await npmPackage(where)).place();
  const elsewhere = await copier(where, await packageAt(join(where.root, '.npm', '_npx', 'abc123', 'node_modules', '@agentwhy', 'cli'))).place();

  assert.equal(first.kind, 'placed');
  assert.deepEqual(again, { ...first, kind: 'there' });
  assert.deepEqual(elsewhere, { ...first, kind: 'there' });
  assert.deepEqual(await tree(where.home), before);
});

test('WR3: two contents of one release are two folders, neither over the other', async (t) => {
  const where = await place(t);
  const one = await copier(where, await npmPackage(where, 'one')).place();
  const two = await copier(where, await packageAt(join(where.root, 'two', 'node_modules', '@agentwhy', 'cli'), { extra: 'export const reader = 2;\n' })).place();

  assert.equal(one.kind, 'placed');
  assert.equal(two.kind, 'placed');
  if (one.kind !== 'placed' || two.kind !== 'placed') return;
  assert.notEqual(one.script, two.script);
  assert.equal((await readdir(where.versions)).length, 2);
});

test('WR3: two writers at once - one places it, the other finds it there, and no half copy is left', async (t) => {
  const where = await place(t);
  const served = await npmPackage(where);

  const answers = await Promise.all([copier(where, served).place(), copier(where, served).place(), copier(where, served).place()]);

  assert.deepEqual(answers.filter((answer) => answer.kind === 'placed').length, 1);
  assert.deepEqual(answers.filter((answer) => answer.kind === 'there').length, 2);
  assert.equal((await readdir(where.versions)).length, 1);
});

test('WRD8: a changed file in a placed copy is a mismatch, and nothing is written over it', async (t) => {
  const where = await place(t);
  const served = await npmPackage(where);
  const placed = await copier(where, served).place();
  assert.equal(placed.kind, 'placed');
  if (placed.kind !== 'placed') return;
  await writeFile(placed.script, "process.stdout.write('not agentwhy');\n");
  const before = await tree(where.home);

  assert.deepEqual(await copier(where, served).place(), { kind: 'refused', reason: 'mismatch' });
  assert.deepEqual(await tree(where.home), before);
});

test('WRD8: a link, or a folder others can write, inside a placed copy is a mismatch', async (t) => {
  const where = await place(t);
  const served = await npmPackage(where);
  const placed = await copier(where, served).place();
  if (placed.kind !== 'placed') return assert.fail('placed');
  const folder = join(placed.script, '..', '..');

  await chmod(join(folder, 'dist'), 0o777);
  assert.deepEqual(await copier(where, served).place(), { kind: 'refused', reason: 'mismatch' });

  await chmod(join(folder, 'dist'), 0o700);
  assert.equal((await copier(where, served).place()).kind, 'there');

  await symlink(join(where.root, 'npm'), join(folder, 'elsewhere'));
  assert.deepEqual(await copier(where, served).place(), { kind: 'refused', reason: 'mismatch' });
});

test('WR1: ~/.agentwhy a link, or writable by others, is an unsafe home and nothing is copied', async (t) => {
  const where = await place(t);
  const served = await npmPackage(where);
  const target = join(where.root, 'somewhere-else');
  await mkdir(target, { mode: 0o700 });
  await symlink(target, join(where.home, '.agentwhy'));

  assert.deepEqual(await copier(where, served).place(), { kind: 'refused', reason: 'unsafe-home' });
  assert.deepEqual(await readdir(target), []);

  await rm(join(where.home, '.agentwhy'));
  await mkdir(join(where.home, '.agentwhy'), { mode: 0o700 });
  await chmod(join(where.home, '.agentwhy'), 0o770);
  assert.deepEqual(await copier(where, served).place(), { kind: 'refused', reason: 'unsafe-home' });
  assert.deepEqual(await readdir(join(where.home, '.agentwhy')), []);
});

test('WR1: a folder further down, writable by others, is an unsafe home too', async (t) => {
  const where = await place(t);
  await mkdir(where.versions, { recursive: true, mode: 0o700 });
  await chmod(where.versions, 0o722);

  assert.deepEqual(await copier(where, await npmPackage(where)).place(), { kind: 'refused', reason: 'unsafe-home' });
  assert.deepEqual(await readdir(where.versions), []);
});

test('WR1: a folder of another owner is an unsafe home', async (t) => {
  const where = await place(t);
  const served = await npmPackage(where);
  const someoneElse = (process.getuid?.() ?? 0) + 1;

  assert.deepEqual(await copier(where, served, { user: someoneElse }).place(), { kind: 'refused', reason: 'unsafe-home' });
});

test('WR1: the package inside the project being set up is not served (WRB1\'s fake installing itself)', async (t) => {
  const where = await place(t);
  const project = join(where.root, 'shop');
  const own = await packageAt(join(project, 'node_modules', '@agentwhy', 'cli'));

  assert.deepEqual(await copier(where, own).place(project), { kind: 'refused', reason: 'not-served' });
  // Compared as real paths: the project named through a link is the same project.
  await symlink(project, join(where.root, 'shop-link'));
  assert.deepEqual(await copier(where, own).place(join(where.root, 'shop-link')), { kind: 'refused', reason: 'not-served' });
  assert.equal(await lstat(join(where.home, '.agentwhy')).catch(() => undefined), undefined, 'nothing written');
});

test('WR1: a checkout is not served, its plain version notwithstanding', async (t) => {
  const where = await place(t);
  const checkout = await packageAt(join(where.root, 'code', 'agentwhy'));

  assert.deepEqual(await copier(where, checkout).place(), { kind: 'refused', reason: 'not-served' });
  assert.equal(await lstat(join(where.home, '.agentwhy')).catch(() => undefined), undefined);
});

test('WR1: the plugin\'s folder is served', async (t) => {
  const where = await place(t);
  const plugin = await packageAt(join(where.home, '.claude', 'plugins', 'cache', 'agentwhy', 'agentwhy', '0.11.0'));

  assert.equal((await copier(where, plugin).place()).kind, 'placed');
});

test('WR1: the copy itself as the running package is there', async (t) => {
  const where = await place(t);
  const placed = await copier(where, await npmPackage(where)).place();
  if (placed.kind !== 'placed') return assert.fail('placed');
  const before = await tree(where.home);

  assert.deepEqual(await copier(where, join(placed.script, '..', '..')).place(), { ...placed, kind: 'there' });
  assert.deepEqual(await tree(where.home), before);
});

test('WR1: no package, no dist/cli.js, or a version that is no release is not a release', async (t) => {
  const where = await place(t);
  assert.deepEqual(await copier(where, undefined).place(), { kind: 'refused', reason: 'not-a-release' });

  const dev = await packageAt(join(where.root, 'dev', 'node_modules', '@agentwhy', 'cli'), { version: '0.0.0-dev' });
  assert.deepEqual(await copier(where, dev).place(), { kind: 'refused', reason: 'not-a-release' });

  const noScript = await packageAt(join(where.root, 'bare', 'node_modules', '@agentwhy', 'cli'));
  await rm(join(noScript, 'dist', 'cli.js'));
  assert.deepEqual(await copier(where, noScript).place(), { kind: 'refused', reason: 'not-a-release' });
  assert.equal(await lstat(join(where.home, '.agentwhy')).catch(() => undefined), undefined);
});

test('WR1: a home the copy cannot be written in is unwritable', { skip: process.getuid?.() === 0 ? 'root writes anywhere' : false }, async (t) => {
  const where = await place(t);
  const served = await npmPackage(where);
  await chmod(where.home, 0o500);

  assert.deepEqual(await copier(where, served).place(), { kind: 'refused', reason: 'unwritable' });
});

test('WR7: on Windows, or in a home its command could not be read back from, nothing is touched', async (t) => {
  const where = await place(t);
  const served = await npmPackage(where);

  assert.deepEqual(await copier(where, served, { platform: 'win32' }).place(), { kind: 'refused', reason: 'unquotable' });
  assert.equal(await lstat(join(where.home, '.agentwhy')).catch(() => undefined), undefined);

  const odd = join(where.root, 'ho‮me');
  await mkdir(odd, { mode: 0o700 });
  assert.deepEqual(await copier(where, served, { home: odd }).place(), { kind: 'refused', reason: 'unquotable' });
  assert.deepEqual(await readdir(odd), []);
  // `2026-11-25-what-a-hook-runs.md` WR9: no copy is ever placed there, so none has a Node - and no page offers to move a hook to one.
  assert.equal(await copier(where, served, { platform: 'win32' }).node(), undefined);
  assert.equal(await copier(where, served, { home: odd }).node(), undefined);
});

// WRD4: Node by a whole path, the stable one where there is one.
const CELLAR = '/opt/homebrew/Cellar/node/25.1.0/bin/node';

async function nodeFor(t: TestContext, options: { execPath: string; path?: string; links: Record<string, string> }): Promise<string | undefined> {
  const where = await place(t);
  // `path` is handed beside the options as an environment would hold it: the copier is to take no Node from it.
  const extra: Partial<ConstructorParameters<typeof NodeAgentwhyCopier>[0]> & { readonly path?: string | undefined } = {
    execPath: options.execPath,
    path: options.path,
    realPath: async (path) => options.links[path],
  };
  const placed = await copier(where, await npmPackage(where), extra).place();
  return placed.kind === 'refused' ? undefined : placed.node;
}

test('WRD4: Homebrew\'s link is chosen where it leads to the Node running', async (t) => {
  assert.equal(await nodeFor(t, { execPath: CELLAR, links: { [CELLAR]: CELLAR, '/opt/homebrew/bin/node': CELLAR, '/usr/local/bin/node': CELLAR } }), '/opt/homebrew/bin/node');
});

test('WRD4: /usr/local/bin/node where Homebrew\'s leads elsewhere', async (t) => {
  assert.equal(
    await nodeFor(t, { execPath: CELLAR, links: { [CELLAR]: CELLAR, '/opt/homebrew/bin/node': '/opt/homebrew/Cellar/node/24.0.0/bin/node', '/usr/local/bin/node': CELLAR } }),
    '/usr/local/bin/node',
  );
});

test('WRD4: no folder on PATH is ever chosen - a project\'s node_modules/.bin, npx puts first, nor a version manager\'s folder of one shell', async (t) => {
  const nvm = '/Users/someone/.nvm/versions/node/v24.1.0/bin/node';
  const planted = '/Users/someone/projects/fictional-app/node_modules/.bin/node';
  const fnm = '/Users/someone/.local/state/fnm_multishells/12345_1700000000000/bin/node';
  assert.equal(
    await nodeFor(t, {
      execPath: nvm,
      path: ['/Users/someone/projects/fictional-app/node_modules/.bin', '/Users/someone/.local/state/fnm_multishells/12345_1700000000000/bin', '/Users/someone/.nvm/versions/node/v24.1.0/bin'].join(':'),
      links: { [nvm]: nvm, [planted]: nvm, [fnm]: nvm },
    }),
    nvm,
  );
});

test('WRD4: with no stable link to it, the Node running by its own real path', async (t) => {
  const link = '/Users/someone/.nvm/current/bin/node';
  const nvm = '/Users/someone/.nvm/versions/node/v24.1.0/bin/node';
  assert.equal(await nodeFor(t, { execPath: link, links: { [link]: nvm, [nvm]: nvm } }), nvm);
});

test('remove: every copy not kept goes, a kept one stays, and nothing else is touched or followed', async (t) => {
  const where = await place(t);
  const one = await copier(where, await npmPackage(where, 'one')).place();
  const two = await copier(where, await packageAt(join(where.root, 'two', 'node_modules', '@agentwhy', 'cli'), { extra: 'export const reader = 2;\n' })).place();
  if (one.kind !== 'placed' || two.kind !== 'placed') return assert.fail('placed');
  const outside = join(where.root, 'outside');
  await mkdir(outside);
  await writeFile(join(outside, 'keep.txt'), 'mine');
  await symlink(outside, join(where.versions, '0.9.0-0000aaaa'));
  await mkdir(join(where.versions, '.placing-abc'));

  await aged(join(one.script, '..', '..'), join(two.script, '..', '..'));
  const answer = await copier(where, undefined).remove(new Set([one.script]));

  assert.deepEqual(answer, { removed: [join(two.script, '..', '..')], kept: [join(one.script, '..', '..')] });
  assert.deepEqual((await readdir(where.versions)).sort(), ['.placing-abc', '0.9.0-0000aaaa', join(one.script, '..', '..').split('/').pop()].sort());
  assert.equal(await readFile(join(outside, 'keep.txt'), 'utf8'), 'mine');
});

test('remove: a draft older than a day goes, a younger one and a link named like one stay, and what a link leads to is never touched', async (t) => {
  const where = await place(t);
  await mkdir(where.versions, { recursive: true, mode: 0o700 });
  const old = join(where.versions, '.placing-old');
  const young = join(where.versions, '.placing-young');
  await mkdir(join(old, 'dist'), { recursive: true });
  await writeFile(join(old, 'dist', 'cli.js'), 'x');
  await mkdir(young);
  const outside = join(where.root, 'outside');
  await mkdir(outside);
  await writeFile(join(outside, 'keep.txt'), 'mine');
  await symlink(outside, join(where.versions, '.placing-link'));
  const days = (n: number): Date => new Date(Date.now() - n * 24 * 3600 * 1000);
  await utimes(old, days(2), days(2));
  await utimes(young, new Date(Date.now() - 60_000), new Date(Date.now() - 60_000));
  await utimes(where.versions, days(0), days(0));

  const answer = await copier(where, undefined).remove(new Set());

  assert.deepEqual(answer, { removed: [old], kept: [] });
  assert.deepEqual((await readdir(where.versions)).sort(), ['.placing-link', '.placing-young']);
  assert.equal(await readFile(join(outside, 'keep.txt'), 'utf8'), 'mine');
});

test('remove: a copy younger than an hour is kept, though no hook names it', async (t) => {
  const where = await place(t);
  const one = await copier(where, await npmPackage(where)).place();
  if (one.kind !== 'placed') return assert.fail('placed');
  const folder = join(one.script, '..', '..');

  assert.deepEqual(await copier(where, undefined).remove(new Set()), { removed: [], kept: [folder] });
  await aged(folder);
  assert.deepEqual(await copier(where, undefined).remove(new Set()), { removed: [folder], kept: [] });
});

test('takeBack: a hook file that wrote its slashes escaped still names its copy', async (t) => {
  const where = await place(t);
  const hooks = join(where.root, 'hooks.json');
  const placed = await copier(where, await npmPackage(where)).place();
  if (placed.kind !== 'placed') return assert.fail('placed');
  await writeFile(hooks, `{"command": "${placed.script.replaceAll('/', '\\/')}"}`);

  await copier(where, undefined, { hookFiles: () => [hooks] }).takeBack(placed.script);

  assert.ok(await stat(join(placed.script, '..', '..')).then(() => true, () => false));
});

test('remove: through a link at ~/.agentwhy nothing is removed', async (t) => {
  const where = await place(t);
  const target = join(where.root, 'somewhere-else');
  await mkdir(join(target, 'versions', '@agentwhy', 'cli', '0.11.0-0000aaaa'), { recursive: true });
  await symlink(target, join(where.home, '.agentwhy'));

  assert.deepEqual(await copier(where, undefined).remove(new Set()), { removed: [], kept: [] });
  assert.deepEqual(await readdir(join(target, 'versions', '@agentwhy', 'cli')), ['0.11.0-0000aaaa']);
});

/** A copy an hour old or more: what Uninstall may take away. */
async function aged(...folders: string[]): Promise<void> {
  const old = new Date(Date.now() - 2 * 3600 * 1000);
  for (const folder of folders) await utimes(folder, old, old);
}

const asRoot = { skip: process.getuid?.() === 0 ? 'root reads anything' : false };

test('WR1: a served package with a file that cannot be read is refused, never thrown, and nothing is placed', asRoot, async (t) => {
  const where = await place(t);
  const served = await npmPackage(where);
  await chmod(join(served, 'dist', 'core', 'reader.js'), 0o000);

  assert.deepEqual(await copier(where, served).place(), { kind: 'refused', reason: 'not-served' });
  assert.deepEqual(await readdir(where.versions), []);
});

test('WRD8: a copy with a file that cannot be read is a mismatch, never thrown - run from it or placed over it', asRoot, async (t) => {
  const where = await place(t);
  const served = await npmPackage(where);
  const placed = await copier(where, served).place();
  if (placed.kind !== 'placed') return assert.fail('placed');
  const folder = join(placed.script, '..', '..');
  await chmod(join(folder, 'dist', 'core', 'reader.js'), 0o000);
  const before = await tree(join(where.home, '.agentwhy'), { contents: false });

  assert.deepEqual(await copier(where, folder).place(), { kind: 'refused', reason: 'mismatch' });
  assert.deepEqual(await copier(where, served).place(), { kind: 'refused', reason: 'mismatch' });
  assert.deepEqual(await tree(join(where.home, '.agentwhy'), { contents: false }), before);
});

// Fix round 1 of Task 4, WR3 as amended: a copy placed for a trial before the yes is taken back by a run that writes nothing -
// only where no hook of the person's names it - and nothing else is touched.
test('takeBack: a copy no hook names goes; one a hook names stays; nothing outside the copies is touched', async (t) => {
  const where = await place(t);
  const hooks = join(where.root, 'hooks.json');
  const placed = await copier(where, await npmPackage(where)).place();
  if (placed.kind !== 'placed') return assert.fail('placed');
  const folder = join(placed.script, '..', '..');

  await writeFile(hooks, JSON.stringify({ command: `${copyCommand(placed.node, placed.script)} refuse` }));
  await copier(where, undefined, { hookFiles: () => [hooks, join(where.root, 'not-there.json')] }).takeBack(placed.script);
  assert.ok(await stat(folder).then(() => true, () => false), 'a hook names it: it stays');

  await writeFile(hooks, '{}');
  await copier(where, undefined, { hookFiles: (project) => (project === '/Users/someone/shop' ? [hooks] : assert.fail(String(project))) }).takeBack(placed.script, '/Users/someone/shop');
  assert.equal(await stat(folder).then(() => true, () => false), false, 'named by none: taken back');

  // A script that is no copy of this home's, or one outside it, is never removed.
  const outside = join(where.root, 'elsewhere', '.agentwhy', 'versions', '@agentwhy', 'cli', '0.11.0-0000aaaa', 'dist');
  await mkdir(outside, { recursive: true });
  await copier(where, undefined).takeBack(join(outside, 'cli.js'));
  await copier(where, undefined).takeBack(join(where.versions, '..', '..', 'evil', 'dist', 'cli.js'));
  assert.ok(await stat(outside).then(() => true, () => false));
});

test('takeBack: a hook file that cannot be read keeps the copy', { skip: process.getuid?.() === 0 ? 'root reads anything' : false }, async (t) => {
  const where = await place(t);
  const placed = await copier(where, await npmPackage(where)).place();
  if (placed.kind !== 'placed') return assert.fail('placed');
  const hooks = join(where.root, 'hooks.json');
  await writeFile(hooks, '{}');
  await chmod(hooks, 0o000);
  await copier(where, undefined, { hookFiles: () => [hooks] }).takeBack(placed.script);
  await chmod(hooks, 0o600);
  assert.ok(await stat(placed.script).then(() => true, () => false));
});

test('node(): the Node a copy\'s command names for this run, as place() names it', async (t) => {
  const where = await place(t);
  const one = copier(where, await npmPackage(where));
  const placed = await one.place();
  if (placed.kind !== 'placed') return assert.fail('placed');
  assert.equal(await one.node(), placed.node);
});

// `2026-11-25-what-a-hook-runs.md` WR9, the coordinator's ruling: a page offers to move a hook to the copy only where `place` would
// place one - asked by `wouldPlace`, which makes `place`'s checks before it writes, and writes nothing.
test('wouldPlace: yes for a served release in a safe home, no wherever place refuses before writing, and nothing written', async (t) => {
  const where = await place(t);
  const served = await npmPackage(where);
  const before = await tree(where.home);
  assert.equal(await copier(where, served).wouldPlace(), true, 'no ~/.agentwhy yet: place would make it');
  assert.deepEqual(await tree(where.home), before, 'nothing written');

  const checkout = await packageAt(join(where.root, 'code', 'agentwhy'));
  assert.equal(await copier(where, checkout).wouldPlace(), false, 'a checkout is not served');
  const project = join(where.root, 'shop');
  const own = await packageAt(join(project, 'node_modules', '@agentwhy', 'cli'));
  assert.equal(await copier(where, own).wouldPlace(project), false, 'the project\'s own package');
  assert.equal(await copier(where, undefined).wouldPlace(), false, 'no package');
  const dev = await packageAt(join(where.root, 'dev', 'node_modules', '@agentwhy', 'cli'), { version: '0.0.0-dev' });
  assert.equal(await copier(where, dev).wouldPlace(), false, 'no release');
  assert.equal(await copier(where, served, { platform: 'win32' }).wouldPlace(), false, 'Windows');
  assert.equal(await copier(where, served, { user: (process.getuid?.() ?? 0) + 1 }).wouldPlace(), true, 'nothing of ~/.agentwhy to own yet');

  const placed = await copier(where, served).place();
  assert.equal(placed.kind, 'placed');
  assert.equal(await copier(where, served).wouldPlace(), true, 'the copy there is used');
  assert.equal(await copier(where, served, { user: (process.getuid?.() ?? 0) + 1 }).wouldPlace(), false, 'a home not the person\'s own');
  await chmod(join(where.home, '.agentwhy'), 0o770);
  assert.equal(await copier(where, served).wouldPlace(), false, 'a home others can write');
});

// `2026-11-25-what-a-hook-runs.md` WRD4: a Node the project holds - under a `node_modules`, or inside its folder - is
// never the Node a copy runs on, by its real path.
test('a running Node the project holds is never a copy\'s Node', async (t) => {
  const where = await place(t);
  const served = await npmPackage(where);
  const project = join(where.root, 'shop');
  const fake = async (path: string): Promise<NodeAgentwhyCopier> => {
    await mkdir(join(path, '..'), { recursive: true });
    await writeFile(path, '#!/bin/sh\n', { mode: 0o755 });
    return copier(where, served, { execPath: path, realPath: async (p) => (p === path ? await realpath(p) : undefined) });
  };
  const refusedBy = async (one: NodeAgentwhyCopier, what: string): Promise<void> => {
    assert.deepEqual(await one.place(project), { kind: 'refused', reason: 'not-served' }, `${what}: place`);
    assert.equal(await one.wouldPlace(project), false, `${what}: wouldPlace`);
    assert.equal(await one.node(project), undefined, `${what}: node`);
  };
  await refusedBy(await fake(join(project, 'node_modules', '.bin', 'node')), 'under node_modules');
  await refusedBy(await fake(join(project, 'tools', 'node')), 'inside the project');
  const real = join(where.root, 'elsewhere', 'node');
  await mkdir(join(where.root, 'elsewhere'), { recursive: true });
  await writeFile(real, '#!/bin/sh\n', { mode: 0o755 });
  const link = join(project, 'bin', 'linked');
  await mkdir(join(link, '..'), { recursive: true });
  await symlink(real, link);
  const linked = copier(where, served, { execPath: link, realPath: async (p) => realpath(p).catch(() => undefined) });
  assert.equal(await linked.node(project), real, 'a link from inside to a Node outside is the Node outside');
  const inward = join(where.root, 'outside-link');
  await symlink(join(project, 'tools', 'node'), inward);
  const into = copier(where, served, { execPath: inward, realPath: async (p) => realpath(p).catch(() => undefined) });
  await refusedBy(into, 'a link into the project');

  for (const outside of [join(where.root, 'opt', 'node', 'bin', 'node'), join(where.root, '.nvm', 'versions', 'node', 'v23.6.0', 'bin', 'node')]) {
    const one = await fake(outside);
    assert.notEqual((await one.place(project)).kind, 'refused', outside);
    assert.equal(await one.node(project), outside);
  }
});

test('a Node under a node_modules outside the project is refused, with or without a project', async (t) => {
  const where = await place(t);
  const served = await npmPackage(where);
  const path = join(where.root, 'parent', 'node_modules', '.bin', 'node');
  await mkdir(join(path, '..'), { recursive: true });
  await writeFile(path, '#!/bin/sh\n', { mode: 0o755 });
  const one = copier(where, served, { execPath: path, realPath: async (p) => (p === path ? await realpath(p) : undefined) });
  const project = join(where.root, 'parent', 'shop');
  await mkdir(project, { recursive: true });
  for (const given of [project, undefined]) {
    assert.deepEqual(await one.place(given), { kind: 'refused', reason: 'not-served' });
    assert.equal(await one.wouldPlace(given), false);
    assert.equal(await one.node(given), undefined);
  }
});

test('with no project, an nvm-style Node under the home is the copy\'s Node', async (t) => {
  const where = await place(t);
  const path = join(where.home, '.nvm', 'versions', 'node', 'v23.6.0', 'bin', 'node');
  await mkdir(join(path, '..'), { recursive: true });
  await writeFile(path, '#!/bin/sh\n', { mode: 0o755 });
  const one = copier(where, await npmPackage(where), { execPath: path, realPath: async (p) => (p === path ? await realpath(p) : undefined) });
  assert.equal(await one.node(undefined), path);
  assert.equal((await one.place(undefined)).kind, 'placed');
});
