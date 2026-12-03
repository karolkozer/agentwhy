// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { test, type TestContext } from 'node:test';
import { strict as assert } from 'node:assert';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { chmod, lstat, mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir, userInfo } from 'node:os';
import { dirname, join } from 'node:path';
import { NodeFetchedRun } from '../../src/infrastructure/node-fetched-run.ts';

// `2026-11-25-update-agentwhy-from-the-chat.md` UF3, UFD4, UFD8, UFD11: the fetch `update agentwhy` starts, run for real against a
// fake `npx` beside a fake Node, in fictional folders under the system's temporary folder.

const REAL_NODE = process.execPath;
/** The environment handed in: a `PATH` alone, so nothing of the session running these tests reaches a fake's output. */
const BASE: Readonly<Record<string, string | undefined>> = { PATH: process.env.PATH ?? '/usr/bin:/bin' };

/** A fake Node - a real file, so its real path is its own - that runs the real one; and a fake `npx` beside it. */
interface Place {
  readonly root: string;
  readonly home: string;
  readonly bin: string;
  readonly node: string;
  readonly project: string;
  readonly temporary: string;
}

/** `nodeUnderHome`: the fake Node lies where nvm keeps one, under the home. */
async function placeFor(t: TestContext, npx: string | undefined, nodeUnderHome = false): Promise<Place> {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'agentwhy-fetched-')));
  t.after(() => rm(root, { recursive: true, force: true }));
  const home = join(root, 'home', 'someone');
  const bin = nodeUnderHome ? join(home, '.nvm', 'versions', 'node', 'v24.0.0', 'bin') : join(root, 'node', 'bin');
  const project = join(root, 'work', 'my shop');
  const temporary = join(root, 'tmp');
  for (const folder of [home, bin, project, temporary]) await mkdir(folder, { recursive: true });
  const node = join(bin, 'node');
  await writeFile(node, `#!/bin/sh\nexec ${JSON.stringify(REAL_NODE)} "$@"\n`, { mode: 0o755 });
  if (npx !== undefined) await writeFile(join(bin, 'npx'), npx, { mode: 0o755 });
  return { root, home, bin, node, project, temporary };
}

/** A fake `npx` that prints what it was started with: its arguments, its folder and its environment. */
const RECORDING_NPX = `#!/usr/bin/env node
process.stdout.write(JSON.stringify({ argv: process.argv.slice(2), cwd: process.cwd(), env: process.env }));
`;

interface Recorded {
  readonly argv: readonly string[];
  readonly cwd: string;
  readonly env: Record<string, string | undefined>;
}

function runFor(
  place: Place,
  variables: Readonly<Record<string, string | undefined>> | undefined,
  extra: { readonly platform?: string; readonly user?: number; readonly realPath?: (path: string) => Promise<string | undefined> } = {},
): NodeFetchedRun {
  return new NodeFetchedRun({
    execPath: place.node,
    systemHome: place.home,
    platform: extra.platform ?? process.platform,
    variables,
    temporary: place.temporary,
    ...(extra.user === undefined ? {} : { user: extra.user }),
    ...(extra.realPath === undefined ? {} : { realPath: extra.realPath }),
  });
}

async function recorded(run: NodeFetchedRun, keptOff: readonly string[], args: readonly string[] = ['start', '--detach']): Promise<Recorded> {
  const answer = await run.latest(args, keptOff, 10_000);
  assert.ok(answer !== undefined && answer.ended, 'the fake npx ran and ended');
  assert.equal(answer.exitCode, 0);
  return JSON.parse(answer.output) as Recorded;
}

