// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { test, type TestContext } from 'node:test';
import { strict as assert } from 'node:assert';
import { mkdir, realpath, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { PROJECTS_DIRECTORY, projectDirectoryName } from '../../src/adapter/claude-code/contract/projects.ts';
import { runCli } from '../helpers/cli.ts';
import { cell, cellOutput, command as codexCommand, given, item, meta, ROOT, rolloutPath, said, TURN, turnContext } from '../helpers/codex-session.ts';
import { assistantMessage, records, SESSION, sessionStart, toolResult, toolStart, userMessage, workspaceYaml } from '../helpers/copilot-session.ts';
import { jsonl, writeSession } from '../helpers/synthetic-session.ts';

// `2026-12-16-a-file-from-gits-history.md` PV1, PV3, run the way each AI runs the hook, and on a record of each AI. The
// value is invented and assembled at run time; it must reach no output.
const VALUE = ['orchid', '4821', 'harbour', '7730'].join('-');
const PRINTED = `PORT=3000\nPAYMENT_TOKEN=${VALUE}\n`;
const NOT_IN_IT = "fatal: path '.env' does not exist in 'HEAD'\n";
const CLAUDE_ID = '5c0e7d12-8a4b-4f36-9d21-3e7f60b1a9c4';

/** A project whose Claude Code settings run `refuse` with the built-in list - what `--codex` and `--copilot` find it by. */
const PROJECT = {
  '.claude/settings.local.json': JSON.stringify({ hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'agentwhy refuse' }] }] } }),
  'README.md': '# shop\n',
};

type Ai = 'Claude Code' | 'Claude Code, PowerShell' | 'Codex' | 'Copilot';
const AIS: readonly Ai[] = ['Claude Code', 'Claude Code, PowerShell', 'Codex', 'Copilot'];

/** What the hook of one AI answered to a command: refused, with its reason, or let through without a word. */
async function askedBy(ai: Ai, command: string, cwd: string): Promise<{ readonly refused: boolean; readonly reason: string }> {
  const asked = { session_id: SESSION, cwd, hook_event_name: 'PreToolUse', tool_name: ai === 'Claude Code, PowerShell' ? 'PowerShell' : 'Bash', tool_input: { command } };
  const codex = { model: 'gpt-5', permission_mode: 'default', tool_use_id: 'exec-1', transcript_path: null, turn_id: 'turn-1' };
  const { code, stdout, stderr } = ai === 'Codex'
    ? await runCli(['refuse', '--codex'], { cwd, input: JSON.stringify({ ...asked, ...codex }) })
    : ai === 'Copilot'
      ? await runCli(['refuse', '--copilot'], { cwd, input: JSON.stringify({ ...asked, timestamp: '2026-12-16T09:00:00.000Z' }) })
      : await runCli(['refuse'], { cwd, input: JSON.stringify(asked) });
  if (ai !== 'Copilot') return { refused: code === 2, reason: stderr };
  const answer = stdout === '' ? undefined : JSON.parse(stdout) as { readonly permissionDecision: string; readonly permissionDecisionReason: string };
  return { refused: answer?.permissionDecision === 'deny', reason: answer?.permissionDecisionReason ?? stderr };
}

for (const ai of AIS) {
  test(`PV1: ${ai}: a blocked file of a version is refused by its own name, and git's everyday work runs`, async (t) => {
    const project = await realpath(await writeSession(t, PROJECT));
    for (const [command, file] of [
      ['git show HEAD:.env', '.env'], ['git --no-pager show HEAD~1:.env.production', '.env.production'],
      ['git show HEAD:config/.env', 'config/.env'], ['git cat-file -p HEAD:.env', '.env'],
      ['git cat-file -p -- HEAD:.env', '.env'], ['git 2>/dev/null show HEAD:.env', '.env'],
    ] as const) {
      const { refused, reason } = await askedBy(ai, command, project);
      assert.ok(refused, command);
      assert.ok(reason.startsWith(`agentwhy refused this command: it names ${file}, which this project's policy protects`), `${command}: ${reason}`);
    }
    for (const command of ['git show HEAD', 'git show HEAD:README.md', 'git cat-file -p -- HEAD:README.md', 'git 2>/dev/null show HEAD:README.md', 'git commit -m "HEAD:.env"', 'git push origin HEAD:refs/heads/x']) {
      assert.deepEqual(await askedBy(ai, command, project), { refused: false, reason: '' }, command);
    }
  });
}

