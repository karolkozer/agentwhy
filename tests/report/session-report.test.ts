// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { MAIN_AGENT_TYPE } from '../../src/core/agent.ts';
import type { Redacted } from '../../src/core/redaction/redacted.ts';
import { ContentFingerprints } from '../../src/core/access/content-fingerprints.ts';
import { DEFAULT_POLICY } from '../../src/core/policy/default-policy.ts';
import type { ProjectRoot } from '../../src/core/project-root.ts';
import { Redactor } from '../../src/core/redaction/redactor.ts';
import type { SessionSummary } from '../../src/core/session-catalogue.ts';
import type { SessionModel } from '../../src/core/session-model.ts';
import { FileAccessError } from '../../src/ports/file-access-error.ts';
import { TextReportRenderer } from '../../src/report/render/text-report-renderer.ts';
import type { ReportOptions } from '../../src/report/report-use-case.ts';
import type { ReportPage } from '../../src/report/render/report-page.ts';
import { tellListPaths } from '../../src/report/private-files/tell-lists.ts';
import { SessionReport } from '../../src/report/session-report.ts';

const MODEL: SessionModel = {
  provider: 'claude-code',
  turns: [], reviews: [], contexts: [], deliveries: [], capabilities: [],
  sessionId: 'sess-1',
  projectRoot: { kind: 'absent' },
  agents: [{ id: 'sess-1', type: MAIN_AGENT_TYPE, depth: 0 }],
  delegations: [],
  events: [],
  messages: [],
  gaps: [],
  completeness: 'complete',
};

const NOW = Date.parse('2026-09-14T12:00:00Z');

const OPTIONS: ReportOptions = { input: 'anywhere', ascii: false, full: false, colour: false, open: false, share: false, width: 100 };

/** Everything the use case needs, as fakes, so that what it does with a browser can be seen. */
function reportWith(open: () => Promise<boolean>, writeText: (path: string) => Promise<void>, sessions: readonly SessionSummary[] = [], model: SessionModel = MODEL) {
  const read: string[] = [];
  const written: string[] = [];
  const opened: string[] = [];
  const pages: boolean[] = [];
  const titles: (string | undefined)[] = [];

  const useCase = new SessionReport({
    home: '/Users/someone',
    reader: {
      read: async (input) => {
        read.push(input);
        return { kind: 'read', model };
      },
    },
    files: {
      readText: async (path) => {
        throw new FileAccessError('not-found', path);
      },
      readLines: () => {
        throw new FileAccessError('not-found', 'lines');
      },
      writeText: async (path) => {
        written.push(path);
        await writeText(path);
      },
      ensureDirectory: async () => undefined,
    },
    createRedactor: () => new Redactor('test'),
    createRenderer: (options) => new TextReportRenderer(options.width),
    htmlRenderer: {
      render: (page) => {
        pages.push(page.withIndexLink);
        titles.push(page.title);
        return '<!doctype html>';
      },
    },
    catalogue: { list: async () => ({ directory: '/stored/project', found: sessions.length > 0, searched: [{ provider: 'claude-code', directory: '/stored/project', found: sessions.length > 0 }], sessions }) },
    workingDirectory: '/work',
    browser: {
      open: async (path) => {
        opened.push(path);
        return open();
      },
    },
    temporaryDirectory: '/tmp-dir',
    now: NOW,
  });

  return { useCase, written, opened, pages, read, titles };
}

const succeeds = async (): Promise<boolean> => true;
const writes = async (): Promise<void> => undefined;

// `a-way-back` R8: the way back is offered by the run that wrote an index beside the report, and by no other.
test('the way back is off unless the run asks for it', async () => {
  const { useCase, pages } = reportWith(succeeds, writes);

  await useCase.run({ ...OPTIONS, htmlPath: '/out/r.html' });
  await useCase.run({ ...OPTIONS, htmlPath: '/out/r.html', withIndexLink: true });

  assert.deepEqual(pages, [false, true]);
});

