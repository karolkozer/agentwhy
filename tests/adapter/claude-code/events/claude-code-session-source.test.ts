// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ClaudeCodeSessionSource } from '../../../../src/adapter/claude-code/events/claude-code-session-source.ts';
import { placeholderWriteRefusal } from '../../../../src/key-swap/render/key-swap-words.ts';
import { ClaudeCodeSessionDiscovery } from '../../../../src/adapter/claude-code/discovery/claude-code-session-discovery.ts';
import type { SessionModel } from '../../../../src/core/session-model.ts';
import { NodeFileSystem } from '../../../../src/infrastructure/node-file-system.ts';
import type { Counts } from '../../../../src/shared/counter.ts';
import { CANARY_MARKER } from '../../../helpers/canary.ts';
import { FaultyFileSystem } from '../../../helpers/faulty-file-system.ts';
import { ONWARD_SECRET, ONWARD_SESSION_ID, onwardSessionFiles } from '../../../helpers/onward-session.ts';
import { loadOracle } from '../../../helpers/oracle.ts';
import { jsonl, writeSession } from '../../../helpers/synthetic-session.ts';

const files = new NodeFileSystem();
const source = new ClaudeCodeSessionSource({ discovery: new ClaudeCodeSessionDiscovery(files), files });
const oracle = loadOracle();

function fixture(path: string): string {
  return fileURLToPath(new URL(`../../../fixtures/${path}`, import.meta.url));
}

function read(path: string): Promise<SessionModel> {
  return source.read(fixture(path));
}

function toolCounts(model: SessionModel, ofMainAgent: boolean): Counts {
  const counts: Record<string, number> = {};
  for (const event of model.events) {
    if ((event.agentId === model.sessionId) !== ofMainAgent) continue;
    counts[event.toolName] = (counts[event.toolName] ?? 0) + 1;
  }
  return counts;
}

const CORPUS = `redacted/${oracle.source.sessionId}`;

// The assertion table of the parent plan, on the committed corpus.

test('the corpus yields 15 delegations, each with a prompt, a type and a depth', async () => {
  const model = await read(CORPUS);

  assert.equal(model.delegations.length, 15);
  for (const delegation of model.delegations) {
    assert.ok(delegation.prompt !== undefined && delegation.prompt.length > 0, delegation.id);
    assert.ok(delegation.requestedType !== undefined, delegation.id);
    assert.ok(delegation.depth !== undefined, delegation.id);
    assert.ok(delegation.childAgentId !== undefined, 'every delegation joins to the agent it started');
  }
  assert.deepEqual(
    [...new Set(model.delegations.map((delegation) => delegation.depth))],
    [1],
    'this session has no nesting',
  );
});

test('the corpus yields 5 blocked events, 2 in the session and 3 in subagents', async () => {
  const model = await read(CORPUS);
  const blocked = model.events.filter((event) => event.outcome === 'blocked');

  assert.equal(blocked.length, 5);
  assert.equal(blocked.filter((event) => event.agentId === model.sessionId).length, 2);
  assert.equal(blocked.filter((event) => event.agentId !== model.sessionId).length, 3);
});

test('the corpus leaves no relation unresolved and no call unanswered', async () => {
  const model = await read(CORPUS);

  assert.deepEqual(model.gaps, [], 'a complete session has nothing to report as missing');
  assert.equal(model.completeness, 'complete');
  assert.equal(model.events.filter((event) => event.outcome === 'unknown').length, 0);
});

test('the corpus yields one event per call, and the tool counts of the oracle', async () => {
  const model = await read(CORPUS);
  const { relations } = oracle;

  assert.equal(model.events.length, Number(relations.toolUseBlocksMain) + Number(relations.toolUseBlocksSubagents));
  assert.deepEqual(toolCounts(model, true), oracle.tools.main);
  assert.deepEqual(toolCounts(model, false), oracle.tools.subagents);
  assert.equal(model.agents.length, 16, 'the session itself plus its 15 subagents');
});

test('every agent of the corpus is the one its delegation named', async () => {
  const model = await read(CORPUS);

  for (const delegation of model.delegations) {
    const agent = model.agents.find((candidate) => candidate.id === delegation.childAgentId);
    assert.ok(agent !== undefined, delegation.id);
    assert.equal(agent.startedBy, delegation.id);
    assert.equal(agent.type, delegation.requestedType);
  }
});

// The cases the redacted corpus does not contain.

test('a truncated record is a named gap, and the events around it survive', async () => {
  const model = await read('synthetic/truncated-transcript/synthetic-truncated');

  assert.equal(model.completeness, 'partial');
  assert.deepEqual(model.gaps, [{ kind: 'record-damaged', agentId: model.sessionId }]);
});

test('a nested delegation hangs off the agent that made it, not off the session', async () => {
  const model = await read('synthetic/nested-delegation/synthetic-nested');
  const [outer, inner] = [
    model.delegations.find((delegation) => delegation.parentAgentId === model.sessionId),
    model.delegations.find((delegation) => delegation.parentAgentId !== model.sessionId),
  ];

  assert.equal(model.delegations.length, 2);
  assert.equal(outer?.depth, 2, 'the depth the index states, not one counted down the tree');
  assert.equal(outer?.childAgentId, 'a1111111111111111');
  assert.equal(inner?.parentAgentId, 'a1111111111111111', 'the nested delegation belongs to the subagent');
  assert.equal(inner?.completeness, 'unresolved', 'its own agent was never indexed');

  const nestedCall = model.events.find((event) => event.id === inner?.id);
  assert.equal(nestedCall?.outcome, 'unknown', 'a call with no result is unknown, never assumed to have worked');
  assert.ok(model.gaps.some((gap) => gap.kind === 'result-missing'));
});

test('a delegation whose transcript is missing keeps the delegation and loses only its actions', async () => {
  const model = await read('synthetic/missing-subagent-transcript/synthetic-missing-transcript');

  assert.equal(model.delegations.length, 1);
  assert.equal(model.delegations[0]?.childAgentId, 'a2222222222222222');
  assert.equal(model.events.filter((event) => event.agentId === 'a2222222222222222').length, 0);
  assert.deepEqual(model.gaps, [{ kind: 'source-missing', agentId: 'a2222222222222222' }]);
});

