// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { copyCommand, copyFolderName, copyHead, copyOf, copyScript } from '../../src/shared/agentwhy-copy.ts';
import { FOLDER, HOME, NODE, NOT_A_COPY, SCRIPT } from '../helpers/agentwhy-copy.ts';

// `2026-11-25-what-a-hook-runs.md` WR1, WR2: the copy's folder and the path a hook runs, `@agentwhy/cli/` in it.
test('the copy is named by its release and its content, under the home folder', () => {
  assert.equal(copyFolderName('0.11.0', '3f9a1c2e'), FOLDER);
  assert.equal(copyScript(HOME, FOLDER), SCRIPT);
  assert.equal(copyScript('/Users/someone/', FOLDER), `/Users/someone/.agentwhy/versions/@agentwhy/cli/${FOLDER}/dist/cli.js`);
});

// A folder `copyOf` could not read back would be a hook no reader knows: never named.
test('a folder is named only from a release and 8 lower-case hex', () => {
  for (const [version, content] of [['0.11.0', '3F9A1C2E'], ['0.11.0', '3f9a1c2'], ['0.11.0', '3f9a1c2e0'], ['latest', '3f9a1c2e'], ['0.11.0-beta.1', '3f9a1c2e'], ['', '3f9a1c2e']] as const) {
    assert.throws(() => copyFolderName(version, content), `${version} ${content}`);
  }
});

// WR4, WR7a, WR12: `NODE_OPTIONS=` cleared, each path one shell word, an inner quote written as `'\''`.
test('the command clears NODE_OPTIONS and quotes both paths for a POSIX shell', () => {
  assert.equal(
    copyCommand(NODE, SCRIPT),
    `NODE_OPTIONS= '/opt/homebrew/bin/node' '/Users/someone/Home Folder ą'\\''x/.agentwhy/versions/@agentwhy/cli/0.11.0-3f9a1c2e/dist/cli.js'`,
  );
});

test('the command is read back: both paths, the release and the content, with the home or without one', () => {
  const read = { node: NODE, script: SCRIPT, version: '0.11.0', content: '3f9a1c2e' };
  assert.deepEqual(copyOf(copyCommand(NODE, SCRIPT), HOME), read);
  assert.deepEqual(copyOf(copyCommand(NODE, SCRIPT), `${HOME}/`), read);
  assert.deepEqual(copyOf(copyCommand(NODE, SCRIPT)), read);
  const plain = copyScript('/Users/someone', FOLDER);
  assert.deepEqual(copyOf(copyCommand('/usr/local/bin/node', plain), '/Users/someone'), { node: '/usr/local/bin/node', script: plain, version: '0.11.0', content: '3f9a1c2e' });
});

test('anything else is no copy: another folder, another file, another Node, another prefix, a third word', () => {
  for (const command of NOT_A_COPY) {
    assert.equal(copyOf(command), undefined, JSON.stringify(command));
    assert.equal(copyOf(command, HOME), undefined, JSON.stringify(command));
  }
});

// WR8: a version is read only under the person's own `~/.agentwhy/versions/`.
test('with a home, only the copy in that home folder is read', () => {
  const elsewhere = copyCommand(NODE, `/tmp/.agentwhy/versions/@agentwhy/cli/${FOLDER}/dist/cli.js`);
  assert.equal(copyOf(elsewhere, '/Users/someone'), undefined);
  assert.notEqual(copyOf(elsewhere), undefined, 'the shape alone, as J4 reads it');
  assert.equal(copyOf(copyCommand(NODE, SCRIPT), '/Users/someone'), undefined);
  assert.equal(copyOf(copyCommand(NODE, SCRIPT), '/Users/someone/Home'), undefined);
  assert.equal(copyOf(copyCommand(NODE, `/Users/someone/project/.agentwhy/versions/@agentwhy/cli/${FOLDER}/dist/cli.js`), '/Users/someone'), undefined);
});

/*
 * Review focus 1, WR2: a release that reads the new form. 0.10.0's own patterns, as it shipped them - old checks stay
 * installed (AO9), so the copy's command is one they must know as `watch`, `refuse` and `hide-keys`.
 */
test("the copy's commands are agentwhy's hooks to 0.10.0's readers", () => {
  const RUNS_AGENTWHY_0_10_0 = /(?:(?:^|[\s/\\])agentwhy|@agentwhy[/\\])\S*\s+(watch|refuse)(?:\s|$)/;
  const RUNS_KEY_SWAP_0_10_0 = /(?:(?:^|[\s/\\])agentwhy|@agentwhy[/\\])\S*\s+hide-keys(?:\s|$)/;
  const copy = copyCommand(NODE, SCRIPT);
  assert.equal(RUNS_AGENTWHY_0_10_0.exec(`${copy} refuse`)?.[1], 'refuse');
  assert.equal(RUNS_AGENTWHY_0_10_0.exec(`${copy} refuse --everywhere`)?.[1], 'refuse');
  assert.equal(RUNS_AGENTWHY_0_10_0.exec(`${copy} watch --settings "$CLAUDE_PROJECT_DIR/.claude/settings.local.json"`)?.[1], 'watch');
  assert.equal(RUNS_KEY_SWAP_0_10_0.test(`${copy} hide-keys`), true);
  assert.equal(RUNS_KEY_SWAP_0_10_0.test(`${copy} hide-keys --codex`), true);
  assert.equal(RUNS_AGENTWHY_0_10_0.test(`${copy} hide-keys`), false, 'the switch is no hook init counts');
});

// WR7a: a command that starts with a copy is split after its quoted script, whatever the home's name holds.
test("a command is read up to the copy's quoted script, and the rest after it", () => {
  const home = '/Users/someone/x refuse --codex hide-keys --codex codex-stop';
  const copy = copyCommand(NODE, `${home}/.agentwhy/versions/@agentwhy/cli/${FOLDER}/dist/cli.js`);
  assert.deepEqual(copyHead(`${copy} refuse --codex`), { lead: '', invocation: copy, rest: ' refuse --codex' });
  assert.deepEqual(copyHead(`  ${copy}`), { lead: '  ', invocation: copy, rest: '' });
  assert.equal(copyHead(`'${NODE}' '${SCRIPT}' refuse`), undefined);
  assert.equal(copyHead('npx @agentwhy/cli@0.11.0 refuse --codex'), undefined);
  assert.equal(copyHead(`echo ${copy} refuse --codex`), undefined);
});
