// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { cardInvocation, cardServerIn } from '../../src/adapter/codex/settings/card-server.ts';
import { codexCheckState } from '../../src/adapter/codex/settings/codex-check.ts';
import { EVERY_FILE, VOUCHED } from '../helpers/copy-vouch.ts';
import { codexInvocationIn, codexKeySwapInvocationIn } from '../../src/adapter/codex/settings/codex-hooks.ts';
import { NodeFileSystem } from '../../src/infrastructure/node-file-system.ts';
import { settingsChangeToSetup } from '../../src/report/start/serve/settings-setup.ts';
import { behind } from '../../src/setup/behind.ts';
import { CodexCard } from '../../src/setup/codex-card.ts';
import { CodexMirror } from '../../src/setup/codex-mirror.ts';
import { CopilotMirror } from '../../src/setup/copilot-mirror.ts';
import { ProjectSetup } from '../../src/setup/project-setup.ts';
import { copyCommand } from '../../src/shared/agentwhy-copy.ts';
import { parseJsonObject } from '../../src/shared/json.ts';
import { writingInvocation } from '../helpers/fixed-invocation.ts';
import { writeSession } from '../helpers/synthetic-session.ts';

// `2026-11-25-what-a-hook-runs.md` WR8, WR9, WRD7: a person on 0.10.0 presses the notice's Update on a page 0.11.0 serves, and
// every hook it names moves to 0.11.0's copy - the computer's, the project's own, Codex's check, key swap and card - while the
// shared file keeps npx, at 0.11.0. Copilot's file is written from Copilot's own window alone (CB9, R7), so it stays. The chain
// is the one the composition root builds for a page.
const OLD = 'npx @agentwhy/cli@0.10.0';
const unaskable = { choose: async (): Promise<number | undefined> => { throw new Error('a page asks nothing'); } };

const settings = (entries: Record<string, { matcher?: string; command: string }[]>): string => JSON.stringify({
  hooks: Object.fromEntries(Object.entries(entries).map(([event, list]) => [event, list.map(({ matcher, command }) => ({
    ...(matcher === undefined ? {} : { matcher }), hooks: [{ type: 'command', command }],
  }))])),
});
const codexEntry = (command: string) => ({ type: 'command', command, timeout: 30 });

async function world(t: Parameters<typeof writeSession>[0]) {
  const root = await writeSession(t, {
    '.claude/settings.local.json': settings({
      Stop: [{ command: `${OLD} watch` }],
      PostToolUse: [{ command: `${OLD} hide-keys` }],
    }),
    '.claude/settings.json': settings({ PreToolUse: [{ matcher: 'Bash', command: `${OLD} refuse` }] }),
  });
  const home = await writeSession(t, {
    '.claude/settings.json': settings({ Stop: [{ command: `${OLD} watch --everywhere` }], PreToolUse: [{ matcher: 'Bash|Read', command: `${OLD} refuse --everywhere` }] }),
    '.codex/hooks.json': JSON.stringify({ hooks: {
      PreToolUse: [{ matcher: 'Bash', hooks: [codexEntry(`${OLD} refuse --codex`)] }],
      Stop: [{ hooks: [codexEntry(`${OLD} codex-stop --codex`)] }],
      UserPromptSubmit: [{ hooks: [codexEntry(`${OLD} codex-stop --codex`)] }],
      PostToolUse: [{ matcher: 'Bash', hooks: [codexEntry(`${OLD} hide-keys --codex`)] }],
    } }),
    '.codex/config.toml': `[mcp_servers.agentwhy]\ncommand = "npx"\nargs = ["-y", "@agentwhy/cli@0.10.0", "cards"]\nstartup_timeout_sec = 30\n`,
    '.copilot/hooks/agentwhy.json': `${JSON.stringify({ version: 1, hooks: { PreToolUse: [{ type: 'command', command: "'/opt/homebrew/bin/node' '/Users/someone/.npm/_npx/1a2b/node_modules/@agentwhy/cli/dist/cli.js' refuse --copilot || agentwhy refuse --copilot || true", timeoutSec: 30 }] } })}\n`,
  });
  const copy = copyCommand('/opt/homebrew/bin/node', `${home}/.agentwhy/versions/@agentwhy/cli/0.11.0-3f9a1c2e/dist/cli.js`);
  const writing = writingInvocation('npx @agentwhy/cli@0.11.0', () => ({ invoke: copy }), '0.11.0');
  const invocation = writing.invocation;
  const files = new NodeFileSystem();
  const trial = { run: async () => ({ kind: 'ran' as const, exitCode: 0, stderr: '' }) };
  const shared = { files, chooser: unaskable, interactive: false, workingDirectory: root, home, invocation, trialFolder: root, trial };
  const setup = new CopilotMirror({
    ...shared,
    setup: new CodexCard({
      files, directories: EVERY_FILE, chooser: unaskable, interactive: false, home, invocation, trialFolder: root,
      codexOnThisComputer: async () => true,
      serverTrial: { run: async () => ({ kind: 'answered', name: 'agentwhy' }) },
      setup: new CodexMirror({
        ...shared,
        codexOnThisComputer: async () => true,
        setup: new ProjectSetup({
          files, chooser: unaskable, hookChooser: { chooseMany: async () => undefined }, asker: { ask: async () => undefined },
          interactive: false, workingDirectory: root, home, invocation,
        }),
      }),
    }),
    copilotOnThisComputer: async () => true,
    onlyWhenNamed: true,
  });
  return { root, home, copy, setup, writing };
}

