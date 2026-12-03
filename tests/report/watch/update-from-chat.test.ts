// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { test, type TestContext } from 'node:test';
import { strict as assert } from 'node:assert';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { SubagentWatch, type WatchOptions } from '../../../src/report/watch/subagent-watch.ts';
import { codexTurnFormat } from '../../../src/report/watch/codex-turn-format.ts';
import { NoticeWordsRenderer } from '../../../src/report/watch/render/notice-words.ts';
import { CodexTurnRefusals } from '../../../src/adapter/codex/hooks/stop-refusals.ts';
import { Redactor } from '../../../src/core/redaction/redactor.ts';
import { KeyMessageCheck } from '../../../src/message-check/key-message-check.ts';
import { OPEN_FROM_CHAT_SINCE, type OpenAsk } from '../../../src/open-from-chat/open-from-chat.ts';
import { UPDATE_FROM_CHAT_SINCE, UpdateFromChat, type ChatUpdater, type UpdateAsk } from '../../../src/open-from-chat/update-from-chat.ts';
import { NodeFileSystem } from '../../../src/infrastructure/node-file-system.ts';
import type { FileReader } from '../../../src/ports/file-reader.ts';
import { writeSession } from '../../helpers/synthetic-session.ts';
import { fixedInvocation } from '../../helpers/fixed-invocation.ts';

// `2026-11-25-update-agentwhy-from-the-chat.md` UF2-UF4: *update agentwhy* answered by the hook that answers *open agentwhy*.
const disk = new NodeFileSystem();
const STRIPE = ['sk', 'live', 'Q7mZp2Lx9TaV4cBn8RwE3yK'].join('_');
const watching = (command: string) => JSON.stringify({
  hooks: Object.fromEntries(['Stop', 'SubagentStop', 'UserPromptSubmit'].map((event) => [event, [{ hooks: [{ type: 'command', command }] }]])),
});
const RUNS_REFUSE = JSON.stringify({ hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'agentwhy refuse' }] }] } });
const pinned = (version: string, rest = '') => `npx @agentwhy/cli@${version} watch${rest}`;

interface World {
  readonly prompt: string;
  readonly cwd: string;
  readonly home?: string;
  readonly entryPoint?: string;
  readonly projectDirectory?: string;
  readonly options?: Partial<WatchOptions>;
  readonly codex?: { readonly transcript?: string };
  readonly note?: string;
  /** What the fake updater answers. */
  readonly answer?: string;
  /** UFD6: a clock that moves this far once any settings file has been read - back, where it is less than nothing. */
  readonly readsTake?: number;
  /** The updater the hook is given in place of the recording fake - a real one, over a fake fetch. */
  readonly updates?: ChatUpdater;
}

interface Sent {
  readonly output: string;
  readonly updated: readonly { readonly ask: UpdateAsk; readonly waitMs: number }[];
  readonly opened: readonly OpenAsk[];
  readonly reads: readonly string[];
}

