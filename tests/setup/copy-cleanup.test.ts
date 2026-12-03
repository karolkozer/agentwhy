// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { test, type TestContext } from 'node:test';
import { strict as assert } from 'node:assert';
import { chmod, mkdir, readdir, rm, utimes, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { NodeAgentwhyCopier } from '../../src/infrastructure/node-agentwhy-copier.ts';
import { NodeFileSystem } from '../../src/infrastructure/node-file-system.ts';
import { FileCopyUsers } from '../../src/infrastructure/file-copy-users.ts';
import { CopyCleanup } from '../../src/setup/copy-cleanup.ts';
import { copyCommand, copyScript } from '../../src/shared/agentwhy-copy.ts';
import { writeSession } from '../helpers/synthetic-session.ts';

// `2026-11-25-what-a-hook-runs.md` WR11, WRD5: Uninstall takes away the copies no hook of a project agentwhy knows, of
// `~/.claude`, of Codex or of Copilot runs - and says which it kept.
const NODE = '/opt/homebrew/bin/node';
const V11 = '0.11.0-3f9a1c2e';
const V12 = '0.12.0-9b8c7d6e';
const hook = (home: string, folder: string): string => JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: 'command', command: `${copyCommand(NODE, copyScript(home, folder))} watch` }] }] } });

async function world(t: TestContext, options: { users?: 'both' | 'none' | 'corrupt'; guard?: boolean; young?: boolean; escaped?: boolean; first?: string; second?: string; computer?: string; codex?: string; card?: string; copilot?: string } = {}) {
  const home = await writeSession(t, {});
  const first = await writeSession(t, { '.claude/settings.local.json': hook(home, options.first ?? V11) });
  const second = await writeSession(t, { '.claude/settings.local.json': hook(home, options.second ?? V12) });
  const copies = join(home, '.agentwhy', 'versions', '@agentwhy', 'cli');
  for (const name of [V11, V12]) await mkdir(join(copies, name, 'dist'), { recursive: true, mode: 0o700 });
  for (const folder of [join(home, '.agentwhy'), join(home, '.agentwhy', 'versions'), join(home, '.agentwhy', 'versions', '@agentwhy'), copies]) await chmod(folder, 0o700);
  // Copies are an hour old or more unless a test says otherwise.
  const old = new Date(Date.now() - 2 * 3600 * 1000);
  if (options.young !== true) for (const name of [V11, V12]) await utimes(join(copies, name), old, old);
  const users = new FileCopyUsers(join(home, '.agentwhy', 'copy-users.jsonl'));
  if (options.users === 'corrupt') await writeFile(join(home, '.agentwhy', 'copy-users.jsonl'), 'not json\n');
  else if (options.users !== 'none') for (const [folder, name] of [[first, V11], [second, V12]] as const) await users.record(folder, [copyScript(home, name)]);
  if (options.computer !== undefined) await mkdir(join(home, '.claude'), { recursive: true }).then(() => writeFile(join(home, '.claude', 'settings.json'), hook(home, options.computer as string)));
  if (options.codex !== undefined) { await mkdir(join(home, '.codex'), { recursive: true }); await writeFile(join(home, '.codex', 'hooks.json'), hook(home, options.codex)); }
  if (options.card !== undefined) { await mkdir(join(home, '.codex'), { recursive: true }); await writeFile(join(home, '.codex', 'config.toml'), `[mcp_servers.agentwhy]\ncommand = "${NODE}"\nargs = ["${copyScript(home, options.card)}", "cards"]\n`); }
  if (options.copilot !== undefined) { await mkdir(join(home, '.copilot', 'hooks'), { recursive: true }); await writeFile(join(home, '.copilot', 'hooks', 'agentwhy.json'), hook(home, options.copilot)); }
  const files = new NodeFileSystem();
  const cleanup = new CopyCleanup({
    copier: new NodeAgentwhyCopier({ packageRoot: undefined, execPath: process.execPath, home, platform: 'darwin' }),
    files, home, users, ...(options.guard === true ? { leaveAlone: (folder: string) => folder === second } : {}),
  });
  return { home, first, second, copies, cleanup };
}
const left = async (copies: string): Promise<string[]> => (await readdir(copies)).sort();

test('WR11: two projects and the computer on 0.12.0: uninstalling the first takes 0.11.0 away and keeps 0.12.0', async (t) => {
  const w = await world(t, { first: V11, second: V12, computer: V12 });
  // The first project's own hooks are already out of its file when this runs.
  await writeFile(join(w.first, '.claude', 'settings.local.json'), '{}');
  const said = await w.cleanup.run(w.first);
  assert.deepEqual(await left(w.copies), [V12]);
  assert.match(said, /0\.11\.0/);
  assert.match(said, /kept/i);
});

