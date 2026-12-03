// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { execFile } from 'node:child_process';
import { mkdir, readdir, readFile, realpath, symlink, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runCli, runNode } from '../helpers/cli.ts';
import { writeSession } from '../helpers/synthetic-session.ts';
import { plainVersion } from '../../src/shared/plain-version.ts';

/**
 * This checkout's own version, which the command run from it reports: `0.0.0-dev` between releases, a release's number
 * from the commit that sets it until the next one. What `init` writes and says follows it (U1, U7), so these tests
 * expect whichever it is rather than one of them.
 */
const VERSION = (JSON.parse(await readFile(fileURLToPath(new URL('../../package.json', import.meta.url)), 'utf8')) as { version: string }).version;
const RELEASE = plainVersion(VERSION) !== undefined;

/**
 * A `PATH` that finds this checkout as `agentwhy`, the way a global link does, or finds no agentwhy at all: what the
 * hooks `init` writes run depends on it (`a-hook-runs-what-you-ran` J2), so every test that reads a command sets it.
 */
async function pathWith(project: string, installed: boolean): Promise<string> {
  const bin = join(project, 'bin');
  await mkdir(bin);
  if (installed) await symlink(fileURLToPath(new URL('../../src/cli.ts', import.meta.url)), join(bin, 'agentwhy'));
  return bin;
}

// worth-running-every-day R4, R7, R8, run the way a person runs it from a project directory.
test('init --yes installs the hooks, and the hook it installed then refuses a protected read', async (t) => {
  const project = await writeSession(t, { '.claude/settings.json': JSON.stringify({ permissions: { deny: ['Read(./config/vault/**)'] } }) });

  const installed = await runCli(['init', '--refuse', '--yes'], { cwd: project, env: { PATH: await pathWith(project, true) } });
  assert.equal(installed.code, 0, installed.stderr);

  const settings = JSON.parse(await readFile(join(project, '.claude', 'settings.local.json'), 'utf8')) as {
    hooks: { PreToolUse: { hooks: { command: string }[] }[] };
  };
  const command = settings.hooks.PreToolUse[0]?.hooks[0]?.command ?? '';
  assert.equal(command, 'agentwhy refuse --settings "$CLAUDE_PROJECT_DIR/.claude/settings.json"');

  // The command as Claude Code would expand it.
  const args = ['refuse', '--settings', join(project, '.claude', 'settings.json')];
  const input = JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'cat config/vault/prod.key' } });
  assert.equal((await runCli(args, { input })).code, 2);
});

// J2: run by something that is not the agentwhy on PATH - npx, as a person following the README runs it.
test('init run where no agentwhy is on PATH writes hooks that run it through npx', async (t) => {
  const project = await writeSession(t, {});

  const result = await runCli(['init', '--yes'], { cwd: project, env: { PATH: await pathWith(project, false) } });

  assert.equal(result.code, 0, result.stderr);
  const settings = JSON.parse(await readFile(join(project, '.claude', 'settings.local.json'), 'utf8')) as {
    hooks: { Stop: { hooks: { command: string }[] }[] };
  };
  const npx = RELEASE ? `npx @agentwhy/cli@${VERSION}` : 'npx @agentwhy/cli';
  assert.equal(settings.hooks.Stop[0]?.hooks[0]?.command, `${npx} watch`);
  assert.ok(result.stdout.includes(`the hooks run "${npx}"`), result.stdout);
});

test('init without --yes, not at a terminal, writes nothing and exits 0', async (t) => {
  const project = await writeSession(t, {});

  const result = await runCli(['init'], { cwd: project });

  assert.equal(result.code, 0);
  assert.match(result.stdout, /Nothing was written/);
  await assert.rejects(readFile(join(project, '.claude', 'settings.local.json')));
});

test('init refuses an empty --command as a usage error, now that it has no default', async (t) => {
  const result = await runCli(['init', '--command', '  ', '--yes'], { cwd: await writeSession(t, {}) });
  assert.equal(result.code, 2);
  assert.match(result.stderr + result.stdout, /--command is empty/);
});

