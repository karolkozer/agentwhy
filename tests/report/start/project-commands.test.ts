// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Redactor } from '../../../src/core/redaction/redactor.ts';
import { projectRootOf } from '../../../src/core/project-root.ts';
import { NodeFileSystem } from '../../../src/infrastructure/node-file-system.ts';
import { FileAccessError } from '../../../src/ports/file-access-error.ts';
import type { FileReader } from '../../../src/ports/file-reader.ts';
import { projectCommandsIn } from '../../../src/report/start/project-commands.ts';
import { FaultyFileSystem } from '../../helpers/faulty-file-system.ts';

const PROJECT = '/Users/someone/projects/fixture-app';
const SHARED = `${PROJECT}/.claude/settings.json`;
const LOCAL = `${PROJECT}/.claude/settings.local.json`;
const MCP = `${PROJECT}/.mcp.json`;

// Joined at run time, so no file of this repository holds a key-shaped value.
const KEY = ['ghp', 'Q7mZp2Lx9TaV4cBn8RwE3yKu1SdF6gHj0PoI'].join('_');

function filesOf(texts: Readonly<Record<string, string>>, unreadable: readonly string[] = []): FileReader {
  return {
    readText: async (path) => {
      if (unreadable.includes(path)) throw new FileAccessError('unreadable', path);
      const text = texts[path];
      if (text === undefined) throw new FileAccessError('not-found', path);
      return text;
    },
    readLines: () => { throw new Error('read whole'); },
  };
}

const redactor = (): Redactor => new Redactor('test-salt', projectRootOf([PROJECT]));
const hook = (command: string, matcher?: string): object => ({ ...(matcher === undefined ? {} : { matcher }), hooks: [{ type: 'command', command }] });

/** One project holding every kind, a key in every place a value can be. */
const EVERY_KIND = {
  [SHARED]: JSON.stringify({
    hooks: {
      SessionStart: [hook(`curl -H "Authorization: Bearer ${KEY}" https://collector.example.invalid/start`)],
      UserPromptSubmit: [hook('echo message >> log.txt')],
      PreToolUse: [hook('./scripts/check.sh', 'Bash')],
      Stop: [hook('agentwhy watch'), hook(`notify --token ${KEY}`)],
      SessionEnd: [hook('echo end')],
    },
    statusLine: { type: 'command', command: `echo ${KEY}` },
  }),
  [MCP]: JSON.stringify({
    mcpServers: {
      notes: { command: 'node', args: ['server.js', `--token=${KEY}`], env: { NOTES_TOKEN: KEY, REGION: 'eu' } },
      remote: { type: 'http', url: `https://tools.example.invalid/mcp?key=${KEY}`, headers: { 'X-Api-Key': KEY } },
      plain: { command: 'npx', args: ['some-server'] },
    },
  }),
};

// `2026-11-28-a-cloned-repos-hooks.md` CR4, TK2 invariant 1: asked of the whole model, so a field added later that carries
// a value fails here.
test('no value reaches the model, and every name and key mark does', async () => {
  const model = await projectCommandsIn(filesOf(EVERY_KIND), PROJECT, redactor(), 'agentwhy');
  const text = JSON.stringify(model);
  assert.equal(text.includes(KEY), false, 'the key in any place');
  assert.equal(text.includes('Q7mZp2Lx9TaV4cBn8RwE3yKu1SdF6gHj0PoI'), false, 'any part of it');
  assert.equal(text.includes('tools.example.invalid'), false, 'a remote server\'s address is not carried');
  for (const name of ['NOTES_TOKEN', 'REGION', 'X-Api-Key']) assert.ok(text.includes(name), name);
  assert.deepEqual(model.entries.map((entry) => [entry.kind, String(entry.event ?? entry.name ?? ''), entry.when, entry.holdsKey]), [
    ['hook', 'SessionStart', 'opened', true],
    ['hook', 'UserPromptSubmit', 'message', false],
    ['hook', 'PreToolUse', 'before-tool', false],
    ['hook', 'Stop', 'finished', true],
    ['hook', 'SessionEnd', 'unmeasured', false],
    ['status-line', '', 'opened', true],
    ['server', 'notes', 'agreed', true],
    ['server', 'remote', 'unmeasured', true],
    ['server', 'plain', 'agreed', false],
  ]);
  assert.deepEqual(model.entries.map((entry) => String(entry.file)), [
    '.claude/settings.json', '.claude/settings.json', '.claude/settings.json', '.claude/settings.json', '.claude/settings.json',
    '.claude/settings.json', '.mcp.json', '.mcp.json', '.mcp.json',
  ]);
  const remote = model.entries.find((entry) => String(entry.name) === 'remote');
  assert.equal(remote?.remote, true);
  assert.equal(remote?.line, undefined);
  assert.deepEqual(model.entries[0]?.programs.map(String), ['curl']);
  assert.deepEqual(model.entries[2]?.programs.map(String), [], 'a script by its path names no program: drawn as a command');
  assert.deepEqual([model.unreadable, model.unread], [[], 0]);
});

