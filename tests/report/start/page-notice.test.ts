// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { hookEntries, withHookEntries } from '../../../src/adapter/claude-code/settings/hook-entries.ts';
import { behind as behindOf, pinsOf, type HookFiles } from '../../../src/setup/behind.ts';
import { ConversationsRenderer } from '../../../src/report/start/conversations/conversations-renderer.ts';
import { MonthRenderer } from '../../../src/report/start/month/month-renderer.ts';
import { OnboardingRenderer } from '../../../src/report/start/onboarding/onboarding-renderer.ts';
import { pageNotice, updateFoundOf, updateLine, type UpdateFound } from '../../../src/report/start/page-notice.ts';
import type { SessionIndex } from '../../../src/report/start/session-index.ts';
import { SettingsRenderer } from '../../../src/report/start/settings/settings-renderer.ts';
import { ToFixRenderer } from '../../../src/report/start/to-fix/to-fix-renderer.ts';
import { copyCommand } from '../../../src/shared/agentwhy-copy.ts';
import { HOME, NODE } from '../../helpers/agentwhy-copy.ts';

const LINKS = { conversations: 'index.html', toFix: 'to-fix.html', month: 'month.html', settings: 'settings.html', onboarding: 'onboarding.html' };

function index(behind?: { from: string; to: string; shared: boolean; moves: 'version' | 'form' }, pluginBehind?: { running: string; newer: string }): SessionIndex {
  return {
    now: 0, since: 0, asked: '7d', shared: false, widen: 'agentwhy start --since 14d', entries: [],
    settings: {
      level: 'no-read', protected: [], allowed: [], origin: { kind: 'default' },
      hooks: {
        watch: 'local', refuse: false, reads: { watch: 'default', refuse: 'default' },
        path: '.claude/settings.local.json', sharedPath: '.claude/settings.json',
        ...(behind === undefined ? {} : { behind }),
        ...(pluginBehind === undefined ? {} : { pluginBehind }),
      },
    },
  };
}

// `nothing-updates-by-itself` U4: every page `start` serves draws it while the hooks are behind; the onboarding never.
test('Conversations, To fix, This month and Settings draw the update notice while the hooks are behind, and only then', () => {
  const behind = { from: '0.2.0', to: '0.3.0', shared: false, moves: 'version' as const };
  for (const renderer of [new ConversationsRenderer(LINKS), new ToFixRenderer(LINKS), new MonthRenderer(LINKS), new SettingsRenderer(LINKS)]) {
    const name = renderer.constructor.name;
    assert.equal(renderer.render(index(behind)).match(/<aside class="upd" data-update-notice/g)?.length, 1, name);
    assert.doesNotMatch(renderer.render(index()), /data-update-notice/, name);
  }
});

test('the onboarding never draws it: the hooks it writes are this release\'s', () => {
  assert.doesNotMatch(new OnboardingRenderer(LINKS).render(index({ from: '0.2.0', to: '0.3.0', shared: false, moves: 'version' })), /data-update-notice/);
});

// `agentwhy-as-a-plugin.md` AP13, both ways: hooks older than the plugin keep U4's notice; hooks newer get the plugin's.
test('AP13: in the plugin\'s run, hooks behind it keep their notice, and hooks ahead of it draw the plugin\'s', () => {
  const renderer = new SettingsRenderer(LINKS);
  const ahead = renderer.render(index(undefined, { running: '0.4.2', newer: '0.5.0' }));
  assert.equal(ahead.match(/<aside class="upd" data-update-notice/g)?.length, 1);
  const notice = /<aside class="upd"[\s\S]*?<\/aside>/.exec(ahead)?.[0] ?? '';
  assert.match(notice, /A newer agentwhy is out/);
  assert.doesNotMatch(notice, /data-upd-update/);
  const both = renderer.render(index({ from: '0.2.0', to: '0.4.2', shared: false, moves: 'version' }, { running: '0.4.2', newer: '0.5.0' }));
  assert.equal(both.match(/<aside class="upd" data-update-notice/g)?.length, 1, 'one notice at a time');
  assert.match(/<aside class="upd"[\s\S]*?<\/aside>/.exec(both)?.[0] ?? '', /data-upd-update/, 'the one that can do something: the hooks behind come up to the plugin\'s release');
  assert.doesNotMatch(new OnboardingRenderer(LINKS).render(index(undefined, { running: '0.4.2', newer: '0.5.0' })), /data-update-notice/);
});

// `2026-11-25-update-agentwhy-from-the-chat.md` UF3 as amended: `start --update-asked` says what the opened page shows about updating,
// read from the model that page's notice is drawn from. Each index is built as `#settingsNow` builds its hooks: `behind` and
// `pinsOf` over the hooks' files, with the page serving 0.11.0.
const SERVING = '0.11.0';
const runs = (invoke: string) => withHookEntries({}, hookEntries(['watch', 'refuse'], invoke, 'local'));
const copyOf = (version: string) => copyCommand(NODE, `${HOME}/.agentwhy/versions/@agentwhy/cli/${version}-0badc0de/dist/cli.js`);