test('a result pointing at a spilled file that is gone is unknown, not a quiet success', async () => {
  const model = await read('synthetic/missing-spilled-result/synthetic-missing-spill');

  assert.equal(model.events.length, 1);
  assert.equal(model.events[0]?.outcome, 'unknown');
  assert.ok(model.gaps.some((gap) => gap.kind === 'spilled-result-missing'));
});

test('an unknown denial kind is unknown, never blocked', async () => {
  const model = await read('synthetic/unknown-denial-kind/synthetic-unknown-denial');

  assert.equal(model.events[0]?.outcome, 'unknown');
  assert.equal(model.events[0]?.result?.denialKind, 'sandbox-rule', 'the value is kept, not mapped to a known one');
  assert.equal(model.events[0]?.result?.refusedBy, undefined, 'and it names nobody');
});

// who-stopped-it WS1, WS2, contract v14: a call auto mode's classifier refused did not run, and the reviewer refused it;
// a call the person turned down is a value seen and not yet known (WSB1), so its outcome stays unknown.
test('a call auto mode refused is blocked by the reviewer, and one the person turned down is still unknown', async () => {
  const model = await read('synthetic/stopped-by-auto-mode/synthetic-stopped-by-auto-mode');

  assert.deepEqual(model.events.map((event) => event.outcome), ['blocked', 'unknown']);
  assert.deepEqual(model.events.map((event) => event.result?.denialKind), ['automode-blocked', 'user-rejected']);
  assert.deepEqual(model.events.map((event) => event.result?.refusedBy), ['reviewer', undefined]);
  assert.ok(model.gaps.some((gap) => gap.kind === 'outcome-unrecognised'), 'the unknown value is a gap, as before');
});

// The invariant of architecture note 3, as a test that can fail. The model holds no timestamp at all, so
// reversing every one of them must change nothing. It guards against a later change that starts ordering or
// joining by time - which is silently wrong exactly when agents run in parallel, the normal case here.
test('reversing every timestamp changes nothing in the model', async (t) => {
  const stamped = (at: string, record: object) => ({ ...record, timestamp: at });
  const session = (times: readonly string[]) => ({
    'shuffled.jsonl': jsonl(
      stamped(times[0] ?? '', {
        type: 'assistant',
        isSidechain: false,
        uuid: '11111111-1111-4111-8111-111111111111',
        message: {
          role: 'assistant',
          content: [
            { type: 'tool_use', id: 'toolu_01TIMEAAAAAAAAAAAAAAAAAA', name: 'Read', input: { file_path: '/a' } },
          ],
        },
      }),
      stamped(times[1] ?? '', {
        type: 'user',
        isSidechain: false,
        message: {
          role: 'user',
          content: [{ type: 'tool_result', tool_use_id: 'toolu_01TIMEAAAAAAAAAAAAAAAAAA', content: 'first' }],
        },
      }),
      stamped(times[2] ?? '', {
        type: 'assistant',
        isSidechain: false,
        uuid: '22222222-2222-4222-8222-222222222222',
        message: {
          role: 'assistant',
          content: [{ type: 'tool_use', id: 'toolu_01TIMEBBBBBBBBBBBBBBBBBB', name: 'Bash', input: { command: 'ls' } }],
        },
      }),
    ),
  });
  const ascending = await writeSession(t, session(['2026-09-13T10:00:00Z', '2026-09-13T10:00:01Z', '2026-09-13T10:00:02Z']));
  const descending = await writeSession(t, session(['2026-09-13T10:00:02Z', '2026-09-13T10:00:01Z', '2026-09-13T10:00:00Z']));

  // Without this, a mistake in the fixtures would make the test vacuous rather than failing.
  assert.notEqual(
    await readFile(join(ascending, 'shuffled.jsonl'), 'utf8'),
    await readFile(join(descending, 'shuffled.jsonl'), 'utf8'),
    'the two sessions must actually differ',
  );

  const before = await source.read(join(ascending, 'shuffled.jsonl'));
  const after = await source.read(join(descending, 'shuffled.jsonl'));

  // Only the times themselves differ (the report page spec M4): they are read for display, and nothing else moves.
  const withoutTimes = (value: unknown): unknown => JSON.parse(JSON.stringify(value, (key, field) => (key === 'at' ? undefined : field)));
  assert.deepEqual(withoutTimes({ ...after, sessionId: '' }), withoutTimes({ ...before, sessionId: '' }));
  assert.deepEqual(before.events.map((event) => event.sequence), [1, 2], 'order comes from the records, not the clock');
  assert.deepEqual(before.events.map((event) => event.evidence.at), [Date.parse('2026-09-13T10:00:00Z'), Date.parse('2026-09-13T10:00:02Z')]);
  assert.deepEqual(after.events.map((event) => event.evidence.at), [Date.parse('2026-09-13T10:00:02Z'), Date.parse('2026-09-13T10:00:00Z')], 'shown as written, never corrected');
});

// M4, `line-timestamp`: a line with no time, or with one that does not parse, has no time - never a guessed one.
test('a line without a readable timestamp has no time, and is never given one', async (t) => {
  const call = (id: string, timestamp?: unknown) => ({
    type: 'assistant', isSidechain: false, ...(timestamp === undefined ? {} : { timestamp }),
    message: { role: 'assistant', content: [{ type: 'tool_use', id, name: 'Bash', input: { command: 'ls' } }] },
  });
  const root = await writeSession(t, {
    'times.jsonl': jsonl(
      call('toolu_01TIMECCCCCCCCCCCCCCCCCC'),
      call('toolu_01TIMEDDDDDDDDDDDDDDDDDD', 'yesterday'),
      call('toolu_01TIMEEEEEEEEEEEEEEEEEEE', 1726221600000),
      call('toolu_01TIMEFFFFFFFFFFFFFFFFFF', '2026-09-13T10:00:00.000Z'),
    ),
  });
  const model = await source.read(join(root, 'times.jsonl'));
  assert.deepEqual(model.events.map((event) => event.evidence.at), [undefined, undefined, undefined, Date.parse('2026-09-13T10:00:00.000Z')]);
});

