// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { join } from 'node:path';
import { approvedCodexEntries } from '../../src/adapter/codex/settings/codex-hooks.ts';
import { approvalKey, entryHash } from '../../src/adapter/codex/settings/hook-approval.ts';
import { OPEN_FROM_CHAT_SINCE } from '../../src/open-from-chat/open-from-chat.ts';
import { PLUGIN_UPDATES_ITSELF, UPDATE_FROM_CHAT_SINCE } from '../../src/open-from-chat/update-from-chat.ts';
import { entryMissingIn, openFromChatIn, type OpenFromChatHere } from '../../src/open-from-chat/where-it-works.ts';
import { FileAccessError } from '../../src/ports/file-access-error.ts';
import type { FileReader } from '../../src/ports/file-reader.ts';
import { copyCommand } from '../../src/shared/agentwhy-copy.ts';
import type { JsonObject } from '../../src/shared/json.ts';
import { EVERY_FILE, VOUCHED } from '../helpers/copy-vouch.ts';

// `2026-11-24-open-agentwhy-from-the-chat.md` RO7: no page and no line promises the phrase where it is not answered.
const HOME = '/Users/someone';
const PROJECT = '/Users/someone/shop';
const CODEX_HOOKS = join(HOME, '.codex', 'hooks.json');
const ALL = ['Stop', 'SubagentStop', 'UserPromptSubmit'];
const watching = (command: string, events: readonly string[] = ALL): JsonObject => ({
  hooks: Object.fromEntries(events.map((event) => [event, [{ hooks: [{ type: 'command', command }] }]])),
});
const pinned = (version: string, rest = '') => `npx @agentwhy/cli@${version} watch${rest}`;

const filesOf = (contents: Readonly<Record<string, JsonObject | string>>): FileReader => ({
  readText: async (path) => {
    const content = contents[path];
    if (content === undefined) throw new FileAccessError('not-found', path);
    return typeof content === 'string' ? content : JSON.stringify(content);
  },
  readLines: async function* () {},
});

function where(
  contents: Readonly<Record<string, JsonObject | string>>,
  options: { readonly plugin?: boolean; readonly project?: string | null; readonly phrase?: 'open' | 'update'; readonly platform?: string } = {},
): Promise<OpenFromChatHere> {
  const dependencies = {
    files: filesOf(contents), home: HOME, invoke: 'agentwhy', plugin: options.plugin === true, copies: VOUCHED,
    ...(options.platform === undefined ? {} : { platform: options.platform }),
  };
  const project = options.project === null ? undefined : options.project ?? PROJECT;
  return options.phrase === undefined ? openFromChatIn(dependencies, project) : openFromChatIn(dependencies, project, options.phrase);
}

const claude = async (contents: Readonly<Record<string, JsonObject | string>>, options = {}) => (await where(contents, options)).claudeCode;
const LOCAL = join(PROJECT, '.claude', 'settings.local.json');
const SHARED = join(PROJECT, '.claude', 'settings.json');
const PERSON = join(HOME, '.claude', 'settings.json');
/** A project's own settings running `refuse` and `watch` whole: set up, and the project Codex finds by its `refuse`. */
const REFUSING: JsonObject = {
  hooks: {
    PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'agentwhy refuse' }] }],
    ...Object.fromEntries(ALL.map((event) => [event, [{ hooks: [{ type: 'command', command: 'agentwhy watch' }] }]])),
  },
};

test('RO7: Claude Code answers where its entry is, in any of the three settings', async () => {
  assert.equal(await claude({}), false);
  for (const command of ['agentwhy watch', 'npx @agentwhy/cli watch', pinned(OPEN_FROM_CHAT_SINCE), pinned('1.2.0'), 'node /somewhere/agentwhy/dist/cli.js watch']) {
    assert.equal(await claude({ [LOCAL]: watching(command) }), true, command);
    assert.equal(await claude({ [SHARED]: watching(command) }), true, command);
  }
  assert.equal(await claude({ [PERSON]: watching('agentwhy watch --everywhere') }), true);
  assert.equal(await claude({ [PERSON]: watching('agentwhy watch --everywhere') }, { project: null }), true, 'the computer’s page asks for no project');
});