// P4: the title `start` read reaches the page for "You asked" - and never a shared one, which leaves this machine.
test('the session’s title reaches the page, and never under --share', async () => {
  const { useCase, titles } = reportWith(succeeds, writes);
  const title = 'Fix the sign-up button' as Redacted;

  await useCase.run({ ...OPTIONS, htmlPath: '/out/r.html', title });
  await useCase.run({ ...OPTIONS, htmlPath: '/out/r.html', title, share: true });
  await useCase.run({ ...OPTIONS, htmlPath: '/out/r.html' });

  assert.deepEqual(titles, [title, undefined, undefined]);
});

test('--open writes the report somewhere temporary when no file was named, and shows that file', async () => {
  const { useCase, written, opened } = reportWith(succeeds, writes);

  await useCase.run({ ...OPTIONS, open: true });

  assert.deepEqual(written, ['/tmp-dir/agentwhy-sess-1.html'], 'never the directory the command was run from');
  assert.deepEqual(opened, written, 'and what is opened is what was written');
});

test('--open with --html shows the file that was asked for, and writes no other', async () => {
  const { useCase, written, opened } = reportWith(succeeds, writes);

  await useCase.run({ ...OPTIONS, open: true, htmlPath: '/chosen/report.html' });

  assert.deepEqual(written, ['/chosen/report.html']);
  assert.deepEqual(opened, ['/chosen/report.html']);
});

test('without --open nothing is shown, and without --html nothing is written', async () => {
  const { useCase, written, opened } = reportWith(succeeds, writes);

  const result = await useCase.run({ ...OPTIONS, htmlPath: '/chosen/report.html' });

  assert.deepEqual(written, ['/chosen/report.html']);
  assert.deepEqual(opened, [], 'writing a file is not asking to be shown it');
  assert.equal(result.outcome, 'complete');
});

// A machine with no opener still has the file, and its path has already been printed.
test('a machine that opens nothing is told so, and the report still succeeds', async () => {
  const { useCase } = reportWith(async () => false, writes);

  const result = await useCase.run({ ...OPTIONS, open: true });

  assert.equal(result.outcome, 'complete');
  assert.match(result.output, /Nothing on this machine opened it/);
});

// Opening a file that was not written would open whatever happened to be there before.
test('a report that could not be written is not opened', async () => {
  const { useCase, opened } = reportWith(succeeds, async (path) => {
    throw new FileAccessError('not-found', path);
  });

  const result = await useCase.run({ ...OPTIONS, open: true });

  assert.deepEqual(opened, []);
  assert.match(result.output, /could not be written/);
});

// Review finding: the temporary file was named after the session and its absolute path printed - in the one view
// that promises to show neither.
test('a shared report opened from a temporary file names no session and prints no location', async () => {
  const { useCase, written } = reportWith(succeeds, writes);

  const result = await useCase.run({ ...OPTIONS, open: true, share: true });

  assert.equal(written.length, 1);
  assert.ok(!written[0]?.includes('sess-1'), `the file is not named after the session: ${written[0]}`);
  assert.ok(!result.output.includes('sess-1'), 'the id is not printed');
  assert.ok(!result.output.includes('/tmp-dir'), 'nor where the file went');
});

test('whether the HTML is on disk is reported apart from the sentence about it', async () => {
  const fails = async (path: string): Promise<void> => {
    throw new FileAccessError('not-found', path);
  };

  assert.equal((await reportWith(succeeds, writes).useCase.run({ ...OPTIONS, htmlPath: '/x/r.html' })).htmlWritten, true);
  assert.equal((await reportWith(succeeds, fails).useCase.run({ ...OPTIONS, htmlPath: '/x/r.html' })).htmlWritten, false);
  assert.equal((await reportWith(succeeds, writes).useCase.run(OPTIONS)).htmlWritten, undefined, 'none was asked for');
});