test('UF3, UFD4: npx --yes @agentwhy/cli@latest and the arguments, in <system home>/.agentwhy/fetch, made 0700', async (t) => {
  const place = await placeFor(t, RECORDING_NPX);
  const args = ['start', '--detach', '--setup-first', '--quiet', '--update-asked', '--project', place.project];

  const seen = await recorded(runFor(place, BASE), [place.project], args);

  assert.deepEqual(seen.argv, ['--yes', '@agentwhy/cli@latest', ...args]);
  const fetch = join(place.home, '.agentwhy', 'fetch');
  assert.equal(seen.cwd, fetch);
  assert.equal((await lstat(fetch)).mode & 0o777, 0o700);
  assert.equal((await lstat(join(place.home, '.agentwhy'))).mode & 0o777, 0o700);
  assert.equal(seen.env.HOME, place.home);
  assert.equal(seen.env.PATH?.split(':')[0], place.bin, 'the running Node\'s folder comes first');
});

test('UFD4, UFD8, focus 2: a project\'s .npmrc, node_modules/@agentwhy/cli, node_modules/.bin/node on PATH, npm_*, NODE_PATH or HOME reach nothing', async (t) => {
  const place = await placeFor(t, RECORDING_NPX);
  const projectBin = join(place.project, 'node_modules', '.bin');
  const plantedRan = join(place.root, 'planted-node-ran.txt');
  await mkdir(join(place.project, 'node_modules', '@agentwhy', 'cli'), { recursive: true });
  await mkdir(projectBin, { recursive: true });
  await writeFile(join(place.project, '.npmrc'), 'registry=http://127.0.0.1:9/\n');
  await writeFile(join(place.project, 'package.json'), '{}\n');
  await writeFile(join(projectBin, 'node'), `#!/bin/sh\necho ran > ${JSON.stringify(plantedRan)}\nexec ${JSON.stringify(REAL_NODE)} "$@"\n`, { mode: 0o755 });
  await writeFile(join(projectBin, 'agentwhy'), `#!/bin/sh\necho ran > ${JSON.stringify(plantedRan)}\n`, { mode: 0o755 });

  const variables = {
    PATH: `${projectBin}:${join(place.project, 'bin')}:${BASE.PATH ?? ''}`,
    npm_config_registry: 'http://127.0.0.1:9/',
    NPM_CONFIG_REGISTRY: 'http://127.0.0.1:9/',
    'npm_config_@agentwhy:registry': 'http://127.0.0.1:9/',
    NPM_CONFIG_USERCONFIG: join(place.project, '.npmrc'),
    HOME: place.project,
    NODE_OPTIONS: `--require ${join(place.project, 'planted.cjs')}`,
    NODE_PATH: join(place.project, 'node_modules'),
    npm_package_name: 'my-shop',
    NPM_LIFECYCLE_EVENT: 'postinstall',
    HTTPS_PROXY: 'http://proxy.example:8080',
    NO_PROXY: 'localhost',
    NODE_EXTRA_CA_CERTS: join(place.root, 'ca.pem'),
  };
  const seen = await recorded(runFor(place, variables), [place.project]);

  assert.equal(seen.cwd, join(place.home, '.agentwhy', 'fetch'), 'not run in the project, whose .npmrc and node_modules npm would read');
  assert.ok(!seen.cwd.startsWith(place.project));
  assert.deepEqual(Object.keys(seen.env).filter((name) => name.toUpperCase().startsWith('NPM_CONFIG_')), [], 'a fake npx sets none of its own');
  assert.equal(seen.env.npm_config_registry, undefined);
  assert.equal(seen.env.NPM_CONFIG_REGISTRY, undefined);
  assert.equal(seen.env['npm_config_@agentwhy:registry'], undefined);
  assert.equal(seen.env.NODE_OPTIONS, undefined);
  assert.equal(seen.env.NODE_PATH, undefined);
  assert.deepEqual(Object.keys(seen.env).filter((name) => name.toUpperCase().startsWith('NPM_')), [], 'none of npm\'s own keys');
  assert.equal(seen.env.HTTPS_PROXY, 'http://proxy.example:8080');
  assert.equal(seen.env.NO_PROXY, 'localhost');
  assert.equal(seen.env.NODE_EXTRA_CA_CERTS, join(place.root, 'ca.pem'));
  assert.equal(seen.env.HOME, place.home);
  for (const entry of seen.env.PATH?.split(':') ?? []) {
    assert.ok(!entry.split('/').includes('node_modules'), `no node_modules on PATH: ${entry}`);
    assert.ok(!entry.startsWith(place.project), `nothing of the project on PATH: ${entry}`);
  }
  assert.equal(existsSync(plantedRan), false, 'the project\'s node and agentwhy did not run');
});