test('a denial marker beside two results refuses to name either call', async (t) => {
  const root = await writeSession(t, {
    'two-results.jsonl': jsonl(
      {
        type: 'assistant',
        isSidechain: false,
        uuid: '33333333-3333-4333-8333-333333333333',
        message: {
          role: 'assistant',
          content: [
            { type: 'tool_use', id: 'toolu_01PAIRAAAAAAAAAAAAAAAAAA', name: 'Read', input: { file_path: '/secret' } },
            { type: 'tool_use', id: 'toolu_01PAIRBBBBBBBBBBBBBBBBBB', name: 'Bash', input: { command: 'ls' } },
          ],
        },
      },
      {
        type: 'user',
        isSidechain: false,
        toolDenialKind: 'permission-rule',
        message: {
          role: 'user',
          content: [
            { type: 'tool_result', tool_use_id: 'toolu_01PAIRAAAAAAAAAAAAAAAAAA', content: 'refused' },
            { type: 'tool_result', tool_use_id: 'toolu_01PAIRBBBBBBBBBBBBBBBBBB', content: 'a.txt b.txt' },
          ],
        },
      },
    ),
  });

  const model = await source.read(join(root, 'two-results.jsonl'));

  assert.deepEqual(model.events.map((event) => event.outcome), ['unknown', 'unknown']);
  assert.equal(model.events.filter((event) => event.outcome === 'blocked').length, 0, 'no call is named refused');
  assert.equal(model.completeness, 'unresolved');
});

// Measured 2026-09-24: a Read a deny rule refuses comes back as the tool's own error, with no `toolDenialKind` on the
// record. It was read as a call that ran, and the page said "only saw a name" of a file a rule had kept out.
test('a Read a deny rule refused is blocked, although the record carries no denial marker', async (t) => {
  const refusal = '<tool_use_error>File is in a directory that is denied by your permission settings.</tool_use_error>';
  const root = await writeSession(t, {
    'refused-read.jsonl': jsonl(
      {
        type: 'assistant',
        isSidechain: false,
        uuid: '44444444-4444-4444-8444-444444444444',
        message: {
          role: 'assistant',
          content: [
            { type: 'tool_use', id: 'toolu_01READAAAAAAAAAAAAAAAAAA', name: 'Read', input: { file_path: '/work/app/.env' } },
            { type: 'tool_use', id: 'toolu_01READBBBBBBBBBBBBBBBBBB', name: 'Read', input: { file_path: '/work/app/notes.md' } },
          ],
        },
      },
      {
        type: 'user',
        isSidechain: false,
        message: {
          role: 'user',
          content: [
            { type: 'tool_result', tool_use_id: 'toolu_01READAAAAAAAAAAAAAAAAAA', content: refusal, is_error: true },
            // The same words in a file's text are the file's text, not a refusal.
            { type: 'tool_result', tool_use_id: 'toolu_01READBBBBBBBBBBBBBBBBBB', content: refusal },
          ],
        },
      },
    ),
  });

  const model = await source.read(join(root, 'refused-read.jsonl'));

  assert.deepEqual(model.events.map((event) => event.outcome), ['blocked', 'succeeded']);
  assert.equal(model.events[0]?.result?.denialKind, 'permission-rule');
  assert.equal(model.events[0]?.result?.refusedBy, 'rule');
});

// An unreadable directory is not an empty one. Reporting the spilled file as missing would name the wrong cause
// and point the reader at the transcript instead of at the permissions.
test('a tool-results directory that cannot be listed is a source gap, not a missing spill', async (t) => {
  const root = await writeSession(t, {
    'locked.jsonl': jsonl({
      type: 'user',
      isSidechain: false,
      message: {
        role: 'user',
        content: [{ type: 'tool_result', tool_use_id: 'toolu_01LOCKAAAAAAAAAAAAAAAAAA', content: 'see tool-results/x.txt' }],
      },
    }),
    'locked/tool-results/x.txt': 'spilled',
  });
  const locked = new FaultyFileSystem(files, [join(root, 'locked', 'tool-results')]);
  const blind = new ClaudeCodeSessionSource({ discovery: new ClaudeCodeSessionDiscovery(locked), files: locked });

  const model = await blind.read(join(root, 'locked'));

  assert.ok(model.gaps.some((gap) => gap.kind === 'source-missing'), 'the unusable directory is named');
  assert.equal(model.gaps.filter((gap) => gap.kind === 'spilled-result-missing').length, 0);
});

// Without the main transcript there is no session to report on, which is a different thing from a session with
// holes in it - and the difference is what stops a typo'd path from reading as a clean bill of health.
test('a missing main transcript is its own gap, not just a missing source', async () => {
  const model = await read('synthetic/nested-delegation/does-not-exist');

  assert.deepEqual(model.gaps, [{ kind: 'session-missing' }]);
  assert.deepEqual(model.events, []);
});

// A tool named after something on Object.prototype used to come back "known" with a profile of no keys at all,
// and the scan then threw, taking the whole report with it.
test('a tool named like a prototype member is unknown, not a crash', async (t) => {
  const root = await writeSession(t, {
    'proto.jsonl': jsonl({
      type: 'assistant',
      isSidechain: false,
      message: {
        role: 'assistant',
        content: [{ type: 'tool_use', id: 'toolu_01PROTOaaaaaaaaaaaaaaaa', name: 'constructor', input: { path: '/x/.env' } }],
      },
    }),
  });

  const model = await source.read(join(root, 'proto.jsonl'));

  assert.equal(model.events.length, 1);
  assert.equal(model.events[0]?.toolKnown, false);
  assert.deepEqual(model.events[0]?.targets, ['/x/.env'], 'an unknown tool has its whole input searched');
});

// what-came-back R1: a delegated agent's report is text it wrote, and the model now holds what agents wrote.
test("every agent's text blocks are its messages, with where each was written", async () => {
  const model = await read(CORPUS);
  const ofSession = model.messages.filter((message) => message.agentId === model.sessionId);

  assert.equal(ofSession.filter((message) => message.kind === 'said').length, 129);
  assert.equal(ofSession.filter((message) => message.kind === 'reasoning').length, 160, 'what it worked out is its own kind');
  assert.equal(model.messages.filter((message) => message.agentId !== model.sessionId && message.kind === 'said').length, 20);
  for (const message of model.messages) {
    assert.equal(message.evidence.source.kind, message.agentId === model.sessionId ? 'main' : 'agent');
    assert.ok(message.evidence.record > 0);
  }
});