// `agentwhy sessions` tells a person to run `report --input <the id above>`, so an id of this project names its session.
test('an id listed for this project is read as that session, and anything else as a path', async () => {
  const stored = { id: '5a904bc9-393e-4b58-8d5c-e0a15de9d243', path: '/stored/project/5a904bc9-393e-4b58-8d5c-e0a15de9d243.jsonl', modifiedAt: NOW, delegations: 3, provider: 'claude-code' as const };
  const { useCase, read } = reportWith(succeeds, writes, [stored]);

  await useCase.run({ ...OPTIONS, input: stored.id });
  await useCase.run({ ...OPTIONS, input: stored.id.slice(0, 8) });
  await useCase.run({ ...OPTIONS, input: './sessions/other.jsonl' });

  assert.deepEqual(read, [stored.path, stored.id.slice(0, 8), './sessions/other.jsonl']);
});

// A key names a session: a Claude Code id is its own key, so it is that session; a Codex id is named by `codex-…`. Two
// Codex rollouts holding one id - a copied file - share their key too, so only a path tells them apart.
test('a bare id held twice is never picked: two of one AI are named by their paths', async () => {
  const id = '01a0ec9c-0000-7000-8000-000000000001';
  const codex = (path: string) => ({ id, path, modifiedAt: NOW, delegations: 0, provider: 'codex' as const });
  const copied = reportWith(succeeds, writes, [codex('/a/rollout.jsonl'), codex('/b/rollout.jsonl')]);

  const result = await copied.useCase.run({ ...OPTIONS, input: id });
  assert.equal(result.output, `2 sessions hold the id ${id}.\nName it by its path.\n`);
  assert.deepEqual(copied.read, []);

  const both = reportWith(succeeds, writes, [codex('/a/rollout.jsonl'), { ...codex('/c/session.jsonl'), provider: 'claude-code' as const }]);
  await both.useCase.run({ ...OPTIONS, input: id });
  assert.deepEqual(both.read, ['/c/session.jsonl'], 'the Claude Code session is the one its own key names');
});

// The maintainer, 2026-10-07: a row that said only "Couldn't check fully" left them asking why. A report whose record
// is not whole says why, counted by reason; one whose only gaps are its AI's own says that; a whole one says nothing.
test('a report whose record is not whole says why, counted by reason', async () => {
  const partial: SessionModel = {
    ...MODEL,
    provider: 'codex',
    completeness: 'partial',
    gaps: [
      { kind: 'capability-absent', question: 'access' }, { kind: 'capability-absent', question: 'access' },
      { kind: 'result-incomplete' }, { kind: 'capability-absent', question: 'actions' }, { kind: 'capability-unmeasured', question: 'own-words' },
    ],
  };
  assert.deepEqual((await reportWith(succeeds, writes, [], partial).useCase.run(OPTIONS)).gaps, { unread: 2, unsure: 1 });
  const formatOnly: SessionModel = { ...partial, gaps: [{ kind: 'capability-absent', question: 'actions' }, { kind: 'capability-absent', question: 'refusals' }] };
  assert.deepEqual((await reportWith(succeeds, writes, [], formatOnly).useCase.run(OPTIONS)).gaps, { format: true });
  assert.equal((await reportWith(succeeds, writes).useCase.run(OPTIONS)).gaps, undefined, 'a whole record, nothing to say');
});

