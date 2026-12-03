// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { test, type TestContext } from 'node:test';
import { strict as assert } from 'node:assert';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { NodeFileSystem } from '../../src/infrastructure/node-file-system.ts';
import { claudeCodeCheckGone, goneChecks } from '../../src/report/gone-checks.ts';
import { copyCommand } from '../../src/shared/agentwhy-copy.ts';
import { writeSession } from '../helpers/synthetic-session.ts';

// `2026-11-25-what-a-hook-runs.md` WR10: where a hook of the person's own runs a copy of agentwhy that is gone - what Settings and
// `check` say does not run, and what Put it back rewrites.
const files = new NodeFileSystem();
const hooked = (command: string) => JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: 'command', command }] }] } });

async function world(t: TestContext, held: { readonly script: boolean }) {
  const home = await writeSession(t, { 'node-bin/node': '' });
  const project = await writeSession(t, {});
  const script = join(home, '.agentwhy', 'versions', '@agentwhy', 'cli', '0.11.0-3f9a1c2e', 'dist', 'cli.js');
  if (held.script) {
    await mkdir(join(script, '..'), { recursive: true });
    await writeFile(script, '');
  }
  const copy = copyCommand(join(home, 'node-bin', 'node'), script);
  const write = async (path: string, body: string) => { await mkdir(join(path, '..'), { recursive: true }); await writeFile(path, body); };
  return { home, project, copy, write };
}

test('goneChecks: the project\'s own file, the computer\'s and Codex\'s, each where it runs a copy that is gone', async (t) => {
  const { home, project, copy, write } = await world(t, { script: false });
  await write(join(project, '.claude', 'settings.local.json'), hooked(`${copy} watch`));
  await write(join(home, '.claude', 'settings.json'), hooked(`${copy} watch --everywhere`));
  await write(join(home, '.codex', 'hooks.json'), JSON.stringify({ hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: `${copy} refuse --codex`, timeout: 30 }] }] } }));

  assert.deepEqual(await goneChecks(files, files, home, project), ['computer', 'project', 'codex']);
  assert.deepEqual(await goneChecks(files, files, home, undefined), ['computer', 'codex'], 'the computer\'s page reads no project');
});

test('goneChecks: nothing where every copy is there, or where no hook runs a copy', async (t) => {
  const there = await world(t, { script: true });
  await there.write(join(there.project, '.claude', 'settings.local.json'), hooked(`${there.copy} watch`));
  assert.deepEqual(await goneChecks(files, files, there.home, there.project), []);

  const npx = await world(t, { script: false });
  await npx.write(join(npx.project, '.claude', 'settings.local.json'), hooked('npx -y @agentwhy/cli@0.11.0 watch'));
  assert.deepEqual(await goneChecks(files, files, npx.home, npx.project), []);
});

test('goneChecks: the card in Codex\'s config, and the shared file is never the person\'s own', async (t) => {
  const { home, project, copy, write } = await world(t, { script: false });
  const node = join(home, 'node-bin', 'node');
  const script = join(home, '.agentwhy', 'versions', '@agentwhy', 'cli', '0.11.0-3f9a1c2e', 'dist', 'cli.js');
  await write(join(home, '.codex', 'config.toml'), `[mcp_servers.agentwhy]\ncommand = ${JSON.stringify(node)}\nargs = [${JSON.stringify(script)}, "cards"]\nenv = { NODE_OPTIONS = "" }\nstartup_timeout_sec = 30\n`);
  await write(join(project, '.claude', 'settings.json'), hooked(`${copy} watch`));

  assert.deepEqual(await goneChecks(files, files, home, project), ['codex']);
});

// WR10, the coordinator's review: a report about a Claude Code conversation promises no block where every `refuse` that would check
// it - the project's, the computer's - runs a copy that is gone; one that runs anywhere, or none written at all, changes nothing.
test('claudeCodeCheckGone: the project\'s refuse runs a gone copy and nothing else checks', async (t) => {
  const refusing = (command: string) => JSON.stringify({ hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command }] }] } });
  const gone = await world(t, { script: false });
  await gone.write(join(gone.project, '.claude', 'settings.local.json'), refusing(`${gone.copy} refuse`));
  assert.equal(await claudeCodeCheckGone(files, files, gone.home, join(gone.project, 'src')), true, 'from a folder below the project too');

  // The computer's own check, there, still checks.
  await gone.write(join(gone.home, '.claude', 'settings.json'), refusing('npx -y @agentwhy/cli@0.11.0 refuse --everywhere'));
  assert.equal(await claudeCodeCheckGone(files, files, gone.home, gone.project), false);
  // And a computer's check whose copy is gone as well checks nothing.
  await gone.write(join(gone.home, '.claude', 'settings.json'), refusing(`${gone.copy} refuse --everywhere`));
  assert.equal(await claudeCodeCheckGone(files, files, gone.home, gone.project), true);

  const there = await world(t, { script: true });
  await there.write(join(there.project, '.claude', 'settings.local.json'), refusing(`${there.copy} refuse`));
  assert.equal(await claudeCodeCheckGone(files, files, there.home, there.project), false, 'a copy that is there');

  const none = await world(t, { script: false });
  assert.equal(await claudeCodeCheckGone(files, files, none.home, none.project), false, 'no refuse written: the page is as before');
});
