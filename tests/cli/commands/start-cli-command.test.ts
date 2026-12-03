// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { START_USAGE, StartCliCommand } from '../../../src/cli/commands/start-cli-command.ts';
import type { StartOptions, StartOutcome } from '../../../src/report/start/session-start.ts';

const NOW = Date.parse('2026-09-14T12:00:00Z');
const DAY = 86_400_000;

function commandReturning(outcome: StartOutcome) {
  const ran: StartOptions[] = [];
  const command = new StartCliCommand({
    start: {
      run: async (options) => {
        ran.push(options);
        return { outcome, output: 'done\n' };
      },
    },
    now: NOW,
  });
  return { command, ran };
}

test('with nothing given, the range is the last seven days and the index is opened', async () => {
  const { command, ran } = commandReturning('written');

  const result = await command.execute([]);

  assert.deepEqual(ran, [{ since: { since: NOW - 7 * DAY, asked: '7d' }, open: true, share: false }]);
  assert.deepEqual(result, { kind: 'completed', output: 'done\n', exitCode: 0 });
});

test('the flags arrive as the use case expects them', async () => {
  const { command, ran } = commandReturning('written');

  await command.execute(['--since', '30d', '--out', '/somewhere', '--no-open', '--share']);

  assert.deepEqual(ran, [{ since: { since: NOW - 30 * DAY, asked: '30d' }, out: '/somewhere', open: false, share: true }]);
});

test('a policy and a settings file arrive as paths, untouched', async () => {
  const { command, ran } = commandReturning('written');

  await command.execute(['--policy', 'policy.json', '--settings', '.claude/settings.json']);

  assert.deepEqual(ran, [
    { since: { since: NOW - 7 * DAY, asked: '7d' }, policyPath: 'policy.json', settingsPath: '.claude/settings.json', open: true, share: false },
  ]);
});

test('a range that is not one is a usage error, and nothing runs', async () => {
  const { command, ran } = commandReturning('written');

  const result = await command.execute(['--since', 'last tuesday']);

  assert.equal(result.kind, 'usage-error');
  assert.deepEqual(ran, []);
});

test('a refused directory exits as a usage error, and no sessions exits as an answer', async () => {
  assert.deepEqual(await commandReturning('refused').command.execute([]), { kind: 'completed', output: 'done\n', exitCode: 2 });
  assert.deepEqual(await commandReturning('no-sessions').command.execute([]), { kind: 'completed', output: 'done\n', exitCode: 0 });
});

test('--help prints the usage and runs nothing', async () => {
  const { command, ran } = commandReturning('written');

  assert.equal((await command.execute(['--help'])).kind, 'help');
  assert.deepEqual(ran, []);
});

// worth-running-every-day R50: serving follows opening unless named either way.
test('--serve and --no-serve say whether the page is served, and not both at once', async () => {
  const { command, ran } = commandReturning('written');

  await command.execute(['--no-open', '--serve']);
  await command.execute(['--no-serve']);
  const both = await command.execute(['--serve', '--no-serve']);

  assert.deepEqual(ran.map((options) => [options.open, options.serve]), [[false, true], [true, false]]);
  assert.equal(both.kind, 'usage-error');
});

// `2026-10-02-said-where-the-person-is` SW10, SW11: what the agent runs when the person says yes to its report.
test('--session and --quiet arrive as the use case expects them, and a shared page has no session to open', async () => {
  const { command, ran } = commandReturning('written');

  await command.execute(['--no-serve', '--session', 'sess-1', '--quiet']);
  const shared = await command.execute(['--share', '--session', 'sess-1']);
  const empty = await command.execute(['--session', '']);

  assert.deepEqual(ran, [{ since: { since: NOW - 7 * DAY, asked: '7d' }, open: true, share: false, serve: false, session: 'sess-1', quiet: true }]);
  assert.deepEqual([shared.kind, empty.kind], ['usage-error', 'usage-error']);
});

// `2026-10-02-a-page-not-a-file.md` PF3: --detach runs the background start, and a page served from the background is
// never a shared or an unserved one. A bare `agentwhy` off a terminal stays a usage error (R73): a script is not a person.
test('--detach runs the background start, and only with what can be served', async () => {
  const ran: string[] = [];
  const use = (name: string) => ({ run: async (options: StartOptions) => (ran.push(`${name} ${options.quiet === true ? 'quiet' : 'loud'}`), { outcome: 'written' as const, output: '' }) });
  const typed = new StartCliCommand({ start: use('start'), detached: use('detached'), now: NOW });

  await typed.execute(['--detach', '--quiet']);
  await typed.execute([]);
  assert.deepEqual(ran, ['detached quiet', 'start loud']);

  for (const args of [['--detach', '--share'], ['--detach', '--no-serve'], ['--detach', '--serve']]) {
    assert.equal((await typed.execute(args)).kind, 'usage-error', args.join(' '));
  }
  assert.equal((await new StartCliCommand({ start: use('start'), now: NOW }).execute(['--detach'])).kind, 'usage-error', 'no background start, no flag');
});

// `2026-10-15-agentwhy-as-a-plugin.md` AP13: what the plugin's /agentwhy:report runs marks the run as the plugin's.
test('--plugin arrives as the use case expects it, and is left out where it is not given', async () => {
  const { command, ran } = commandReturning('written');
  await command.execute(['--plugin', '--setup-first', '--session', 'sess-1']);
  await command.execute([]);
  assert.deepEqual([ran[0]?.plugin, ran[0]?.setupFirst, 'plugin' in (ran[1] ?? {})], [true, true, false]);
});

// `2026-11-25-update-agentwhy-from-the-chat.md` UF3: what the phrase runs asks the detached start what its page offers about updating.
test('--update-asked arrives with --detach alone, and is left out where it is not given', async () => {
  const ran: StartOptions[] = [];
  const use = { run: async (options: StartOptions) => (ran.push(options), { outcome: 'written' as const, output: 'update: absent 0.11.0\nOpened: x\n' }) };
  const command = new StartCliCommand({ start: use, detached: use, now: NOW });

  const result = await command.execute(['--detach', '--setup-first', '--quiet', '--update-asked']);
  await command.execute(['--detach', '--quiet']);
  assert.deepEqual([ran[0]?.updateAsked, 'updateAsked' in (ran[1] ?? {})], [true, false]);
  assert.deepEqual(result, { kind: 'completed', output: 'update: absent 0.11.0\nOpened: x\n', exitCode: 0 });

  const alone = await command.execute(['--update-asked']);
  assert.equal(alone.kind, 'usage-error');
  // Fix round 1: the line is about this project's page, never a conversation's report or the plugin's run.
  for (const args of [['--detach', '--update-asked', '--session', 'sess-1'], ['--detach', '--update-asked', '--plugin']]) {
    assert.equal((await command.execute(args)).kind, 'usage-error', args.join(' '));
  }
  assert.equal(ran.length, 2, 'nothing runs');
});

// UF3 as amended: hooks of earlier releases run these words - never changed, a kind of the line only added.
test('the phrase\'s contract with every later release: START_USAGE names --project <dir> and --update-asked', () => {
  assert.match(START_USAGE, /\[--project <dir>\]/);
  assert.match(START_USAGE, /\[--update-asked\]/);
  assert.match(START_USAGE, /\n {2}--project <dir> /);
  assert.match(START_USAGE, /\n {2}--update-asked /);
});