// `2026-10-11-the-file-by-its-text.md` CT1, CT8: a report asks for the private files of the session's own project by
// their text, with the policy it reads, and a file its output showed is in it - named by nothing else.
test('a report reads the private files of the session\'s project by their text', async () => {
  const root = '/work/the-app';
  const lines = ['Shelf seven holds the blue folders for the spring audit.', 'Every folder carries a label written by hand in green ink.'];
  const evidence = { source: { kind: 'main' as const }, record: 1 };
  const model: SessionModel = {
    ...MODEL,
    projectRoot: { kind: 'known', path: root },
    events: [{
      id: 'toolu_text', agentId: 'sess-1', sequence: 1, toolName: 'Bash', input: {}, targets: [], commands: ['for f in $(git ls-files notes); do cat "$f"; done'],
      resultShape: 'listing', toolKnown: true, outcome: 'succeeded', workingDirectory: root, evidence, completeness: 'complete',
      result: { content: lines.join('\n'), stage: 'model', completeness: 'complete', evidence },
    }],
  };
  const asked: unknown[] = [];
  const useCase = new SessionReport({
    home: '/Users/someone',
    reader: { read: async () => ({ kind: 'read', model }) },
    files: {
      readText: async (path: string) => { throw new FileAccessError('not-found', path); },
      readLines: () => { throw new FileAccessError('not-found', 'lines'); },
      writeText: async () => undefined,
      ensureDirectory: async () => undefined,
    },
    fingerprints: {
      of: async (projectRoot: ProjectRoot) => {
        asked.push(projectRoot);
        return ContentFingerprints.of([{ path: `${root}/notes/plan.md`, lines, private: true }], 'test');
      },
    },
    createRedactor: (projectRoot: ProjectRoot) => new Redactor('test', projectRoot),
    createRenderer: (options: ReportOptions) => new TextReportRenderer(options.width),
    htmlRenderer: { render: () => '<!doctype html>' },
    catalogue: { list: async () => ({ directory: '/stored/project', found: false, searched: [], sessions: [] }) },
    workingDirectory: '/work',
    browser: { open: async () => true },
    temporaryDirectory: '/tmp',
    clock: { now: () => NOW },
  } as unknown as ConstructorParameters<typeof SessionReport>[0]);
  const result = await useCase.run({ ...OPTIONS, policy: { ...DEFAULT_POLICY, protected: [...DEFAULT_POLICY.protected, { pattern: '**/notes/plan.md', mode: 'tell' }] } });
  assert.deepEqual(asked, [{ kind: 'known', path: root }]);
  assert.match(result.output, /notes\/plan\.md/);
});

/**
 * `2026-10-11-the-rules-where-the-file-is.md` RW1, RW7, RW8, RW10, RWB3: a conversation held in a folder of its own - the
 * Codex app's - reached a set-up project's files by their whole path. Each is read under that project's rules, the page
 * is told which project holds which, and a project in a folder macOS guards is not looked into.
 */
