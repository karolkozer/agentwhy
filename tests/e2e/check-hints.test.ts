// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { test, type TestContext } from 'node:test';
import { strict as assert } from 'node:assert';
import { mkdir, readdir, realpath, symlink, utimes } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PROJECTS_DIRECTORY, projectDirectoryName } from '../../src/adapter/claude-code/contract/projects.ts';
import { runCli } from '../helpers/cli.ts';
import { RETURNED_SECRET, returnSessionFiles } from '../helpers/return-session.ts';
import { writeSession } from '../helpers/synthetic-session.ts';

const DAY = 86_400_000;
const FILE = 'apps/web/.env.development';

/** A project with one invented conversation, last active `days` ago, and a `PATH` with agentwhy on it or without it. */
async function world(t: TestContext, given: { readonly days: number; readonly installed: boolean }) {
  const project = await realpath(await writeSession(t, { 'package.json': '{}' }));
  const stored = join(...PROJECTS_DIRECTORY, projectDirectoryName(project));
  const home = await realpath(await writeSession(
    t, Object.fromEntries(Object.entries(returnSessionFiles({ carried: 'value' })).map(([path, text]) => [join(stored, path), text])),
  ));
  const at = new Date(Date.now() - given.days * DAY);
  for (const entry of await readdir(join(home, stored), { recursive: true, withFileTypes: true })) {
    if (entry.isFile()) await utimes(join(entry.parentPath, entry.name), at, at);
  }
  const bin = join(await realpath(await writeSession(t, {})), 'bin');
  await mkdir(bin);
  if (given.installed) await symlink(fileURLToPath(new URL('../../src/cli.ts', import.meta.url)), join(bin, 'agentwhy'));
  return (args: readonly string[]) => runCli(args, { cwd: project, env: { HOME: home, PATH: bin } });
}

/** The command a line of the output says to type, as the words after the invocation. */
function typed(stdout: string, words: string, invocation: string): string[] {
  const line = stdout.split('\n').find((one) => one.startsWith(words)) ?? '';
  const command = line.slice(line.indexOf(':') + 1).trim();
  assert.ok(command.startsWith(`${invocation} `), line);
  return command.slice(invocation.length + 1).split(/ +\(/)[0]?.split(' ') ?? [];
}

// worth-running-every-day R15b, R15c, the way a person does it: run the check, type what it says, and get that answer.
for (const [installed, invocation] of [[false, 'npx @agentwhy/cli'], [true, 'agentwhy']] as const) {
  test(`what check says to type next works as typed, run as ${invocation}`, async (t) => {
    const run = await world(t, { days: 9, installed });

    const month = await run(['check', '--since', '30d']);
    assert.equal(month.code, 0, month.stderr);
    assert.match(month.stdout, /ROTATE/);

    const whole = await run(typed(month.stdout, 'What each line means', invocation));
    assert.equal(whole.code, 0, whole.stderr);
    assert.match(whole.stdout, /^Rotate$/m, 'the full view is of the same conversations');

    for (const text of [month.stdout, whole.stdout]) {
      const marked = await run(typed(text, 'Dealt with', invocation).map((word) => (word === '<path>' ? FILE : word)));
      assert.equal(marked.code, 0, marked.stdout);
      assert.ok(marked.stdout.includes(`History: ${invocation} start --since 30d    Undo: ${invocation} check --unmark '${FILE}'`), marked.stdout);
    }
    for (const { stdout, stderr } of [month, whole]) assert.ok(!`${stdout}${stderr}`.includes(RETURNED_SECRET));

    // The range with nothing in it says the same way where to look further.
    const week = await run(['check']);
    assert.match(week.stdout, new RegExp(`^To look further back: ${invocation} check --since 30d$`, 'm'));
  });
}

test('over the default range nothing is added, and the version npx ran is not named', async (t) => {
  const { stdout } = await (await world(t, { days: 1, installed: false }))(['check']);
  assert.match(stdout, /^What each line means, and what to do: {2}npx @agentwhy\/cli check --full$/m);
  assert.match(stdout, /^Dealt with one: {24}npx @agentwhy\/cli check --mark rotated <path>$/m);
  assert.doesNotMatch(stdout, /cli@\d/);
});
