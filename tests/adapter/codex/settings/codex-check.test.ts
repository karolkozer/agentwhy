// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { join } from 'node:path';
import { codexCheckState, codexCopyTrouble } from '../../../../src/adapter/codex/settings/codex-check.ts';
import { agentwhyCodexEntries, approvedCodexEntries } from '../../../../src/adapter/codex/settings/codex-hooks.ts';
import { approvalKey, entryHash } from '../../../../src/adapter/codex/settings/hook-approval.ts';
import { FileAccessError } from '../../../../src/ports/file-access-error.ts';
import type { DirectoryReader } from '../../../../src/ports/directory-reader.ts';
import type { FileReader } from '../../../../src/ports/file-reader.ts';
import { copyCommand } from '../../../../src/shared/agentwhy-copy.ts';
import { VOUCHED } from '../../../helpers/copy-vouch.ts';
import type { JsonObject } from '../../../../src/shared/json.ts';

const HOME = '/Users/someone';
const HOOKS_PATH = join(HOME, '.codex', 'hooks.json');
const own = (command: string) => ({ type: 'command', command, timeout: 30 });
const REFUSE = own('agentwhy refuse --codex');
const STOP = own('agentwhy codex-stop --codex');

/** `~/.codex` as this computer holds it: the two files, each absent where it is not given. */
const files = (hooks: JsonObject | undefined, config: string | undefined): FileReader => ({
  readText: async (path) => {
    const text = path === HOOKS_PATH ? (hooks === undefined ? undefined : JSON.stringify(hooks)) : config;
    if (text === undefined) throw new FileAccessError('not-found', path);
    return text;
  },
  readLines: async function* () {},
});

/** The config approving exactly the entries setup approves, as `CodexMirror` writes it. */
const approving = (hooks: JsonObject): string =>
  approvedCodexEntries(hooks)
    .map((entry) => `[hooks.state."${approvalKey(HOOKS_PATH, entry)}"]\ntrusted_hash = "${entryHash(entry) ?? ''}"\n`)
    .join('\n');

const pair: JsonObject = { hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [REFUSE] }], Stop: [{ hooks: [STOP] }] } };
/** AO4: a second agentwhy entry sharing a group with another tool's, which setup leaves where it is, unapproved. */
const withStuck: JsonObject = {
  hooks: {
    PreToolUse: [{ matcher: 'Bash', hooks: [REFUSE] }, { matcher: 'Bash', hooks: [own('other-tool check'), REFUSE] }],
    Stop: [{ hooks: [STOP] }],
  },
};

test('the approved pair reads as on', async () => {
  assert.equal(await codexCheckState(files(pair, approving(pair)), HOME, VOUCHED), 'on');
});

// A stuck entry is never approved (AO3, AO4), so demanding an approval for it too would say `stale` for good: no run
// of setup could ever clear it, and the page's Fix it would stay there with nothing left to fix.
test('an entry left sharing a group with another tool\'s does not make the approved check stale', async () => {
  assert.equal(agentwhyCodexEntries(withStuck).length, 3, 'three entries of agentwhy\'s');
  assert.equal(approvedCodexEntries(withStuck).length, 2, 'two of them approved: the first of each event');
  assert.equal(await codexCheckState(files(withStuck, approving(withStuck)), HOME, VOUCHED), 'on');
});

test('entries with no approval, a wrong hash or a person\'s enabled = false read as stale', async () => {
  assert.equal(await codexCheckState(files(pair, ''), HOME, VOUCHED), 'stale', 'nothing approved');
  assert.equal(await codexCheckState(files(pair, undefined), HOME, VOUCHED), 'stale', 'no config.toml to read');
  assert.equal(await codexCheckState(files(pair, approving(pair).replace(/sha256:[0-9a-f]+/, 'sha256:older')), HOME, VOUCHED), 'stale', 'a hash that moved on');
  const offByHand = approving(pair).replace(/\n/, '\nenabled = false\n');
  assert.equal(await codexCheckState(files(pair, offByHand), HOME, VOUCHED), 'stale', 'both approved, the first turned off by hand');
});