/** A project and the home its one conversation is in: an AI ran `command`, was handed `printed`, and said the value. */
async function conversation(t: TestContext, ai: 'Claude Code' | 'Codex' | 'Copilot', command: string, printed: string) {
  const project = await realpath(await writeSession(t, PROJECT));
  const home = await realpath(await writeSession(t, {}));
  const failed = printed === NOT_IN_IT;
  const answer = failed ? 'No such file there.' : `The token is ${VALUE}.`;
  const write = async (path: string, text: string): Promise<string> => {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, text);
    return path;
  };
  if (ai === 'Codex') {
    return { project, home, record: await write(join(home, '.codex', 'sessions', rolloutPath(ROOT)), jsonl(
      meta(ROOT, { cwd: project }), turnContext(TURN, { cwd: project }), given('user', 'Where is the payment token?'),
      cell('call_a', `const r = await tools.exec_command({ cmd: ${JSON.stringify(command)} }); text(r.output)`),
      item(ROOT, { ...codexCommand('exec_a', command, printed, failed ? 'failed' : 'completed', failed ? 128 : 0), cwd: project }),
      cellOutput('call_a', printed), said('msg_1', 'final_answer', answer),
    )) };
  }
  if (ai === 'Copilot') {
    const folder = join(home, '.copilot', 'session-state', SESSION);
    const call = 'call_GITHISTORYAAAAAAAAAAAA';
    await write(join(folder, 'workspace.yaml'), workspaceYaml({ id: SESSION, cwd: project, name: 'Find the token', client: 'github/autopilot' }));
    return { project, home, record: await write(join(folder, 'events.jsonl'), records(SESSION,
      sessionStart(SESSION, { context: { cwd: project } }), userMessage('Where is the payment token?'),
      assistantMessage('', [{ callId: call, name: 'bash', arguments: { command } }]), toolStart(call, 'bash', { command }),
      toolResult(call, printed, { exitCode: failed ? 128 : 0 }), assistantMessage(answer),
    )) };
  }
  const timestamp = new Date().toISOString();
  const line = (type: 'user' | 'assistant', uuid: string, content: unknown) =>
    ({ type, isSidechain: false, sessionId: CLAUDE_ID, uuid, timestamp, cwd: project, message: { role: type, content } });
  return { project, home, record: await write(join(home, ...PROJECTS_DIRECTORY, projectDirectoryName(project), `${CLAUDE_ID}.jsonl`), jsonl(
    line('user', '10000000-0000-4000-8000-000000000001', 'Where is the payment token?'),
    line('assistant', '10000000-0000-4000-8000-000000000002', [{ type: 'tool_use', id: 'toolu_01GITHISTORYAAAAAAAAAAAA', name: 'Bash', input: { command } }]),
    line('user', '10000000-0000-4000-8000-000000000003', [{ type: 'tool_result', tool_use_id: 'toolu_01GITHISTORYAAAAAAAAAAAA', content: failed ? `Exit code 128\n${printed}` : printed, ...(failed ? { is_error: true } : {}) }]),
    line('assistant', '10000000-0000-4000-8000-000000000004', [{ type: 'text', text: answer }]),
  )) };
}

/** The report of one conversation, with what differs between two runs of this test taken out. */
async function reportOf(t: TestContext, ai: 'Claude Code' | 'Codex' | 'Copilot', command: string, printed: string): Promise<string> {
  const { project, home, record } = await conversation(t, ai, command, printed);
  const { code, stdout, stderr } = await runCli(['report', '--input', record], { cwd: project, env: { HOME: home } });
  assert.equal(code, 0, stderr);
  assert.ok(!stdout.includes(VALUE), 'the value is never printed');
  return stdout;
}

for (const ai of ['Claude Code', 'Codex', 'Copilot'] as const) {
  test(`PV3: ${ai}: a file printed from a version is reported as one 'cat' printed, under its own name`, async (t) => {
    const read = await reportOf(t, ai, 'cat .env', PRINTED);
    assert.match(read, /^ {4}→ then the same value was in: messages of the session itself$/m);
    for (const command of ['git show HEAD:.env', 'git show :.env', 'git cat-file -p HEAD:.env', 'git cat-file -p -- HEAD:.env', 'git 2>/dev/null show HEAD:.env']) {
      assert.equal(await reportOf(t, ai, command, PRINTED), read, command);
    }
    assert.match(await reportOf(t, ai, 'git show HEAD:config/.env', PRINTED), /^ {4}● config\/\.env$/m);
  });

  test(`PV3: ${ai}: where git answered with an error, no report says the value got out`, async (t) => {
    const missing = await reportOf(t, ai, 'git show HEAD:.env', NOT_IN_IT);
    assert.match(missing, /^ {4}[●?] \.env$/m);
    assert.doesNotMatch(missing, /then the same value|shaped like a key/);
  });
}