test('RO7: not where the entry is an older install’s, pinned older, or cannot be read', async () => {
  assert.equal(await claude({ [LOCAL]: watching('agentwhy watch', ['Stop', 'SubagentStop']) }), false, 'before PKD9');
  assert.equal(await claude({ [LOCAL]: watching(pinned('0.9.0')) }), false);
  assert.equal(await claude({ [LOCAL]: '{ not json' }), false);
  assert.equal(await claude({ [LOCAL]: watching(pinned('0.9.0')), [PERSON]: watching('agentwhy watch --everywhere') }), true, 'RO2: the newer copy answers beside it');
});

test('RO7: the plugin answers where this run is the plugin’s own', async () => {
  assert.equal(await claude({}, { plugin: true }), true);
});

function codexFiles(command: string, change: (config: string) => string = (config) => config, events: readonly string[] = ['Stop', 'UserPromptSubmit']): Record<string, JsonObject | string> {
  const hooks: JsonObject = {
    hooks: {
      PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'agentwhy refuse --codex', timeout: 30 }] }],
      ...Object.fromEntries(events.map((event) => [event, [{ hooks: [{ type: 'command', command, timeout: 30 }] }]])),
    },
  };
  const config = approvedCodexEntries(hooks).map((entry) => `[hooks.state."${approvalKey(CODEX_HOOKS, entry)}"]\ntrusted_hash = "${entryHash(entry) ?? ''}"\n`).join('\n');
  return { [CODEX_HOOKS]: hooks, [join(HOME, '.codex', 'config.toml')]: change(config) };
}

const codexOf = (...asked: Parameters<typeof codexFiles>): Promise<OpenFromChatHere> => where(codexFiles(...asked));

test('RO7: Codex answers where its approved entry runs a release that knows the phrase', async () => {
  assert.deepEqual(await where({}), { claudeCode: false, codex: false });
  for (const command of ['agentwhy codex-stop --codex', `npx @agentwhy/cli@${OPEN_FROM_CHAT_SINCE} codex-stop --codex`]) {
    assert.deepEqual(await codexOf(command), { claudeCode: false, codex: true }, command);
  }
  assert.equal((await codexOf('npx @agentwhy/cli@0.9.0 codex-stop --codex')).codex, false, 'pinned older');
  assert.equal((await codexOf('agentwhy codex-stop --codex', undefined, ['Stop'])).codex, false, 'no entry on the message');
  assert.equal((await codexOf('agentwhy codex-stop --codex', () => '')).codex, false, 'unapproved');
  assert.equal((await codexOf('agentwhy codex-stop --codex', (config) => config.replace(/sha256:[0-9a-f]+/g, 'sha256:older'))).codex, false, 'approved at another hash');
});

// `2026-11-25-what-a-hook-runs.md` WR7a, WR8: a copy's Codex entry is read by its release up to its quoted script, whatever its
// home's name holds - cut at ` codex-stop` inside the path, an older copy read as knowing the phrase.
test('RO7: a copy of an older release in Codex is not taken as knowing the phrase, whatever its home is named', async () => {
  const home = '/Users/someone/x codex-stop --codex';
  const copy = (version: string) => copyCommand('/opt/homebrew/bin/node', `${home}/.agentwhy/versions/@agentwhy/cli/${version}-3f9a1c2e/dist/cli.js`);
  const codexOfHome = async (invoke: string, copies = VOUCHED, events: readonly string[] = ['Stop', 'UserPromptSubmit']): Promise<boolean> => {
    const path = join(home, '.codex', 'hooks.json');
    const hooks: JsonObject = {
      hooks: {
        PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: `${invoke} refuse --codex`, timeout: 30 }] }],
        ...Object.fromEntries(events.map((event) => [event, [{ hooks: [{ type: 'command', command: `${invoke} codex-stop --codex`, timeout: 30 }] }]])),
      },
    };
    const config = approvedCodexEntries(hooks).map((entry) => `[hooks.state."${approvalKey(path, entry)}"]\ntrusted_hash = "${entryHash(entry) ?? ''}"\n`).join('\n');
    const files = filesOf({ [path]: hooks, [join(home, '.codex', 'config.toml')]: config });
    const where = { files, home, invoke: 'agentwhy', plugin: false, copies };
    return events.includes('UserPromptSubmit') ? (await openFromChatIn(where, undefined)).codex : (await entryMissingIn(where, undefined)).codex;
  };
  assert.equal(await codexOfHome(copy(OPEN_FROM_CHAT_SINCE)), true);
  assert.equal(await codexOfHome(copy('0.9.0')), false);

  // WR10: a copy that is gone, or of a Node this run would not write, answers nothing - nor is its missing entry offered.
  const nothingThere = { ...VOUCHED, directories: { ...EVERY_FILE, kindOf: async (path: string) => { throw new FileAccessError('not-found', path); } } };
  const foreignNode = { ...VOUCHED, node: '/usr/local/bin/node' };
  for (const [name, copies] of [['gone', nothingThere], ['foreign Node', foreignNode]] as const) {
    assert.equal(await codexOfHome(copy(OPEN_FROM_CHAT_SINCE), copies), false, `openFromChatIn, ${name}`);
    assert.equal(await codexOfHome(copy(OPEN_FROM_CHAT_SINCE), copies, ['Stop']), false, `entryMissingIn, ${name}`);
  }
  assert.equal(await codexOfHome(copy(OPEN_FROM_CHAT_SINCE), VOUCHED, ['Stop']), true, 'entryMissingIn, a copy that is there');
});