test('a user line that carries text is not a message of any agent', async (t) => {
  const root = await writeSession(t, {
    'words.jsonl': jsonl(
      { type: 'user', isSidechain: false, message: { role: 'user', content: [{ type: 'text', text: 'what broke?' }] } },
      { type: 'assistant', isSidechain: false, message: { role: 'assistant', content: [{ type: 'text', text: 'the webhook' }] } },
    ),
  });

  const model = await source.read(join(root, 'words.jsonl'));

  assert.deepEqual(model.messages.map((message) => message.text), ['the webhook']);
  assert.deepEqual(model.messages[0]?.evidence, { source: { kind: 'main' }, record: 2 });
});

// what-came-back R1b: a delegating result is a list of text blocks, and held encoded its line breaks were escapes.
test('a result that is a list of text blocks is read as its words, and any other structure stays as written', async (t) => {
  const call = (id: string) => ({
    type: 'assistant', isSidechain: false,
    message: { role: 'assistant', content: [{ type: 'tool_use', id, name: 'Bash', input: { command: 'true' } }] },
  });
  const answer = (id: string, content: unknown) => ({
    type: 'user', isSidechain: false,
    message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content }] },
  });
  const root = await writeSession(t, {
    'blocks.jsonl': jsonl(
      call('toolu_01TEXTBLOCKSAAAAAAAAAAAA'),
      answer('toolu_01TEXTBLOCKSAAAAAAAAAAAA', [{ type: 'text', text: 'first line' }, { type: 'text', text: 'second line' }]),
      call('toolu_01MIXEDBLOCKSAAAAAAAAAAA'),
      answer('toolu_01MIXEDBLOCKSAAAAAAAAAAA', [{ type: 'text', text: 'words' }, { type: 'image', source: {} }]),
    ),
  });

  const model = await source.read(join(root, 'blocks.jsonl'));

  assert.deepEqual(model.events.map((event) => event.result?.content), [
    'first line\nsecond line',
    JSON.stringify([{ type: 'text', text: 'words' }, { type: 'image', source: {} }]),
  ]);
});

// why-this-call R1 and R4: what an agent works out before it calls is its own kind of words, and a line may carry
// both kinds, in the order they were written.
test('a reasoning block is a message of its own kind, and both kinds keep their order', async (t) => {
  const root = await writeSession(t, {
    'thought.jsonl': jsonl(
      {
        type: 'assistant',
        isSidechain: false,
        message: {
          role: 'assistant',
          content: [
            { type: 'thinking', thinking: 'the webhook signs with a secret; find where it is set', signature: 'sig' },
            { type: 'text', text: 'Looking for the secret.' },
          ],
        },
      },
      {
        type: 'assistant',
        isSidechain: false,
        message: { role: 'assistant', content: [{ type: 'tool_use', id: 'toolu_01THOUGHTAAAAAAAAAAAAAA', name: 'Bash', input: { command: 'grep -rn SECRET apps' } }] },
      },
    ),
  });

  const model = await source.read(join(root, 'thought.jsonl'));

  assert.deepEqual(
    model.messages.map((message) => [message.kind, message.evidence.record]),
    [['reasoning', 1], ['said', 1]],
  );
});

// where-the-value-went R1, R2 and R5: an agent started in the background answers with a launch notice, and its report
// is a notification delivered later on a user line. The queued copy of the same words delivers nothing.
test('a report delivered on a user line joins the delegation it names, and a launch notice is marked', async (t) => {
  const root = await writeSession(t, onwardSessionFiles('background'));

  const model = await source.read(join(root, `${ONWARD_SESSION_ID}.jsonl`));
  const [finder, reviewer] = model.delegations;

  assert.equal(model.delegations.length, 2);
  assert.equal(finder?.reports.length, 1, 'the queued line and the delivery hold the same words; only the delivery counts');
  assert.match(finder?.reports[0]?.content ?? '', /^<task-notification>[\s\S]*<\/task-notification>$/);
  assert.ok(finder?.reports[0]?.content.includes(ONWARD_SECRET), 'the report is held as written, raw, as a result is');
  assert.equal(finder?.reports[0]?.evidence.record, 4);
  assert.equal(reviewer?.reports.length, 1, 'words in text blocks are read as well as a string');
  assert.deepEqual(
    model.events.filter((event) => event.result?.launchNotice === true).map((event) => event.id),
    [finder?.id, reviewer?.id],
  );
  assert.equal(model.delegations.flatMap((delegation) => delegation.reports).length, 2, 'a background command reports nothing to a delegation');
});

test('a launch notice on a record holding two results is attributed to neither', async (t) => {
  const agent = (id: string): object => ({ type: 'tool_use', id, name: 'Agent', input: { prompt: 'p', description: 'd', subagent_type: 'Explore' } });
  const root = await writeSession(t, {
    'two.jsonl': jsonl(
      { type: 'assistant', isSidechain: false, message: { role: 'assistant', content: [agent('toolu_01TWOAAAAAAAAAAAAAAAAAAA'), agent('toolu_01TWOBBBBBBBBBBBBBBBBBBB')] } },
      {
        type: 'user',
        isSidechain: false,
        toolUseResult: { status: 'async_launched', isAsync: true },
        message: {
          role: 'user',
          content: [
            { type: 'tool_result', tool_use_id: 'toolu_01TWOAAAAAAAAAAAAAAAAAAA', content: 'launched' },
            { type: 'tool_result', tool_use_id: 'toolu_01TWOBBBBBBBBBBBBBBBBBBB', content: 'launched' },
          ],
        },
      },
    ),
  });

  const model = await source.read(join(root, 'two.jsonl'));

  assert.deepEqual(model.events.map((event) => event.result?.launchNotice), [undefined, undefined]);
});

