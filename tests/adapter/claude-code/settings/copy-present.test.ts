// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { test, type TestContext } from 'node:test';
import { strict as assert } from 'node:assert';
import { join } from 'node:path';
import { copyPresent, goneCopies, withoutGoneCopies } from '../../../../src/adapter/claude-code/settings/copy-present.ts';
import { NodeFileSystem } from '../../../../src/infrastructure/node-file-system.ts';
import { copyCommand } from '../../../../src/shared/agentwhy-copy.ts';
import { writeSession } from '../../../helpers/synthetic-session.ts';

// `2026-11-25-what-a-hook-runs.md` WR10: a hook whose copy is gone fails and lets the call through, so a reader that steps aside
// for it, or a page that says it runs, looks for the copy's two files first.
const files = new NodeFileSystem();
const SCRIPT = '.agentwhy/versions/@agentwhy/cli/0.11.0-3f9a1c2e/dist/cli.js';

/** A home holding the copy's script and a Node beside it, each only where asked. */
async function home(t: TestContext, held: { readonly script: boolean; readonly node: boolean }): Promise<{ readonly home: string; readonly copy: string }> {
  const root = await writeSession(t, { ...(held.script ? { [SCRIPT]: '' } : {}), ...(held.node ? { 'bin/node': '' } : { 'bin/.keep': '' }) });
  return { home: root, copy: copyCommand(join(root, 'bin', 'node'), join(root, SCRIPT)) };
}

test('copyPresent: a copy whose script and Node are both files is there; one without either is not', async (t) => {
  const whole = await home(t, { script: true, node: true });
  const noScript = await home(t, { script: false, node: true });
  const noNode = await home(t, { script: true, node: false });

  assert.equal(await copyPresent(`${whole.copy} refuse --everywhere`, whole.home, files), true);
  assert.equal(await copyPresent(whole.copy, whole.home, files), true, 'the invocation alone is read as the command is');
  assert.equal(await copyPresent(`${noScript.copy} refuse --everywhere`, noScript.home, files), false, 'its dist/cli.js is gone');
  assert.equal(await copyPresent(`${noNode.copy} watch`, noNode.home, files), false, 'its Node is gone');
});

test('copyPresent: a folder where the script should be is no file', async (t) => {
  const root = await writeSession(t, { [`${SCRIPT}/inside`]: '', 'bin/node': '' });
  assert.equal(await copyPresent(copyCommand(join(root, 'bin', 'node'), join(root, SCRIPT)), root, files), false);
});

test('copyPresent: anything that is not a copy in this home is not asked about, and reads as there', async (t) => {
  const { home: root } = await home(t, { script: false, node: false });
  for (const command of [
    'npx -y @agentwhy/cli@0.11.0 refuse --everywhere',
    'agentwhy watch',
    copyCommand('/opt/homebrew/bin/node', `/tmp/elsewhere/${SCRIPT}`),
    'my-guard',
  ]) {
    assert.equal(await copyPresent(command, root, files), true, command);
  }
});

test('goneCopies and withoutGoneCopies: the commands of a gone copy are taken out, every other kept', async (t) => {
  const gone = await home(t, { script: false, node: true });
  const settings = {
    permissions: { deny: ['Read(**/.env)'] },
    hooks: {
      PreToolUse: [
        { matcher: 'Bash|Read', hooks: [{ type: 'command', command: `${gone.copy} refuse --everywhere` }] },
        { matcher: 'Bash', hooks: [{ type: 'command', command: 'my-guard' }] },
      ],
      Stop: [{ hooks: [{ type: 'command', command: 'npx -y @agentwhy/cli@0.11.0 watch --everywhere' }] }],
    },
  };

  assert.deepEqual([...(await goneCopies(settings, gone.home, files))], [gone.copy]);
  assert.deepEqual(await withoutGoneCopies(settings, gone.home, files), {
    permissions: { deny: ['Read(**/.env)'] },
    hooks: {
      PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'my-guard' }] }],
      Stop: [{ hooks: [{ type: 'command', command: 'npx -y @agentwhy/cli@0.11.0 watch --everywhere' }] }],
    },
  });
  // Where every copy is there, the settings come back as they were.
  const whole = await home(t, { script: true, node: true });
  const running = { hooks: { Stop: [{ hooks: [{ type: 'command', command: `${whole.copy} watch` }] }] } };
  assert.equal(await withoutGoneCopies(running, whole.home, files), running);
});