test('RO11: an entry is missing where alerts run without it, and nothing else answers', async () => {
  const missing = (contents: Readonly<Record<string, JsonObject | string>>, project: string | null = PROJECT) =>
    entryMissingIn({ files: filesOf(contents), home: HOME, invoke: 'agentwhy', plugin: false, copies: VOUCHED }, project ?? undefined);
  const before = ['Stop', 'SubagentStop'];
  assert.deepEqual(await missing({}), { claudeCode: false, codex: false }, 'no alerts, nothing to finish');
  assert.deepEqual(await missing({ [LOCAL]: watching('agentwhy watch', before) }), { claudeCode: true, codex: false });
  assert.deepEqual(await missing({ [SHARED]: watching('agentwhy watch', before) }), { claudeCode: true, codex: false });
  assert.equal((await missing({ [LOCAL]: watching('agentwhy watch') })).claudeCode, false, 'there');
  assert.equal((await missing({ [LOCAL]: watching(pinned('0.9.0')) })).claudeCode, false, 'pinned older is the update notice\'s');
  assert.equal((await missing({ [LOCAL]: watching('agentwhy watch', before), [PERSON]: watching('agentwhy watch --everywhere') })).claudeCode, false, 'the computer\'s copy answers');
  assert.equal((await missing({ [PERSON]: watching('agentwhy watch --everywhere', before) }, null)).claudeCode, true, 'the computer\'s own');
  assert.equal((await missing({ [PERSON]: watching('agentwhy watch --everywhere', before) })).claudeCode, false, 'not a project\'s to finish');
  assert.equal((await missing(codexFiles('agentwhy codex-stop --codex', undefined, ['Stop']))).codex, true);
  assert.equal((await missing(codexFiles('agentwhy codex-stop --codex'))).codex, false);
  // I1, found by review: an entry added beside an older pin would be written with that pin and answer nothing.
  assert.equal((await missing({ [LOCAL]: watching(pinned('0.5.0'), before) })).claudeCode, false, 'pinned older without the entry: the update comes first');
  assert.equal((await missing({ [LOCAL]: watching(pinned(OPEN_FROM_CHAT_SINCE), before) })).claudeCode, true);
  assert.equal((await missing(codexFiles('npx @agentwhy/cli@0.5.0 codex-stop --codex', undefined, ['Stop']))).codex, false, 'Codex’s too');
  assert.equal((await missing(codexFiles('agentwhy codex-stop --codex', () => '', ['Stop']))).codex, false, 'a check that is not on is the Codex line\'s');
});

// `2026-11-25-update-agentwhy-from-the-chat.md` UF9: *update agentwhy* is named only where a copy that answers it runs - pinned
// at or after the release that first answers it, as the hook steps aside (UF2).
test('UF9: update agentwhy is answered where a copy pinned at or after its release runs, in Claude Code and Codex', async () => {
  const update = { phrase: 'update' } as const;
  assert.equal(UPDATE_FROM_CHAT_SINCE, '0.11.0', 'the release these cases are written for');
  assert.equal(await claude({ [LOCAL]: watching(pinned('0.10.0')) }, update), false, 'opens, does not update');
  assert.equal(await claude({ [LOCAL]: watching(pinned('0.10.0')) }), true, 'the same copy answers open agentwhy');
  assert.equal(await claude({ [LOCAL]: watching(pinned('0.11.0')) }, update), true);
  assert.equal(await claude({ [SHARED]: watching(pinned('0.11.0')) }, update), true);
  assert.equal(await claude({ [LOCAL]: watching('npx @agentwhy/cli watch') }, update), true, 'unpinned');
  assert.equal(await claude({ [LOCAL]: watching(pinned('0.10.0')), [PERSON]: watching('agentwhy watch --everywhere') }, update), true, 'the newer copy answers beside it');
  assert.equal(await claude({ [LOCAL]: watching('agentwhy watch', ['Stop', 'SubagentStop']) }, update), false, 'no entry on the message');
  // Codex finds the project it answers for by `refuse` in that project's own settings (`codex-turn-format.ts`, AO5).
  const codexIn = (command: string) => ({ ...codexFiles(command), [LOCAL]: REFUSING });
  assert.equal((await where(codexIn('npx @agentwhy/cli@0.10.0 codex-stop --codex'), update)).codex, false);
  assert.equal((await where(codexIn('npx @agentwhy/cli@0.11.0 codex-stop --codex'), update)).codex, true);
});