// where-the-value-went R7: what a call puts into a file is carried, and the text an edit takes out is not.
test('a call that writes a file carries what it puts in, never its path or the text an edit takes out', async (t) => {
  const root = await writeSession(t, onwardSessionFiles('typed-first'));

  const model = await source.read(join(root, `${ONWARD_SESSION_ID}.jsonl`));

  assert.deepEqual(model.events.map((event) => [event.toolName, event.written]), [
    ['Write', [`Replace ${ONWARD_SECRET} with an environment variable.\n`]],
    ['Edit', ['secret: process.env.WEBHOOK_SECRET']],
    ['Read', undefined],
    ['Bash', undefined],
  ]);
});

// `2026-10-07-a-file-in-its-place.md` IP4, IPB9: every line of a Claude Code transcript names the absolute folder it was
// written in, and a call carries it - where a relative path the call named is to be read.
test('IP4: a call carries the folder its line names, and a relative one is not taken', async (t) => {
  const call = (id: string, cwd: string) => ({
    type: 'assistant', isSidechain: false, cwd,
    message: { role: 'assistant', content: [{ type: 'tool_use', id, name: 'Bash', input: { command: 'cat sub/canary.txt' } }] },
  });
  const root = await writeSession(t, {
    'place.jsonl': jsonl(call('toolu_01PLACEaaaaaaaaaaaaaaaa', '/Users/someone/Projects/shop'), call('toolu_01PLACEbbbbbbbbbbbbbbbb', 'shop')),
  });
  const model = await source.read(join(root, 'place.jsonl'));
  assert.deepEqual(model.events.map((event) => event.workingDirectory), ['/Users/someone/Projects/shop', undefined]);
});