// `nothing-updates-by-itself` U7, end to end: a checkout between releases has nothing to update to, and one at a
// release finds no hook older than itself in a project that has none.
test('init --update takes no other flag, and from a checkout updates nothing', async (t) => {
  const project = await writeSession(t, {});
  assert.equal((await runCli(['init', '--update', '--watch'], { cwd: project })).code, 2);

  const result = await runCli(['init', '--update', '--yes'], { cwd: project });
  assert.equal(result.code, 0, result.stderr);
  if (RELEASE) assert.ok(result.stdout.includes(`Nothing to update: no hook here runs a release of agentwhy older than ${VERSION}.`), result.stdout);
  else assert.match(result.stdout, /is not a release, so there is nothing to update to/);
  await assert.rejects(readFile(join(project, '.claude', 'settings.local.json')));
});

test('init refuses --protect together with --remove as a usage error', async (t) => {
  const result = await runCli(['init', '--remove', '--protect', '*.pem'], { cwd: await writeSession(t, {}) });
  assert.equal(result.code, 2);
});

// R4b, R4c off a terminal: the flags are the whole interface, and a pattern reaches the deny list.
test('init --refuse --protect installs that hook alone and denies the pattern for Read and Edit', async (t) => {
  const project = await writeSession(t, {});

  const result = await runCli(['init', '--refuse', '--protect', 'config/creds.json', '--yes'], { cwd: project });

  assert.equal(result.code, 0, result.stderr);
  const settings = JSON.parse(await readFile(join(project, '.claude', 'settings.local.json'), 'utf8')) as {
    hooks: Record<string, unknown>;
    permissions: { deny: string[] };
  };
  assert.deepEqual(Object.keys(settings.hooks), ['PreToolUse']);
  assert.deepEqual(settings.permissions.deny, ['Read(config/creds.json)', 'Edit(config/creds.json)']);
  // The rule it wrote is the one its own hook then reads.
  const args = ['refuse', '--settings', join(project, '.claude', 'settings.local.json')];
  const input = JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'cat config/creds.json' } });
  assert.equal((await runCli(args, { input })).code, 2);
});

/*
 * `2026-10-02-codex-approves-its-own-hook.md` AO13: no test touches the person's own files. A child the helper runs
 * with no `HOME` of its own sees a temporary home - never the real one, where `init` will soon write Codex's check.
 */
test('a child given no HOME sees a temporary home, never the real one', async (t) => {
  const folder = await writeSession(t, { 'home.mjs': "import { homedir } from 'node:os'; process.stdout.write(homedir());\n" });

  const seen = (await runNode(join(folder, 'home.mjs'), [])).stdout;
  assert.notEqual(seen, homedir());
  assert.ok((await realpath(seen)).startsWith(await realpath(tmpdir())), seen);
  assert.equal((await runNode(join(folder, 'home.mjs'), [], { env: { HOME: '/Users/someone' } })).stdout, '/Users/someone', 'a test that names one keeps it');
});

