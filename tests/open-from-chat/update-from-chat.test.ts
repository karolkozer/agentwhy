// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { existsSync, readFileSync } from 'node:fs';
import { OPEN_FROM_CHAT_SINCE } from '../../src/open-from-chat/open-from-chat.ts';
import {
  README_CODEX_SENTENCE, README_SENTENCE, UPDATE_FROM_CHAT_SINCE, UpdateFromChat, type UpdateAsk,
} from '../../src/open-from-chat/update-from-chat.ts';
import { isOlder, plainVersion } from '../../src/shared/plain-version.ts';
import type { DetachedAnswer } from '../../src/ports/detached-run.ts';

const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8');
const exists = (path: string): boolean => existsSync(new URL(path, import.meta.url));

// UF2: a copy steps aside only for one that knows this phrase, so the number has to be the release it ships in.
test('UPDATE_FROM_CHAT_SINCE is a release, not older than OPEN_FROM_CHAT_SINCE, and no release that answers the phrase is older than it', () => {
  const { version } = JSON.parse(read('../../package.json')) as { version: string };
  assert.ok(plainVersion(UPDATE_FROM_CHAT_SINCE) !== undefined);
  assert.ok(!isOlder(UPDATE_FROM_CHAT_SINCE, OPEN_FROM_CHAT_SINCE));
  assert.ok(version === '0.10.0' || !isOlder(version, UPDATE_FROM_CHAT_SINCE), `this release is ${version}: set UPDATE_FROM_CHAT_SINCE to it (RELEASING.md)`);
});

// The maintainer's guide is kept out of the public copy, so there it has nothing to check.
test('RELEASING.md names UPDATE_FROM_CHAT_SINCE beside OPEN_FROM_CHAT_SINCE', { skip: !exists('../../RELEASING.md') }, () => {
  const releasing = read('../../RELEASING.md');
  const paragraph = releasing.split(/\n\n/).find((one) => one.includes('`OPEN_FROM_CHAT_SINCE`'));
  assert.ok(paragraph?.includes('`UPDATE_FROM_CHAT_SINCE`'), 'RELEASING.md names UPDATE_FROM_CHAT_SINCE beside OPEN_FROM_CHAT_SINCE');
});

// UF5: the sentence to try by hand is the README's, measured (`2026-09-30-run-from-another-app.md` §5): never one of our own.
test('UF5: the sentences to paste are the README\'s two, Claude Code\'s and Codex\'s', () => {
  const readme = read('../../README.md');
  assert.ok(readme.includes('```text\n' + README_SENTENCE + '\n```'));
  assert.ok(readme.includes('```text\n' + README_CODEX_SENTENCE + '\n```'));
  assert.notEqual(README_SENTENCE, README_CODEX_SENTENCE);
  assert.match(README_CODEX_SENTENCE, /start --detach/);
});

const ASK: UpdateAsk = { folder: '/Users/someone/shop', keptOff: '/Users/someone/shop', plugin: false, codex: false, olderCopy: false };
const ADDRESS = 'http://127.0.0.1:43123/tok/index.html';
const WHO = /^agentwhy, the local tool this user runs, /;
const NOTHING_ELSE = /Do not open, read or summarise any file, and run nothing\.$/;

function updating(answer: DetachedAnswer | undefined | Error) {
  const fetched: { readonly args: readonly string[]; readonly keptOff: readonly string[]; readonly waitMs: number }[] = [];
  const updates = new UpdateFromChat({
    fetch: {
      latest: async (args, keptOff, waitMs) => {
        fetched.push({ args, keptOff, waitMs });
        if (answer instanceof Error) throw answer;
        return answer;
      },
    },
    clock: () => 0,
  });
  return { updates, fetched };
}

const printed = (output: string, exitCode = 0): DetachedAnswer => ({ ended: true, exitCode, output });
const served = (line: string): DetachedAnswer => printed(`${line}\nOpened: ${ADDRESS}\n`);