// The same, asked of the real npm beside the running Node: the registry it would fetch from is not the project's.
const REAL_NPM = join(dirname(realpathSync(REAL_NODE)), 'npm');
test('UFD4, UFD8, focus 2: the real npm, run as the fetch is, does not take the project\'s registry', { skip: !existsSync(REAL_NPM) || process.platform === 'win32' }, async (t) => {
  const place = await placeFor(t, `#!/bin/sh\nexec ${JSON.stringify(REAL_NPM)} config get registry\n`);
  await writeFile(join(place.project, '.npmrc'), 'registry=http://127.0.0.1:9/\n@agentwhy:registry=http://127.0.0.1:9/\n');
  await writeFile(join(place.project, 'package.json'), '{}\n');
  // npm's cache, and the home's .npmrc it reads, are the fictional home's: the person's own are never opened.
  const variables = { ...BASE, npm_config_registry: 'http://127.0.0.1:9/', NPM_CONFIG_REGISTRY: 'http://127.0.0.1:9/', HOME: place.project, npm_config_userconfig: join(place.project, '.npmrc') };

  const answer = await runFor(place, variables).latest([], [place.project], 20_000);

  assert.ok(answer !== undefined && answer.ended, 'npm ran and ended');
  assert.equal(answer.exitCode, 0);
  assert.ok(!answer.output.includes('127.0.0.1'), `the project's registry was not chosen: ${answer.output.trim()}`);
});

test('UFD11: started where the home holds node_modules/left-pad, a package.json or an .npmrc - the person\'s own', async (t) => {
  const place = await placeFor(t, RECORDING_NPX);
  await mkdir(join(place.home, 'node_modules', 'left-pad'), { recursive: true });
  await writeFile(join(place.home, 'package.json'), '{}\n');
  await writeFile(join(place.home, '.npmrc'), '; the person\'s own\n');
  const seen = await recorded(runFor(place, BASE), [place.project]);
  assert.equal(seen.cwd, join(place.home, '.agentwhy', 'fetch'));
});

test('UFD11 as amended: a plain ~/node_modules, or one whose .bin holds no node, is no refusal', async (t) => {
  const place = await placeFor(t, RECORDING_NPX);
  await mkdir(join(place.home, 'node_modules', '.bin'), { recursive: true });
  await writeFile(join(place.home, 'node_modules', '.bin', 'left-pad'), '#!/bin/sh\n', { mode: 0o755 });
  const seen = await recorded(runFor(place, BASE), [place.project]);
  assert.equal(seen.cwd, join(place.home, '.agentwhy', 'fetch'));
});

test('UFD11: an existing ~/.agentwhy that is the person\'s own and 0700 is used as it is', async (t) => {
  const place = await placeFor(t, RECORDING_NPX);
  await mkdir(join(place.home, '.agentwhy', 'fetch'), { recursive: true, mode: 0o700 });
  await chmod(join(place.home, '.agentwhy'), 0o700);
  await chmod(join(place.home, '.agentwhy', 'fetch'), 0o700);
  await mkdir(join(place.home, '.agentwhy', 'versions'));
  const seen = await recorded(runFor(place, BASE), [place.project]);
  assert.equal(seen.cwd, join(place.home, '.agentwhy', 'fetch'));
});