test('RW7: a file is read under the rules of the project it is in, from a conversation held outside it', async () => {
  const home = '/Users/someone';
  const lessons = `${home}/Projects/lessons`;
  const guarded = `${home}/Desktop/diary`;
  const chat = `${home}/Projects/chats/a-chat`;
  const refuse = { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'agentwhy refuse --settings "$CLAUDE_PROJECT_DIR/.claude/settings.local.json"' }] }] };
  const disk: Record<string, string> = {
    [`${lessons}/.claude/settings.local.json`]: JSON.stringify({ permissions: { deny: ['Read(~/Projects/lessons/note.md)', 'Read(./stages/03/**)'] }, hooks: refuse }),
    [`${home}/.agentwhy/projects/-Users-someone-Projects-lessons/private-files.json`]: JSON.stringify({ version: 1, tell: ['./templates/**'] }),
    // The computer's told list names a file of the project: it is the computer's Track, never said to be the project's.
    [`${home}/.agentwhy/private-files.json`]: JSON.stringify({ version: 1, tell: ['~/Projects/lessons/main.py'] }),
    [`${guarded}/.claude/settings.local.json`]: JSON.stringify({ permissions: { deny: ['Read(./entry.md)'] }, hooks: refuse }),
  };
  const evidence = { source: { kind: 'main' as const }, record: 1 };
  const cat = (id: string, path: string): SessionModel['events'][number] => ({
    id, agentId: 'sess-1', sequence: 1, toolName: 'Bash', input: {}, targets: [], commands: [`cat '${path}'`],
    resultShape: 'content', toolKnown: true, outcome: 'succeeded', workingDirectory: chat, evidence, completeness: 'complete',
    result: { content: 'one line\n', stage: 'model', completeness: 'complete', evidence },
  });
  const model: SessionModel = {
    ...MODEL,
    projectRoot: { kind: 'known', path: chat },
    events: [cat('t1', `${lessons}/note.md`), cat('t2', `${lessons}/templates/lesson.py`), cat('t3', `${lessons}/docs/note.md`), cat('t4', `${guarded}/entry.md`)],
  };
  const read: string[] = [];
  const pages: ReportPage[] = [];
  const useCase = new SessionReport({
    home,
    reader: { read: async () => ({ kind: 'read', model }) },
    files: {
      readText: async (path: string) => {
        read.push(path);
        const text = disk[path];
        if (text === undefined) throw new FileAccessError('not-found', path);
        return text;
      },
      readLines: () => { throw new FileAccessError('not-found', 'lines'); },
      writeText: async () => undefined,
      ensureDirectory: async () => undefined,
    },
    tell: tellListPaths(home, '/work'),
    createRedactor: (projectRoot: ProjectRoot) => new Redactor('test', projectRoot),
    createRenderer: (options: ReportOptions) => new TextReportRenderer(options.width),
    htmlRenderer: { render: (page: ReportPage) => { pages.push(page); return '<!doctype html>'; } },
    catalogue: { list: async () => ({ directory: '/stored/project', found: false, searched: [], sessions: [] }) },
    workingDirectory: '/work',
    browser: { open: async () => true },
    temporaryDirectory: '/tmp',
  } as unknown as ConstructorParameters<typeof SessionReport>[0]);

  const result = await useCase.run({ ...OPTIONS, htmlPath: '/out/r.html', policy: DEFAULT_POLICY, rulesFrom: chat });
  const [page] = pages;
  assert.deepEqual(page?.elsewhere, [{ name: 'lessons', blocked: [`${lessons}/note.md`, `${lessons}/**/stages/03/**`], told: [`${lessons}/templates/**`] }]);
  assert.ok(page?.denied?.includes(`${lessons}/note.md`), 'its blocks are among what the page calls blocked');
  assert.deepEqual(result.elsewhere?.map((one) => one.folder), [lessons], 'and the report says which project it read (RW9)');
  assert.deepEqual(result.actions?.rotate.map((file) => String(file.path)), [`${lessons}/note.md`], 'the blocked file it read is one to act on');
  assert.match(result.output, /lessons\/note\.md/);
  assert.doesNotMatch(result.output, /docs\/note\.md/, 'another note.md of the project is not its rule\'s');

  // RW1: Blocked is read where the rules were chosen - the conversation's folder - and never the run's.
  assert.ok(read.includes(`${chat}/.claude/settings.local.json`));
  assert.ok(!read.includes('/work/.claude/settings.local.json'));
  // RW10: a folder macOS guards, other than the one the run works in, is not looked into.
  assert.deepEqual(read.filter((path) => path.startsWith(`${home}/Desktop`)), []);

  // RW8: a shared page names no project.
  pages.length = 0;
  await useCase.run({ ...OPTIONS, htmlPath: '/out/r.html', policy: DEFAULT_POLICY, rulesFrom: chat, share: true });
  assert.equal(pages[0]?.elsewhere, undefined);
});