function modelFor(
  files: HookFiles,
  extra: { readonly scope?: 'computer'; readonly gone?: true; readonly unread?: 'hooks' | 'pins'; readonly serving?: string; readonly copies?: false } = {},
): SessionIndex {
  const serving = extra.serving ?? SERVING;
  const late = behindOf(files, serving, HOME, extra.copies ?? true);
  const hooks = {
    watch: 'local' as const, refuse: 'local' as const, reads: { watch: 'default' as const, refuse: 'default' as const },
    path: '.claude/settings.local.json', sharedPath: '.claude/settings.json',
    ...(late === undefined ? {} : { behind: late }),
    ...(extra.gone === undefined ? {} : { gone: { places: ['project' as const], to: SERVING } }),
    // As `#settingsNow` leaves them: no hooks where the local file does not parse, no pins where another file the kinds read does not.
    ...(extra.unread === 'pins' ? {} : { pins: pinsOf(files, serving, HOME) }),
  };
  return {
    now: 0, since: 0, asked: '7d', shared: false, widen: 'agentwhy start --since 14d', entries: [],
    ...(extra.scope === undefined ? {} : { scope: extra.scope }),
    settings: {
      level: 'no-read', protected: [], allowed: [], origin: { kind: 'default' },
      ...(extra.unread === 'hooks' ? {} : { hooks }),
    },
  };
}

/** Every case of UF3, in the order a page decides: the model, whether the welcome opens, and what `start` is to say. */
const CASES: readonly { readonly name: string; readonly index: SessionIndex; readonly setup: boolean; readonly found: UpdateFound; readonly serving?: string }[] = [
  { name: 'computer over hooks behind', index: modelFor({ local: runs('npx @agentwhy/cli@0.10.0') }, { scope: 'computer' }), setup: false, found: { kind: 'computer', to: SERVING } },
  { name: 'computer over the welcome', index: modelFor({}, { scope: 'computer' }), setup: true, found: { kind: 'computer', to: SERVING } },
  { name: 'the welcome over gone', index: modelFor({ local: runs('npx @agentwhy/cli@0.10.0') }, { gone: true }), setup: true, found: { kind: 'setup', to: SERVING } },
  { name: 'gone over behind', index: modelFor({ local: runs('npx @agentwhy/cli@0.10.0') }, { gone: true }), setup: false, found: { kind: 'gone', to: SERVING } },
  { name: '0.10.0 pinned', index: modelFor({ local: runs('npx @agentwhy/cli@0.10.0') }), setup: false, found: { kind: 'behind', from: '0.10.0', to: SERVING } },
  { name: 'a copy of 0.10.0 under the home', index: modelFor({ local: runs(copyOf('0.10.0')) }), setup: false, found: { kind: 'behind', from: '0.10.0', to: SERVING } },
  { name: '0.11.0 through npx, which Update moves to the copy', index: modelFor({ local: runs('npx @agentwhy/cli@0.11.0') }), setup: false, found: { kind: 'form', to: SERVING } },
  { name: '0.12.0 pinned', index: modelFor({ local: runs('npx @agentwhy/cli@0.12.0') }), setup: false, found: { kind: 'newer', to: SERVING, pinned: '0.12.0' } },
  { name: '0.11.0 pinned as a copy', index: modelFor({ local: runs(copyOf('0.11.0')) }), setup: false, found: { kind: 'level', to: SERVING } },
  { name: 'agentwhy alone', index: modelFor({ local: runs('agentwhy') }), setup: false, found: { kind: 'unpinned', to: SERVING } },
  { name: 'nothing', index: modelFor({}), setup: false, found: { kind: 'absent', to: SERVING } },
  // L021: what could not be read is never said as nothing there.
  { name: 'a local file that does not parse', index: modelFor({}, { unread: 'hooks' }), setup: false, found: { kind: 'unknown', to: SERVING } },
  { name: 'another file the kinds read that does not parse', index: modelFor({ local: runs('agentwhy') }, { unread: 'pins' }), setup: false, found: { kind: 'unknown', to: SERVING } },
  { name: 'hooks behind still drawn beside a file that does not parse', index: modelFor({ local: runs('npx @agentwhy/cli@0.10.0') }, { unread: 'pins' }), setup: false, found: { kind: 'behind', from: '0.10.0', to: SERVING } },
  { name: 'the welcome over a file that does not parse', index: modelFor({}, { unread: 'hooks' }), setup: true, found: { kind: 'setup', to: SERVING } },
  // Fix round 1, Important 1: `absent` is no agentwhy hook at all - a hook that is there is never said as none.
  { name: 'an older copy where no copy can be placed', index: modelFor({ local: runs(copyOf('0.10.0')) }, { copies: false }), setup: false, found: { kind: 'held', to: SERVING } },
  { name: 'an older copy beside an unpinned hook', index: modelFor({ local: runs(copyOf('0.10.0')), codex: 'agentwhy' }, { copies: false }), setup: false, found: { kind: 'held', to: SERVING } },
  { name: 'a newer pin over an older copy held', index: modelFor({ local: runs(copyOf('0.10.0')), computer: runs('npx @agentwhy/cli@0.12.0') }, { copies: false }), setup: false, found: { kind: 'newer', to: SERVING, pinned: '0.12.0' } },
  { name: 'an older copy held over a pin of this release', index: modelFor({ local: runs(copyOf('0.10.0')), shared: runs('npx @agentwhy/cli@0.11.0') }, { copies: false }), setup: false, found: { kind: 'held', to: SERVING } },
  { name: 'a pin, served by a build that is no release', index: modelFor({ local: runs('npx @agentwhy/cli@0.10.0') }, { serving: '0.0.0-dev' }), serving: '0.0.0-dev', setup: false, found: { kind: 'unknown', to: '0.0.0-dev' } },
  { name: 'a pin, served by a release not known', index: modelFor({ local: runs('npx @agentwhy/cli@0.10.0') }, { serving: 'unknown' }), serving: 'unknown', setup: false, found: { kind: 'unknown', to: 'unknown' } },
  { name: 'unpinned, served by a build that is no release', index: modelFor({ local: runs('agentwhy') }, { serving: '0.0.0-dev' }), serving: '0.0.0-dev', setup: false, found: { kind: 'unpinned', to: '0.0.0-dev' } },
  { name: 'nothing, served by a build that is no release', index: modelFor({}, { serving: '0.0.0-dev' }), serving: '0.0.0-dev', setup: false, found: { kind: 'absent', to: '0.0.0-dev' } },
];