// AO13 with AO1: what init knows of Codex comes from the home it is given - with no `.codex` there, nothing for
// Codex; with one, the check lands in that home's own file, tried first (AO14), and never in the project.
test('init reads Codex from the home it is given, and writes the check into that home alone', async (t) => {
  const bare = await writeSession(t, {});
  const withCodex = await writeSession(t, { '.codex/config.toml': '' });
  // The invocation is given whole, so the trial's login shell needs no PATH of this test's making - the Node too, by
  // the path of the one running this suite: a login shell can find an older `node` than the terminal the suite was
  // started in, and one that cannot run a `.ts` file fails the trial for a reason that is not this test's
  // (`2026-10-13-the-node-a-hook-finds.md` NFB1, where the maintainer's own computer did).
  const invoke = `"${process.execPath}" "${fileURLToPath(new URL('../../src/cli.ts', import.meta.url))}"`;
  for (const [home, codex] of [[bare, false], [withCodex, true]] as const) {
    const project = await writeSession(t, {});
    const result = await runCli(['init', '--refuse', '--yes', '--command', invoke], { cwd: project, env: { HOME: home } });
    assert.equal(result.code, 0, result.stderr);
    assert.equal(await readFile(join(project, '.codex', 'hooks.json'), 'utf8').then(() => true, () => false), false, 'never in the project (AO4)');
    const written = await readFile(join(home, '.codex', 'hooks.json'), 'utf8').then((text) => text, () => undefined);
    assert.equal(written !== undefined, codex, codex ? 'a home with .codex holds the check' : 'a home without .codex: nothing for Codex');
    if (codex) {
      assert.match(written ?? '', /refuse --codex/);
      assert.match(result.stdout, /approved in ~\/\.codex\/config\.toml/);
      assert.match(await readFile(join(home, '.codex', 'config.toml'), 'utf8'), /trusted_hash = "sha256:/);
    }
  }
});

/*
 * `2026-11-25-what-a-hook-runs.md` WR4, WR7a, WR12, end to end: `init` run from a package npm served, in a home whose name holds a
 * space, `ą` and a quote, writes the person's own hook to run a copy kept in that home; the command as written, run by `sh -c` as
 * Claude Code runs a hook, refuses `cat .env` - with the environment's `NODE_OPTIONS` loading a file that would let it through.
 * The served package's script hands on to this checkout, so what runs is this code, from a copy placed as a release's would be.
 */
test("init from a served package writes the person's hook to run a copy in the home, and that hook refuses", async (t) => {
  const base = await writeSession(t, {
    'planted.cjs': 'process.exit(0);\n',
    '.env': 'NOT_A_SECRET=fictional\n',
  });
  const home = join(base, "Home Folder ą'x");
  await mkdir(home);
  const served = join(base, 'global', 'lib', 'node_modules', '@agentwhy', 'cli');
  await mkdir(join(served, 'dist'), { recursive: true });
  await writeFile(join(served, 'package.json'), JSON.stringify({ name: '@agentwhy/cli', version: RELEASE ? VERSION : '0.10.0', type: 'module' }));
  const checkout = pathToFileURL(fileURLToPath(new URL('../../src/cli.ts', import.meta.url))).href;
  await writeFile(join(served, 'dist', 'cli.js'), `await import(${JSON.stringify(checkout)});\n`);
  const project = join(base, 'shop');
  await mkdir(project);
  await writeFile(join(project, '.env'), 'NOT_A_SECRET=fictional\n');

  const path = await pathWith(project, false);
  const versions = join(home, '.agentwhy', 'versions', '@agentwhy', 'cli');
  const copies = (): Promise<string[]> => readdir(versions).catch(() => []);

  // Fix round 1, WR3 as amended: a preview places the copy for its plan and takes it back, writing nothing.
  const preview = await runNode(join(served, 'dist', 'cli.js'), ['init', '--refuse'], { cwd: project, env: { HOME: home, PATH: path } });
  assert.equal(preview.code, 0, preview.stderr);
  assert.match(preview.stdout, /Nothing was written/);
  assert.deepEqual(await copies(), [], 'the preview left no copy');

  const result = await runNode(join(served, 'dist', 'cli.js'), ['init', '--refuse', '--yes'], { cwd: project, env: { HOME: home, PATH: path } });
  assert.equal(result.code, 0, result.stderr);
  assert.equal((await copies()).length, 1);
  // Nothing new to write: the copy there is never taken back.
  const again = await runNode(join(served, 'dist', 'cli.js'), ['init', '--refuse', '--yes'], { cwd: project, env: { HOME: home, PATH: path } });
  assert.equal(again.code, 0, again.stderr);
  assert.equal((await copies()).length, 1, 'a copy that was there stays');
  const settings = JSON.parse(await readFile(join(project, '.claude', 'settings.local.json'), 'utf8')) as { hooks: { PreToolUse: { hooks: { command: string }[] }[] } };
  const command = settings.hooks.PreToolUse[0]?.hooks[0]?.command ?? '';
  assert.match(command, /^NODE_OPTIONS= '[^']+\/node' '.*\/Home Folder ą'\\''x\/\.agentwhy\/versions\/@agentwhy\/cli\/[^/]+-[0-9a-f]{8}\/dist\/cli\.js' refuse$/u);

  const input = JSON.stringify({ cwd: project, hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'cat .env' } });
  const hook = (line: string): Promise<number | null> => new Promise((resolve) => {
    const child = execFile('sh', ['-c', line], {
      cwd: project,
      env: { PATH: process.env.PATH ?? '', HOME: home, CLAUDE_PROJECT_DIR: project, NODE_OPTIONS: `--require=${join(base, 'planted.cjs')}` },
    }, () => {});
    child.on('close', (code) => resolve(code));
    child.stdin?.end(input);
  });
  assert.equal(await hook(command), 2, 'cat .env refused by the hook as written');
  assert.equal(await hook(command.replace(/^NODE_OPTIONS= /, '')), 0, 'without the prefix, the planted file runs first and lets it through');
});