const text = (path: string): Promise<string> => readFile(path, 'utf8');
const json = async (path: string) => parseJsonObject(await text(path)) ?? {};
const commands = (json: string): string[] => JSON.stringify(parseJsonObject(json)).match(/"command":"(?:[^"\\]|\\.)*"/g)?.map((one) => JSON.parse(one.slice(10)) as string) ?? [];

test("0.10.0's hooks everywhere are behind a 0.11.0 page, and after its Update every hook it names runs 0.11.0's copy", async (t) => {
  const { root, home, copy, setup } = await world(t);
  const local = join(root, '.claude', 'settings.local.json');
  const project = join(root, '.claude', 'settings.json');
  const computer = join(home, '.claude', 'settings.json');
  const codex = join(home, '.codex', 'hooks.json');
  const card = join(home, '.codex', 'config.toml');
  const copilot = join(home, '.copilot', 'hooks', 'agentwhy.json');

  // As the page reads it: Codex's check, key swap and card by what they run (session-start's `#ownHooks`).
  const held = cardServerIn(await text(card));
  const codexRuns = {
    codex: codexInvocationIn(await json(codex)) ?? '', codexKeys: codexKeySwapInvocationIn(await json(codex)) ?? '',
    card: held.kind === 'own' ? cardInvocation(held) ?? '' : '',
  };
  const before = behind({ local: await json(local), shared: await json(project), computer: await json(computer), ...codexRuns }, '0.11.0', home);
  assert.deepEqual(before, { from: '0.10.0', to: '0.11.0', shared: true, moves: 'version', places: ['computer', 'project', 'shared', 'codex'] });
  const copilotBefore = await text(copilot);

  const answer = await settingsChangeToSetup(setup, { change: 'update' });

  assert.equal(answer.outcome, 'written', answer.output);
  assert.deepEqual(commands(await text(computer)), [`${copy} watch --everywhere`, `${copy} refuse --everywhere`]);
  assert.deepEqual(commands(await text(local)), [`${copy} watch`, `${copy} hide-keys`]);
  assert.deepEqual(commands(await text(project)), ['npx @agentwhy/cli@0.11.0 refuse'], 'the shared file keeps npx, at 0.11.0');
  assert.deepEqual(commands(await text(codex)).sort(), [
    `${copy} codex-stop --codex`, `${copy} codex-stop --codex`, `${copy} hide-keys --codex`, `${copy} refuse --codex`,
  ].sort());
  assert.equal(await codexCheckState(new NodeFileSystem(), home, VOUCHED), 'on', 'approved again as it stands');
  assert.match(await text(card), new RegExp(`args = \\[${JSON.stringify(`${home}/.agentwhy/versions/@agentwhy/cli/0.11.0-3f9a1c2e/dist/cli.js`).replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}, "cards"\\]\nenv = \\{ NODE_OPTIONS = "" \\}`));
  assert.equal(await text(copilot), copilotBefore, 'Copilot\'s file is written from its own window alone');

  const heldAfter = cardServerIn(await text(card));
  const after = behind({
    local: await json(local), shared: await json(project), computer: await json(computer),
    codex: codexInvocationIn(await json(codex)) ?? '', codexKeys: codexKeySwapInvocationIn(await json(codex)) ?? '',
    card: heldAfter.kind === 'own' ? cardInvocation(heldAfter) ?? '' : '',
  }, '0.11.0', home);
  assert.equal(after, undefined, 'nothing is behind once it ran');
});