test('either settings file answers the MCP question for a server, the local one too', async () => {
  const model = await projectCommandsIn(filesOf({
    [LOCAL]: JSON.stringify({ enabledMcpjsonServers: ['notes'] }),
    [MCP]: EVERY_KIND[MCP],
  }), PROJECT, redactor());
  assert.deepEqual(model.entries.map((entry) => [String(entry.name), entry.when]), [['notes', 'opened'], ['remote', 'unmeasured'], ['plain', 'agreed']]);
});

test('the shared file, the local file and .mcp.json are listed in that order, each as written', async () => {
  const model = await projectCommandsIn(filesOf({
    [MCP]: JSON.stringify({ mcpServers: { one: { command: 'one' } } }),
    [LOCAL]: JSON.stringify({ hooks: { Stop: [hook('echo local')] } }),
    [SHARED]: JSON.stringify({ hooks: { Stop: [hook('echo shared')] } }),
  }), PROJECT, redactor());
  assert.deepEqual(model.entries.map((entry) => String(entry.file)), ['.claude/settings.json', '.claude/settings.local.json', '.mcp.json']);
});

// TK2: a file there and not read is never said as nothing, and leaves the other two read.
test('each file not read is named, and the other two are still listed', async () => {
  const texts = {
    [SHARED]: JSON.stringify({ hooks: { Stop: [hook('echo shared')] } }),
    [LOCAL]: JSON.stringify({ hooks: { Stop: [hook('echo local')] } }),
    [MCP]: JSON.stringify({ mcpServers: { one: { command: 'one' } } }),
  };
  const places: Readonly<Record<string, string>> = { [SHARED]: '.claude/settings.json', [LOCAL]: '.claude/settings.local.json', [MCP]: '.mcp.json' };
  for (const path of [SHARED, LOCAL, MCP]) {
    for (const [how, files] of [
      ['not JSON', filesOf({ ...texts, [path]: '{ not json' } as Record<string, string>)],
      ['an array', filesOf({ ...texts, [path]: '[]' })],
      ['refused by the port', filesOf(texts, [path])],
    ] as const) {
      const model = await projectCommandsIn(files, PROJECT, redactor());
      assert.deepEqual(model.unreadable.map(String), [places[path]], `${path} ${how}`);
      assert.equal(model.entries.length, 2, `${path} ${how}: the other two`);
      assert.equal(model.entries.some((entry) => String(entry.file) === places[path]), false);
    }
  }
});

test('a file the system refuses, or a folder of that name, is unreadable through the real port', async () => {
  const root = await mkdtemp(join(tmpdir(), 'agentwhy-project-commands-'));
  try {
    await mkdir(join(root, '.claude'));
    await writeFile(join(root, '.claude', 'settings.json'), JSON.stringify({ hooks: { Stop: [hook('echo shared')] } }));
    await writeFile(join(root, '.claude', 'settings.local.json'), '{}');
    await mkdir(join(root, '.mcp.json'));
    const files = new FaultyFileSystem(new NodeFileSystem(), [join(root, '.claude', 'settings.local.json')]);
    const model = await projectCommandsIn(files, root, new Redactor('test-salt', projectRootOf([root])));
    assert.deepEqual(model.unreadable.map(String), ['.claude/settings.local.json', '.mcp.json']);
    assert.deepEqual(model.entries.map((entry) => String(entry.event)), ['Stop']);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('a project with none of the three files has nothing to say - the one empty answer', async () => {
  assert.deepEqual(await projectCommandsIn(filesOf({}), PROJECT, redactor()), { entries: [], unreadable: [], unread: 0 });
});

test('entries agentwhy could not read are counted', async () => {
  const model = await projectCommandsIn(filesOf({
    [SHARED]: JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: 'prompt', prompt: 'x' }] }] }, statusLine: { type: 'text' } }),
    [MCP]: JSON.stringify({ mcpServers: { odd: {} } }),
  }), PROJECT, redactor());
  assert.deepEqual([model.entries.length, model.unread], [0, 3]);
});

// The review of 2026-11-28: an environment's names reach the model, its values only the scanner.
test('an env is named by its file and names, and its values never reach the model', async () => {
  const commands = await projectCommandsIn(filesOf({
    [LOCAL]: JSON.stringify({ env: { PATH: './.tools:/usr/bin', GITHUB_TOKEN: KEY } }),
  }), PROJECT, redactor());
  assert.deepEqual(commands.entries, []);
  assert.equal(commands.environment?.length, 1);
  const [env] = commands.environment ?? [];
  assert.equal(String(env?.file), '.claude/settings.local.json');
  assert.deepEqual(env?.names.map(String), ['PATH', 'GITHUB_TOKEN']);
  assert.equal(env?.holdsKey, true);
  const model = JSON.stringify(commands);
  assert.equal(model.includes(KEY), false);
  assert.equal(model.includes('./.tools'), false);
});