test('no entries of agentwhy\'s, and no hooks file at all, read as absent', async () => {
  assert.equal(await codexCheckState(files({ hooks: { Stop: [{ hooks: [own('other-tool check')] }] } }, ''), HOME, VOUCHED), 'absent');
  assert.equal(await codexCheckState(files(undefined, ''), HOME, VOUCHED), 'absent');
});

// `2026-11-25-what-a-hook-runs.md` WR10 and Task 5's ruling: a check that runs a copy of agentwhy reads `on` only where that copy
// is there - its Node and its script both files - and its Node is the one this run writes. Codex holding an approval for it does
// not change that: agentwhy never vouches for a Node it did not write, and a copy that is gone checks nothing.
test('a check that runs a copy reads on only where the copy is there and runs this run\'s Node', async () => {
  const node = '/opt/homebrew/bin/node';
  const script = `${HOME}/.agentwhy/versions/@agentwhy/cli/0.11.0-3f9a1c2e/dist/cli.js`;
  const copied = (nodePath: string): JsonObject => {
    const copy = copyCommand(nodePath, script);
    return { hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [own(`${copy} refuse --codex`)] }], Stop: [{ hooks: [own(`${copy} codex-stop --codex`)] }] } };
  };
  const there = (paths: readonly string[]): DirectoryReader => ({
    kindOf: async (path) => {
      if (paths.includes(path)) return 'file';
      throw new FileAccessError('not-found', path);
    },
    list: async () => [],
    modifiedAt: async () => 0,
  });
  const state = (hooks: JsonObject, held: readonly string[], runNode: string | undefined) =>
    codexCheckState(files(hooks, approving(hooks)), HOME, { directories: there(held), node: runNode });

  assert.equal(await state(copied(node), [node, script], node), 'on');
  assert.equal(await state(copied(node), [node], node), 'stale', 'its script is gone');
  assert.equal(await state(copied(node), [script], node), 'stale', 'its Node is gone');
  assert.equal(await state(copied('/usr/local/bin/node'), ['/usr/local/bin/node', script], node), 'stale', 'a Node this run would not write, approved or not');
  assert.equal(await state(copied(node), [node, script], undefined), 'stale', 'a run that writes no copy vouches for none');
  assert.equal(await state(pair, [], node), 'on', 'a check that runs no copy is read as before');
});

// Fix round 1, I2: what a report says of Codex's check - `gone` only where the copy's Node or script is no file, `unvouched` where
// the copy is there on a Node this run would not write, nothing where it runs this run's Node or no copy at all.
test('codexCopyTrouble tells a gone copy from one on a Node this run would not write', async () => {
  const node = '/opt/homebrew/bin/node';
  const script = `${HOME}/.agentwhy/versions/@agentwhy/cli/0.11.0-3f9a1c2e/dist/cli.js`;
  const copied = (nodePath: string): JsonObject => {
    const copy = copyCommand(nodePath, script);
    return { hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [own(`${copy} refuse --codex`)] }], Stop: [{ hooks: [own(`${copy} codex-stop --codex`)] }] } };
  };
  const there = (paths: readonly string[]): DirectoryReader => ({
    kindOf: async (path) => { if (paths.includes(path)) return 'file'; throw new FileAccessError('not-found', path); },
    list: async () => [],
    modifiedAt: async () => 0,
  });
  const trouble = (hooks: JsonObject, held: readonly string[], runNode: string | undefined) =>
    codexCopyTrouble(files(hooks, ''), HOME, { directories: there(held), node: runNode });

  assert.equal(await trouble(copied(node), [node, script], node), undefined);
  assert.equal(await trouble(copied(node), [node], node), 'gone');
  assert.equal(await trouble(copied('/usr/local/bin/node'), ['/usr/local/bin/node'], node), 'gone', 'gone before unvouched: Put it back rewrites it');
  assert.equal(await trouble(copied('/usr/local/bin/node'), ['/usr/local/bin/node', script], node), 'unvouched');
  assert.equal(await trouble(copied(node), [node, script], undefined), 'unvouched', 'a run that writes no copy vouches for none');
  assert.equal(await trouble(pair, [], node), undefined, 'no copy');
});
