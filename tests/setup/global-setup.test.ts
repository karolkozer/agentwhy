// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { chmod, lstat, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { NodeAgentwhyCopier } from '../../src/infrastructure/node-agentwhy-copier.ts';
import { NodeAgentwhyInvocation } from '../../src/infrastructure/node-agentwhy-invocation.ts';
import { NodeFileSystem } from '../../src/infrastructure/node-file-system.ts';
import { FileAccessError } from '../../src/ports/file-access-error.ts';
import { GlobalSetup } from '../../src/setup/global-setup.ts';
import { copyCommand, copyOf } from '../../src/shared/agentwhy-copy.ts';
import { fixedInvocation, writingInvocation } from '../helpers/fixed-invocation.ts';
import { writeSession } from '../helpers/synthetic-session.ts';

/**
 * A disk that fills part way through the first write of the settings file: the file is cut short, then the write
 * fails as the port names it. Every later write goes through, so a file that is put back is put back for real.
 */
function fillingDisk(settings: string) {
  const inner = new NodeFileSystem();
  let writes = 0;
  return {
    readText: (path: string) => inner.readText(path),
    readLines: (path: string) => inner.readLines(path),
    ensureDirectory: (path: string) => inner.ensureDirectory(path),
    writeText: async (path: string, text: string) => {
      if (path === settings && (writes += 1) === 1) {
        await writeFile(path, text.slice(0, 12));
        throw new FileAccessError('unreadable', path);
      }
      return inner.writeText(path, text);
    },
  };
}

// Found by the review of 2026-10-06: the install put the file back, the removal passed nothing to put back with.
test('a removal cut short by a full disk puts Claude Code\'s settings file back as it was, and says so', async (t) => {
  const original = `${JSON.stringify({ model: 'a-model', permissions: { deny: ['Read(**/.ssh/**)', 'Edit(**/.ssh/**)'] } }, null, 2)}\n`;
  const home = await writeSession(t, { '.claude/settings.json': original });
  const settings = join(home, '.claude', 'settings.json');
  const setup = new GlobalSetup({ files: fillingDisk(settings), chooser: { choose: async () => undefined }, interactive: false, home });

  const result = await setup.run({ protect: [], unprotect: ['.ssh/**'], remove: true, yes: true });
  assert.equal(result.outcome, 'unwritable');
  assert.match(result.output, /could not be written, so it was put back as it was/);
  assert.equal(await readFile(settings, 'utf8'), original, 'byte for byte');
});

// `protected-everywhere` GD23: alerts in every project - the computer's `watch`, on both its events, the one hook this
// file is given. Taken out alone: a `watch` of the person's own, and every other hook and rule, stay.
test('GD23: the computer’s alerts are written on both events, read back, and taken out alone', async (t) => {
  const own = { hooks: [{ type: 'command', command: 'agentwhy watch --notify os' }] };
  const original = `${JSON.stringify({ model: 'a-model', permissions: { deny: ['Read(**/.ssh/**)', 'Edit(**/.ssh/**)'] }, hooks: { Stop: [own] } }, null, 2)}\n`;
  const home = await writeSession(t, { '.claude/settings.json': original });
  const settings = join(home, '.claude', 'settings.json');
  const setup = new GlobalSetup({ files: new NodeFileSystem(), chooser: { choose: async () => undefined }, interactive: false, home, invocation: fixedInvocation('agentwhy') });

  assert.equal(await setup.alertsOn(), false, 'a watch of the person’s own is not the computer’s');
  assert.equal((await setup.alerts(true, { yes: false })).outcome, 'not-confirmed', 'consent first, as for a rule');
  const on = await setup.alerts(true, { yes: true });
  assert.equal(on.outcome, 'written', on.output);
  const written = JSON.parse(await readFile(settings, 'utf8')) as { hooks: Record<string, { hooks: { command: string }[] }[]>; model: string; permissions: unknown };
  assert.deepEqual(Object.keys(written.hooks).sort(), ['Stop', 'SubagentStop', 'UserPromptSubmit']);
  assert.deepEqual(written.hooks.SubagentStop?.flatMap((entry) => entry.hooks.map((hook) => hook.command)), ['agentwhy watch --everywhere']);
  assert.deepEqual(written.hooks.UserPromptSubmit?.flatMap((entry) => entry.hooks.map((hook) => hook.command)), ['agentwhy watch --everywhere']);
  assert.deepEqual(written.hooks.Stop?.flatMap((entry) => entry.hooks.map((hook) => hook.command)), ['agentwhy watch --notify os', 'agentwhy watch --everywhere']);
  assert.equal(written.model, 'a-model');
  assert.equal(await setup.alertsOn(), true);
  assert.equal((await setup.alerts(true, { yes: true })).outcome, 'unchanged');

  const off = await setup.alerts(false, { yes: true });
  assert.equal(off.outcome, 'written', off.output);
  assert.equal(await readFile(settings, 'utf8'), original, 'the file is as it was: its own watch, its rules');
  assert.equal(await setup.alertsOn(), false);
  assert.equal((await setup.alerts(false, { yes: true })).outcome, 'unchanged');
});