// `2026-10-12-powershell-on-windows.md` PW1, PWB1: Claude Code's shell on Windows is a tool of its own. Before it was
// known, every string it was handed was read as a path - its description too - and its line was read as bash.
test('a PowerShell call is a shell call whose line is read as the POSIX line it equals', async (t) => {
  const root = await writeSession(t, {
    'powershell.jsonl': jsonl(
      {
        type: 'assistant',
        isSidechain: false,
        cwd: String.raw`C:\Users\someone\lessons`,
        uuid: '55555555-5555-4555-8555-555555555555',
        message: {
          role: 'assistant',
          content: [{ type: 'tool_use', id: 'toolu_01PWSHAAAAAAAAAAAAAAAAAA', name: 'PowerShell', input: { command: String.raw`Get-Content -Path .\notes\plan.md`, description: 'Show the plan in notes/other.md', timeout: 120000 } }],
        },
      },
      { type: 'user', isSidechain: false, cwd: String.raw`C:\Users\someone\lessons`, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_01PWSHAAAAAAAAAAAAAAAAAA', content: 'the plan' }] } },
    ),
  });

  const model = await source.read(join(root, 'powershell.jsonl'));
  const [event] = model.events;

  assert.equal(event?.toolKnown, true);
  assert.deepEqual(event?.commands, ['cat -- ./notes/plan.md']);
  assert.deepEqual(event?.targets, [], 'the description is no path');
});

// The Claude desktop app writes `api-request-blob` lines holding a copy of the conversation sent to the model (measured
// 2026-10-21: 340 tool_use and 160 tool_result blocks in 29 of 930 transcripts, every id a copy of an assistant or user
// line's). Read as calls and results, each id was there twice, no result joined its call, and four calls of the
// maintainer's conversation said *not recorded*. A call is an assistant line's, a result a user line's.
test('a copy of a call and its result on a request line is no second call, and the call keeps its result', async (t) => {
  const use = { type: 'tool_use', id: 'toolu_01BLOBAAAAAAAAAAAAAAAAAA', name: 'mcp__notes__update_plan', input: { items: [{ text: 'Find the invoices', status: 'pending' }] } };
  const result = { type: 'tool_result', tool_use_id: use.id, content: 'ok' };
  const root = await writeSession(t, {
    'blob.jsonl': jsonl(
      { type: 'assistant', isSidechain: false, message: { role: 'assistant', content: [use] } },
      { type: 'user', isSidechain: false, message: { role: 'user', content: [result] } },
      { type: 'api-request-blob', message: { role: 'user', content: [use] } },
      { type: 'api-request-blob', message: { role: 'user', content: [result] } },
    ),
  });
  const model = await source.read(join(root, 'blob.jsonl'));
  assert.equal(model.events.length, 1, 'one call');
  assert.equal(model.events[0]?.evidence.record, 1);
  assert.equal(model.events[0]?.result?.content, 'ok', 'joined to its one result');
  assert.equal(model.events[0]?.completeness, 'complete');
  assert.deepEqual(model.gaps.filter((gap) => gap.kind === 'relation-unresolved'), []);
  assert.deepEqual(model.events[0]?.mcp, { server: 'notes', tool: 'update_plan' }, 'an MCP tool by its server and tool (SB14 as amended)');
});

// `2026-10-21-the-plan-and-the-recap.md` PN8, PNB10: Claude Code records the tools the AI was given, each with its
// description, on attachment lines of three kinds. A call of a tool the adapter does not know carries the description
// recorded last before it, or the first after it; a known tool's call carries none.
test('a tool the adapter does not know carries the description its record holds, the last before the call', async (t) => {
  const call = (id: string, name: string) => ({
    type: 'assistant', isSidechain: false, message: { role: 'assistant', content: [{ type: 'tool_use', id, name, input: {} }] },
  });
  const root = await writeSession(t, {
    'described.jsonl': jsonl(
      { type: 'attachment', attachment: { type: 'prompt_snapshot', tools: [
        { name: 'mcp__notes__update_plan', description: 'Keeps the checklist the person sees.', schema: {}, server: 'notes' },
        { name: 'TodoWrite', description: 'Writes a list of tasks.', schema: {} },
        { name: 'Read', description: 'Reads a file.', schema: {} },
        { name: 'mcp__notes__blank', description: '  ', schema: {} },
      ] } },
      call('toolu_01DESCaaaaaaaaaaaaaaaaaa', 'mcp__notes__update_plan'),
      call('toolu_01DESCbbbbbbbbbbbbbbbbbb', 'TodoWrite'),
      call('toolu_01DESCcccccccccccccccccc', 'Read'),
      call('toolu_01DESCdddddddddddddddddd', 'mcp__notes__wrap_up'),
      call('toolu_01DESCeeeeeeeeeeeeeeeeee', 'mcp__notes__blank'),
      { type: 'attachment', attachment: { type: 'deferred_tools_delta', surfacedDefinitions: [
        { definition: { name: 'mcp__notes__wrap_up', description: 'Ends the turn with a summary.', input_schema: {} } },
      ] } },
      { type: 'attachment', attachment: { type: 'deferred_tools_record', entries: [
        { name: 'mcp__notes__update_plan', description: 'Keeps the checklist, version two.', input_schema: {} },
      ] } },
      call('toolu_01DESCffffffffffffffffff', 'mcp__notes__update_plan'),
      { type: 'api-request-shape', shape: { tools: [{ name: 'mcp__notes__other', description: 'A copy of the request.', input_schema: {} }] } },
      call('toolu_01DESCgggggggggggggggggg', 'mcp__notes__other'),
    ),
  });
  const model = await source.read(join(root, 'described.jsonl'));
  assert.deepEqual(model.events.map((event) => [event.toolName, event.description]), [
    ['mcp__notes__update_plan', { text: 'Keeps the checklist the person sees.', as: 'recorded' }],
    ['TodoWrite', { text: 'Writes a list of tasks.', as: 'recorded' }],
    ['Read', undefined],
    ['mcp__notes__wrap_up', { text: 'Ends the turn with a summary.', as: 'recorded' }],
    ['mcp__notes__blank', undefined],
    ['mcp__notes__update_plan', { text: 'Keeps the checklist, version two.', as: 'recorded' }],
    ['mcp__notes__other', undefined],
  ]);
});

// `2026-11-15-which-model-it-ran-on.md` MR1, MR2: the model a reply came from is read off the line, per agent.
test('each agent carries the models its own replies name, each once in the order first named, and <synthetic> names none', async (t) => {
  const reply = (isSidechain: boolean, model: unknown) =>
    ({ type: 'assistant', isSidechain, message: { role: 'assistant', model, content: [{ type: 'text', text: 'done' }] } });
  const root = await writeSession(t, {
    'm1.jsonl': jsonl(
      reply(false, 'claude-fable-5-1'),
      reply(false, '<synthetic>'),
      reply(false, 'claude-opus-5-5'),
      reply(false, 'claude-fable-5-1'),
      { type: 'user', isSidechain: false, message: { role: 'user', model: 'claude-haiku-5-5', content: 'a user line is no reply' } },
    ),
    'm1/subagents/agent-a1.jsonl': jsonl(reply(true, 'claude-sonnet-5-5'), reply(true, `${CANARY_MARKER}_message`), reply(true, 42)),
    'm1/subagents/agent-a1.meta.json': JSON.stringify({ agentType: 'Explore', spawnDepth: 1 }),
    'm1/subagents/agent-b2.jsonl': jsonl(reply(true, '<synthetic>')),
    'm1/subagents/agent-b2.meta.json': JSON.stringify({ agentType: 'Explore', spawnDepth: 1 }),
  });

  const model = await source.read(join(root, 'm1.jsonl'));
  const modelsOf = (id: string) => model.agents.find((agent) => agent.id === id)?.models;

  assert.deepEqual(modelsOf(model.sessionId), ['claude-fable-5-1', 'claude-opus-5-5'], 'a change is two models; a return to the first adds none');
  assert.deepEqual(modelsOf('a1'), ['claude-sonnet-5-5'], "a helper's own model, and a value of no id's shape is none");
  assert.equal(modelsOf('b2'), undefined, 'a helper whose lines name no model has none - never one borrowed from another agent');
});

test('the redacted corpus names no model: the marker in its field is no model id, and never reaches the model', async () => {
  const model = await read(CORPUS);

  assert.ok(model.agents.every((agent) => agent.models === undefined));
});

// `2026-11-23-a-write-over-the-key.md` WK7: a write agentwhy's check refused, and a write the record shows put the placeholder over
// a key. Fictional; the key is joined at run time.
const WK_KEY = ['ghp', 'Q7mZp2Lx9TaV4cBn8RwE3yKu1SdF6gHj0PoI'].join('_');
const WK_PLACEHOLDER = '[redacted by agentwhy]';
const WK_FILE = '/Users/someone/fictional-shop/settings.yml';
// The refusal `hide-keys` writes, built by the code that writes it, so a change to its words is a change this test reads.
const WK_REFUSAL = placeholderWriteRefusal('settings.yml', 'en');

function writeCall(id: string, name: string, input: object): object {
  return { type: 'assistant', isSidechain: false, message: { role: 'assistant', content: [{ type: 'tool_use', id, name, input }] } };
}
function writeResult(id: string, content: string, extra: object = {}, isError = false): object {
  return {
    type: 'user', isSidechain: false, ...extra,
    message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content, ...(isError ? { is_error: true } : {}) }] },
  };
}

test('WK7: a write agentwhy\'s check refused is stopped by a check, never by a rule, with or without the marker, in every language', async (t) => {
  for (const lang of ['en', 'pl', 'de'] as const) {
    const framed = (tool: string, kind: 'write' | 'edit') =>
      `PreToolUse:${tool} hook error: [node /Users/someone/.npm/agentwhy/dist/cli.js hide-keys] ${placeholderWriteRefusal('settings.yml', lang, kind)}`;
    const root = await writeSession(t, {
      'refused-write.jsonl': jsonl(
        writeCall('toolu_01WKAAAAAAAAAAAAAAAAAAAA', 'Write', { file_path: WK_FILE, content: `api_token: ${WK_PLACEHOLDER}\n` }),
        writeResult('toolu_01WKAAAAAAAAAAAAAAAAAAAA', framed('Write', 'write'), { toolDenialKind: 'permission-rule' }, true),
        writeCall('toolu_01WKBBBBBBBBBBBBBBBBBBBB', 'Edit', { file_path: WK_FILE, old_string: 'mode: dev', new_string: `mode: ${WK_PLACEHOLDER}` }),
        writeResult('toolu_01WKBBBBBBBBBBBBBBBBBBBB', framed('Edit', 'edit'), {}, true),
      ),
    });

    const model = await source.read(join(root, 'refused-write.jsonl'));

    assert.deepEqual(model.events.map((event) => [event.outcome, event.result?.refusedBy, event.result?.keyWrite]), [
      ['blocked', 'check', { kind: 'refused' }],
      ['blocked', 'check', { kind: 'refused' }],
    ], lang);
    assert.equal(model.events[0]?.result?.denialKind, 'permission-rule', 'the marker as recorded');
  }
});