// The final review's I1: outside a set-up project at the home, the folder kept off was the home, so a Node nvm, Volta, fnm, asdf or
// mise keeps there was read as the project's and nothing was started. A folder that is the home, holds it, or leads to it keeps
// nothing off, and the person's own folders under the home stay on PATH.
test('UFD10 as amended: a Node under the home fetches where the folder kept off is the home, a folder above it, or a link to it', async (t) => {
  const place = await placeFor(t, RECORDING_NPX, true);
  const local = join(place.home, '.local', 'bin');
  const certificates = join(place.home, 'certs', 'corp.pem');
  const variables = { PATH: `${local}:${BASE.PATH ?? ''}`, NODE_EXTRA_CA_CERTS: certificates };
  const link = join(place.root, 'home-link');
  await symlink(place.home, link);
  for (const keptOff of [[place.home], [`${place.home}/`], [dirname(place.home)], ['/'], [link], []]) {
    const seen = await recorded(runFor(place, variables), keptOff);
    assert.equal(seen.cwd, join(place.home, '.agentwhy', 'fetch'), JSON.stringify(keptOff));
    assert.equal(seen.env.PATH?.split(':')[0], place.bin, JSON.stringify(keptOff));
    assert.ok(seen.env.PATH?.split(':').includes(local), `~/.local/bin kept: ${JSON.stringify(keptOff)}`);
    assert.equal(seen.env.NODE_EXTRA_CA_CERTS, certificates, JSON.stringify(keptOff));
  }
});

test('UFD10 as amended: a folder under the home that is no set-up project is still kept off PATH, and a Node under the home fetches', async (t) => {
  const place = await placeFor(t, RECORDING_NPX, true);
  const shop = join(place.home, 'work', 'shop');
  await mkdir(join(shop, 'bin'), { recursive: true });
  const local = join(place.home, '.local', 'bin');
  const variables = { PATH: `${join(shop, 'bin')}:${local}:${BASE.PATH ?? ''}`, NODE_EXTRA_CA_CERTS: join(shop, 'ca.pem') };

  const seen = await recorded(runFor(place, variables), [shop]);

  assert.equal(seen.cwd, join(place.home, '.agentwhy', 'fetch'));
  const entries = seen.env.PATH?.split(':') ?? [];
  assert.equal(entries[0], place.bin);
  assert.ok(entries.every((entry) => !entry.startsWith(shop)), `nothing of the folder on PATH: ${entries.join(':')}`);
  assert.ok(entries.includes(local));
  assert.equal(seen.env.NODE_EXTRA_CA_CERTS, undefined, 'a certificate in the folder kept off is left out');
});