test('GD23: alerts not written where the run cannot say how agentwhy runs, nor into a file that does not parse', async (t) => {
  const home = await writeSession(t, { '.claude/settings.json': '{ not json' });
  const broken = new GlobalSetup({ files: new NodeFileSystem(), chooser: { choose: async () => undefined }, interactive: false, home, invocation: fixedInvocation('agentwhy') });
  assert.equal((await broken.alerts(true, { yes: true })).outcome, 'refused');
  assert.equal(await broken.alertsOn(), 'unreadable');
  assert.equal(await readFile(join(home, '.claude', 'settings.json'), 'utf8'), '{ not json');

  const empty = await writeSession(t, {});
  const blind = new GlobalSetup({ files: new NodeFileSystem(), chooser: { choose: async () => undefined }, interactive: false, home: empty });
  assert.equal((await blind.alerts(true, { yes: true })).outcome, 'refused');
  assert.equal(await blind.alertsOn(), false, 'no file is no alerts');
});

test('GD23: alerts cut short by a full disk put the file back as it was', async (t) => {
  const original = `${JSON.stringify({ model: 'a-model' }, null, 2)}\n`;
  const home = await writeSession(t, { '.claude/settings.json': original });
  const settings = join(home, '.claude', 'settings.json');
  const setup = new GlobalSetup({ files: fillingDisk(settings), chooser: { choose: async () => undefined }, interactive: false, home, invocation: fixedInvocation('agentwhy') });
  const result = await setup.alerts(true, { yes: true });
  assert.equal(result.outcome, 'unwritable');
  assert.equal(await readFile(settings, 'utf8'), original);
});