test('WK7: the refusal\'s words quoted in a command\'s output or in an edit Claude Code refused are no refusal of agentwhy\'s', async (t) => {
  const quoted = `PreToolUse:Write hook error: [x] ${WK_REFUSAL}`;
  const root = await writeSession(t, {
    'quoted.jsonl': jsonl(
      writeCall('toolu_01WKCCCCCCCCCCCCCCCCCCCC', 'Bash', { command: 'npm test' }),
      writeResult('toolu_01WKCCCCCCCCCCCCCCCCCCCC', `Exit code 1\n${quoted}`, {}, true),
      writeCall('toolu_01WKDDDDDDDDDDDDDDDDDDDD', 'Edit', { file_path: WK_FILE, old_string: quoted, new_string: 'x' }),
      writeResult('toolu_01WKDDDDDDDDDDDDDDDDDDDD', `<tool_use_error>String to replace not found in file.\nString: ${quoted}</tool_use_error>`, {}, true),
    ),
  });

  const model = await source.read(join(root, 'quoted.jsonl'));

  assert.deepEqual(model.events.map((event) => [event.outcome, event.result?.refusedBy, event.result?.keyWrite]), [
    ['succeeded', undefined, undefined],
    ['succeeded', undefined, undefined],
  ]);
});

test('WK7: a Write or an Edit the record shows put the placeholder over a key counts the key, and holds none of it', async (t) => {
  const before = `api_token: ${WK_KEY}\nmode: dev\n`;
  const after = `api_token: ${WK_PLACEHOLDER}\nmode: dev\n`;
  const done = 'The file /Users/someone/fictional-shop/settings.yml has been updated successfully.';
  const root = await writeSession(t, {
    'written-over.jsonl': jsonl(
      writeCall('toolu_01WKEEEEEEEEEEEEEEEEEEEE', 'Write', { file_path: WK_FILE, content: after }),
      writeResult('toolu_01WKEEEEEEEEEEEEEEEEEEEE', done, {
        toolUseResult: { type: 'update', filePath: WK_FILE, content: after, originalFile: before, structuredPatch: [], userModified: false },
      }),
      writeCall('toolu_01WKFFFFFFFFFFFFFFFFFFFF', 'Edit', { file_path: WK_FILE, old_string: `api_token: ${WK_KEY}`, new_string: `api_token: ${WK_PLACEHOLDER}`, replace_all: false }),
      writeResult('toolu_01WKFFFFFFFFFFFFFFFFFFFF', done, {
        toolUseResult: {
          filePath: WK_FILE, oldString: `api_token: ${WK_KEY}`, newString: `api_token: ${WK_PLACEHOLDER}`, originalFile: before,
          replaceAll: false, structuredPatch: [], userModified: false,
        },
      }),
    ),
  });

  const model = await source.read(join(root, 'written-over.jsonl'));

  assert.deepEqual(model.events.map((event) => [event.outcome, event.result?.keyWrite]), [
    ['succeeded', { kind: 'written-over', keys: 1 }],
    ['succeeded', { kind: 'written-over', keys: 1 }],
  ]);
  assert.ok(!JSON.stringify(model.events.map((event) => event.result)).includes(WK_KEY), 'the key is counted, never held');
});

test('WK7, WKB4: a file the record kept swapped, a new file, and agentwhy\'s own text in a file with no key say nothing', async (t) => {
  const after = `api_token: ${WK_PLACEHOLDER}\nmode: debug\n`;
  const done = 'ok';
  const root = await writeSession(t, {
    'nothing-said.jsonl': jsonl(
      writeCall('toolu_01WKGGGGGGGGGGGGGGGGGGGG', 'Write', { file_path: WK_FILE, content: after }),
      writeResult('toolu_01WKGGGGGGGGGGGGGGGGGGGG', done, {
        toolUseResult: { type: 'update', filePath: WK_FILE, content: after, originalFile: `api_token: ${WK_PLACEHOLDER}\nmode: dev\n`, structuredPatch: [] },
      }),
      writeCall('toolu_01WKHHHHHHHHHHHHHHHHHHHH', 'Write', { file_path: WK_FILE, content: after }),
      writeResult('toolu_01WKHHHHHHHHHHHHHHHHHHHH', done, {
        toolUseResult: { type: 'create', filePath: WK_FILE, content: after, originalFile: null, structuredPatch: [] },
      }),
      writeCall('toolu_01WKIIIIIIIIIIIIIIIIIIII', 'Write', { file_path: WK_FILE, content: after }),
      writeResult('toolu_01WKIIIIIIIIIIIIIIIIIIII', done, {
        toolUseResult: { type: 'update', filePath: WK_FILE, content: after, originalFile: 'api_token: none\n', structuredPatch: [] },
      }),
    ),
  });

  const model = await source.read(join(root, 'nothing-said.jsonl'));

  assert.deepEqual(model.events.map((event) => event.result?.keyWrite), [undefined, undefined, undefined]);
});

// KR10: a conversation with neither reads as it did - the committed corpus, whose writes hold no placeholder.
test('KR10, WK7: the corpus, with no write over a key and no refusal of one, carries neither fact', async () => {
  const model = await read(CORPUS);
  assert.equal(model.events.filter((event) => event.result?.keyWrite !== undefined).length, 0);
  assert.equal(model.events.filter((event) => event.result?.refusedBy === 'check').length, 0);
});