async function sent(world: World): Promise<Sent> {
  const updated: { ask: UpdateAsk; waitMs: number }[] = [];
  const opened: OpenAsk[] = [];
  const reads: string[] = [];
  const home = world.home ?? '/Users/someone';
  let now = 1_000_000;
  const files: FileReader = {
    readText: async (path) => {
      reads.push(path);
      if (world.readsTake !== undefined && path.endsWith('.json')) now = 1_000_000 + world.readsTake;
      return disk.readText(path);
    },
    readLines: (path) => disk.readLines(path),
  };
  const text = JSON.stringify({
    hook_event_name: 'UserPromptSubmit', session_id: 's-1', prompt: world.prompt, cwd: world.cwd,
    ...(world.codex === undefined ? {} : { turn_id: 't', transcript_path: world.codex.transcript ?? null }),
  });
  let note = world.note;
  const watch = new SubagentWatch({
    source: { load: async () => undefined } as never,
    files,
    input: { readAll: async () => text },
    createRedactor: (root) => new Redactor('test', root, false),
    words: (wayIn) => new NoticeWordsRenderer(wayIn),
    notifier: { notify: async () => true },
    home,
    preferencesPath: join(home, 'notices.json'),
    store: { remember: async () => undefined, take: async () => [] } as never,
    invocation: fixedInvocation('agentwhy'),
    messages: new KeyMessageCheck({
      envBlocked: async () => false,
      memory: { keep: async () => undefined, take: async () => { const kept = note; note = undefined; return kept; }, wentBefore: async () => true, markWent: async () => undefined },
    }),
    opens: { answer: async (ask) => (opened.push(ask), 'OPENED') },
    updates: world.updates ?? { answer: async (ask, waitMs) => (updated.push({ ask, waitMs }), world.answer ?? 'UPDATED') },
    clock: () => now,
    ...(world.codex === undefined && world.entryPoint !== undefined ? { entryPoint: world.entryPoint } : {}),
    ...(world.projectDirectory === undefined ? {} : { projectDirectory: world.projectDirectory }),
    ...(world.codex === undefined ? {} : { turnFormat: codexTurnFormat(files, new CodexTurnRefusals(files), home) }),
  });
  return { output: (await watch.run(world.options ?? {})).output, updated, opened, reads };
}

const setUp = (t: TestContext, command = 'agentwhy watch') => writeSession(t, { '.claude/settings.local.json': watching(command) });
const rollout = (t: TestContext, meta: object) => writeSession(t, { 'rollout.jsonl': `${JSON.stringify({ type: 'session_meta', payload: meta })}\n` });
const ask = (folder: string, more: Partial<UpdateAsk> = {}): UpdateAsk => ({ folder, keptOff: folder, plugin: false, codex: false, olderCopy: false, ...more });

test('UF2, UF3: the phrase fetches the newest for the project, and its words go to the AI', async (t) => {
  const project = await setUp(t);
  const { output, updated, opened } = await sent({ prompt: 'update agentwhy', cwd: project, entryPoint: 'cli' });
  assert.equal(output, 'UPDATED');
  assert.deepEqual(updated.map((one) => one.ask), [ask(project)]);
  assert.deepEqual(opened, [], 'an update opens its page through the fetched release alone');
});

test('UF1: each language’s phrase is an update, and a longer message is none', async (t) => {
  const project = await setUp(t);
  for (const prompt of ['Upgrade agentwhy please.', 'zaktualizuj agentwhy', 'aktualisiere agentwhy bitte']) {
    assert.equal((await sent({ prompt, cwd: project, entryPoint: 'cli' })).updated.length, 1, prompt);
  }
  for (const prompt of ["update agentwhy's README", 'how do I update agentwhy', 'update agentwhy\nnow']) {
    const { output, updated, opened } = await sent({ prompt, cwd: project, entryPoint: 'cli' });
    assert.deepEqual([output, updated, opened], ['', [], []], prompt);
  }
});

test('UF2: a key beside the phrase is refused, and nothing is fetched', async (t) => {
  const project = await setUp(t);
  const { output, updated } = await sent({ prompt: `update agentwhy ${STRIPE}`, cwd: project, entryPoint: 'cli' });
  assert.equal((JSON.parse(output) as { decision: string }).decision, 'block');
  assert.deepEqual(updated, []);
});

test('UF2: nothing is fetched where no person is, or nobody is known to be', async (t) => {
  const project = await setUp(t);
  for (const entryPoint of ['sdk-cli', 'openbot', 'sdk-ts', undefined]) {
    const { output, updated } = await sent({ prompt: 'update agentwhy', cwd: project, ...(entryPoint === undefined ? {} : { entryPoint }) });
    assert.deepEqual([output, updated], ['', []], String(entryPoint));
  }
});

