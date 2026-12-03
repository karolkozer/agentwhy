// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { hookEntries, withHookEntries } from '../../src/adapter/claude-code/settings/hook-entries.ts';
import { behind, pinsOf, pluginBehind } from '../../src/setup/behind.ts';
import { copyCommand } from '../../src/shared/agentwhy-copy.ts';
import { COPY, HOME, NODE } from '../helpers/agentwhy-copy.ts';

const running = (invoke: string, hooks: readonly ('watch' | 'refuse')[] = ['watch']) => withHookEntries({}, hookEntries(hooks, invoke, 'local'));

// `nothing-updates-by-itself` U2, one case each.
test('a hook pinned to an older release is behind, and names the release it runs and the one serving', () => {
  assert.deepEqual(behind({ local: running('npx @agentwhy/cli@0.2.0') }, '0.3.0'), { from: '0.2.0', to: '0.3.0', shared: false, moves: 'version' });
  assert.deepEqual(behind({ shared: running('npx --yes @agentwhy/cli@0.2.0') }, '0.3.0'), { from: '0.2.0', to: '0.3.0', shared: true, moves: 'version' });
});

test('where the hooks run different releases, the lowest is named, with the file it runs from', () => {
  const files = { local: running('npx @agentwhy/cli@0.2.5'), shared: running('npx @agentwhy/cli@0.1.0', ['refuse']) };
  assert.deepEqual(behind(files, '0.3.0'), { from: '0.1.0', to: '0.3.0', shared: true, moves: 'version' });
});

test('nothing is behind where the hooks are not pinned, are installed, run a path, or are as new or newer', () => {
  for (const invoke of ['npx @agentwhy/cli', 'agentwhy', 'node /opt/agentwhy/dist/cli.js', 'npx @agentwhy/cli@0.3.0', 'npx @agentwhy/cli@0.4.0', 'npx @agentwhy/cli@0.3.0-beta.1']) {
    assert.equal(behind({ local: running(invoke) }, '0.3.0'), undefined, invoke);
  }
  assert.equal(behind({}, '0.3.0'), undefined);
});

test('nothing is behind an agentwhy that is not a release, or whose version is not known', () => {
  assert.equal(behind({ local: running('npx @agentwhy/cli@0.2.0') }, '0.0.0-dev'), undefined);
  assert.equal(behind({ local: running('npx @agentwhy/cli@0.2.0') }, undefined), undefined);
});

// `agentwhy-as-a-plugin.md` AP13 (as decided 2026-10-20): the other way - the plugin serving the page is the older one.
test('AP13: a hook pinned to a newer release than the plugin serving the page names the highest, and nothing else does', () => {
  const files = { local: running('npx @agentwhy/cli@0.5.0'), shared: running('npx @agentwhy/cli@0.6.1', ['refuse']) };
  assert.deepEqual(pluginBehind(files, '0.4.2'), { running: '0.4.2', newer: '0.6.1' });
  for (const invoke of ['npx @agentwhy/cli', 'agentwhy', 'node /opt/agentwhy/dist/cli.js', 'npx @agentwhy/cli@0.4.2', 'npx @agentwhy/cli@0.3.0', 'npx @agentwhy/cli@0.5.0-beta.1']) {
    assert.equal(pluginBehind({ local: running(invoke) }, '0.4.2'), undefined, invoke);
  }
  assert.equal(pluginBehind({ local: running('npx @agentwhy/cli@0.5.0') }, '0.0.0-dev'), undefined);
  assert.equal(pluginBehind({ local: running('npx @agentwhy/cli@0.5.0') }, undefined), undefined);
});

// `2026-11-25-what-a-hook-runs.md` WR8: a copy kept in the home folder is read by its release there, and nowhere else.
test("a copy in the home folder is behind, or ahead of the plugin, by its release - only with that home", () => {
  assert.deepEqual(behind({ local: running(COPY) }, '0.12.0', HOME), { from: '0.11.0', to: '0.12.0', shared: false, moves: 'version' });
  assert.equal(behind({ local: running(COPY) }, '0.12.0'), undefined);
  assert.equal(behind({ local: running(COPY) }, '0.12.0', '/Users/someone'), undefined);
  assert.deepEqual(pluginBehind({ local: running(COPY) }, '0.10.0', HOME), { running: '0.10.0', newer: '0.11.0' });
  assert.equal(pluginBehind({ local: running(COPY) }, '0.10.0'), undefined);
});

// `2026-11-25-what-a-hook-runs.md` WR9: every hook a page's Update moves is read - the computer's, Codex's check, its key swap and
// card - and the shared file by its own form alone, never a copy (WR6). Copilot's is moved from its own window, so never read here.
const everywhere = (invoke: string) => withHookEntries({}, [
  { hook: 'watch', event: 'Stop', command: `${invoke} watch --everywhere` },
  { hook: 'refuse', event: 'PreToolUse', matcher: 'Bash|Read', command: `${invoke} refuse --everywhere` },
]);