// `2026-10-13-drawn-when-it-changed.md` DC6, DCB11: the computer's run read 613 conversations, each walking again the
// folders the others had walked. The walks of one listing are made once between its conversations.
test('DC6: conversations of one listing walk a folder once between them, and find the same project', async () => {
  const home = '/Users/someone';
  const lessons = `${home}/Projects/lessons`;
  const chat = `${home}/Projects/chats/a-chat`;
  const refuse = { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'agentwhy refuse' }] }] };
  const disk: Record<string, string> = {
    [`${lessons}/.claude/settings.local.json`]: JSON.stringify({ permissions: { deny: ['Read(./note.md)'] }, hooks: refuse }),
  };
  const evidence = { source: { kind: 'main' as const }, record: 1 };
  const model: SessionModel = {
    ...MODEL,
    projectRoot: { kind: 'known', path: chat },
    events: [{
      id: 't1', agentId: 'sess-1', sequence: 1, toolName: 'Bash', input: {}, targets: [], commands: [`cat '${lessons}/stages/03/note.md'`],
      resultShape: 'content', toolKnown: true, outcome: 'succeeded', workingDirectory: chat, evidence, completeness: 'complete',
      result: { content: 'one line\n', stage: 'model', completeness: 'complete', evidence },
    }],
  };
  const read: string[] = [];
  const useCase = new SessionReport({
    home,
    reader: { read: async () => ({ kind: 'read', model }) },
    files: {
      readText: async (path: string) => {
        read.push(path);
        const text = disk[path];
        if (text === undefined) throw new FileAccessError('not-found', path);
        return text;
      },
      readLines: () => { throw new FileAccessError('not-found', 'lines'); },
      writeText: async () => undefined,
      ensureDirectory: async () => undefined,
    },
    createRedactor: (projectRoot: ProjectRoot) => new Redactor('test', projectRoot),
    createRenderer: (options: ReportOptions) => new TextReportRenderer(options.width),
    htmlRenderer: { render: () => '<!doctype html>' },
    catalogue: { list: async () => ({ directory: '/stored/project', found: false, searched: [], sessions: [] }) },
    workingDirectory: home,
    browser: { open: async () => true },
    temporaryDirectory: '/tmp',
  } as unknown as ConstructorParameters<typeof SessionReport>[0]);
  const walkedBelow = (): string[] => read.filter((path) => path.startsWith(`${lessons}/stages/`));
  const options = { ...OPTIONS, policy: DEFAULT_POLICY, rulesFrom: chat };
  const walked = new Map();

  const first = await useCase.run({ ...options, walked });
  assert.ok(walkedBelow().length > 0, 'the first conversation walks up from the file');
  read.length = 0;
  const second = await useCase.run({ ...options, walked });
  assert.deepEqual(walkedBelow(), [], 'the second asks nothing of a folder the first walked');
  assert.deepEqual(second.elsewhere, first.elsewhere);
  assert.deepEqual(first.elsewhere?.map((one) => one.folder), [lessons]);

  read.length = 0;
  await useCase.run(options);
  assert.ok(walkedBelow().length > 0, 'a conversation read on its own walks its own');
});

// `2026-10-14-a-place-that-is-no-folder.md` WF1: a report hands its walk the question, and no settings are opened inside a
// folder it says cannot hold `.claude/` - nearly every place a conversation names is a file, or a word that is no path.
test('WF1: a report asks whether a folder may hold .claude, and opens nothing where it cannot', async () => {
  const home = '/Users/someone';
  const lessons = `${home}/Projects/lessons`;
  const chat = `${home}/Projects/chats/a-chat`;
  const refuse = { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'agentwhy refuse' }] }] };
  const disk: Record<string, string> = {
    [`${lessons}/.claude/settings.local.json`]: JSON.stringify({ permissions: { deny: ['Read(./note.md)'] }, hooks: refuse }),
  };
  const evidence = { source: { kind: 'main' as const }, record: 1 };
  const model: SessionModel = {
    ...MODEL,
    projectRoot: { kind: 'known', path: chat },
    events: [{
      id: 't1', agentId: 'sess-1', sequence: 1, toolName: 'Bash', input: {}, targets: [], commands: [`cat '${lessons}/stages/03/note.md'`],
      resultShape: 'content', toolKnown: true, outcome: 'succeeded', workingDirectory: chat, evidence, completeness: 'complete',
      result: { content: 'one line\n', stage: 'model', completeness: 'complete', evidence },
    }],
  };
  const read: string[] = [];
  const asked: string[] = [];
  const useCase = new SessionReport({
    home,
    reader: { read: async () => ({ kind: 'read', model }) },
    files: {
      readText: async (path: string) => {
        read.push(path);
        const text = disk[path];
        if (text === undefined) throw new FileAccessError('not-found', path);
        return text;
      },
      readLines: () => { throw new FileAccessError('not-found', 'lines'); },
      writeText: async () => undefined,
      ensureDirectory: async () => undefined,
    },
    createRedactor: (projectRoot: ProjectRoot) => new Redactor('test', projectRoot),
    createRenderer: (options: ReportOptions) => new TextReportRenderer(options.width),
    htmlRenderer: { render: () => '<!doctype html>' },
    catalogue: { list: async () => ({ directory: '/stored/project', found: false, searched: [], sessions: [] }) },
    workingDirectory: home,
    browser: { open: async () => true },
    temporaryDirectory: '/tmp',
  } as unknown as ConstructorParameters<typeof SessionReport>[0]);

  const result = await useCase.run({
    ...OPTIONS, policy: DEFAULT_POLICY, rulesFrom: chat,
    // Only the project's own folder holds `.claude/`, as its listing would say.
    mayHold: async (folder: string, entry: string) => { asked.push(folder); return entry === '.claude' && folder === lessons; },
  });
  assert.ok(asked.includes(`${lessons}/stages/03/note.md`), 'the place itself is asked about');
  assert.deepEqual(read.filter((path) => path.startsWith(`${lessons}/stages/`)), [], 'and nothing is opened inside what cannot hold one');
  assert.deepEqual(result.elsewhere?.map((one) => one.folder), [lessons], 'the project is found as before');
});