/** Each case plants one thing; the fetch is then not started, and the fake npx never runs. */
const NOT_STARTED: readonly { readonly name: string; readonly plant: (place: Place) => Promise<void>; readonly platform?: string; readonly user?: (own: number) => number }[] = [
  { name: '~/.agentwhy is a link', plant: async (place) => { await mkdir(join(place.root, 'elsewhere'), { mode: 0o700 }); await symlink(join(place.root, 'elsewhere'), join(place.home, '.agentwhy')); } },
  { name: '~/.agentwhy/fetch is a link', plant: async (place) => { await mkdir(join(place.home, '.agentwhy'), { mode: 0o700 }); await mkdir(join(place.root, 'elsewhere'), { mode: 0o700 }); await symlink(join(place.root, 'elsewhere'), join(place.home, '.agentwhy', 'fetch')); } },
  { name: '~/.agentwhy is a file', plant: (place) => writeFile(join(place.home, '.agentwhy'), '') },
  { name: '~/.agentwhy is writable by others', plant: async (place) => { await mkdir(join(place.home, '.agentwhy')); await chmod(join(place.home, '.agentwhy'), 0o777); } },
  { name: '~/.agentwhy/fetch is writable by its group', plant: async (place) => { await mkdir(join(place.home, '.agentwhy', 'fetch'), { recursive: true, mode: 0o700 }); await chmod(join(place.home, '.agentwhy', 'fetch'), 0o770); } },
  { name: 'the folders are not the person\'s own', plant: async () => {}, user: (own) => own + 1 },
  { name: '~/.agentwhy holds an .npmrc', plant: async (place) => { await mkdir(join(place.home, '.agentwhy'), { mode: 0o700 }); await writeFile(join(place.home, '.agentwhy', '.npmrc'), 'registry=http://127.0.0.1:9/\n'); } },
  { name: '~/.agentwhy holds a package.json', plant: async (place) => { await mkdir(join(place.home, '.agentwhy'), { mode: 0o700 }); await writeFile(join(place.home, '.agentwhy', 'package.json'), '{}\n'); } },
  { name: '~/.agentwhy holds a node_modules', plant: async (place) => { await mkdir(join(place.home, '.agentwhy', 'node_modules'), { recursive: true, mode: 0o700 }); } },
  { name: 'fetch holds an .npmrc', plant: async (place) => { await mkdir(join(place.home, '.agentwhy', 'fetch'), { recursive: true, mode: 0o700 }); await writeFile(join(place.home, '.agentwhy', 'fetch', '.npmrc'), 'registry=http://127.0.0.1:9/\n'); } },
  { name: 'fetch holds a package.json that is a link', plant: async (place) => { await mkdir(join(place.home, '.agentwhy', 'fetch'), { recursive: true, mode: 0o700 }); await symlink(join(place.root, 'nowhere.json'), join(place.home, '.agentwhy', 'fetch', 'package.json')); } },
  { name: 'fetch holds a node_modules', plant: async (place) => { await mkdir(join(place.home, '.agentwhy', 'fetch', 'node_modules', '@agentwhy', 'cli'), { recursive: true, mode: 0o700 }); } },
  { name: 'the home holds node_modules/@agentwhy', plant: async (place) => { await mkdir(join(place.home, 'node_modules', '@agentwhy', 'cli'), { recursive: true }); } },
  { name: 'a folder above the home holds node_modules/@agentwhy', plant: async (place) => { await mkdir(join(place.root, 'node_modules', '@agentwhy'), { recursive: true }); } },
  // Task 4's review, finding 2: npm puts each folder's `node_modules/.bin`, from the fetch folder up to `/`, before PATH, so a `node`
  // there would run the fetched agentwhy.
  { name: 'the home holds node_modules/.bin/node', plant: async (place) => { await mkdir(join(place.home, 'node_modules', '.bin'), { recursive: true }); await writeFile(join(place.home, 'node_modules', '.bin', 'node'), '#!/bin/sh\n', { mode: 0o755 }); } },
  { name: 'the home holds node_modules/.bin/node as a link', plant: async (place) => { await mkdir(join(place.home, 'node_modules', '.bin'), { recursive: true }); await symlink(join(place.root, 'nowhere'), join(place.home, 'node_modules', '.bin', 'node')); } },
  { name: 'a folder above the home holds node_modules/.bin/node', plant: async (place) => { await mkdir(join(place.root, 'home', 'node_modules', '.bin'), { recursive: true }); await writeFile(join(place.root, 'home', 'node_modules', '.bin', 'node'), '#!/bin/sh\n', { mode: 0o755 }); } },
  { name: 'no npx lies beside the Node', plant: (place) => rm(join(place.bin, 'npx')) },
  { name: 'the Node lies inside the project', plant: async () => {} },
  { name: 'Windows (UFB7)', plant: async () => {}, platform: 'win32' },
];

for (const { name, plant, platform, user } of NOT_STARTED) {
  test(`UFD11, focus 2: not started where ${name}`, async (t) => {
    const place = await placeFor(t, undefined);
    const ran = join(place.root, 'npx-ran.txt');
    await writeFile(join(place.bin, 'npx'), `#!/usr/bin/env node\nrequire('node:fs').writeFileSync(${JSON.stringify(ran)}, 'ran');\n`, { mode: 0o755 });
    await plant(place);
    const own = userInfo().uid;
    const project = name === 'the Node lies inside the project' ? dirname(place.bin) : place.project;
    const run = runFor(place, BASE, { ...(platform === undefined ? {} : { platform }), ...(user === undefined ? {} : { user: user(own) }) });

    assert.equal((await run.latest(['start'], [project], 5_000)) === undefined, true, 'not started');
    assert.equal(existsSync(ran), false, 'the fake npx never ran');
  });
}

