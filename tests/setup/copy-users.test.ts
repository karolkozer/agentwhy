// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { FileCopyUsers } from '../../src/infrastructure/file-copy-users.ts';
import { NodeFileSystem } from '../../src/infrastructure/node-file-system.ts';
import { ProjectSetup } from '../../src/setup/project-setup.ts';
import { copyCommand, copyScript } from '../../src/shared/agentwhy-copy.ts';
import { fixedInvocation } from '../helpers/fixed-invocation.ts';
import { writeSession } from '../helpers/synthetic-session.ts';

// `2026-11-25-what-a-hook-runs.md` WR11: a setup that writes a copy's hook records the project, after the write.
const unaskable = { choose: async (): Promise<number | undefined> => { throw new Error('asks nothing'); } };

test('a setup that writes a copy into a project records that folder; a failed one and an npx one record nothing', async (t) => {
  const root = await writeSession(t, {});
  const home = await writeSession(t, {});
  const script = copyScript(home, '0.11.0-3f9a1c2e');
  const users = new FileCopyUsers(join(home, '.agentwhy', 'copy-users.jsonl'));
  const files = new NodeFileSystem();
  const build = (invoke: string, workingDirectory = root): ProjectSetup => new ProjectSetup({
    files, chooser: unaskable, hookChooser: { chooseMany: async () => undefined }, asker: { ask: async () => undefined },
    interactive: false, workingDirectory, home, invocation: fixedInvocation(invoke, '0.11.0'), copyUsers: users,
  });

  await build('npx @agentwhy/cli@0.11.0').run({ protect: ['.env'], yes: true, hooks: ['watch'], remove: false });
  assert.deepEqual(await users.folders(), [], 'npx names no copy');

  const other = await writeSession(t, {});
  const second = await build(copyCommand('/opt/homebrew/bin/node', script), other).run({ protect: [], yes: true, hooks: ['refuse'], remove: false });
  assert.equal(second.outcome, 'written', second.output);
  assert.deepEqual(await users.folders(), [other]);
});

test('the list: missing is empty, a line that is no record makes it unreadable', async (t) => {
  const home = await writeSession(t, {});
  const file = join(home, '.agentwhy', 'copy-users.jsonl');
  const users = new FileCopyUsers(file);
  assert.deepEqual(await users.folders(), []);
  await users.record('/Users/someone/shop', ['a', 'b']);
  assert.deepEqual(await users.folders(), ['/Users/someone/shop']);
  await mkdir(join(home, '.agentwhy'), { recursive: true });
  await writeFile(file, '{"folder": 3}\n');
  assert.equal(await users.folders(), undefined);
});

// The final review's MUST (T7 N1): a list that could not be appended to is said - Uninstall run from another project could take
// away the copy this project's hooks run - with the way to note it again. The port answers whether it recorded.
const UNNOTED = 'agentwhy could not note this project in ~/.agentwhy/copy-users.jsonl, so an Uninstall run from another project may take away the copy its hooks run. To note it, run this setup again.';

test('a list that could not be appended to: the port says so, and the setup says it in one line', async (t) => {
  const root = await writeSession(t, {});
  const home = await writeSession(t, {});
  // A folder where the list's file is to be: nothing can be appended to it.
  await mkdir(join(home, '.agentwhy', 'copy-users.jsonl'), { recursive: true });
  const users = new FileCopyUsers(join(home, '.agentwhy', 'copy-users.jsonl'));
  assert.equal(await users.record(root, [copyScript(home, '0.11.0-3f9a1c2e')]), false);
  assert.equal(await users.record(root, []), true, 'nothing to note is noted');

  const setup = new ProjectSetup({
    files: new NodeFileSystem(), chooser: unaskable, hookChooser: { chooseMany: async () => undefined }, asker: { ask: async () => undefined },
    interactive: false, workingDirectory: root, home, copyUsers: users,
    invocation: fixedInvocation(copyCommand('/opt/homebrew/bin/node', copyScript(home, '0.11.0-3f9a1c2e')), '0.11.0'),
  });
  const result = await setup.run({ protect: [], yes: true, hooks: ['refuse'], remove: false });
  assert.equal(result.outcome, 'written', result.output);
  assert.equal(result.output.split('\n').filter((line) => line === UNNOTED).length, 1, result.output);

  const noted = new FileCopyUsers(join(home, 'elsewhere', 'copy-users.jsonl'));
  const fine = await new ProjectSetup({
    files: new NodeFileSystem(), chooser: unaskable, hookChooser: { chooseMany: async () => undefined }, asker: { ask: async () => undefined },
    interactive: false, workingDirectory: await writeSession(t, {}), home, copyUsers: noted,
    invocation: fixedInvocation(copyCommand('/opt/homebrew/bin/node', copyScript(home, '0.11.0-3f9a1c2e')), '0.11.0'),
  }).run({ protect: [], yes: true, hooks: ['refuse'], remove: false });
  assert.ok(!fine.output.includes(UNNOTED), 'a project noted says nothing of it');
});