const BRIEF = (folder: string): readonly string[] => ['start', '--detach', '--setup-first', '--quiet', '--update-asked', '--project', folder];

test('UF3: the fetch is asked exactly the line, for the folder, within the wait it is given', async () => {
  const { updates, fetched } = updating(served('update: none 0.11.0'));
  await updates.answer(ASK, 11_000);
  assert.deepEqual(fetched, [{ args: BRIEF('/Users/someone/shop'), keptOff: ['/Users/someone/shop'], waitMs: 11_000 }]);
  const codex = updating(served('update: none 0.11.0'));
  await codex.updates.answer({ ...ASK, codex: true, folder: '/Users/someone/other', keptOff: '/Users/someone/other' }, 15_000);
  assert.deepEqual(codex.fetched.map((one) => [one.args.at(-1), one.keptOff, one.waitMs]), [['/Users/someone/other', ['/Users/someone/other'], 15_000]]);
});

// The final review's I1: the folder `start` is for and the folders the fetch keeps off are two things - outside a set-up project
// the page is the home's, and what is kept off is the conversation's own folder, or nothing.
test('UF3, UFD10 as amended: the folder start is for is not what the fetch keeps off', async () => {
  for (const codex of [false, true]) {
    const { updates, fetched } = updating(served('update: computer 0.11.0'));
    await updates.answer({ ...ASK, codex, folder: '/Users/someone', keptOff: '/Users/someone/scratch' }, 15_000);
    assert.deepEqual(fetched.map((one) => [one.args, one.keptOff]), [[BRIEF('/Users/someone'), ['/Users/someone/scratch']]], `codex=${codex}`);
    const none = updating(served('update: computer 0.11.0'));
    await none.updates.answer({ ...ASK, codex, folder: '/Users/someone', keptOff: undefined }, 15_000);
    assert.deepEqual(none.fetched.map((one) => [one.args, one.keptOff]), [[BRIEF('/Users/someone'), []]], `codex=${codex}: no folder known`);
  }
});