test("0.10.0's hooks of the computer and Codex are behind a 0.11.0 page, the lowest named, with where the update writes", () => {
  assert.deepEqual(behind({ computer: everywhere('npx @agentwhy/cli@0.10.0') }, '0.11.0', HOME), { from: '0.10.0', to: '0.11.0', shared: false, moves: 'version', places: ['computer'] });
  for (const key of ['codex', 'codexKeys', 'card'] as const) {
    assert.deepEqual(behind({ [key]: 'npx @agentwhy/cli@0.10.0' }, '0.11.0', HOME), { from: '0.10.0', to: '0.11.0', shared: false, moves: 'version', places: ['codex'] }, key);
  }
  assert.deepEqual(
    behind({ card: 'npx -y @agentwhy/cli@0.9.0', local: running('npx @agentwhy/cli@0.10.0'), shared: running('npx @agentwhy/cli@0.10.0'), computer: everywhere('npx @agentwhy/cli@0.11.0') }, '0.11.0', HOME),
    { from: '0.9.0', to: '0.11.0', shared: false, moves: 'version', places: ['computer', 'project', 'shared', 'codex'] },
    'this release\'s npx form moves with them, where a copy can be had',
  );
  assert.deepEqual(behind({ local: running('npx @agentwhy/cli@0.10.0'), computer: everywhere('npx @agentwhy/cli@0.11.0') }, '0.11.0', HOME, false), { from: '0.10.0', to: '0.11.0', shared: false, moves: 'version' }, 'no copy: the computer\'s stays');
});

test('a copy in the shared file is no version, as it is never agentwhy\'s there (WR6)', () => {
  assert.equal(behind({ shared: running(COPY) }, '0.12.0', HOME), undefined);
});

test("hooks already on 0.11.0 in the npx form move their form only where a copy can be had, and only in the person's own files", () => {
  const form = { from: '0.11.0', to: '0.11.0', shared: false, moves: 'form' };
  assert.deepEqual(behind({ local: running('npx @agentwhy/cli@0.11.0') }, '0.11.0', HOME), form);
  assert.deepEqual(behind({ computer: everywhere('npx @agentwhy/cli@0.11.0') }, '0.11.0', HOME), { ...form, places: ['computer'] });
  for (const key of ['codex', 'codexKeys', 'card'] as const) assert.deepEqual(behind({ [key]: 'npx @agentwhy/cli@0.11.0' }, '0.11.0', HOME), { ...form, places: ['codex'] }, key);

  assert.equal(behind({ shared: running('npx @agentwhy/cli@0.11.0') }, '0.11.0', HOME), undefined, 'the shared file keeps npx');
  assert.equal(behind({ local: running('npx @agentwhy/cli@0.11.0') }, '0.11.0'), undefined, 'no home, no copy');
  assert.equal(behind({ local: running('npx @agentwhy/cli@0.11.0'), codex: 'npx @agentwhy/cli@0.11.0' }, '0.11.0', HOME, false), undefined, 'where no copy can be had - a checkout, Windows');
  assert.equal(behind({ local: running(COPY) }, '0.11.0', HOME), undefined, 'a copy of this release already');
  for (const invoke of ['agentwhy', 'npx @agentwhy/cli']) assert.equal(behind({ local: running(invoke), codex: invoke }, '0.11.0', HOME), undefined, invoke);
});

test('an older hook anywhere is said before a form: moves is version, from the lowest', () => {
  assert.deepEqual(behind({ local: running('npx @agentwhy/cli@0.11.0'), shared: running('npx @agentwhy/cli@0.10.0') }, '0.11.0', HOME), { from: '0.10.0', to: '0.11.0', shared: true, moves: 'version' });
});

test('focus 4: a copy of 0.12.0 the computer and Codex run is not behind a 0.11.0 page', () => {
  const newer = copyCommand(NODE, `${HOME}/.agentwhy/versions/@agentwhy/cli/0.12.0-0badc0de/dist/cli.js`);
  assert.equal(behind({ computer: everywhere(newer), codex: newer, card: newer }, '0.11.0', HOME), undefined);
});

// Fix round 1, Important 2: an older copy is behind only where the update could move it - to another copy. Where none can be
// had (a checkout, Windows, a home not the person's own) the notice would offer what the update cannot do, every run.
test('an older copy is behind only where a copy can be had', () => {
  const older = copyCommand(NODE, `${HOME}/.agentwhy/versions/@agentwhy/cli/0.10.0-0badc0de/dist/cli.js`);
  for (const files of [{ local: running(older) }, { computer: everywhere(older) }, { codex: older }, { card: older }]) {
    assert.equal(behind(files, '0.11.0', HOME, false), undefined, JSON.stringify(Object.keys(files)));
    assert.equal(behind(files, '0.11.0', HOME, true)?.moves, 'version', JSON.stringify(Object.keys(files)));
  }
  assert.deepEqual(behind({ local: running(older), shared: running('npx @agentwhy/cli@0.10.0') }, '0.11.0', HOME, false), { from: '0.10.0', to: '0.11.0', shared: true, moves: 'version' }, 'the shared file\'s npx still moves');
});