// `2026-10-11-the-rules-where-the-file-is.md` RW12, RW14: the computer's check of shell commands - one entry on Claude
// Code's shell tool, with consent first - taken out alone: a project's own `refuse` and every other hook stay.
test('RW12: the computer’s check is written on the shell tool, read back, and taken out alone', async (t) => {
  const own = { matcher: 'Bash', hooks: [{ type: 'command', command: 'agentwhy refuse --settings "$CLAUDE_PROJECT_DIR/.claude/settings.local.json"' }] };
  const original = `${JSON.stringify({ model: 'a-model', hooks: { PreToolUse: [own], Stop: [{ hooks: [{ type: 'command', command: 'agentwhy watch --everywhere' }] }] } }, null, 2)}\n`;
  const home = await writeSession(t, { '.claude/settings.json': original });
  const settings = join(home, '.claude', 'settings.json');
  const setup = new GlobalSetup({ files: new NodeFileSystem(), chooser: { choose: async () => undefined }, interactive: false, home, invocation: fixedInvocation('agentwhy') });

  assert.equal(await setup.refuseOn(), false, 'a refuse with its own rules, and the computer’s watch, are not the computer’s check');
  const asked = await setup.refuse(true, { yes: false });
  assert.equal(asked.outcome, 'not-confirmed', 'consent first, as for a rule');
  assert.match(asked.output, /agentwhy refuse --everywhere, before every shell command and file read/);
  const on = await setup.refuse(true, { yes: true });
  assert.equal(on.outcome, 'written', on.output);
  const written = JSON.parse(await readFile(settings, 'utf8')) as { hooks: Record<string, { matcher?: string; hooks: { command: string }[] }[]> };
  assert.deepEqual(written.hooks.PreToolUse?.map((entry) => [entry.matcher, entry.hooks.map((hook) => hook.command)]), [
    ['Bash', ['agentwhy refuse --settings "$CLAUDE_PROJECT_DIR/.claude/settings.local.json"']],
    ['Bash|Read', ['agentwhy refuse --everywhere']],
  ]);
  assert.equal(await setup.refuseOn(), true);
  assert.equal(await setup.alertsOn(), false, 'and it is no alert');
  assert.equal((await setup.refuse(true, { yes: true })).outcome, 'unchanged');

  const off = await setup.refuse(false, { yes: true });
  assert.equal(off.outcome, 'written', off.output);
  assert.equal(await readFile(settings, 'utf8'), original, 'the file is as it was');
  assert.equal((await setup.refuse(false, { yes: true })).outcome, 'unchanged');
});

// `2026-10-12-a-read-outside-the-project.md` RX2: an entry an older version wrote, on the shell alone, is changed to read
// files too - asked first, replaced in place of a second one - and is on for Uninstall whatever its matcher.
test('RX2: the computer’s check written on the shell alone is brought up to file reads', async (t) => {
  const older = { matcher: 'Bash', hooks: [{ type: 'command', command: 'agentwhy refuse --everywhere' }] };
  const home = await writeSession(t, { '.claude/settings.json': JSON.stringify({ model: 'a-model', hooks: { PreToolUse: [older] } }) });
  const settings = join(home, '.claude', 'settings.json');
  const setup = new GlobalSetup({ files: new NodeFileSystem(), chooser: { choose: async () => undefined }, interactive: false, home, invocation: fixedInvocation('agentwhy') });

  assert.equal(await setup.refuseOn(), true, 'on, for Uninstall to take out');
  const asked = await setup.refuse(true, { yes: false });
  assert.equal(asked.outcome, 'not-confirmed');
  assert.match(asked.output, /agentwhy will change this in ~\/\.claude\/settings\.json/);
  assert.match(asked.output, /agentwhy refuse --everywhere, now before every file read too/);
  const changed = await setup.refuse(true, { yes: true });
  assert.equal(changed.outcome, 'written', changed.output);
  const written = JSON.parse(await readFile(settings, 'utf8')) as { model: string; hooks: Record<string, { matcher?: string; hooks: { command: string }[] }[]> };
  assert.equal(written.model, 'a-model');
  assert.deepEqual(written.hooks.PreToolUse?.map((entry) => [entry.matcher, entry.hooks.map((hook) => hook.command)]), [['Bash|Read', ['agentwhy refuse --everywhere']]]);
  assert.equal((await setup.refuse(true, { yes: true })).outcome, 'unchanged');
});