// `2026-11-25-what-a-hook-runs.md` WR10, Put it back: every hook of the person's own runs 0.11.0's copy, and that copy's folder is
// gone - its hooks fail and every call goes through. The page's write (`update`, behind its window) gives each the copy
// `forWriting()` keeps now, Codex's approved again; the shared file and Copilot's are not touched.
test('a copy that is gone: the update puts every hook of the person\'s own back on the copy kept now', async (t) => {
  const home = await writeSession(t, { 'node-bin/node': '' });
  const node = join(home, 'node-bin', 'node');
  const goneScript = `${home}/.agentwhy/versions/@agentwhy/cli/0.11.0-aaaaaaaa/dist/cli.js`;
  const gone = copyCommand(node, goneScript);
  const root = await writeSession(t, {
    '.claude/settings.local.json': settings({ Stop: [{ command: `${gone} watch` }], PostToolUse: [{ command: `${gone} hide-keys` }] }),
    '.claude/settings.json': settings({ PreToolUse: [{ matcher: 'Bash', command: 'npx @agentwhy/cli@0.11.0 refuse' }] }),
  });
  const files = new NodeFileSystem();
  const write = async (path: string, body: string) => { await mkdir(join(path, '..'), { recursive: true }); await writeFile(path, body); };
  await write(join(home, '.claude', 'settings.json'), settings({ PreToolUse: [{ matcher: 'Bash|Read', command: `${gone} refuse --everywhere` }] }));
  await write(join(home, '.codex', 'hooks.json'), JSON.stringify({ hooks: {
    PreToolUse: [{ matcher: 'Bash', hooks: [codexEntry(`${gone} refuse --codex`)] }],
    Stop: [{ hooks: [codexEntry(`${gone} codex-stop --codex`)] }],
    UserPromptSubmit: [{ hooks: [codexEntry(`${gone} codex-stop --codex`)] }],
  } }));
  await write(join(home, '.codex', 'config.toml'), `[mcp_servers.agentwhy]\ncommand = ${JSON.stringify(node)}\nargs = [${JSON.stringify(goneScript)}, "cards"]\nenv = { NODE_OPTIONS = "" }\nstartup_timeout_sec = 30\n`);
  const copilotFile = `${JSON.stringify({ version: 1, hooks: { PreToolUse: [{ type: 'command', command: `${gone} refuse --copilot || agentwhy refuse --copilot || true`, timeoutSec: 30 }] } })}\n`;
  await write(join(home, '.copilot', 'hooks', 'agentwhy.json'), copilotFile);

  const keptNow = `${home}/.agentwhy/versions/@agentwhy/cli/0.11.0-3f9a1c2e/dist/cli.js`;
  const copy = copyCommand(node, keptNow);
  const { invocation } = writingInvocation('npx @agentwhy/cli@0.11.0', () => ({ invoke: copy }), '0.11.0');
  const vouching = { ...invocation, copyNode: async () => node };
  const trial = { run: async () => ({ kind: 'ran' as const, exitCode: 0, stderr: '' }) };
  const shared = { files, directories: files, chooser: unaskable, interactive: false, workingDirectory: root, home, invocation: vouching, trialFolder: root, trial };
  const setup = new CopilotMirror({
    ...shared,
    setup: new CodexCard({
      files, directories: files, chooser: unaskable, interactive: false, home, invocation: vouching, trialFolder: root,
      codexOnThisComputer: async () => true,
      serverTrial: { run: async () => ({ kind: 'answered', name: 'agentwhy' }) },
      setup: new CodexMirror({
        ...shared,
        codexOnThisComputer: async () => true,
        setup: new ProjectSetup({
          files, directories: files, chooser: unaskable, hookChooser: { chooseMany: async () => undefined }, asker: { ask: async () => undefined },
          interactive: false, workingDirectory: root, home, invocation: vouching,
        }),
      }),
    }),
    copilotOnThisComputer: async () => true,
    onlyWhenNamed: true,
  });

  const answer = await settingsChangeToSetup(setup, { change: 'update' });

  assert.equal(answer.outcome, 'written', answer.output);
  assert.deepEqual(commands(await text(join(home, '.claude', 'settings.json'))), [`${copy} refuse --everywhere`]);
  assert.deepEqual(commands(await text(join(root, '.claude', 'settings.local.json'))), [`${copy} watch`, `${copy} hide-keys`]);
  assert.deepEqual(commands(await text(join(root, '.claude', 'settings.json'))), ['npx @agentwhy/cli@0.11.0 refuse'], 'the shared file is not the person\'s own');
  assert.deepEqual(commands(await text(join(home, '.codex', 'hooks.json'))).sort(), [`${copy} codex-stop --codex`, `${copy} codex-stop --codex`, `${copy} refuse --codex`].sort());
  assert.equal(await codexCheckState(files, home, { directories: EVERY_FILE, node }), 'on', 'approved again as it stands');
  assert.ok((await text(join(home, '.codex', 'config.toml'))).includes(JSON.stringify(keptNow)), 'the card runs the copy kept now');
  assert.equal(await text(join(home, '.copilot', 'hooks', 'agentwhy.json')), copilotFile, 'Copilot\'s file is written from its own window alone');
});