test('UF3: updateFoundOf names each kind, in the order the page decides', () => {
  for (const { name, index: model, setup, found, serving } of CASES) assert.deepEqual(updateFoundOf(model, setup, serving ?? SERVING), found, name);
  assert.deepEqual(new Set(CASES.map((each) => each.found.kind)), new Set(['computer', 'setup', 'gone', 'behind', 'form', 'newer', 'held', 'level', 'unpinned', 'absent', 'unknown']), 'every kind is tried');
  // The other side of `absent`: wherever it is said, no agentwhy hook is there - none pinned, none in another form.
  for (const { name, index: model, found } of CASES.filter((each) => each.found.kind === 'absent')) {
    const pins = model.settings?.hooks?.pins;
    assert.ok(pins !== undefined && pins.pinned.length === 0 && !pins.other && model.settings?.hooks?.behind === undefined, name);
  }
});

// Review focus 4: what the AI says and what the opened page draws cannot disagree - both come from one model.
test('focus 4: for every model, the page draws Update exactly where the kind is behind or form, Put it back where gone, and nothing else', () => {
  for (const { name, index: model, setup, found } of CASES) {
    // The welcome draws no notice (`pageNotice`'s own words): what a person meets there is the setup.
    const notice = setup ? undefined : pageNotice(model).notice;
    const drawn = notice === undefined ? 'nothing' : /data-update-to="gone"/.test(notice) ? 'gone' : /data-upd-update/.test(notice) ? 'update' : 'other';
    const expected = found.kind === 'behind' || found.kind === 'form' ? 'update' : found.kind === 'gone' ? 'gone' : 'nothing';
    assert.equal(drawn, expected, name);
  }
});

// UF3 as amended: `--project`, `--update-asked` and this line are read by hooks of earlier releases - never changed, a kind only added.
test('the phrase\'s contract with every later release: each kind\'s line, in the grammar a hook reads', () => {
  const GRAMMAR = /^update: (?:(\S+) -> (\S+)|newer (\S+) (\S+)|([a-z]+) (\S+))$/;
  const lines = CASES.map((each) => updateLine(each.found));
  for (const line of lines) {
    assert.ok(line.endsWith('\n') && !line.slice(0, -1).includes('\n'), JSON.stringify(line));
    assert.match(line.slice(0, -1), GRAMMAR);
  }
  assert.deepEqual([...new Set(lines)], [
    'update: computer 0.11.0\n',
    'update: setup 0.11.0\n',
    'update: gone 0.11.0\n',
    'update: 0.10.0 -> 0.11.0\n',
    'update: form 0.11.0\n',
    'update: newer 0.11.0 0.12.0\n',
    'update: none 0.11.0\n',
    'update: unpinned 0.11.0\n',
    'update: absent 0.11.0\n',
    'update: unknown 0.11.0\n',
    'update: held 0.11.0\n',
    'update: unknown 0.0.0-dev\n',
    'update: unknown unknown\n',
    'update: unpinned 0.0.0-dev\n',
    'update: absent 0.0.0-dev\n',
  ]);
  // A version that is not one word is never printed: the line would break the grammar a hook reads.
  for (const to of ['0.11.0 extra', '', '0.11.0\nupdate: absent 0.11.0', '0.11.0\t']) {
    assert.equal(updateLine({ kind: 'absent', to }), 'update: absent unknown\n', JSON.stringify(to));
    assert.equal(updateLine({ kind: 'behind', from: to, to }), 'update: unknown -> unknown\n', JSON.stringify(to));
    assert.equal(updateLine({ kind: 'newer', to, pinned: to }), 'update: newer unknown unknown\n', JSON.stringify(to));
  }
});