test('UF2: a Codex script, or a conversation with no record to read, fetches nothing', async (t) => {
  const project = await writeSession(t, { '.claude/settings.local.json': RUNS_REFUSE });
  const script = await rollout(t, { source: 'exec', originator: 'codex_exec' });
  for (const codex of [{ transcript: join(script, 'rollout.jsonl') }, { transcript: '/nowhere/rollout.jsonl' }, {}]) {
    const { output, updated } = await sent({ prompt: 'update agentwhy', cwd: project, codex });
    assert.deepEqual([output, updated], ['', []]);
  }
});

test('UF2 (PK10): what is kept from a refused message is said first', async (t) => {
  const project = await setUp(t);
  assert.equal((await sent({ prompt: 'update agentwhy', cwd: project, entryPoint: 'cli', note: 'KEPT' })).output, 'KEPT\n\nUPDATED');
});

test('UF2, focus 4: the computer’s copy leaves the update to a project’s own that knows it', async (t) => {
  for (const command of ['agentwhy watch', 'npx @agentwhy/cli watch', 'node /somewhere/dist/agentwhy/cli.js watch', pinned(UPDATE_FROM_CHAT_SINCE), pinned('0.12.3')]) {
    const project = await setUp(t, command);
    const { output, updated, opened } = await sent({ prompt: 'update agentwhy', cwd: project, entryPoint: 'cli', options: { everywhere: true } });
    assert.deepEqual([output, updated, opened], ['', [], []], command);
  }
});

test('UF2, focus 4: beside a project’s own pinned to the release of *open* the computer’s copy updates, while that one still opens agentwhy alone', async (t) => {
  const project = await setUp(t, pinned(OPEN_FROM_CHAT_SINCE));
  const world = { cwd: project, entryPoint: 'cli', options: { everywhere: true } } as const;
  const update = await sent({ ...world, prompt: 'update agentwhy', note: 'KEPT' });
  assert.equal(update.output, 'UPDATED', 'the kept note is the other copy’s to say');
  assert.deepEqual(update.updated.map((one) => one.ask), [ask(project, { olderCopy: true })]);
  const open = await sent({ ...world, prompt: 'open agentwhy' });
  assert.deepEqual([open.output, open.opened, open.updated], ['', [], []], 'a release of *open*, before *update*: it opens agentwhy itself');
  assert.deepEqual((await sent({ ...world, prompt: `update agentwhy ${STRIPE}` })).updated, [], 'the key check is the other copy’s');
});

test('UF2, focus 4: the plugin’s copy leaves it to the person’s own that knows the phrase, and answers beside an older one', async (t) => {
  const project = await writeSession(t, { 'README.md': 'nothing here' });
  for (const [version, updates] of [[UPDATE_FROM_CHAT_SINCE, 0], [OPEN_FROM_CHAT_SINCE, 1]] as const) {
    const home = await writeSession(t, { '.claude/settings.json': watching(pinned(version, ' --everywhere')) });
    const { updated } = await sent({ prompt: 'update agentwhy', cwd: project, home, entryPoint: 'claude-desktop', options: { everywhere: true, plugin: true } });
    assert.deepEqual(updated.map((one) => one.ask), updates === 0 ? [] : [ask(home, { keptOff: project, plugin: true, olderCopy: true })], version);
  }
});

test('UF2, UFD9: beside a project’s own pinned to the release of *open*, the plugin’s copy answers for it', async (t) => {
  const project = await setUp(t, pinned(OPEN_FROM_CHAT_SINCE));
  const { updated } = await sent({ prompt: 'update agentwhy', cwd: project, entryPoint: 'claude-desktop', options: { everywhere: true, plugin: true } });
  assert.deepEqual(updated.map((one) => one.ask), [ask(project, { plugin: true, olderCopy: true })]);
});