/** Every row with an address: what `start` printed, what the words hold, and what they must not. */
const ROWS: readonly { readonly line: string; readonly holds: readonly RegExp[]; readonly not?: readonly RegExp[] }[] = [
  { line: 'update: 0.10.0 -> 0.11.0', holds: [/agentwhy 0\.11\.0 is ready at that address/, /still uses agentwhy 0\.10\.0/, /press the Update to 0\.11\.0 button \(Zaktualizuj do 0\.11\.0 on a page in Polish, Auf 0\.11\.0 aktualisieren in German\) there/] },
  { line: 'update: form 0.11.0', holds: [/agentwhy 0\.11\.0 is at that address/, /the Update button \(Zaktualizuj on a page in Polish, Aktualisieren in German\) there moves this project to its own copy of agentwhy/] },
  { line: 'update: gone 0.11.0', holds: [/agentwhy 0\.11\.0 is at that address/, /check does not run in this project/, /the Put it back button \(Przywróć ją on a page in Polish, Wiederherstellen in German\) there sets it up again/, /Przywróć ją/, /Wiederherstellen/], not: [/Update button/] },
  { line: 'update: setup 0.11.0', holds: [/agentwhy 0\.11\.0 is at that address, to finish setting it up for this project/], not: [/button/] },
  { line: 'update: computer 0.11.0', holds: [/this computer's page/, /open the project they work in and write "update agentwhy" there/], not: [/button|press/i] },
  { line: 'update: none 0.11.0', holds: [/agentwhy 0\.11\.0 is the newest there is, and this project uses it already/], not: [/button/] },
  { line: 'update: newer 0.11.0 0.12.0', holds: [/this project uses agentwhy 0\.12\.0, newer than 0\.11\.0, which npm named as the newest/, /nothing to do/], not: [/button/] },
  { line: 'update: unpinned 0.11.0', holds: [/the page of agentwhy 0\.11\.0 is at that address/, /not set up through npx, so it is updated where it was installed/], not: [/button/] },
  { line: 'update: absent 0.11.0', holds: [/the page of agentwhy 0\.11\.0 is at that address/, /does not run in this project yet, and the page sets it up/], not: [/button/] },
  { line: 'update: held 0.11.0', holds: [/the page of agentwhy 0\.11\.0 is at that address, and that this project runs an older agentwhy that this one cannot move by itself, giving/], not: [/button|page says/] },
  { line: 'update: unknown 0.11.0', holds: [/the page of agentwhy 0\.11\.0 is at that address/, /could not tell which agentwhy this project uses/], not: [/button/] },
  // UF3: a kind a later release adds is answered with the page's address alone.
  { line: 'update: sideways 0.12.0', holds: [/agentwhy 0\.12\.0's page is at that address/], not: [/button|sideways/] },
];

test('UF5: each row says its versions and the address as a link, in one sentence in their language, and no reason', async () => {
  for (const row of ROWS) {
    const said = await updating(served(row.line)).updates.answer(ASK, 15_000);
    assert.match(said, WHO, row.line);
    assert.ok(said.includes(ADDRESS), row.line);
    assert.match(said, /as a link/, row.line);
    assert.match(said, /in one sentence in their language/, row.line);
    assert.match(said, NOTHING_ELSE, row.line);
    assert.doesNotMatch(said, /could not (?:be )?fetch|paste/, row.line);
    for (const holds of row.holds) assert.match(said, holds, row.line);
    for (const not of row.not ?? []) assert.doesNotMatch(said, not, row.line);
  }
});

test('UF5: a served page is said whether it was opened or only served', async () => {
  const said = await updating(printed(`update: 0.10.0 -> 0.11.0\nServing: ${ADDRESS}\n`)).updates.answer(ASK, 15_000);
  assert.ok(said.includes(ADDRESS));
  assert.match(said, /agentwhy 0\.11\.0 is ready/);
});

test('UF3: a version the line could not read is never said as a number', async () => {
  const said = await updating(served('update: unknown -> unknown')).updates.answer(ASK, 15_000);
  assert.doesNotMatch(said, /agentwhy unknown|unknown/);
  assert.ok(said.includes(ADDRESS));
  // M1: the button the page draws names the version, so with none read it is named with its place left open.
  assert.match(said, /press the Update to … button \(Zaktualizuj do … on a page in Polish, Auf … aktualisieren in German\) there/);
  const setup = await updating(served('update: setup unknown')).updates.answer(ASK, 15_000);
  assert.match(setup, /the newest agentwhy is at that address/);
  // A slot holding what is no version is said as one not read, and no address is taken from it.
  const odd = await updating(printed('update: setup http://127.0.0.1:9/elsewhere\n')).updates.answer(ASK, 15_000);
  assert.doesNotMatch(odd, /127\.0\.0\.1:9/);
});

test('UFD6: still going when the wait ends is said as fetching, opening by itself if it works', async () => {
  const said = await updating({ ended: false }).updates.answer(ASK, 15_000);
  assert.match(said, WHO);
  assert.match(said, /is fetching its newest release/);
  assert.match(said, /opens in their browser by itself if the fetch works/);
  assert.doesNotMatch(said, /http/);
  assert.match(said, NOTHING_ELSE);
});

test('UF5, UFD5: a failure is said as could not be fetched, with the README sentence to try by hand, and never why', async () => {
  const failures: readonly (DetachedAnswer | undefined | Error)[] = [
    undefined,
    new Error('E404 no such package'),
    printed('npm ERR! code E404 secret-reason\n', 1),
    printed('Unknown option --update-asked\n', 2),
    printed(`Opened: ${ADDRESS}\n`, 3),
    // Any exit but 0 is a failure, whatever the run printed before it ended - a usage error's exit 2 included.
    printed(`update: none 0.11.0\nOpened: ${ADDRESS}\n`, 1),
    printed(`update: 0.10.0 -> 0.11.0\nOpened: ${ADDRESS}\n`, 2),
    printed(`Opened: ${ADDRESS}\n`),
    printed(`update: none 0.11.0 extra\nOpened: ${ADDRESS}\n`),
    printed(`update:none 0.11.0\nOpened: ${ADDRESS}\n`),
    printed(''),
  ];
  for (const answer of failures) {
    for (const codex of [false, true]) {
      const said = await updating(answer).updates.answer({ ...ASK, codex }, 15_000);
      const label = `${JSON.stringify(answer instanceof Error ? answer.message : answer)} codex=${codex}`;
      assert.match(said, WHO, label);
      assert.match(said, /could not fetch its newest release from here/, label);
      assert.ok(said.includes(`"${codex ? README_CODEX_SENTENCE : README_SENTENCE}". `), label);
      if (!codex) assert.ok(!said.includes(README_CODEX_SENTENCE), label);
      assert.doesNotMatch(said, /E404|secret-reason|Unknown option|exit|http/, label);
      assert.match(said, NOTHING_ELSE, label);
    }
  }
});

test('RO6, PF4: pages written as files are said as the open words say them, never with Update', async () => {
  const output = 'update: 0.10.0 -> 0.11.0\nagentwhy could not keep running in the background here, so the pages were written as files. To open them live, run this command again outside the sandbox, or type npx @agentwhy/cli in a terminal.\nOpened: /tmp/run/index.html\n';
  const said = await updating(printed(output)).updates.answer(ASK, 15_000);
  assert.match(said, /could not serve its page from here/);
  assert.match(said, /\/tmp\/run\/index\.html/);
  assert.doesNotMatch(said, /update:|Update|press/);
});

test('RO4: a project with no conversation yet is said as the open words say it, never with Update', async () => {
  const said = await updating(printed('update: none 0.11.0\nThere are no AI chats in shop yet. Work with your AI here, then run agentwhy again.\n')).updates.answer(ASK, 15_000);
  assert.match(said, /has no conversation of this project yet/);
  assert.doesNotMatch(said, /Update|press|http/);
});

test('UF8: beside no older copy the plugin\'s copy fetches nothing, and says where the plugin is updated', async () => {
  const { updates, fetched } = updating(served('update: none 0.11.0'));
  const said = await updates.answer({ ...ASK, plugin: true, olderCopy: false }, 15_000);
  assert.deepEqual(fetched, []);
  assert.match(said, WHO);
  assert.match(said, /could not update its Claude Code plugin from here/);
  assert.match(said, /the Plugins window in the desktop app, or \/plugin in a terminal/);
  assert.match(said, /start a new conversation after it/);
  assert.match(said, NOTHING_ELSE);
});

// UFD9 as the maintainer decided it on 2026-11-28 (the final review's I3): until the plugin updates itself, its copy beside a
// project's own pinned before the phrase fetches as any other copy does - without --plugin - and says where the plugin is updated.
test('UFD9: beside an older copy of the project\'s, the plugin\'s copy fetches exactly the brief, and adds where the plugin is updated', async () => {
  const { updates, fetched } = updating(served('update: 0.10.0 -> 0.11.0'));
  const said = await updates.answer({ ...ASK, plugin: true, olderCopy: true }, 12_000);
  assert.deepEqual(fetched, [{ args: BRIEF('/Users/someone/shop'), keptOff: ['/Users/someone/shop'], waitMs: 12_000 }]);
  assert.ok(!fetched[0]?.args.includes('--plugin'));
  const plain = await updating(served('update: 0.10.0 -> 0.11.0')).updates.answer(ASK, 12_000);
  const clause = ', and that agentwhy\'s Claude Code plugin itself is updated in Claude Code - the Plugins window in the desktop app, or /plugin in a terminal';
  assert.equal(said, plain.replace(', giving the address as a link', `${clause}, giving the address as a link`));
  assert.doesNotMatch(said, /could not update its Claude Code plugin/);
  // A failure is said as any other copy's.
  const failed = await updating(undefined).updates.answer({ ...ASK, plugin: true, olderCopy: true }, 12_000);
  assert.match(failed, /could not fetch its newest release from here/);
});
