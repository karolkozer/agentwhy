// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { test, type TestContext } from 'node:test';
import { strict as assert } from 'node:assert';
import { chmod, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { NodeFileSystem } from '../../src/infrastructure/node-file-system.ts';
import type { ServerTrialOutcome, ServerTrialRun } from '../../src/ports/server-trial.ts';
import { CodexCard } from '../../src/setup/codex-card.ts';
import { CodexMirror } from '../../src/setup/codex-mirror.ts';
import { ProjectSetup, type SetupOptions, type SetupUseCase } from '../../src/setup/project-setup.ts';
import { copyCommand } from '../../src/shared/agentwhy-copy.ts';
import { writeSession } from '../helpers/synthetic-session.ts';
import { EVERY_FILE } from '../helpers/copy-vouch.ts';
import { writingInvocation } from '../helpers/fixed-invocation.ts';

// `.ai/specs/2026-11-25-the-card-in-codex.md` CCX1-CCX6.
const ON: SetupOptions = { protect: [], remove: false, yes: true, codexCard: true };
const OFF: SetupOptions = { protect: [], remove: true, yes: true, codexCard: false };
const REFUSE: SetupOptions = { hooks: ['refuse'], protect: [], remove: false, yes: true, invoke: 'agentwhy', cardToo: true };
const ANSWERED: ServerTrialOutcome = { kind: 'answered', name: 'agentwhy' };

interface World {
  readonly config?: string;
  readonly computer?: boolean;
  readonly interactive?: boolean;
  readonly answers?: readonly number[];
  readonly trial?: ServerTrialOutcome | null;
  readonly found?: string;
  /** What a file of the person's own is given (WR4): built from the home, a copy's command. Defaults to `found`. */
  readonly writing?: (home: string) => { readonly invoke: string; readonly said?: string };
  readonly version?: string;
  readonly beforeAnswer?: (path: string) => Promise<void>;
  /** Where a copy is looked for (WR10); absent, every copy a test names is there. */
  readonly real?: boolean;
}

async function world(t: TestContext, { config, computer = true, interactive = false, answers = [], trial = ANSWERED, found = 'npx @agentwhy/cli@1.2.3', writing, version = '1.2.3', beforeAnswer, real = false }: World = {}) {
  const home = await writeSession(t, {});
  const root = join(home, 'shop');
  await mkdir(root);
  const path = join(home, '.codex', 'config.toml');
  if (computer) await mkdir(join(home, '.codex'));
  if (config !== undefined) await writeFile(path, config);
  const files = new NodeFileSystem();
  const left = [...answers];
  const asked: string[] = [];
  const tried: ServerTrialRun[] = [];
  const chooser = { choose: async (heading: string) => { asked.push(heading); await beforeAnswer?.(path); return left.shift(); } };
  const placing = writingInvocation(found, () => writing?.(home) ?? { invoke: found }, version);
  const invocation = placing.invocation;
  const shared = { files, chooser, interactive, home, invocation, codexOnThisComputer: async () => computer, trialFolder: root };
  const inner: SetupUseCase = new CodexMirror({
    ...shared,
    setup: new ProjectSetup({ files, chooser, hookChooser: { chooseMany: async () => undefined }, asker: { ask: async () => undefined }, interactive, workingDirectory: root, home, invocation }),
    workingDirectory: root,
    trial: { run: async () => ({ kind: 'ran', exitCode: 0, stderr: '' }) },
  });
  const card = new CodexCard({ ...shared, directories: real ? files : EVERY_FILE, setup: inner, ...(trial === null ? {} : { serverTrial: { run: async (run) => { tried.push(run); return trial; } } }) });
  return { card, inner, asked, tried, path, home, undone: placing.undone, read: () => readFile(path, 'utf8').catch(() => undefined) };
}

test('asked for alone it is one table, tried first, with nothing of Claude Code\'s written', async (t) => {
  const { card, tried, read } = await world(t, { config: 'model = "x"\n' });
  const result = await card.run(ON);
  assert.equal(result.outcome, 'written', result.output);
  assert.match(result.output, /its card's server {3}npx -y @agentwhy\/cli@1\.2\.3 cards[\s\S]*A small program of agentwhy's runs while a Codex conversation is open[\s\S]*the next time it starts/);
  assert.deepEqual(tried.map((one) => one.run), [['npx', '-y', '@agentwhy/cli@1.2.3', 'cards']]);
  assert.match((await read()) ?? '', /^model = "x"\n\n\[mcp_servers\.agentwhy\]\n/);
  assert.equal((await card.run(ON)).outcome, 'unchanged');
  assert.equal((await card.run(OFF)).outcome, 'written');
  assert.equal(await read(), 'model = "x"\n');
  assert.equal((await card.run(OFF)).outcome, 'unchanged');
});

test('a server that is not agentwhy\'s, says something first, or never answers is not written', async (t) => {
  for (const [trial, why] of [
    [{ kind: 'answered', name: 'other' }, /answered as other/], [{ kind: 'other' }, /something else before its answer/],
    [{ kind: 'timed-out' }, /did not answer in 30 seconds/], [{ kind: 'not-started', reason: 'spawn npx ENOENT' }, /did not start \(spawn npx ENOENT\)/], [null, /could not try/],
  ] as const) {
    const { card, read } = await world(t, { config: '', trial });
    const result = await card.run(ON);
    assert.equal(result.outcome, 'refused');
    assert.match(result.output, why);
    assert.equal(await read(), '');
  }
});

test('a table of the person\'s, and one in another form, stay as they are', async (t) => {
  for (const config of ['[mcp_servers.agentwhy]\ncommand = "node"\nargs = ["/x/cli.js", "cards"]\n', '[mcp_servers]\nagentwhy = { command = "x" }\n']) {
    const { card, tried, read } = await world(t, { config });
    for (const options of [ON, OFF, { ...REFUSE }, { protect: [], remove: false, yes: true, update: true }, { protect: [], remove: true, yes: true, codex: true, hooks: [] }] satisfies SetupOptions[]) await card.run(options);
    assert.ok((await read())?.includes(config), 'its own lines are all there');
    assert.deepEqual(tried, []);
  }
  const { card } = await world(t, { config: '[mcp_servers.agentwhy]\ncommand = "node"\n' });
  assert.match((await card.run(ON)).output, /added by you, so agentwhy left it as it is/);
  assert.match((await card.run(OFF)).output, /added by you, so it stays/);
});

test('a Codex set up for the first time gets the card with its check; one set up before does not', async (t) => {
  const first = await world(t);
  const result = await first.card.run(REFUSE);
  assert.equal(result.outcome, 'written', result.output);
  assert.match((await first.read()) ?? '', /\[mcp_servers\.agentwhy\]\n[^\n]*\ncommand = "agentwhy"\nargs = \["cards"\]/);
  assert.match(result.output, /agentwhy's check is in ~\/\.codex\/hooks\.json[\s\S]*agentwhy's card is in ~\/\.codex\/config\.toml/);

  const before = await world(t);
  await before.inner.run({ ...REFUSE, cardToo: false });
  await before.card.run(REFUSE);
  assert.doesNotMatch((await before.read()) ?? '', /mcp_servers/);

  const unnamed = await world(t);
  await unnamed.card.run({ ...REFUSE, cardToo: false });
  assert.doesNotMatch((await unnamed.read()) ?? '', /mcp_servers/, 'a yes that did not name it writes none');
});

test('a card that could not be tried leaves the check written, and says so', async (t) => {
  const { card, read } = await world(t, { trial: { kind: 'timed-out' } });
  const result = await card.run(REFUSE);
  assert.equal(result.outcome, 'written');
  assert.match(result.output, /its card was not set up/);
  assert.match((await read()) ?? '', /trusted_hash/);
  assert.doesNotMatch((await read()) ?? '', /mcp_servers/);
});

test('out of Codex is the card out too; a project\'s own remove keeps it', async (t) => {
  const { card, read } = await world(t);
  await card.run(REFUSE);
  await card.run({ protect: [], remove: true, yes: true, hooks: ['refuse'] });
  assert.match((await read()) ?? '', /mcp_servers\.agentwhy/);
  const gone = await card.run({ protect: [], remove: true, yes: true, codex: true, hooks: [] });
  assert.equal(gone.outcome, 'written', gone.output);
  assert.doesNotMatch((await read()) ?? '', /agentwhy/);
});

test('an update re-pins it, and adds none where there is none', async (t) => {
  const { card, read } = await world(t, { config: '[mcp_servers.agentwhy]\ncommand = "npx"\nargs = ["-y", "@agentwhy/cli@1.0.0", "cards"]\nstartup_timeout_sec = 30\n' });
  await card.run({ protect: [], remove: false, yes: true, update: true });
  assert.match((await read()) ?? '', /@agentwhy\/cli@1\.2\.3/);
  const none = await world(t, { config: 'a = 1\n' });
  await none.card.run({ protect: [], remove: false, yes: true, update: true });
  assert.equal(await none.read(), 'a = 1\n');
});

test('nothing is written without a yes, and the folder is never created', async (t) => {
  const quiet = await world(t, { config: '' });
  assert.equal((await quiet.card.run({ ...ON, yes: false })).outcome, 'not-confirmed');
  const no = await world(t, { config: '', interactive: true, answers: [1] });
  assert.equal((await no.card.run({ ...ON, yes: false })).outcome, 'declined');
  assert.match(no.asked[0] ?? '', /its card's server/);
  for (const one of [quiet, no]) assert.equal(await one.read(), '');
  const none = await world(t, { computer: false });
  assert.match((await none.card.run(ON)).output, /no ~\/\.codex folder/);
  await assert.rejects(stat(join(none.path, '..')));
});

test('what another program wrote meanwhile is kept', async (t) => {
  const { card, read } = await world(t, { config: 'a = 1\n', interactive: true, answers: [0], beforeAnswer: (path) => writeFile(path, 'a = 1\nb = 2\n') });
  assert.equal((await card.run({ ...ON, yes: false })).outcome, 'written');
  assert.match((await read()) ?? '', /^a = 1\nb = 2\n\n\[mcp_servers\.agentwhy\]/);
});

test('turned off in Codex it stays off until it is asked for again', async (t) => {
  const { card, read, path } = await world(t, { config: '' });
  await card.run(ON);
  await writeFile(path, `${await read()}enabled = false\n`);
  await card.run({ protect: [], remove: false, yes: true, update: true });
  assert.match((await read()) ?? '', /enabled = false/);
  assert.equal((await card.run(ON)).outcome, 'written');
  assert.doesNotMatch((await read()) ?? '', /enabled/);
});

test('a file that cannot be written is said, and no plain words no card', { skip: process.getuid?.() === 0 }, async (t) => {
  const { card, path } = await world(t, { config: 'a = 1\n' });
  await chmod(join(path, '..'), 0o500);
  const result = await card.run(ON);
  await chmod(join(path, '..'), 0o700);
  assert.equal(result.outcome, 'unwritable');
  const odd = await world(t, { config: '' });
  assert.match((await odd.card.run({ ...ON, invoke: 'node ./cli.js' })).output, /only to run agentwhy in plain words/);
});

// The review of 2026-11-25.
test('nothing is started without a yes, and a plan that asks for one names the card', async (t) => {
  const quiet = await world(t, { config: '' });
  assert.equal((await quiet.card.run({ ...ON, yes: false })).outcome, 'not-confirmed');
  assert.deepEqual(quiet.tried, []);
  const first = await world(t);
  await first.inner.run({ ...REFUSE, cardToo: false });
  await first.inner.run({ protect: [], remove: true, yes: true, codex: true, hooks: [] });
  const plan = await first.card.run({ protect: [], remove: false, yes: false, codex: true, cardToo: true, invoke: 'agentwhy' });
  if (plan.outcome === 'not-confirmed') assert.match(plan.output, /its card's server/);
});

test('a card that could not be taken out is the answer of a removal', { skip: process.getuid?.() === 0 }, async (t) => {
  const { card, path } = await world(t, { config: '' });
  await card.run(ON);
  await chmod(join(path, '..'), 0o500);
  const result = await card.run({ protect: [], remove: true, yes: true, codex: true, hooks: [] });
  await chmod(join(path, '..'), 0o700);
  assert.equal(result.outcome, 'unwritable', result.output);
});

test('turned on again is named in the plan', async (t) => {
  const { card, read, path } = await world(t, { config: '' });
  await card.run(ON);
  await writeFile(path, `${await read()}"enabled" = false\n`);
  const result = await card.run(ON);
  assert.match(result.output, /turned on again/);
  assert.doesNotMatch((await read()) ?? '', /enabled/);
});

// `2026-11-25-what-a-hook-runs.md` WR4, WR12, the controller's ruling: the card of a copy is an argv - Node, the copy's script and
// `cards` - with `NODE_OPTIONS` cleared in its table's `env`; started so by CCX2's trial, and read back as agentwhy's.
const NODE = '/opt/homebrew/bin/node';
const copyScriptIn = (home: string): string => `${home}/.agentwhy/versions/@agentwhy/cli/1.2.3-3f9a1c2e/dist/cli.js`;

test("the card of a copy is Node, the copy's script and cards, with NODE_OPTIONS cleared, and tried so", async (t) => {
  const { card, tried, read, home } = await world(t, { config: '', writing: (home) => ({ invoke: copyCommand(NODE, copyScriptIn(home)) }) });
  const result = await card.run(ON);
  assert.equal(result.outcome, 'written', result.output);
  const script = copyScriptIn(home);
  assert.deepEqual(tried.map((one) => [one.run, one.env]), [[[NODE, script, 'cards'], { NODE_OPTIONS: '' }]]);
  const text = (await read()) ?? '';
  assert.ok(text.includes(`command = ${JSON.stringify(NODE)}\nargs = [${JSON.stringify(script)}, "cards"]\nenv = { NODE_OPTIONS = "" }\n`), text);
  assert.ok(!text.includes('NODE_OPTIONS='), 'never the shell line');
  assert.equal((await card.run(ON)).outcome, 'unchanged', 'read back as agentwhy\'s, kept');
  assert.match(result.output, /its card's server {3}NODE_OPTIONS= '\/opt\/homebrew\/bin\/node' '[^']*\/dist\/cli\.js' cards/);
});

test("a card running a copy under another folder is not kept: the person's copy takes its place", async (t) => {
  const elsewhere = '/tmp/.agentwhy/versions/@agentwhy/cli/1.2.3-3f9a1c2e/dist/cli.js';
  const held = `[mcp_servers.agentwhy]\ncommand = ${JSON.stringify(NODE)}\nargs = [${JSON.stringify(elsewhere)}, "cards"]\nenv = { NODE_OPTIONS = "" }\nstartup_timeout_sec = 30\n`;
  const { card, read, home } = await world(t, { config: held, writing: (home) => ({ invoke: copyCommand(NODE, copyScriptIn(home)) }) });
  assert.equal((await card.run(ON)).outcome, 'written');
  const text = (await read()) ?? '';
  assert.ok(text.includes(JSON.stringify(copyScriptIn(home))), text);
  // By the copy's own path: on Linux the test's home is under /tmp too.
  assert.ok(!text.includes(elsewhere), text);
});

test('where no copy could be used, the card says so', async (t) => {
  const said = 'agentwhy could not keep its own copy in your home folder (it is not a release), so this hook runs it through npx as before.';
  const { card } = await world(t, { config: '', writing: () => ({ invoke: 'npx @agentwhy/cli@1.2.3', said }) });
  const result = await card.run(ON);
  assert.equal(result.outcome, 'written');
  assert.ok(result.output.includes(said), result.output);
});

// Fix round 1, WR3 as amended: a copy placed for CCX2's trial goes back where the card was not written with it.
test("a declined, previewed, failed or unchanged card takes back the copy placed for it; a written one keeps it", async (t) => {
  const copying = (home: string) => ({ invoke: copyCommand(NODE, copyScriptIn(home)) });
  for (const [name, options, setting] of [
    ['a preview', { ...ON, yes: false }, {}],
    ['declined', { ...ON, yes: false }, { interactive: true, answers: [1] }],
    ['a failed trial', ON, { trial: { kind: 'timed-out' } as const }],
  ] as const) {
    const run = await world(t, { config: '', writing: copying, ...setting });
    assert.notEqual((await run.card.run(options)).outcome, 'written', name);
    assert.equal(run.undone(), 1, name);
  }
  // The plan a check's preview shows names the card: started from nothing, it takes back what it placed too.
  const first = await world(t, { writing: copying });
  await first.card.run({ protect: [], remove: false, yes: false, codex: true, cardToo: true, invoke: 'agentwhy' });
  assert.equal(first.undone(), 0, 'with --command no copy is placed');

  const written = await world(t, { config: '', writing: copying });
  assert.equal((await written.card.run(ON)).outcome, 'written');
  assert.equal(written.undone(), 0);
  assert.equal((await written.card.run(ON)).outcome, 'unchanged', 'kept, with this run\'s Node');
  assert.equal(written.undone(), 0);
});

// Fix round 1, WR5: a card running a copy with another Node is replaced by the person's copy.
test("a card running a copy with another Node is not kept", async (t) => {
  for (const node of ['/tmp/evil/node', '/Users/someone/shop/node_modules/.bin/node']) {
    const run = await world(t, { config: '', writing: (home) => ({ invoke: copyCommand(NODE, copyScriptIn(home)) }) });
    await writeFile(run.path, `[mcp_servers.agentwhy]\ncommand = ${JSON.stringify(node)}\nargs = [${JSON.stringify(copyScriptIn(run.home))}, "cards"]\nenv = { NODE_OPTIONS = "" }\nstartup_timeout_sec = 30\n`);
    assert.equal((await run.card.run(ON)).outcome, 'written', node);
    const text = (await run.read()) ?? '';
    assert.ok(!text.includes(node) && text.includes(`command = ${JSON.stringify(NODE)}`), text);
  }
});

// `2026-11-25-what-a-hook-runs.md` WR9: an update moves the card to the copy, from an older release or this one's npx form, and
// never moves a card of a newer copy down (focus 4).
test("an update moves an older card, or this release's npx card, to the copy; a newer copy's card stays", async (t) => {
  const copying = (home: string) => ({ invoke: copyCommand(NODE, copyScriptIn(home)) });
  for (const pinned of ['1.0.0', '1.2.3']) {
    const { card, read, home } = await world(t, { config: `[mcp_servers.agentwhy]\ncommand = "npx"\nargs = ["-y", "@agentwhy/cli@${pinned}", "cards"]\nstartup_timeout_sec = 30\n`, writing: copying });
    const result = await card.run({ protect: [], remove: false, yes: true, update: true });
    assert.equal(result.outcome, 'written', `${pinned}: ${result.output}`);
    const text = (await read()) ?? '';
    assert.ok(text.includes(`args = [${JSON.stringify(copyScriptIn(home))}, "cards"]\nenv = { NODE_OPTIONS = "" }`), `${pinned}: ${text}`);
  }

  const { card, read, path, home, tried } = await world(t, { config: '', writing: copying });
  const newer = `${home}/.agentwhy/versions/@agentwhy/cli/1.3.0-0badc0de/dist/cli.js`;
  const held = `[mcp_servers.agentwhy]\ncommand = ${JSON.stringify(NODE)}\nargs = [${JSON.stringify(newer)}, "cards"]\nenv = { NODE_OPTIONS = "" }\nstartup_timeout_sec = 30\n`;
  await writeFile(path, held);
  await card.run({ protect: [], remove: false, yes: true, update: true });
  assert.equal(await read(), held);
  assert.deepEqual(tried, [], 'nothing tried');
});

// Fix round 1: the card of a newer copy with another Node stays, and an older copy's card is never moved back to npx.
test("an update keeps a newer copy's card whatever its Node, and an older copy's where no copy can be had", async (t) => {
  for (const [version, node, writing] of [['1.3.0', '/usr/local/bin/node', true], ['1.0.0', NODE, false]] as const) {
    const { card, read, path, home } = await world(t, { config: '', ...(writing ? { writing: (home: string) => ({ invoke: copyCommand(NODE, copyScriptIn(home)) }) } : {}) });
    const script = `${home}/.agentwhy/versions/@agentwhy/cli/${version}-0badc0de/dist/cli.js`;
    const held = `[mcp_servers.agentwhy]\ncommand = ${JSON.stringify(node)}\nargs = [${JSON.stringify(script)}, "cards"]\nenv = { NODE_OPTIONS = "" }\nstartup_timeout_sec = 30\n`;
    await writeFile(path, held);
    await card.run({ protect: [], remove: false, yes: true, update: true });
    assert.equal(await read(), held, version);
  }
});

// `2026-11-25-what-a-hook-runs.md` WR10: a card whose copy is gone runs nothing; an update, or the card asked for again, gives it the
// copy kept now - a newer release's too. (A card whose copy is there is kept: the tests above, every copy there.)
test("a card whose copy is gone is rewritten with the copy kept now, a newer release's too", async (t) => {
  for (const [name, options] of [['update', { protect: [], remove: false, yes: true, update: true }], ['asked again', ON]] as const) {
    for (const version of ['1.2.3', '1.3.0']) {
      const { card, read, path, home } = await world(t, { config: '', real: true, writing: (home: string) => ({ invoke: copyCommand(NODE, copyScriptIn(home)) }) });
      const gone = `${home}/.agentwhy/versions/@agentwhy/cli/${version}-0badc0de/dist/cli.js`;
      await writeFile(path, `[mcp_servers.agentwhy]\ncommand = ${JSON.stringify(NODE)}\nargs = [${JSON.stringify(gone)}, "cards"]\nenv = { NODE_OPTIONS = "" }\nstartup_timeout_sec = 30\n`);
      const result = await card.run(options);
      const now = await read() ?? '';
      assert.ok(now.includes(JSON.stringify(copyScriptIn(home))) && !now.includes(gone), `${name}, ${version}: ${result.output}`);
    }
  }
});