test('UF3: the project Claude Code names wins over the folder the message was written in, and no word of it reaches the fetch', async (t) => {
  const project = await setUp(t);
  const prompt = 'Update AgentWhy please!';
  const { updated } = await sent({ prompt, cwd: join(project, 'src'), projectDirectory: project, entryPoint: 'claude-vscode' });
  assert.deepEqual(updated, [{ ask: ask(project), waitMs: 15_000 }]);
  const { folder, keptOff, ...rest } = updated[0]?.ask ?? ask('');
  const handed = JSON.stringify([rest, updated[0]?.waitMs]).toLowerCase();
  for (const word of prompt.toLowerCase().replace(/[^a-z ]/g, '').split(' ')) assert.equal(handed.includes(word), false, word);
  assert.deepEqual([folder, keptOff], [project, project]);
});

test('UF3, UFD10: outside a set-up project it is the computer’s own page, the home, and the fetch keeps off the folder the message was written in', async (t) => {
  const bare = await writeSession(t, { 'README.md': 'nothing here' });
  for (const options of [{}, { everywhere: true }]) {
    const { updated } = await sent({ prompt: 'update agentwhy', cwd: bare, entryPoint: 'cli', options });
    assert.deepEqual(updated.map((one) => one.ask), [ask('/Users/someone', { keptOff: bare })], JSON.stringify(options));
  }
  // The final review's I1: written at the home itself, the folder kept off is the home, which `FetchedRun` reads as none.
  const home = await writeSession(t, { 'README.md': 'nothing here' });
  const atHome = await sent({ prompt: 'update agentwhy', cwd: home, home, entryPoint: 'cli' });
  assert.deepEqual(atHome.updated.map((one) => one.ask), [ask(home)]);
  // Claude Code's project folder, where it names one, is the conversation's folder over the message's.
  const inner = await sent({ prompt: 'update agentwhy', cwd: join(bare, 'src'), projectDirectory: bare, entryPoint: 'claude-vscode' });
  assert.deepEqual(inner.updated.map((one) => one.ask), [ask('/Users/someone', { keptOff: bare })]);
});

test('UF3, UFD10: in Codex outside a set-up project it is the home’s page, and the fetch keeps off the folder Codex works in', async (t) => {
  const bare = await writeSession(t, { 'README.md': 'nothing here' });
  const root = await rollout(t, { source: 'vscode', originator: 'Codex Desktop' });
  const { output, updated } = await sent({ prompt: 'update agentwhy', cwd: bare, codex: { transcript: join(root, 'rollout.jsonl') } });
  assert.equal(output, 'UPDATED');
  assert.deepEqual(updated.map((one) => one.ask), [ask('/Users/someone', { keptOff: bare, codex: true })]);
});

test('UF3: in Codex the project is the nearest set-up folder above, and Codex asked', async (t) => {
  const project = await writeSession(t, { '.claude/settings.local.json': RUNS_REFUSE, 'src/app.ts': '' });
  const root = await rollout(t, { source: 'vscode', originator: 'Codex Desktop' });
  const { output, updated } = await sent({ prompt: 'uaktualnij agentwhy', cwd: join(project, 'src'), codex: { transcript: join(root, 'rollout.jsonl') } });
  assert.equal(output, 'UPDATED');
  assert.deepEqual(updated.map((one) => one.ask), [ask(project, { codex: true })]);
});

test('UF2: where both phrases could be read, the update wins: it opens the page too', async (t) => {
  // `updateRequest` and `openRequest` share no message today; the order is what holds if they ever do.
  const project = await setUp(t);
  const { updated, opened } = await sent({ prompt: 'update agentwhy', cwd: project, entryPoint: 'cli' });
  assert.deepEqual([updated.length, opened.length], [1, 0]);
});

