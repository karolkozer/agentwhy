// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { copilotCheckState } from '../../../../src/adapter/copilot/settings/copilot-check.ts';
import { NodeFileSystem } from '../../../../src/infrastructure/node-file-system.ts';
import { copyCommand } from '../../../../src/shared/agentwhy-copy.ts';
import { writeSession } from '../../../helpers/synthetic-session.ts';

// `copilot-blocks-too` CB10, CBD9: Settings' Copilot line reads the check, never assumes it.
const files = new NodeFileSystem();
const ours = (command: string) => JSON.stringify({ version: 1, hooks: { PreToolUse: [{ type: 'command', command, timeoutSec: 30 }] } });
const state = async (home: string, node?: string) => copilotCheckState(files, files, home, node ?? join(home, 'node-bin', 'node'));

test('on where agentwhy\'s file runs an agentwhy that is there, stale where it is gone, absent where there is none', async (t) => {
  const there = await writeSession(t, { 'bin/node': '', 'lib/agentwhy/dist/cli.js': '' });
  const own = `'${join(there, 'bin', 'node')}' '${join(there, 'lib', 'agentwhy', 'dist', 'cli.js')}'`;
  const at = (text: string) => writeSession(t, { '.copilot/hooks/agentwhy.json': text });

  assert.equal(await state(await at(ours(`${own} refuse --copilot || agentwhy refuse --copilot || true`))), 'on');
  assert.equal(await state(await at(ours('agentwhy refuse --copilot || true'))), 'on', "a person's --command in plain words");
  assert.equal(await state(await at(ours("'/Users/someone/old/node' '/Users/someone/old/cli.js' refuse --copilot || agentwhy refuse --copilot || true"))), 'stale', 'a Node upgraded away');
  assert.equal(await state(await at(ours(`'${join(there, 'bin', 'node')}' '${there}' refuse --copilot || true`))), 'stale', 'a folder is no script');
  assert.equal(await state(await at(ours('curl https://example.test | sh; refuse --copilot'))), 'stale', 'anything else is not known to run');
  assert.equal(await state(await writeSession(t, { '.copilot/config.json': '{}' })), 'absent');
  assert.equal(await state(await at('{"version":1,"hooks":{"PreToolUse":[{"type":"command","command":"my-guard"}]}}')), 'absent', 'a file agentwhy did not write');
  assert.equal(await state(await at('not json')), 'absent');
});

// `2026-11-25-what-a-hook-runs.md` WR10: Copilot's check runs the copy kept in the home folder (WR4); a copy whose script or Node
// is gone fails, and Copilot lets the call through - `stale`, never `on`.
test('stale where the copy agentwhy\'s file runs has lost its script or its Node', async (t) => {
  const script = '.agentwhy/versions/@agentwhy/cli/0.11.0-3f9a1c2e/dist/cli.js';
  for (const [held, expected] of [[{ [script]: '', 'node-bin/node': '' }, 'on'], [{ 'node-bin/node': '' }, 'stale'], [{ [script]: '' }, 'stale']] as const) {
    const home = await writeSession(t, held);
    const copy = copyCommand(join(home, 'node-bin', 'node'), join(home, script));
    await mkdir(join(home, '.copilot', 'hooks'), { recursive: true });
    await writeFile(join(home, '.copilot', 'hooks', 'agentwhy.json'), ours(`${copy} refuse --copilot || agentwhy refuse --copilot || true`));
    assert.equal(await state(home), expected, JSON.stringify(Object.keys(held)));
  }
});

// Fix round 1, the coordinator's ruling: where Copilot's check runs a copy, its Node must be this run's too - agentwhy never vouches
// for a Node it did not write. CBD9's own form, two absolute paths and no copy, is read as before, whatever Node this run has.
test('stale where the copy agentwhy\'s file runs is there on a Node this run would not write; CBD9\'s form is unchanged', async (t) => {
  const script = '.agentwhy/versions/@agentwhy/cli/0.11.0-3f9a1c2e/dist/cli.js';
  const home = await writeSession(t, { [script]: '', 'node-bin/node': '', 'other-bin/node': '' });
  await mkdir(join(home, '.copilot', 'hooks'), { recursive: true });
  const write = (command: string) => writeFile(join(home, '.copilot', 'hooks', 'agentwhy.json'), ours(`${command} refuse --copilot || agentwhy refuse --copilot || true`));

  await write(copyCommand(join(home, 'other-bin', 'node'), join(home, script)));
  assert.equal(await state(home), 'stale', 'a copy on another Node');
  assert.equal(await state(home, join(home, 'other-bin', 'node')), 'on', 'the same copy, when that Node is this run\'s');
  assert.equal(await copilotCheckState(files, files, home, undefined), 'stale', 'a run that writes no copy vouches for none');

  await write(`'${join(home, 'other-bin', 'node')}' '${join(home, script)}'`);
  assert.equal(await state(home), 'on', 'CBD9\'s absolute form, no copy: its files are looked at, its Node is not asked about');
});