// Fix round 1, I1: the likeliest case - the hook's own copy, the same release, content and Node, deleted - is put back by placing
// that very copy again. The update says so, keeps the copy it placed, and is written: never "Nothing to update".
test('a copy that is gone and placed again under the same name: the update says it put it back, on the page and in init --update', async (t) => {
  for (const route of ['page', 'terminal'] as const) {
    const home = await writeSession(t, { 'node-bin/node': '' });
    const node = join(home, 'node-bin', 'node');
    const same = copyCommand(node, `${home}/.agentwhy/versions/@agentwhy/cli/0.11.0-3f9a1c2e/dist/cli.js`);
    const root = await writeSession(t, { '.claude/settings.local.json': settings({ Stop: [{ command: `${same} watch` }] }) });
    const files = new NodeFileSystem();
    const writing = writingInvocation('npx @agentwhy/cli@0.11.0', () => ({ invoke: same }), '0.11.0');
    const setup = new ProjectSetup({
      files, directories: files, chooser: unaskable, hookChooser: { chooseMany: async () => undefined }, asker: { ask: async () => undefined },
      interactive: false, workingDirectory: root, home, invocation: { ...writing.invocation, copyNode: async () => node },
    });

    const answer = route === 'page'
      ? await settingsChangeToSetup(setup, { change: 'update' })
      : await setup.run({ protect: [], remove: false, yes: true, update: true });

    assert.equal(answer.outcome, 'written', `${route}: ${answer.output}`);
    assert.match(answer.output, /watch \(Stop\)\s+0\.11\.0, its copy gone -> 0\.11\.0, its own copy again/, route);
    assert.doesNotMatch(answer.output, /Nothing to update/, route);
    assert.equal(writing.undone(), 0, `${route}: the copy placed again is kept`);
    assert.deepEqual(commands(await text(join(root, '.claude', 'settings.local.json'))), [`${same} watch`], route);
  }
});