// Fix round 1 (UF9, UFD10): where the project runs no agentwhy of its own the phrase is answered with the computer's directions and
// no new version, so no page names it there - nor on the computer's own page, which is UFD10's answer itself.
test('UF9: update agentwhy is named only where the project runs agentwhy, the way the phrase is answered there', async () => {
  const update = { phrase: 'update' } as const;
  const computer = { [PERSON]: watching(pinned('0.11.0', ' --everywhere')) };
  assert.equal(await claude(computer, update), false, 'a project with no agentwhy of its own: UFD10 answers');
  assert.equal(await claude(computer), true, 'open agentwhy still opens the computer\'s page there');
  assert.equal(await claude({ ...computer, [LOCAL]: watching(pinned('0.10.0')) }, update), true, 'set up: the computer\'s copy answers for the project');
  assert.equal(await claude({ ...computer, [LOCAL]: '{ not json' }, update), false, 'a file that cannot be read sets nothing up');
  assert.equal(await claude(computer, { ...update, project: null }), false, 'the computer\'s page');
  const codex = codexFiles('npx @agentwhy/cli@0.11.0 codex-stop --codex');
  assert.deepEqual(await where(codex, update), { claudeCode: false, codex: false }, 'Codex in a project that runs no refuse');
  assert.equal((await where(codex)).codex, true, 'open agentwhy still answered by Codex there');
  assert.equal((await where({ ...codex, [LOCAL]: REFUSING }, update)).codex, true);
  assert.equal((await where({ ...codex, [LOCAL]: REFUSING }, { ...update, project: null })).codex, false, 'the computer\'s page');
});

test('UF9, UF8: the plugin’s own run answers update agentwhy only where the plugin updates itself', async () => {
  const update = { phrase: 'update', plugin: true } as const;
  assert.equal(await claude({ [LOCAL]: watching('agentwhy watch', ['Stop', 'SubagentStop']) }, update), PLUGIN_UPDATES_ITSELF, 'a set-up project with no entry of its own on the message');
  assert.equal(await claude({}, update), false, 'a project not set up: UFD10 answers, plugin or not');
  assert.equal(await claude({}, { plugin: true }), true, 'open agentwhy, as before');
  // AP5: beside the person's own entry the plugin's copy steps aside, so that entry's release is what answers.
  assert.equal(await claude({ [LOCAL]: watching(pinned('0.11.0')) }, update), true);
  assert.equal(await claude({ [LOCAL]: watching(pinned('0.10.0')) }, update), PLUGIN_UPDATES_ITSELF);
});

// The final review's I2: on Windows the fetch is never started (UFB7), so no page names *update agentwhy* there; *open agentwhy*,
// and every other system, are as they were.
test('UF9, UFB7: on Windows update agentwhy is answered nowhere, and open agentwhy as before', async () => {
  const contents = { [LOCAL]: { ...REFUSING }, ...codexFiles('npx @agentwhy/cli@0.11.0 codex-stop --codex') };
  for (const plugin of [false, true]) {
    assert.deepEqual(await where(contents, { phrase: 'update', platform: 'win32', plugin }), { claudeCode: false, codex: false }, `plugin=${plugin}`);
    assert.deepEqual(await where(contents, { platform: 'win32', plugin }), { claudeCode: true, codex: true }, `open, plugin=${plugin}`);
  }
  for (const platform of ['darwin', 'linux', undefined]) {
    const options = platform === undefined ? {} : { platform };
    assert.deepEqual(await where(contents, { ...options, phrase: 'update' }), { claudeCode: true, codex: true }, String(platform));
  }
});
