// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { mkdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { copyCommand } from '../../src/shared/agentwhy-copy.ts';
import { runCli } from '../helpers/cli.ts';
import { cell, cellOutput, command, given, item, meta, ROOT, rolloutPath, said, TURN, turnContext } from '../helpers/codex-session.ts';
import { jsonl, writeSession } from '../helpers/synthetic-session.ts';

const english = (html: string): string => html
  .replace(/<span class="i18n" lang="(pl|de)">[\s\S]*?<\/span>(?=<span class="i18n"|[^<]*<)/g, '')
  .replace(/<span class="i18n" lang="en">([\s\S]*?)<\/span>/g, '$1');

// `2026-11-25-what-a-hook-runs.md` WR10: a report over a project whose `refuse` runs a copy of agentwhy that is gone promises no
// block - the hook fails and the call goes on - and says the check does not run; with the copy back, it promises again.
test('a report over a project whose refuse runs a copy that is gone promises no block', async (t) => {
  const home = await writeSession(t, { 'node-bin/node': '', '.claude/settings.json': '{}' });
  const project = join(home, 'Projects', 'sunny-bakery');
  const script = join(home, '.agentwhy', 'versions', '@agentwhy', 'cli', '0.11.0-3f9a1c2e', 'dist', 'cli.js');
  const copy = copyCommand(join(home, 'node-bin', 'node'), script);
  await mkdir(join(project, '.claude'), { recursive: true });
  await writeFile(join(project, '.claude', 'settings.local.json'), JSON.stringify({
    permissions: { deny: ['Read(**/.env)', 'Edit(**/.env)'] },
    hooks: { PreToolUse: [{ matcher: 'Bash|Read', hooks: [{ type: 'command', command: `${copy} refuse --settings "$CLAUDE_PROJECT_DIR/.claude/settings.local.json"` }] }] },
  }));
  const session = join(project, 'session.jsonl');
  await writeFile(session, jsonl(
    { type: 'user', isSidechain: false, cwd: project, message: { role: 'user', content: 'What is in the env file?' } },
    {
      type: 'assistant', isSidechain: false, cwd: project, uuid: '11111111-1111-4111-8111-111111111111',
      message: { role: 'assistant', content: [{ type: 'tool_use', id: 'toolu_01GONEAAAAAAAAAAAAAAAAAA', name: 'Bash', input: { command: 'cat .env' } }] },
    },
    {
      type: 'user', isSidechain: false, cwd: project,
      message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_01GONEAAAAAAAAAAAAAAAAAA', content: 'PORT=3000' }] },
    },
  ));
  const page = async (): Promise<string> => {
    const out = join(await writeSession(t, {}), 'report.html');
    const result = await runCli(['report', '--input', session, '--html', out], { cwd: project, env: { HOME: home } });
    assert.equal(result.code, 0, result.stderr);
    return readFile(out, 'utf8');
  };

  const gone = english(await page());
  assert.ok(gone.includes('Protect this file. agentwhy’s check isn’t running for Claude Code right now - the copy it runs is gone - so put it back in Settings too.'));
  assert.doesNotMatch(gone, /Protect this file\. Your AI will have to ask you before it opens it\./);

  await mkdir(join(script, '..'), { recursive: true });
  await writeFile(script, '');
  const back = english(await page());
  assert.match(back, /Protect this file\. Your AI will have to ask you before it opens it\./);
  assert.doesNotMatch(back, /check isn’t running/);
});

// Fix round 1, I2: a Codex page says the copy is gone only where it is; a copy that is there, on a Node agentwhy did not set up,
// is a check agentwhy cannot vouch for - set Codex up again - and never offers Put it back, which Settings does not show for it.
test('a Codex report: a gone copy is said as gone, a copy on another Node as one to set up again', async (t) => {
  const home = await realpath(await writeSession(t, { 'node-bin/node': '', 'other-bin/node': '', '.claude/settings.json': '{}' }));
  const project = join(home, 'Projects', 'shop');
  await mkdir(join(project, '.claude'), { recursive: true });
  await writeFile(join(project, '.claude', 'settings.local.json'), JSON.stringify({ permissions: { deny: ['Read(**/.env)', 'Edit(**/.env)'] } }));
  const rollout = join(home, '.codex', 'sessions', rolloutPath(ROOT));
  await mkdir(dirname(rollout), { recursive: true });
  await writeFile(rollout, jsonl(
    meta(ROOT, { cwd: project }), turnContext(TURN, { cwd: project }),
    given('user', 'What is in the env file?'),
    cell('call_a', 'const r = await tools.exec_command({ cmd: "cat .env" }); text(r.output)'),
    item(ROOT, { ...command('exec_a', 'cat .env', 'PORT=3000\n'), cwd: project }),
    cellOutput('call_a', 'PORT=3000\n'),
    said('msg_1', 'final_answer', 'It sets the port.'),
  ));
  const script = join(home, '.agentwhy', 'versions', '@agentwhy', 'cli', '0.11.0-3f9a1c2e', 'dist', 'cli.js');
  const checkOn = async (node: string) => {
    const copy = copyCommand(node, script);
    await writeFile(join(home, '.codex', 'hooks.json'), JSON.stringify({ hooks: {
      PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: `${copy} refuse --codex`, timeout: 30 }] }],
      Stop: [{ hooks: [{ type: 'command', command: `${copy} codex-stop --codex`, timeout: 30 }] }],
    } }));
  };
  const page = async (): Promise<string> => {
    const out = join(await writeSession(t, {}), 'report.html');
    const result = await runCli(['report', '--input', rollout, '--html', out], { cwd: project, env: { HOME: home } });
    assert.equal(result.code, 0, result.stderr);
    return english(await readFile(out, 'utf8'));
  };

  // Gone: the script is not there, whatever the Node.
  await checkOn(join(home, 'other-bin', 'node'));
  const gone = await page();
  assert.ok(gone.includes('agentwhy’s check isn’t running for Codex right now - the copy it runs is gone - so put it back in Settings too.'), 'gone');

  // There, on a Node this run would not write: no "gone", no Put it back.
  await mkdir(join(script, '..'), { recursive: true });
  await writeFile(script, '');
  const unvouched = await page();
  assert.ok(unvouched.includes('Protect this file. agentwhy didn’t set up the Node its check for Codex runs on, so set Codex up again in Settings too.'), 'unvouched');
  assert.doesNotMatch(unvouched, /is gone|put it back/i);
  assert.doesNotMatch(unvouched, /Protect this file\. Your AI will have to ask you before it opens it\./);
});