// Fix round 1, Important 1: Codex is listed wherever the update rewrites it - told by the caller, who can ask which Node a copy
// is written with - and never makes a notice of its own on that alone.
test('Codex rewritten by the update is listed among the places, and alone draws no notice', () => {
  assert.deepEqual(behind({ local: running('npx @agentwhy/cli@0.10.0'), codex: 'agentwhy', codexRewritten: true }, '0.11.0', HOME), { from: '0.10.0', to: '0.11.0', shared: false, moves: 'version', places: ['project', 'codex'] });
  assert.equal(behind({ codex: 'npx @agentwhy/cli', codexRewritten: true }, '0.11.0', HOME), undefined);
});

// `2026-11-25-update-agentwhy-from-the-chat.md` UF3 as amended: what the hooks here are pinned to, beside what is behind - the
// release serving, the highest one above it, and an agentwhy hook pinned to none. Read where `behind` reads, a copy with its home.
test('UF3: pinsOf names every release a hook is pinned to, a pin of the serving release, the highest one above it, and a hook pinned to none', () => {
  const none = { pinned: [], level: false, other: false };
  assert.deepEqual(pinsOf({}, '0.11.0', HOME), none, 'nothing here');
  assert.deepEqual(pinsOf({ local: running('npx @agentwhy/cli@0.11.0') }, '0.11.0', HOME), { pinned: ['0.11.0'], level: true, other: false });
  assert.deepEqual(pinsOf({ local: running(COPY) }, '0.11.0', HOME), { pinned: ['0.11.0'], level: true, other: false }, 'a copy of this release, read with its home');
  assert.deepEqual(pinsOf({ local: running(COPY) }, '0.11.0'), { pinned: [], level: false, other: true }, 'without a home a copy is a form that names no release');
  assert.deepEqual(pinsOf({ shared: running(COPY) }, '0.11.0', HOME), { pinned: [], level: false, other: true }, 'a copy is never agentwhy\'s in the shared file (WR6)');
  assert.deepEqual(
    pinsOf({ local: running('npx @agentwhy/cli@0.12.0'), shared: running('npx @agentwhy/cli@0.13.1', ['refuse']), computer: everywhere('npx @agentwhy/cli@0.11.0') }, '0.11.0', HOME),
    { pinned: ['0.12.0', '0.11.0', '0.13.1'], level: true, newer: '0.13.1', other: false },
    'the highest newer, wherever it is; each release once, in the order read',
  );
  for (const key of ['codex', 'codexKeys', 'card'] as const) {
    assert.deepEqual(pinsOf({ [key]: 'npx @agentwhy/cli@0.12.0' }, '0.11.0', HOME), { pinned: ['0.12.0'], level: false, newer: '0.12.0', other: false }, key);
    assert.deepEqual(pinsOf({ [key]: 'agentwhy' }, '0.11.0', HOME), { pinned: [], level: false, other: true }, key);
  }
  for (const invoke of ['agentwhy', 'npx @agentwhy/cli', 'node /opt/agentwhy/dist/cli.js', 'npx @agentwhy/cli@0.11.0-beta.1']) {
    assert.deepEqual(pinsOf({ local: running(invoke) }, '0.11.0', HOME), { pinned: [], level: false, other: true }, invoke);
  }
  assert.deepEqual(pinsOf({ local: running('npx @agentwhy/cli@0.10.0') }, '0.11.0', HOME), { pinned: ['0.10.0'], level: false, other: false }, 'an older pin is pinned, neither level nor newer');
  const olderCopy = copyCommand(NODE, `${HOME}/.agentwhy/versions/@agentwhy/cli/0.10.0-0badc0de/dist/cli.js`);
  assert.deepEqual(pinsOf({ local: running(olderCopy) }, '0.11.0', HOME), { pinned: ['0.10.0'], level: false, other: false }, 'an older copy, read with its home');
  assert.deepEqual(pinsOf({ local: withHookEntries({}, [{ hook: 'watch', event: 'Stop', command: 'npx some-other-tool watch' }]) }, '0.11.0', HOME), none, 'no hook of agentwhy\'s');
  assert.deepEqual(pinsOf({ local: running('npx @agentwhy/cli@0.12.0') }, '0.0.0-dev', HOME), { pinned: ['0.12.0'], level: false, other: false }, 'no release serving: nothing is newer, the pin still named');
  assert.deepEqual(pinsOf({ local: running('npx @agentwhy/cli@0.12.0') }, undefined, HOME), { pinned: ['0.12.0'], level: false, other: false });
});