test('focus 1: a message that is no phrase reads no settings file past the step-aside, and reaches neither opener', async (t) => {
  const project = await setUp(t);
  const local = join(project, '.claude', 'settings.local.json');
  for (const prompt of ['hello', "update agentwhy's README"]) {
    const computer = await sent({ prompt, cwd: project, entryPoint: 'cli', options: { everywhere: true } });
    assert.deepEqual([computer.output, computer.opened, computer.updated], ['', [], []], prompt);
    assert.deepEqual(computer.reads, [local], `${prompt}: the step-aside's own read, and no other`);
    const own = await sent({ prompt, cwd: project, entryPoint: 'cli' });
    assert.deepEqual([own.output, own.opened, own.updated, own.reads], ['', [], [], []], prompt);
  }
  const home = await writeSession(t, { '.claude/settings.json': watching('agentwhy watch --everywhere') });
  const bare = await writeSession(t, { 'README.md': 'nothing here' });
  const plugin = await sent({ prompt: 'hello', cwd: bare, home, entryPoint: 'cli', options: { everywhere: true, plugin: true } });
  assert.deepEqual([plugin.output, plugin.opened, plugin.updated], ['', [], []]);
  const decision = [join(bare, '.claude', 'settings.local.json'), join(bare, '.claude', 'settings.json'), join(home, '.claude', 'settings.json')];
  assert.deepEqual(plugin.reads, decision, 'the plugin’s step-aside asks the project, then the person’s file, and nothing after');
});

test('UFD6: the 15 s are counted from the match, the step-aside’s reads included', async (t) => {
  const project = await setUp(t, pinned(OPEN_FROM_CHAT_SINCE));
  const { updated } = await sent({ prompt: 'update agentwhy', cwd: project, entryPoint: 'cli', options: { everywhere: true }, readsTake: 4_000 });
  assert.deepEqual(updated.map((one) => one.waitMs), [11_000]);
  const late = await sent({ prompt: 'update agentwhy', cwd: project, entryPoint: 'cli', options: { everywhere: true }, readsTake: 20_000 });
  assert.deepEqual(late.updated.map((one) => one.waitMs), [0], 'never less than nothing');
});

test('UF4: whatever the fetch answers, no settings file changes', async (t) => {
  const project = await writeSession(t, {
    '.claude/settings.local.json': watching(pinned(OPEN_FROM_CHAT_SINCE)),
    '.claude/settings.json': RUNS_REFUSE,
  });
  const home = await writeSession(t, { '.claude/settings.json': watching(pinned(OPEN_FROM_CHAT_SINCE, ' --everywhere')) });
  const paths = [join(project, '.claude', 'settings.local.json'), join(project, '.claude', 'settings.json'), join(home, '.claude', 'settings.json')];
  const before = await Promise.all(paths.map((path) => readFile(path)));
  const answers = ['UPDATED', '', 'agentwhy could not be fetched', '{"decision":"block"}'];
  for (const answer of answers) {
    for (const options of [{}, { everywhere: true }, { everywhere: true, plugin: true }]) {
      await sent({ prompt: 'update agentwhy', cwd: project, home, entryPoint: 'cli', options, answer });
    }
  }
  const after = await Promise.all(paths.map((path) => readFile(path)));
  for (const [index, path] of paths.entries()) assert.ok(before[index]?.equals(after[index] ?? Buffer.alloc(0)), path);
});

test('UFD6: a clock that steps back never gives more than the 15 s', async (t) => {
  const project = await setUp(t, pinned(OPEN_FROM_CHAT_SINCE));
  const { updated } = await sent({ prompt: 'update agentwhy', cwd: project, entryPoint: 'cli', options: { everywhere: true }, readsTake: -60_000 });
  assert.deepEqual(updated.map((one) => one.waitMs), [15_000]);
});

// UFD9 as the coordinator ruled it: a project's own copy pinned before the phrase on any event, a project set up before PK7 too.
const stopOnly = (version: string) => JSON.stringify({
  hooks: Object.fromEntries(['Stop', 'SubagentStop'].map((event) => [event, [{ hooks: [{ type: 'command', command: pinned(version) }] }]])),
});

