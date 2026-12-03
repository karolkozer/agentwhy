// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { denyEntriesFor } from '../../../src/adapter/claude-code/settings/deny-entries.ts';
import { FileAccessError } from '../../../src/ports/file-access-error.ts';
import type { FileReader } from '../../../src/ports/file-reader.ts';
import { hookComplete, readSettingsFile, uninstallableIn } from '../../../src/report/start/settings-files.ts';

const PROJECT = '/Users/someone/Projects/blog';
const LOCAL = `${PROJECT}/.claude/settings.local.json`;
const SHARED = `${PROJECT}/.claude/settings.json`;

const WATCH = {
  hooks: {
    SubagentStop: [{ hooks: [{ type: 'command', command: 'agentwhy watch' }] }],
    Stop: [{ hooks: [{ type: 'command', command: 'agentwhy watch' }] }],
  },
};

const denying = (...patterns: readonly string[]): object => ({ permissions: { deny: patterns.flatMap((pattern) => denyEntriesFor(pattern)) } });

function filesOf(texts: Readonly<Record<string, string>>): FileReader {
  return {
    readText: async (path) => {
      const text = texts[path];
      if (text === undefined) throw new FileAccessError('not-found', path);
      return text;
    },
    readLines: () => { throw new Error('read whole'); },
  };
}

// `remove-a-project-from-the-list` RM8: what Settings' Uninstall would take out of a project that is not this run's.
test('a file is named where it runs a hook or holds a rule agentwhy wrote, with that file\'s rules', async () => {
  const answer = await uninstallableIn(filesOf({
    [LOCAL]: JSON.stringify({ ...WATCH, ...denying('.env') }),
    [SHARED]: JSON.stringify(denying('secrets/**')),
  }), PROJECT);

  assert.deepEqual(answer, { local: ['.env'], shared: ['secrets/**'] });
});

test('a file that runs a hook and holds no rule is named with no rules at all', async () => {
  assert.deepEqual(await uninstallableIn(filesOf({ [LOCAL]: JSON.stringify(WATCH) }), PROJECT), { local: [] });
});

// Nothing to take out is an empty answer, so the removal writes its record and nothing else.
test('a project with nothing of agentwhy\'s in it names no file', async () => {
  assert.deepEqual(await uninstallableIn(filesOf({}), PROJECT), {});
  assert.deepEqual(await uninstallableIn(filesOf({ [LOCAL]: JSON.stringify({ model: 'opus' }) }), PROJECT), {});
});

// Half a pair is a rule somebody wrote by hand: `--unprotect` must not be given it (the rule `settings-view` keeps).
test('a rule denied for only one tool is not agentwhy\'s to take out', async () => {
  const half = { permissions: { deny: ['Read(./.env)'] } };
  assert.deepEqual(await uninstallableIn(filesOf({ [LOCAL]: JSON.stringify(half) }), PROJECT), {});
  assert.deepEqual(await uninstallableIn(filesOf({ [LOCAL]: JSON.stringify({ ...WATCH, ...half }) }), PROJECT), { local: [] }, 'the hook still goes');
});

// A file that is not a JSON object says nothing, and nothing is guessed from it.
test('a settings file that cannot be read is left alone', async () => {
  assert.deepEqual(await uninstallableIn(filesOf({ [LOCAL]: 'not json', [SHARED]: JSON.stringify(WATCH) }), PROJECT), { shared: [] });
});

// `2026-10-12-powershell-on-windows.md` PWO1: on Windows a project's `refuse` written before PW5 runs on the shell alone,
// and Claude Code's `PowerShell` - the shell there - is unchecked. Settings reads it as half installed, as a half `watch`,
// so its Block rows say so and finishing them writes the tool it lacks; anywhere else it is whole.
test('PWO1: a refuse on the shell alone is half installed on Windows, and whole anywhere else', () => {
  const before = { hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'agentwhy refuse' }] }] } };
  assert.equal(hookComplete(before, 'refuse', 'win32'), false);
  assert.equal(hookComplete(before, 'refuse', 'darwin'), true);
  assert.equal(hookComplete(before, 'refuse'), true, 'where the caller names no system, as before');
  const whole = { hooks: { PreToolUse: [{ matcher: 'Bash|PowerShell', hooks: [{ type: 'command', command: 'agentwhy refuse' }] }] } };
  assert.equal(hookComplete(whole, 'refuse', 'win32'), true);
});

// `2026-11-28-a-cloned-repos-hooks.md` CR1, TK2: a file there and not read is never read as absent.
test('a settings file the port cannot read is unreadable, and a missing one absent', async () => {
  const files: FileReader = {
    readText: async (path) => {
      if (path === LOCAL) throw new FileAccessError('unreadable', path);
      throw new FileAccessError('not-found', path);
    },
    readLines: () => { throw new Error('read whole'); },
  };
  assert.equal(await readSettingsFile(files, LOCAL), 'unreadable');
  assert.equal(await readSettingsFile(files, SHARED), undefined);
});

test('a settings file that is not a JSON object is unreadable', async () => {
  for (const text of ['{ not json', '[]', 'null', '"text"', '3']) {
    assert.equal(await readSettingsFile(filesOf({ [LOCAL]: text }), LOCAL), 'unreadable', text);
  }
  assert.deepEqual(await readSettingsFile(filesOf({ [LOCAL]: '{"a":1}' }), LOCAL), { a: 1 });
});

// Review 2026-11-28: a failure the port passes through unchanged - too many open files, a disk error - took a page built
// over every project down once it propagated. It is `unreadable`: never absent, and never thrown.
test('a failure the port does not name is unreadable, never absent and never thrown', async () => {
  for (const failure of [Object.assign(new Error('too many open files'), { code: 'EMFILE' }), Object.assign(new Error('i/o'), { code: 'EIO' }), new TypeError('not a file')]) {
    const files: FileReader = {
      readText: async () => { throw failure; },
      readLines: () => { throw new Error('read whole'); },
    };
    assert.equal(await readSettingsFile(files, LOCAL), 'unreadable', failure.message);
  }
});