test('WR11: a copy another listed project runs is kept', async (t) => {
  const w = await world(t, { first: V11, second: V11 });
  await writeFile(join(w.first, '.claude', 'settings.local.json'), '{}');
  await w.cleanup.run(w.first);
  assert.deepEqual(await left(w.copies), [V11], 'the second project still runs 0.11.0; 0.12.0 is named by no file read');
});

for (const where of ['computer', 'codex', 'card', 'copilot'] as const) {
  test(`WR11: a copy ${where === 'computer' ? '~/.claude/settings.json' : where} names is kept`, async (t) => {
    const w = await world(t, { first: V12, second: V12, [where]: V11 });
    await writeFile(join(w.first, '.claude', 'settings.local.json'), '{}');
    await writeFile(join(w.second, '.claude', 'settings.local.json'), '{}');
    await w.cleanup.run(w.first);
    assert.deepEqual(await left(w.copies), [V11]);
  });
}

test('WR11: a file that cannot be read keeps every copy', async (t) => {
  const w = await world(t, { first: V11, second: V12 });
  await writeFile(join(w.first, '.claude', 'settings.local.json'), '{}');
  await chmod(join(w.second, '.claude', 'settings.local.json'), 0o000);
  t.after(() => chmod(join(w.second, '.claude', 'settings.local.json'), 0o600).catch(() => undefined));
  if (process.getuid?.() === 0) return;
  const said = await w.cleanup.run(w.first);
  assert.deepEqual(await left(w.copies), [V11, V12].sort());
  assert.match(said, /kept/i);
});

test('WR11: a set-up project with no records folder and a copy only its own file runs keeps that copy', async (t) => {
  // The list is where a setup recorded it; ~/.agentwhy/projects/ does not exist at all.
  const w = await world(t, { first: V11, second: V12 });
  await writeFile(join(w.first, '.claude', 'settings.local.json'), '{}');
  assert.equal((await readdir(join(w.home, '.agentwhy'))).includes('projects'), false);
  await w.cleanup.run(w.first);
  assert.deepEqual(await left(w.copies), [V12]);
});

test('WR11: a listed folder the system guards keeps every copy, and says so', async (t) => {
  const w = await world(t, { guard: true });
  await writeFile(join(w.first, '.claude', 'settings.local.json'), '{}');
  const said = await w.cleanup.run(w.first);
  assert.deepEqual(await left(w.copies), [V11, V12].sort());
  assert.equal(said, 'Copies of agentwhy kept in your home folder were all kept: a project that may run one is in a folder agentwhy does not look into.');
});

// The final review's I3: a listed folder that is not there - a disk not connected - may run a copy all the same once it is back.
test('WR11: a listed folder that is not there keeps every copy, and says so', async (t) => {
  const w = await world(t, { first: V11, second: V12 });
  await writeFile(join(w.first, '.claude', 'settings.local.json'), '{}');
  await rm(w.second, { recursive: true });
  const said = await w.cleanup.run(w.first);
  assert.deepEqual(await left(w.copies), [V11, V12].sort());
  assert.equal(said, 'Copies of agentwhy kept in your home folder were all kept: a project that may run one is in a folder that is not there now - on a disk that is not connected, perhaps.');
});

test('WR11: a list that cannot be read whole keeps every copy, and says so; a missing one lists nothing', async (t) => {
  const bad = await world(t, { users: 'corrupt' });
  const said = await bad.cleanup.run(bad.first);
  assert.deepEqual(await left(bad.copies), [V11, V12].sort());
  assert.equal(said, 'Copies of agentwhy kept in your home folder were all kept: the list of projects that run one, ~/.agentwhy/copy-users.jsonl, could not be read.');
  const none = await world(t, { users: 'none', first: V12, second: V12 });
  await none.cleanup.run(none.first);
  assert.deepEqual(await left(none.copies), [V12]);
});

test('WR11: a copy younger than an hour is never taken away', async (t) => {
  const w = await world(t, { young: true, first: V12, second: V12 });
  await w.cleanup.run(w.first);
  assert.deepEqual(await left(w.copies), [V11, V12].sort());
});

test('WR11: a path a JSON file wrote with escaped slashes names its copy too', async (t) => {
  const w = await world(t, { first: V12, second: V12 });
  await writeFile(join(w.second, '.claude', 'settings.local.json'), hook(w.home, V11).replaceAll('/', '\\/'));
  await w.cleanup.run(w.first);
  assert.deepEqual(await left(w.copies), [V11, V12].sort());
});