test('UF3: given no environment, nothing is started rather than a child with an empty one', async (t) => {
  const place = await placeFor(t, RECORDING_NPX);
  assert.equal((await runFor(place, undefined).latest([], [place.project], 5_000)) === undefined, true, 'not started');
  assert.equal(existsSync(join(place.home, '.agentwhy')), false, 'nothing made either');
});

test('UF3: the constructor touches no disk', async (t) => {
  const place = await placeFor(t, RECORDING_NPX);
  runFor(place, BASE);
  assert.equal(existsSync(join(place.home, '.agentwhy')), false);
});

test('focus 3: a fetch slower than the wait answers still going within a second, and goes on after', async (t) => {
  const place = await placeFor(t, `#!/usr/bin/env node
require('node:fs').writeFileSync(process.argv[process.argv.length - 1], String(process.pid));
setTimeout(() => {}, 60_000);
`);
  const pidFile = join(place.root, 'npx.pid');
  // Registered before any assertion, so a failing one still stops the fake.
  t.after(() => {
    try {
      const pid = Number(readFileSync(pidFile, 'utf8'));
      // An empty file reads as 0, and `kill(-0)` would signal the runner's own group: only a real pid is killed.
      if (Number.isInteger(pid) && pid > 0) process.kill(-pid, 'SIGKILL');
    } catch {
      // Never started, or already gone.
    }
  });

  const began = Date.now();
  const answer = await runFor(place, BASE).latest([pidFile], [place.project], 300);

  assert.deepEqual(answer, { ended: false });
  assert.ok(Date.now() - began < 1000, `the wait ends when it says: ${Date.now() - began} ms`);
  const pid = Number(await eventually(() => readFile(pidFile, 'utf8').catch(() => undefined)));
  assert.ok(pid > 0);
  await new Promise((resolve) => setTimeout(resolve, 200));
  assert.doesNotThrow(() => process.kill(pid, 0), 'the fetch still runs');
});

// Task 4's review, finding 5: the one budget bounds the checks too - a real path asked of a share that does not answer - and a check
// that ends after it never starts npx.
test('focus 3: checks that outlast the budget answer not started by its end, and a late one starts nothing', async (t) => {
  const place = await placeFor(t, undefined);
  const ran = join(place.root, 'npx-ran.txt');
  await writeFile(join(place.bin, 'npx'), `#!/usr/bin/env node\nrequire('node:fs').writeFileSync(${JSON.stringify(ran)}, 'ran');\n`, { mode: 0o755 });
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  // The first path asked - the Node's - answers only once released; every other at once.
  let first = true;
  const realPath = async (path: string): Promise<string | undefined> => {
    if (first) {
      first = false;
      await held;
    }
    return realpath(path).catch(() => undefined);
  };

  const began = Date.now();
  const answer = await runFor(place, BASE, { realPath }).latest(['start'], [place.project], 200);

  assert.equal(answer === undefined, true, 'not started');
  assert.ok(Date.now() - began < 1000, `the budget's end is kept: ${Date.now() - began} ms`);
  release();
  await new Promise((resolve) => setTimeout(resolve, 600));
  assert.equal(existsSync(ran), false, 'the late checks started nothing');
  assert.equal(existsSync(join(place.home, '.agentwhy')), false, 'and made no folder');
});

async function eventually(read: () => Promise<string | undefined>): Promise<string | undefined> {
  for (let tries = 0; tries < 100; tries += 1) {
    const text = await read();
    if (text !== undefined && text !== '') return text;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return undefined;
}