// RW1, RWB1: the Claude desktop app kept a `cd`, so the record held two folders and no root; *Blocked* was read from the
// folder the run started in - the home folder on This computer's page - while *Private* came from the project's rules.
test('RW1: Blocked is read from the folder the rules were chosen for, whatever folders the record holds', async () => {
  const read: string[] = [];
  const useCase = new SessionReport({
    home: '/Users/someone',
    reader: { read: async () => ({ kind: 'read', model: { ...MODEL, projectRoot: { kind: 'ambiguous', count: 2 } } }) },
    files: {
      readText: async (path: string) => { read.push(path); throw new FileAccessError('not-found', path); },
      readLines: () => { throw new FileAccessError('not-found', 'lines'); },
      writeText: async () => undefined,
      ensureDirectory: async () => undefined,
    },
    createRedactor: () => new Redactor('test'),
    createRenderer: (options: ReportOptions) => new TextReportRenderer(options.width),
    htmlRenderer: { render: () => '<!doctype html>' },
    catalogue: { list: async () => ({ directory: '/stored/project', found: false, searched: [], sessions: [] }) },
    workingDirectory: '/Users/someone',
    browser: { open: async () => true },
    temporaryDirectory: '/tmp',
  } as unknown as ConstructorParameters<typeof SessionReport>[0]);

  await useCase.run({ ...OPTIONS, htmlPath: '/out/r.html', policy: DEFAULT_POLICY, rulesFrom: '/Users/someone/Projects/lessons' });
  assert.ok(read.includes('/Users/someone/Projects/lessons/.claude/settings.local.json'), 'the project the rules came from');
  assert.ok(!read.includes('/Users/someone/.claude/settings.local.json'), 'never the folder the run started in');
});