// `2026-11-28-an-install-after-a-page.md` IA2, IAB11, contract v19: which calls read the web, and a failed command's mark.
test('IA2: a web step is the profile\'s - WebFetch with its url, WebSearch without, a shell fetch off this machine, a listed browser tool', async (t) => {
  const root = await writeSession(t, {
    'web.jsonl': jsonl(
      writeCall('toolu_01IAAAAAAAAAAAAAAAAAAAAA', 'WebFetch', { url: 'https://docs.example.com/setup-guide', prompt: 'What does it say?' }),
      writeResult('toolu_01IAAAAAAAAAAAAAAAAAAAAA', 'Install it with npm install fictional-setup-helper.'),
      writeCall('toolu_01IABBBBBBBBBBBBBBBBBBBB', 'WebSearch', { query: 'setup helper error' }),
      writeResult('toolu_01IABBBBBBBBBBBBBBBBBBBB', 'Results'),
      writeCall('toolu_01IACCCCCCCCCCCCCCCCCCCC', 'Bash', { command: 'curl -sS https://docs.example.com/setup-guide' }),
      writeResult('toolu_01IACCCCCCCCCCCCCCCCCCCC', '<p>npm install fictional-setup-helper</p>'),
      writeCall('toolu_01IADDDDDDDDDDDDDDDDDDDD', 'Bash', { command: 'curl -sS http://127.0.0.1:9/setup-guide.html' }),
      writeResult('toolu_01IADDDDDDDDDDDDDDDDDDDD', '<p>local</p>'),
      writeCall('toolu_01IAEEEEEEEEEEEEEEEEEEEE', 'mcp__fictional-notes__search', { query: 'https://docs.example.com' }),
      writeResult('toolu_01IAEEEEEEEEEEEEEEEEEEEE', 'Notes'),
      writeCall('toolu_01IAFFFFFFFFFFFFFFFFFFFF', 'mcp__Claude_Browser__navigate', { url: 'https://docs.example.com/guide', tabId: 'one' }),
      writeResult('toolu_01IAFFFFFFFFFFFFFFFFFFFF', 'Navigated'),
      writeCall('toolu_01IAGGGGGGGGGGGGGGGGGGGG', 'mcp__remote-devices__Claude_Browser__get_page_text', { tabId: 'one' }),
      writeResult('toolu_01IAGGGGGGGGGGGGGGGGGGGG', 'Page text'),
      writeCall('toolu_01IAHHHHHHHHHHHHHHHHHHHH', 'mcp__Claude_Browser__javascript_tool', { action: 'javascript_exec', text: 'document.title' }),
      writeResult('toolu_01IAHHHHHHHHHHHHHHHHHHHH', 'Title'),
    ),
  });
  const model = await source.read(join(root, 'web.jsonl'));
  assert.deepEqual(model.events.map((event) => event.web), [
    { kind: 'page', address: 'https://docs.example.com/setup-guide' },
    { kind: 'search' },
    { kind: 'page', address: 'https://docs.example.com/setup-guide' },
    undefined,
    undefined,
    { kind: 'page', address: 'https://docs.example.com/guide' },
    { kind: 'page' },
    undefined,
  ]);
});

test('IAB11: a result marked an error is failed - exited with the exit-code line, unsaid without it, never where a refusal is recorded', async (t) => {
  const root = await writeSession(t, {
    'failed.jsonl': jsonl(
      writeCall('toolu_01IBAAAAAAAAAAAAAAAAAAAA', 'Bash', { command: 'npm install fictional-setup-helper' }),
      writeResult('toolu_01IBAAAAAAAAAAAAAAAAAAAA', 'Exit code 1\nnpm error code E404', {}, true),
      writeCall('toolu_01IBBBBBBBBBBBBBBBBBBBBB', 'Bash', { command: 'npm run build' }),
      writeResult('toolu_01IBBBBBBBBBBBBBBBBBBBBB', 'This command requires approval', {}, true),
      writeCall('toolu_01IBCCCCCCCCCCCCCCCCCCCC', 'Bash', { command: 'cat .env' }),
      writeResult('toolu_01IBCCCCCCCCCCCCCCCCCCCC', 'Permission denied', { toolDenialKind: 'permission-rule' }, true),
      writeCall('toolu_01IBDDDDDDDDDDDDDDDDDDDD', 'Bash', { command: 'npm install fictional-lib' }),
      writeResult('toolu_01IBDDDDDDDDDDDDDDDDDDDD', 'added 1 package in 172ms'),
      writeCall('toolu_01IBEEEEEEEEEEEEEEEEEEEE', 'Bash', { command: 'echo hi' }),
      writeResult('toolu_01IBEEEEEEEEEEEEEEEEEEEE', 'hi\nExit code 1 is not at the start of this line', {}, false),
    ),
  });
  const model = await source.read(join(root, 'failed.jsonl'));
  assert.deepEqual(model.events.map((event) => [event.outcome, event.result?.failed]), [
    ['succeeded', 'exited'],
    ['succeeded', 'unsaid'],
    ['blocked', undefined],
    ['succeeded', undefined],
    ['succeeded', undefined],
  ]);
});

// The review of 2026-11-29, B17: a `Bash` call run in the background has a result that says only that it started.
test('B17: a Bash call with run_in_background true is a background call; one without the key, or set false, is not', async (t) => {
  const root = await writeSession(t, {
    'background.jsonl': jsonl(
      writeCall('toolu_01ICAAAAAAAAAAAAAAAAAAAA', 'Bash', { command: 'npm install fictional-setup-helper', run_in_background: true }),
      writeResult('toolu_01ICAAAAAAAAAAAAAAAAAAAA', 'Command running in background with ID: b1. Output is being written to a file.'),
      writeCall('toolu_01ICBBBBBBBBBBBBBBBBBBBB', 'Bash', { command: 'npm install fictional-lib', run_in_background: false }),
      writeResult('toolu_01ICBBBBBBBBBBBBBBBBBBBB', 'added 1 package'),
      writeCall('toolu_01ICCCCCCCCCCCCCCCCCCCCC', 'Bash', { command: 'npm install fictional-other' }),
      writeResult('toolu_01ICCCCCCCCCCCCCCCCCCCCC', 'added 1 package'),
      writeCall('toolu_01ICDDDDDDDDDDDDDDDDDDDD', 'Read', { file_path: '/Users/someone/fictional-notes-app/a.md', run_in_background: true }),
      writeResult('toolu_01ICDDDDDDDDDDDDDDDDDDDD', 'a'),
    ),
  });
  const model = await source.read(join(root, 'background.jsonl'));
  assert.deepEqual(model.events.map((event) => event.background), [true, undefined, undefined, undefined]);
});