test('UFD9: beside a project’s own copy on Stop and SubagentStop alone, pinned before the phrase, the copy that answers says so', async (t) => {
  for (const [version, older] of [['0.9.0', true], [UPDATE_FROM_CHAT_SINCE, false]] as const) {
    const project = await writeSession(t, { '.claude/settings.local.json': stopOnly(version) });
    const plugin = await sent({ prompt: 'update agentwhy', cwd: project, entryPoint: 'claude-desktop', options: { everywhere: true, plugin: true } });
    assert.deepEqual(plugin.updated.map((one) => one.ask), [ask(project, { plugin: true, olderCopy: older })], `plugin, ${version}`);
    const computer = await sent({ prompt: 'update agentwhy', cwd: project, entryPoint: 'cli', options: { everywhere: true } });
    assert.deepEqual(computer.updated.map((one) => one.ask), [ask(project, { olderCopy: older })], `computer, ${version}`);
  }
});

test('UFD9, focus 1: beside that copy, a message that is no phrase - or asks for the page - reads no file to learn it', async (t) => {
  const project = await writeSession(t, { '.claude/settings.local.json': stopOnly('0.9.0') });
  const local = join(project, '.claude', 'settings.local.json');
  const shared = join(project, '.claude', 'settings.json');
  const hello = await sent({ prompt: 'hello', cwd: project, entryPoint: 'claude-desktop', options: { everywhere: true, plugin: true } });
  assert.deepEqual([hello.output, hello.reads], ['', [local, shared, '/Users/someone/.claude/settings.json']], 'the step-aside’s own reads, and no other');
  const open = await sent({ prompt: 'open agentwhy', cwd: project, entryPoint: 'claude-desktop', options: { everywhere: true, plugin: true } });
  const update = await sent({ prompt: 'update agentwhy', cwd: project, entryPoint: 'claude-desktop', options: { everywhere: true, plugin: true } });
  const more = update.reads.slice(open.reads.length);
  assert.deepEqual(update.reads.slice(0, open.reads.length), open.reads);
  assert.ok(more.length > 0 && more.every((path) => path === local || path === shared), 'only an update asks the project’s files again');
});

// UFD9 as the maintainer decided it on 2026-11-28 (the final review's I3): the plugin's copy beside a project's own pinned before the
// phrase fetches the newest exactly as any copy does - no `--plugin` - and its words add where the plugin itself is updated.
test('UFD9: the plugin’s copy beside an older copy of the project’s fetches the brief’s line, and says where the plugin is updated', async (t) => {
  const project = await writeSession(t, { '.claude/settings.local.json': stopOnly('0.9.0') });
  const fetched: { readonly args: readonly string[]; readonly keptOff: readonly string[] }[] = [];
  const updates = new UpdateFromChat({
    fetch: { latest: async (args, keptOff) => (fetched.push({ args, keptOff }), { ended: true, exitCode: 0, output: 'update: 0.9.0 -> 0.11.0\nOpened: http://127.0.0.1:43123/tok/index.html\n' }) },
    clock: () => 0,
  });
  const { output } = await sent({ prompt: 'update agentwhy', cwd: project, entryPoint: 'claude-desktop', options: { everywhere: true, plugin: true }, updates });
  assert.deepEqual(fetched, [{ args: ['start', '--detach', '--setup-first', '--quiet', '--update-asked', '--project', project], keptOff: [project] }]);
  assert.match(output, /agentwhy 0\.11\.0 is ready at that address/);
  assert.match(output, /plugin itself is updated in Claude Code - the Plugins window in the desktop app, or \/plugin in a terminal/);
  const level = await writeSession(t, { '.claude/settings.local.json': stopOnly(UPDATE_FROM_CHAT_SINCE) });
  fetched.length = 0;
  const said = await sent({ prompt: 'update agentwhy', cwd: level, entryPoint: 'claude-desktop', options: { everywhere: true, plugin: true }, updates });
  assert.deepEqual(fetched, [], 'beside no older copy the plugin’s copy fetches nothing');
  assert.match(said.output, /could not update its Claude Code plugin from here/);
});