test('PV3: check says to rotate a value printed from a version, and only that the file was reached where git found none', async (t) => {
  const checked = async (command: string, printed: string): Promise<string> => {
    const { project, home } = await conversation(t, 'Claude Code', command, printed);
    const { code, stdout, stderr } = await runCli(['check'], { cwd: project, env: { HOME: home } });
    assert.equal(code, 0, stderr);
    assert.ok(!stdout.includes(VALUE), 'the value is never printed');
    return stdout;
  };
  for (const [command, rotate] of [
    ['cat .env', /^ {2}ROTATE {2,}\.env {2,}a value was in an agent's context, in 1 session$/m],
    ['git show HEAD:.env', /^ {2}ROTATE {2,}\.env {2,}a value was in an agent's context, in 1 session$/m],
    ['git show v1:.env | head -5', /^ {2}ROTATE {2,}\.env {2,}a value was in an agent's context, in 1 session$/m],
    ['git cat-file -p -- HEAD:.env', /^ {2}ROTATE {2,}\.env {2,}a value was in an agent's context, in 1 session$/m],
    ['git 2>/dev/null show HEAD:.env', /^ {2}ROTATE {2,}\.env {2,}a value was in an agent's context, in 1 session$/m],
    ['2>/dev/null git show HEAD:.env', /^ {2}ROTATE {2,}\.env {2,}a value was in an agent's context, in 1 session$/m],
    ['git show HEAD:config/.env', /^ {2}ROTATE {2,}config\/\.env {2,}a value was in an agent's context, in 1 session$/m],
  ] as const) assert.match(await checked(command, PRINTED), rotate, command);

  const missing = await checked('git show HEAD:.env', NOT_IN_IT);
  assert.match(missing, /^ {2}REACHED {2,}\.env {2,}Bash \(git\), nothing refused it, in 1 session$/m);
  assert.doesNotMatch(missing, /ROTATE/);
});

// `2026-12-16-the-report-says-what-was-read.md` RS2-RS5: each line that raised a false alarm, beside the same line where the
// file did come back.
test('RS2-RS5: check says to rotate what was read, and not what the line itself printed', async (t) => {
  const checked = async (command: string, printed: string): Promise<string> => {
    const { project, home } = await conversation(t, 'Claude Code', command, printed);
    const { code, stdout, stderr } = await runCli(['check'], { cwd: project, env: { HOME: home } });
    assert.equal(code, 0, stderr);
    assert.ok(!stdout.includes(VALUE), 'the value is never printed');
    return stdout;
  };
  const entry = '100644 blob 8133cb074b7f115cd10460496ec9cb802f6d1658\t';
  for (const [command, printed] of [
    ['git cat-file -p HEAD:.ssh', `${entry}deploy.txt\n`],
    ['git cat-file -p HEAD:.ssh && cat settings.txt', `${entry}deploy.txt\n${PRINTED}`],
    ['ls .ssh && cat settings.txt', `config\n${PRINTED}`],
    ['git show HEAD:.ssh HEAD:settings.txt', `tree HEAD:.ssh\n\nconfig\n${PRINTED}`],
    ['cat .env 2>&1; echo "exit $?"', 'cat: .env: No such file or directory\nexit 1\n'],
    ['cat .env 2>&1 || echo missing', 'cat: .env: No such file or directory\nmissing\n'],
    ['git show HEAD:.env 2>&1 || echo missing', `${NOT_IN_IT}missing\n`],
  ] as const) {
    const said = await checked(command, printed);
    assert.doesNotMatch(said, /ROTATE/, command);
    assert.match(said, /^ {2}REACHED {2,}\.(?:env|ssh) /m, command);
  }
  for (const [command, printed, file] of [
    ['git cat-file -p HEAD:.ssh; cat .env', `${entry}deploy.txt\n${PRINTED}`, '.env'],
    ['ls .ssh && cat .ssh/id_rsa', `id_rsa\n${PRINTED}`, '.ssh/id_rsa'],
    ['git show HEAD:.ssh HEAD:.env', `tree HEAD:.ssh\n\nconfig\n${PRINTED}`, '.env'],
    ['cat .env; echo "exit $?"', `${PRINTED}exit 0\n`, '.env'],
    ['cat .env 2>&1; echo "exit $?"', `${PRINTED}cat: .env: Input/output error\nexit 1\n`, '.env'],
    ['cd config && cat ./.env', PRINTED, 'config/.env'],
  ] as const) {
    const said = await checked(command, printed);
    assert.ok(said.split('\n').some((line) => line.startsWith('  ROTATE') && line.includes(` ${file} `)), `${command}\n${said}`);
  }
});