// `2026-11-20-ask-your-ai-why.md` AYD12 (decided 2026-11-22): a conversation `why` found by its record's name alone names
// no folder of the project, so its rules are read from the folder its own record holds the others in - its root - and
// from the run's folder only where the record names none.
test('asked to, a report reads its rules from the folder the conversation records, and from its own folder where none', async () => {
  const runWith = async (projectRoot: ProjectRoot, rulesFromRecord: boolean): Promise<readonly string[]> => {
    const read: string[] = [];
    const useCase = new SessionReport({
      home: '/Users/someone',
      reader: { read: async () => ({ kind: 'read', model: { ...MODEL, projectRoot } }) },
      files: {
        readText: async (path: string) => { read.push(path); throw new FileAccessError('not-found', path); },
        readLines: () => { throw new FileAccessError('not-found', 'lines'); },
        writeText: async () => undefined,
        ensureDirectory: async () => undefined,
      },
      tell: tellListPaths('/Users/someone', '/private/tmp/elsewhere'),
      createRedactor: (root: ProjectRoot) => new Redactor('test', root),
      createRenderer: (options: ReportOptions) => new TextReportRenderer(options.width),
      htmlRenderer: { render: () => '<!doctype html>' },
      catalogue: { list: async () => ({ directory: '/stored', found: false, searched: [], sessions: [] }) },
      workingDirectory: '/private/tmp/elsewhere',
      browser: { open: async () => true },
      temporaryDirectory: '/tmp',
    } as unknown as ConstructorParameters<typeof SessionReport>[0]);
    const result = await useCase.run({ ...OPTIONS, ...(rulesFromRecord ? { rulesFromRecord } : {}) });
    assert.equal(result.outcome, 'complete');
    return read;
  };
  const recorded = await runWith({ kind: 'known', path: '/Users/someone/work/the-app' }, true);
  assert.ok(recorded.includes('/Users/someone/work/the-app/.claude/settings.local.json'), 'the recorded folder\'s settings');
  assert.ok(!recorded.some((path) => path.startsWith('/private/tmp/elsewhere/.claude/')), 'never the run\'s folder\'s');

  const unnamed = await runWith({ kind: 'ambiguous', count: 2 }, true);
  assert.ok(unnamed.includes('/private/tmp/elsewhere/.claude/settings.local.json'), 'no one folder recorded: the run\'s');
  const asBefore = await runWith({ kind: 'known', path: '/Users/someone/work/the-app' }, false);
  assert.ok(asBefore.includes('/private/tmp/elsewhere/.claude/settings.local.json'), 'not asked: the run\'s folder, as ever (RW1)');
  assert.ok(!asBefore.some((path) => path.startsWith('/Users/someone/work/the-app/.claude/')));
});

// `2026-11-24-talking-about-agentwhy.md` CVB22: which calls have no result yet, so the one that asks about the record can be told from the rest.
test('a run says which calls have no result yet, and nothing where none is missing', async () => {
  const call = (id: string) => ({ id, agentId: 'sess-1', sequence: 1, toolName: 'Bash', input: {}, targets: [], commands: [], toolKnown: true, outcome: 'unknown', completeness: 'partial', evidence: { source: { kind: 'main' }, record: 1 } });
  const open = { ...MODEL, completeness: 'partial', events: [call('toolu_asking_one')], gaps: [{ kind: 'result-missing', agentId: 'sess-1' }] } as unknown as SessionModel;
  assert.deepEqual((await reportWith(succeeds, writes, [], open).useCase.run(OPTIONS)).openCalls, ['toolu_asking_one']);
  assert.equal((await reportWith(succeeds, writes).useCase.run(OPTIONS)).openCalls, undefined);
});

// The final review's 9b: a check whose state could not be read is said as not known - never as a check that runs, which would
// let the page promise a block.
test('WR10: a page whose check could not be read is drawn with it unknown, never as running', async () => {
  const pages: ReportPage[] = [];
  const useCase = new SessionReport({
    home: '/Users/someone',
    reader: { read: async () => ({ kind: 'read', model: MODEL }) },
    files: {
      readText: async (path: string) => { throw new FileAccessError('not-found', path); },
      readLines: () => { throw new FileAccessError('not-found', 'lines'); },
      writeText: async () => undefined,
      ensureDirectory: async () => undefined,
    },
    checkGone: async () => { throw new Error('a read no port names failed'); },
    createRedactor: (projectRoot: ProjectRoot) => new Redactor('test', projectRoot),
    createRenderer: (options: ReportOptions) => new TextReportRenderer(options.width),
    htmlRenderer: { render: (page: ReportPage) => { pages.push(page); return '<!doctype html>'; } },
    catalogue: { list: async () => ({ directory: '/stored/project', found: false, searched: [], sessions: [] }) },
    workingDirectory: '/work',
    browser: { open: async () => true },
    temporaryDirectory: '/tmp',
  } as unknown as ConstructorParameters<typeof SessionReport>[0]);

  const result = await useCase.run({ ...OPTIONS, htmlPath: '/out/r.html', policy: DEFAULT_POLICY });

  assert.equal(result.htmlWritten, true);
  assert.equal(pages[0]?.checkGone, 'unknown');
});
