// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { FileAccessError } from '../../../../src/ports/file-access-error.ts';
import type { FileReader } from '../../../../src/ports/file-reader.ts';
import { cardServerIn, codexCardState, COPY_ENV, isCardRun, withCardServer, withoutCardServer } from '../../../../src/adapter/codex/settings/card-server.ts';

// `.ai/specs/2026-11-25-the-card-in-codex.md` CCX1, CCX4, CCX5, CCX6.
const RUN = ['npx', '-y', '@agentwhy/cli@1.2.3', 'cards'] as const;
const added = (toml: string, run: readonly string[] = RUN): string => {
  const edit = withCardServer(toml, run);
  assert.equal(edit.kind, 'edited');
  return edit.kind === 'edited' ? edit.text : '';
};
const out = (toml: string): string => {
  const edit = withoutCardServer(toml);
  return edit.kind === 'edited' ? edit.text : edit.reason;
};
const OTHERS = 'model = "x"\n\n[mcp_servers.buffer]\ncommand = "b"\n\n[hooks.state."/a:stop:0:0"]\ntrusted_hash = "sha256:1"\n';

test('the table is added at the end, read back as agentwhy\'s, and taken out to the byte', () => {
  for (const toml of ['', 'model = "x"', OTHERS, '# only a comment\n']) {
    const text = added(toml);
    assert.match(text, /\[mcp_servers\.agentwhy\]\n# agentwhy's card[^\n]*\ncommand = "npx"\nargs = \["-y", "@agentwhy\/cli@1\.2\.3", "cards"\]\nstartup_timeout_sec = 30\ntool_timeout_sec = 120\n$/);
    assert.deepEqual(cardServerIn(text), { kind: 'own', run: [...RUN], disabled: false });
    assert.equal(out(text), toml === '' || toml.endsWith('\n') ? toml : `${toml}\n`);
    assert.equal(added(text), text, 'a second run changes nothing');
  }
});

test('a newer agentwhy is written in place, and what else the person put there stays', () => {
  const held = added(OTHERS).replace('tool_timeout_sec = 120', 'tool_timeout_sec = 300\nenabled = false') + '\n[mcp_servers.agentwhy.tools.what_happened]\napproval_mode = "approve"\n\n[last]\na = 1\n';
  const newer = added(held, ['agentwhy', 'cards']);
  assert.match(newer, /command = "agentwhy"\nargs = \["cards"\]\nstartup_timeout_sec = 30\ntool_timeout_sec = 300\nenabled = false/);
  assert.deepEqual(cardServerIn(newer), { kind: 'own', run: ['agentwhy', 'cards'], disabled: true });
  // Left behind, its own sub-tables would be a server with no command, on which Codex does not start.
  const gone = out(newer);
  assert.doesNotMatch(gone, /agentwhy/);
  assert.match(gone, /\[last\]\na = 1\n$/);
});

test('a table a person wrote is theirs: never changed, never taken out', () => {
  const theirs = '[mcp_servers.agentwhy]\ncommand = "node"\nargs = ["/somewhere/cli.js", "cards"]\n';
  assert.deepEqual(cardServerIn(theirs), { kind: 'yours', disabled: false });
  assert.equal(cardServerIn(theirs + 'enabled = false\n').kind, 'yours');
  assert.equal(withCardServer(theirs, RUN).kind, 'unsafe');
  assert.equal(out(theirs), theirs);
});

test('a form a line edit cannot read is left alone and said', () => {
  for (const toml of [
    'mcp_servers = { agentwhy = { command = "x" } }\n', 'mcp_servers.agentwhy.command = "x"\n', '[mcp_servers]\nagentwhy = { command = "x" }\n',
    '[mcp_servers]\nagentwhy.command = "x"\n', '[mcp_servers."agentwhy"]\ncommand = "x"\n', "[mcp_servers.'agentwhy']\ncommand = \"x\"\n",
    '[mcp_servers.agentwhy.env]\nA = "1"\n', `${added('')}${added('')}`, '[[mcp_servers.agentwhy]]\ncommand = "x"\n', '[ mcp_servers . "agentwhy" ]\ncommand = "x"\n',
  ]) {
    assert.equal(cardServerIn(toml).kind, 'unsafe', toml);
    assert.equal(withCardServer(toml, RUN).kind, 'unsafe', toml);
    assert.equal(withoutCardServer(toml).kind, 'unsafe', toml);
  }
});

test('a name in a string or a comment, and another server\'s, is no table of agentwhy\'s', () => {
  for (const toml of ['note = """\n[mcp_servers.agentwhy]\n"""\n', '# [mcp_servers.agentwhy]\n', '[mcp_servers.agentwhy2]\ncommand = "x"\n', '[mcp_servers]\nother = { command = "x" }\n']) {
    assert.equal(cardServerIn(toml).kind, 'absent', toml);
    assert.equal(withoutCardServer(toml).kind, 'edited');
    assert.equal(out(added(toml)), toml);
  }
});

test('Codex writes the file too, and drops the comment: the table is still agentwhy\'s', () => {
  const rewritten = added('').split('\n').filter((line) => !line.startsWith('#')).join('\n').replace('= 30', '= 30.0').replace('= 120', '= 120.0');
  assert.deepEqual(cardServerIn(rewritten), { kind: 'own', run: [...RUN], disabled: false });
  assert.match(added(rewritten, ['agentwhy', 'cards']), /command = "agentwhy"/);
  assert.equal(out(rewritten), '');
});

test('only agentwhy in plain words is written or taken for its own', () => {
  for (const run of [['node', './cli.js', 'cards'], ['npx', '@someone/agentwhy', 'cards'], ['sh', '-c', 'agentwhy cards'], ['agentwhy', 'refuse'], ['a"b\n[x]', 'cards']]) {
    assert.equal(withCardServer('', run).kind, 'unsafe', run.join(' '));
    assert.equal(cardServerIn(`[mcp_servers.agentwhy]\ncommand = ${JSON.stringify(run[0])}\nargs = ${JSON.stringify(run.slice(1))}\nstartup_timeout_sec = 30\n`).kind, 'yours', run.join(' '));
  }
});

test('the state a page says: on, yours, off, and not known where the file could not be read for it', async () => {
  const state = (text: string | Error) => codexCardState({ readText: async () => { if (text instanceof Error) throw text; return text; } } as unknown as FileReader, '/Users/someone');
  assert.equal(await state(added('')), 'on');
  assert.equal(await state(`${added('')}enabled = false\n`), 'off');
  assert.equal(await state('[mcp_servers.agentwhy]\ncommand = "node"\n'), 'yours');
  assert.equal(await state('[mcp_servers.agentwhy]\ncommand = "node"\nenabled = false\n'), 'yours', 'theirs to turn on');
  assert.equal(await state('a = 1\n'), 'off');
  assert.equal(await state('mcp_servers = { agentwhy = {} }\n'), 'unknown');
  assert.equal(await state(new FileAccessError('not-found', 'x')), 'off');
  assert.equal(await state(new FileAccessError('unreadable', 'x')), 'unknown');
});

// The review of 2026-11-25.
test('what the person wrote after it, a comment or a table, stays to the byte', () => {
  const table = added('a = 1\n');
  for (const after of ['\n# my precious note\n# about z\n[z]\nb = 2\n', '\n# [mcp_servers.other]\n# command = "x"\n']) {
    assert.equal(out(table + after), `a = 1\n${after}`);
  }
  const crlf = added('a = 1\n').replaceAll('\n', '\r\n');
  assert.doesNotMatch(out(crlf), /agentwhy/);
});

test('a list written over several lines is no header, and hides none after it', () => {
  const lists = 'x = [\n  [1, 2],\n  ["]", \'[\'], # [\n]\n';
  assert.deepEqual(cardServerIn(added(lists)), { kind: 'own', run: [...RUN], disabled: false });
  assert.equal(out(added(lists)), lists);
  assert.equal(cardServerIn(`${lists}mcp_servers = { agentwhy = { command = "x" } }\n`).kind, 'unsafe');
  const held = added('') + 'extra = [\n  ["a"],\n]\n\n[z]\n';
  assert.equal(out(held), '\n[z]\n');
  for (const toml of ['x = [\n  """\n]\n""",\n]\n', 'x = [\n 1,\n']) assert.equal(withCardServer(toml, RUN).kind, 'unsafe', toml);
});

test('off is read however the key is written', () => {
  assert.equal(cardServerIn(`${added('')}"enabled" = false\n`).kind === 'own' && (cardServerIn(`${added('')}"enabled" = false\n`) as { disabled: boolean }).disabled, true);
});

// `2026-11-25-what-a-hook-runs.md` WR4, WR12: the card of a copy is an argv - Node, the copy's script and `cards` - with
// `NODE_OPTIONS` cleared in the table's `env`, since Codex starts a server with no shell to clear it in.
const NODE = '/opt/homebrew/bin/node';
const SCRIPT = "/Users/someone/Home Folder ą'x/.agentwhy/versions/@agentwhy/cli/0.11.0-3f9a1c2e/dist/cli.js";
const COPY_RUN = [NODE, SCRIPT, 'cards'] as const;

test("a copy's card is written as Node, its script and cards, with NODE_OPTIONS cleared, and read back as agentwhy's", () => {
  const edit = withCardServer('', COPY_RUN, COPY_ENV);
  assert.equal(edit.kind, 'edited');
  const text = edit.kind === 'edited' ? edit.text : '';
  assert.match(text, /\ncommand = "\/opt\/homebrew\/bin\/node"\nargs = \["\/Users\/someone\/Home Folder ą'x\/\.agentwhy\/versions\/@agentwhy\/cli\/0\.11\.0-3f9a1c2e\/dist\/cli\.js", "cards"\]\nenv = \{ NODE_OPTIONS = "" \}\nstartup_timeout_sec = 30\n/);
  assert.deepEqual(cardServerIn(text), { kind: 'own', run: [...COPY_RUN], env: { NODE_OPTIONS: '' }, disabled: false });
  assert.equal(isCardRun(COPY_RUN, COPY_ENV), true);
  const again = withCardServer(text, COPY_RUN, COPY_ENV);
  assert.equal(again.kind === 'edited' ? again.text : '', text, 'a second run changes nothing');
  assert.equal(out(text), '');

  // Codex may write the env as a table of its own: still agentwhy's.
  const subTable = text.replace('env = { NODE_OPTIONS = "" }\n', '').replace(/\n$/, '\n\n[mcp_servers.agentwhy.env]\nNODE_OPTIONS = ""\n');
  assert.deepEqual(cardServerIn(subTable), { kind: 'own', run: [...COPY_RUN], env: { NODE_OPTIONS: '' }, disabled: false });
  const kept = withCardServer(subTable, COPY_RUN, COPY_ENV);
  assert.equal(kept.kind === 'edited' ? kept.text : '', subTable, 'its env is not written twice');
  assert.equal(out(subTable), '');
});

test("a card moved between the copy and the published form gains or loses its env, and nothing else", () => {
  const published = added(OTHERS);
  const moved = withCardServer(published, COPY_RUN, COPY_ENV);
  const copied = moved.kind === 'edited' ? moved.text : '';
  assert.deepEqual(cardServerIn(copied), { kind: 'own', run: [...COPY_RUN], env: { NODE_OPTIONS: '' }, disabled: false });
  assert.equal(added(copied), published, 'back to npx: the env line goes');
  const subTable = copied.replace('env = { NODE_OPTIONS = "" }\n', '') + '\n[mcp_servers.agentwhy.env]\nNODE_OPTIONS = ""\n';
  assert.equal(cardServerIn(added(subTable)).kind, 'own');
  assert.doesNotMatch(added(subTable), /NODE_OPTIONS/, 'and its table of its own');
});

test("the copy's shell line is no card, and a table in any other form is the person's", () => {
  // The copy's command split as words: Codex would run `NODE_OPTIONS=` as a program.
  const line = ['NODE_OPTIONS=', `'${NODE}'`, `'${SCRIPT.replaceAll("'", "'\\''")}'`, 'cards'];
  assert.equal(isCardRun(line), false);
  assert.equal(withCardServer('', line).kind, 'unsafe');
  assert.equal(cardServerIn(`[mcp_servers.agentwhy]\ncommand = "NODE_OPTIONS="\nargs = ${JSON.stringify(line.slice(1))}\nstartup_timeout_sec = 30\n`).kind, 'yours');
  for (const [run, env] of [
    [COPY_RUN, undefined],
    [COPY_RUN, { NODE_OPTIONS: '--require /tmp/x.js' }],
    [[NODE, '/tmp/.agentwhy/versions/@agentwhy/cli/0.11.0-3f9a1c2e/dist/x.js', 'cards'], COPY_ENV],
    [[NODE, SCRIPT, 'refuse'], COPY_ENV],
    [['/tmp/x', SCRIPT, 'cards'], COPY_ENV],
  ] as const) {
    assert.equal(isCardRun(run, env), false, JSON.stringify([run, env]));
    const envLine = env === undefined ? '' : `env = { ${Object.entries(env).map(([key, value]) => `${key} = ${JSON.stringify(value)}`).join(', ')} }\n`;
    assert.equal(cardServerIn(`[mcp_servers.agentwhy]\ncommand = ${JSON.stringify(run[0])}\nargs = ${JSON.stringify(run.slice(1))}\n${envLine}startup_timeout_sec = 30\n`).kind, 'yours', JSON.stringify([run, env]));
  }
});

// Fix round 1: an `npx` card with an env the person added stays agentwhy's, as before the copy; a copy's card is agentwhy's with
// `NODE_OPTIONS = ""` among its env's keys; a card moved to the copy keeps the person's keys and sets `NODE_OPTIONS = ""`.
test("a card with the person's own env stays agentwhy's, and the env moves with it", () => {
  const theirs = added('').replace('startup_timeout_sec', 'env = { HTTPS_PROXY = "http://proxy:8080" }\nstartup_timeout_sec');
  assert.deepEqual(cardServerIn(theirs), { kind: 'own', run: [...RUN], env: { HTTPS_PROXY: 'http://proxy:8080' }, disabled: false });
  assert.equal(added(theirs), theirs, 'kept as it is');
  const odd = added('').replace('startup_timeout_sec', 'env = { DEPTH = 3 }\nstartup_timeout_sec');
  assert.equal(cardServerIn(odd).kind, 'own', 'an env in a form not read here: an npx card all the same');

  const moved = withCardServer(theirs, COPY_RUN, COPY_ENV);
  const copied = moved.kind === 'edited' ? moved.text : moved.reason;
  assert.match(copied, /\nenv = \{ HTTPS_PROXY = "http:\/\/proxy:8080", NODE_OPTIONS = "" \}\n/);
  assert.deepEqual(cardServerIn(copied), { kind: 'own', run: [...COPY_RUN], env: { HTTPS_PROXY: 'http://proxy:8080', NODE_OPTIONS: '' }, disabled: false });
  assert.equal(isCardRun(COPY_RUN, { HTTPS_PROXY: 'x', NODE_OPTIONS: '' }), true);
  assert.equal(added(copied), theirs, 'back to npx: the person\'s keys stay, NODE_OPTIONS goes');
  assert.equal(withCardServer(odd, COPY_RUN, COPY_ENV).kind, 'unsafe', 'an env not read here cannot be given NODE_OPTIONS');

  const subTable = `${added('').replace(/\n$/, '')}\n\n[mcp_servers.agentwhy.env]\nHTTPS_PROXY = "http://proxy:8080"\n`;
  const movedSub = withCardServer(subTable, COPY_RUN, COPY_ENV);
  const copiedSub = movedSub.kind === 'edited' ? movedSub.text : movedSub.reason;
  assert.deepEqual(cardServerIn(copiedSub), { kind: 'own', run: [...COPY_RUN], env: { HTTPS_PROXY: 'http://proxy:8080', NODE_OPTIONS: '' }, disabled: false });
  assert.equal(added(copiedSub).includes('NODE_OPTIONS'), false);
  assert.equal(cardServerIn(added(copiedSub)).kind, 'own');
});