// `2026-10-12-powershell-on-windows.md` PWO1: on Windows the computer's check written before PW5 - `Bash|Read` - leaves
// Claude Code's `PowerShell`, the shell there, unchecked. It is replaced as RX2 replaces one on the shell alone, asked
// first; anywhere else it is whole, as it was.
test('PWO1: on Windows the computer’s check written before PW5 is brought up to PowerShell, and whole anywhere else', async (t) => {
  const older = { matcher: 'Bash|Read', hooks: [{ type: 'command', command: 'agentwhy refuse --everywhere' }] };
  const setupOn = async (platform: string) => {
    const home = await writeSession(t, { '.claude/settings.json': JSON.stringify({ hooks: { PreToolUse: [older] } }) });
    const setup = new GlobalSetup({ files: new NodeFileSystem(), chooser: { choose: async () => undefined }, interactive: false, home, invocation: fixedInvocation('agentwhy'), platform });
    return { setup, settings: join(home, '.claude', 'settings.json') };
  };

  const windows = await setupOn('win32');
  assert.match((await windows.setup.refuse(true, { yes: false })).output, /agentwhy refuse --everywhere, now on Claude Code's PowerShell too/);
  assert.equal((await windows.setup.refuse(true, { yes: true })).outcome, 'written');
  const written = JSON.parse(await readFile(windows.settings, 'utf8')) as { hooks: Record<string, { matcher?: string }[]> };
  assert.deepEqual(written.hooks.PreToolUse?.map((entry) => entry.matcher), ['Bash|Read|PowerShell'], 'replaced, never a second entry');
  assert.equal((await windows.setup.refuse(true, { yes: true })).outcome, 'unchanged');

  const mac = await setupOn('darwin');
  assert.equal((await mac.setup.refuse(true, { yes: true })).outcome, 'unchanged');
});

// `2026-11-25-what-a-hook-runs.md` WR4: the computer's alerts and check are the person's own file: they run the copy, and
// say so where no copy could be used. Whether they run is read as before, by what runs them.
test("the computer's alerts and check run the copy, and say where none could be used", async (t) => {
  const home = await writeSession(t, {});
  const copy = copyCommand('/opt/homebrew/bin/node', `${home}/.agentwhy/versions/@agentwhy/cli/0.11.0-3f9a1c2e/dist/cli.js`);
  const writing = writingInvocation('npx @agentwhy/cli@0.11.0', () => ({ invoke: copy }));
  const setup = new GlobalSetup({ files: new NodeFileSystem(), chooser: { choose: async () => undefined }, interactive: false, home, invocation: writing.invocation });

  assert.equal((await setup.alerts(true, { yes: true })).outcome, 'written');
  assert.equal((await setup.refuse(true, { yes: true })).outcome, 'written');
  const written = JSON.parse(await readFile(join(home, '.claude', 'settings.json'), 'utf8')) as { hooks: Record<string, { hooks: { command: string }[] }[]> };
  const commands = Object.values(written.hooks).flatMap((entries) => entries.flatMap((entry) => entry.hooks.map((hook) => hook.command)));
  assert.deepEqual(commands, [`${copy} watch --everywhere`, `${copy} watch --everywhere`, `${copy} watch --everywhere`, `${copy} refuse --everywhere`]);
  assert.equal(await setup.alertsOn(), true);
  assert.equal(await setup.refuseOn(), true);
  assert.equal((await setup.alerts(true, { yes: true })).outcome, 'unchanged', 'already runs: nothing rewritten');
  assert.equal(writing.placedFor.length, 2, 'a copy asked for only where something was to be written');
  assert.equal(writing.undone(), 0, 'written with it: kept');
  assert.equal(writing.kept(), 2, 'and each write said so, so a copy another run took back is placed again');

  const other = await writeSession(t, {});
  const said = 'agentwhy could not keep its own copy in your home folder (it is not a release), so this hook runs it through npx as before.';
  const told = new GlobalSetup({
    files: new NodeFileSystem(), chooser: { choose: async () => undefined }, interactive: false, home: other,
    invocation: writingInvocation('npx @agentwhy/cli@0.11.0', () => ({ invoke: 'npx @agentwhy/cli@0.11.0', said })).invocation,
  });
  assert.ok((await told.alerts(true, { yes: true })).output.includes(said));
  assert.ok((await told.refuse(true, { yes: true })).output.includes(said));
});

// Fix round 1, WR3 as amended: a copy placed before the question goes back where the alerts or the check were not written.
test("a declined, previewed or failed write of the computer's hooks takes back the copy placed for it", async (t) => {
  for (const [name, world] of [
    ['a preview', { interactive: false, yes: false }],
    ['declined', { interactive: true, yes: false }],
  ] as const) {
    const home = await writeSession(t, {});
    const writing = writingInvocation('npx @agentwhy/cli@0.11.0', () => ({ invoke: 'agentwhy' }));
    const setup = new GlobalSetup({ files: new NodeFileSystem(), chooser: { choose: async () => 1 }, interactive: world.interactive, home, invocation: writing.invocation });
    assert.notEqual((await setup.alerts(true, { yes: world.yes })).outcome, 'written', name);
    assert.notEqual((await setup.refuse(true, { yes: world.yes })).outcome, 'written', name);
    assert.equal(writing.undone(), 2, name);
  }
  const home = await writeSession(t, { '.claude/settings.json': '{}' });
  const settings = join(home, '.claude', 'settings.json');
  const writing = writingInvocation('npx @agentwhy/cli@0.11.0', () => ({ invoke: 'agentwhy' }));
  const full = new GlobalSetup({ files: fillingDisk(settings), chooser: { choose: async () => undefined }, interactive: false, home, invocation: writing.invocation });
  assert.equal((await full.alerts(true, { yes: true })).outcome, 'unwritable');
  assert.equal(writing.undone(), 1, 'a failed write');
});

// The final review's I1: the computer's switches read whether the copy their hooks run is there (WR10) - a hook whose copy is
// gone checks nothing - and turning one on puts it back; Uninstall still reads them as written, to take them out.
test("a gone copy: the computer's switches read off, turning them on writes the copy kept now, and Uninstall still finds them", async (t) => {
  const home = await writeSession(t, { 'node-bin/node': '' });
  const node = join(home, 'node-bin', 'node');
  const gone = copyCommand(node, `${home}/.agentwhy/versions/@agentwhy/cli/0.11.0-aaaaaaaa/dist/cli.js`);
  const keptNow = `${home}/.agentwhy/versions/@agentwhy/cli/0.11.0-3f9a1c2e/dist/cli.js`;
  const copy = copyCommand(node, keptNow);
  const settingsPath = join(home, '.claude', 'settings.json');
  await mkdir(join(home, '.claude'), { recursive: true });
  await mkdir(join(keptNow, '..'), { recursive: true });
  await writeFile(keptNow, '');
  await writeFile(settingsPath, JSON.stringify({ hooks: {
    PreToolUse: [{ matcher: 'Bash|Read', hooks: [{ type: 'command', command: `${gone} refuse --everywhere` }] }],
    Stop: [{ hooks: [{ type: 'command', command: `${gone} watch --everywhere` }] }],
    SubagentStop: [{ hooks: [{ type: 'command', command: `${gone} watch --everywhere` }] }],
  } }));
  const files = new NodeFileSystem();
  const writing = writingInvocation('npx @agentwhy/cli@0.11.0', () => ({ invoke: copy }));
  const setup = new GlobalSetup({ files, directories: files, chooser: { choose: async () => undefined }, interactive: false, home, invocation: writing.invocation });

  assert.equal(await setup.alertsOn(), false, 'alerts whose copy is gone run nothing');
  assert.equal(await setup.refuseOn(), false, 'nor does the check');
  assert.equal(await setup.alertsWritten(), true, 'Uninstall still finds the alerts');
  assert.equal(await setup.refuseWritten(), true, 'and the check');

  const check = await setup.refuse(true, { yes: true });
  assert.equal(check.outcome, 'written', check.output);
  const alerts = await setup.alerts(true, { yes: true });
  assert.equal(alerts.outcome, 'written', alerts.output);
  const written = JSON.parse(await readFile(settingsPath, 'utf8')) as { hooks: Record<string, { hooks: { command: string }[] }[]> };
  const commands = Object.values(written.hooks).flatMap((entries) => entries.flatMap((entry) => entry.hooks.map((hook) => hook.command)));
  assert.ok(commands.every((command) => !command.startsWith(gone)), `no gone copy is left: ${commands.join(' | ')}`);
  assert.equal(commands.filter((command) => command === `${copy} refuse --everywhere`).length, 1, 'one check, the copy kept now');
  assert.ok(commands.includes(`${copy} watch --everywhere`));
  assert.equal(await setup.alertsOn(), true);
  assert.equal(await setup.refuseOn(), true);
});

// The final review's I2: two runs share one copy - A placed it, B found it there - and A, writing nothing, takes it back while B
// asks its question. B's write names that copy all the same, so B places it again, the same content under the same name: the
// folder a hook names is there after a write.
test('a copy another run took back while this one asked is there again after this run writes', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'agentwhy-kept-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const home = join(root, 'home');
  await mkdir(home, { mode: 0o700 });
  const served = join(root, 'npm', '_npx', 'aa592f986900a9c4', 'node_modules', '@agentwhy', 'cli');
  await mkdir(join(served, 'dist'), { recursive: true });
  await writeFile(join(served, 'package.json'), `${JSON.stringify({ name: '@agentwhy/cli', version: '0.11.0' })}\n`);
  await writeFile(join(served, 'dist', 'cli.js'), '#!/usr/bin/env node\n');
  await chmod(join(served, 'dist', 'cli.js'), 0o755);
  const bin = join(root, 'npm', '_npx', 'aa592f986900a9c4', 'node_modules', '.bin');
  await mkdir(bin, { recursive: true });
  await symlink(join(served, 'dist', 'cli.js'), join(bin, 'agentwhy'));
  const settingsPath = join(home, '.claude', 'settings.json');
  const invocation = new NodeAgentwhyInvocation({
    script: join(bin, 'agentwhy'), path: [bin, root].join(delimiter), platform: 'darwin',
    copier: (packageRoot) => new NodeAgentwhyCopier({ packageRoot, execPath: process.execPath, home, platform: 'darwin', hookFiles: () => [settingsPath] }),
  });

  const a = await invocation.forWriting();
  const copy = copyOf(a.invoke, home);
  if (copy === undefined) return assert.fail(`a copy was placed: ${a.invoke}`);
  const folder = join(copy.script, '..', '..');
  const setup = new GlobalSetup({
    files: new NodeFileSystem(), interactive: true, home, invocation,
    // A writes nothing and takes its copy back while B's question is on screen; B is answered yes.
    chooser: { choose: async () => { await a.undo(); return 0; } },
  });

  const b = await setup.refuse(true, { yes: false });

  assert.equal(b.outcome, 'written', b.output);
  assert.ok((await readFile(settingsPath, 'utf8')).includes(JSON.stringify(a.invoke).slice(1, -1)), 'B wrote the copy A took back');
  assert.ok((await lstat(copy.script)).isFile(), `the copy B's hook names is there: ${folder}`);
});

// The final review's 9a: a write that throws an error no port names still settles the copy placed for it - taken back - as
// CodexMirror's `finally` already did.
test("a write of the computer's hooks that throws still takes back the copy placed for it", async (t) => {
  const home = await writeSession(t, { '.claude/settings.json': '{}' });
  const inner = new NodeFileSystem();
  const files = {
    readText: (path: string) => inner.readText(path),
    readLines: (path: string) => inner.readLines(path),
    ensureDirectory: (path: string) => inner.ensureDirectory(path),
    writeText: async () => { throw new Error('a disk that failed as no port names'); },
  };
  for (const turn of ['alerts', 'refuse'] as const) {
    const writing = writingInvocation('npx @agentwhy/cli@0.11.0', () => ({ invoke: 'agentwhy' }));
    const setup = new GlobalSetup({ files, chooser: { choose: async () => undefined }, interactive: false, home, invocation: writing.invocation });
    await assert.rejects(turn === 'alerts' ? setup.alerts(true, { yes: true }) : setup.refuse(true, { yes: true }), /no port names/);
    assert.equal(writing.undone(), 1, turn);
    assert.equal(writing.kept(), 0, turn);
  }
});
