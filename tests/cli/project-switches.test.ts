// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import type { CommandResult } from '../../src/cli/cli-command.ts';
import { EXIT_CODE } from '../../src/cli/exit-codes.ts';
import { runSwitching, startFolderOf, type RunIn, type SwitchAnswer, type SwitchSeams } from '../../src/cli/project-switches.ts';
import { START_USAGE } from '../../src/cli/commands/start-cli-command.ts';
import type { DirectoryReader, EntryKind } from '../../src/ports/directory-reader.ts';
import { FileAccessError } from '../../src/ports/file-access-error.ts';

const done = (output: string): CommandResult => ({ kind: 'completed', output, exitCode: EXIT_CODE.ok });

/** A disk that must not be asked: a run with no `--project` - every hook among them - looks at no folder. */
const UNASKED: DirectoryReader = {
  kindOf: async (path) => assert.fail(`no folder is looked at without --project: ${path}`),
  list: async (path) => assert.fail(`nothing is listed: ${path}`),
  modifiedAt: async (path) => assert.fail(`nothing is dated: ${path}`),
};

/** A disk holding these entries, and nothing else. */
function disk(entries: Readonly<Record<string, EntryKind>>): DirectoryReader {
  return {
    kindOf: async (path) => entries[path] ?? (() => { throw new FileAccessError('not-found', path); })(),
    list: async () => [],
    modifiedAt: async () => 0,
  };
}

/** A run per folder, driven by the test: it can switch, say its address, and end. */
function runs() {
  const started: { folder: string; argv: readonly string[]; seams: SwitchSeams; end: (result: CommandResult) => void }[] = [];
  const runIn: RunIn = (folder, argv, seams) =>
    new Promise((resolve) => {
      started.push({ folder, argv, seams, end: resolve });
    });
  const tick = () => new Promise((resolve) => setImmediate(resolve));
  return { runIn, started, tick };
}

// which-project V14, V18: one process, one run shown at a time, the terminal given back when the last one ends.
test('a switch starts start in the chosen folder, answers with its address, and the process waits for it', async () => {
  const { runIn, started, tick } = runs();
  const written: CommandResult[] = [];
  const chain = runSwitching(runIn, '/work/shop', ['--since', '7d'], (result) => written.push(result), UNASKED);
  await tick();
  const [shop] = started;
  assert.deepEqual([shop?.folder, shop?.argv, shop?.seams.handedOver, shop?.seams.arrivedFrom], ['/work/shop', ['--since', '7d'], undefined, undefined], 'the first run is handed nothing');

  const asked = (shop?.seams as SwitchSeams).switchTo('/work/blog', '7d', 'window');
  await tick();
  const blog = started[1];
  assert.deepEqual([blog?.folder, blog?.argv, blog?.seams.arrivedFrom], ['/work/blog', ['start', '--since', '7d'], 'window'], 'V16: the run is told where the page asked from');
  blog?.seams.handedOver?.('http://127.0.0.1:50000/tok/index.html');
  assert.deepEqual(await asked, { url: 'http://127.0.0.1:50000/tok/index.html' });

  shop?.end(done(''));
  await tick();
  assert.deepEqual(written, [done('')], 'the run switched from is written as it ends');
  blog?.end(done('The page is no longer served.\n'));
  assert.deepEqual(await chain, done('The page is no longer served.\n'), 'the last run shown is what the shell writes and exits with');
});

// `2026-10-15-agentwhy-as-a-plugin.md` AP13: the process is the plugin's whichever project a page switches to.
test('a switch from a run of the plugin starts the next run as the plugin\'s too', async () => {
  const { runIn, started, tick } = runs();
  const chain = runSwitching(runIn, '/work/shop', ['start', '--detach', '--plugin'], () => undefined, UNASKED);
  await tick();
  void (started[0]?.seams as SwitchSeams).switchTo('/work/blog', '7d', 'window');
  await tick();
  assert.deepEqual(started[1]?.argv, ['start', '--since', '7d', '--plugin']);
  started[1]?.end(done(''));
  started[0]?.end(done(''));
  await chain;
});

test('a run that ends before it serves answers the page with what it said, and the chain does not wait for it', async () => {
  const { runIn, started, tick } = runs();
  const chain = runSwitching(runIn, '/work/shop', [], () => undefined, UNASKED);
  await tick();
  const asked: Promise<SwitchAnswer> = (started[0]?.seams as SwitchSeams).switchTo('/work/empty', '7d', 'window');
  await tick();
  started[1]?.end(done('There are no AI chats in empty yet. Work with your AI here, then run agentwhy again.\n'));
  assert.deepEqual(await asked, { failed: 'There are no AI chats in empty yet. Work with your AI here, then run agentwhy again.' });

  started[0]?.end(done('The page is no longer served.\n'));
  assert.deepEqual(await chain, done('The page is no longer served.\n'));
});

test('a project switched to can switch on, and the chain follows it', async () => {
  const { runIn, started, tick } = runs();
  const chain = runSwitching(runIn, '/work/a', [], () => undefined, UNASKED);
  await tick();
  const toB = (started[0]?.seams as SwitchSeams).switchTo('/work/b', '1d', 'step');
  await tick();
  started[1]?.seams.handedOver?.('b');
  await toB;
  assert.equal(started[1]?.seams.arrivedFrom, 'step');
  const toC = (started[1]?.seams as SwitchSeams).switchTo('/work/c', '1d', 'window');
  await tick();
  assert.equal(started[2]?.seams.arrivedFrom, 'window', 'each run is told where its own page asked from');
  started[2]?.seams.handedOver?.('c');
  assert.deepEqual(await toC, { url: 'c' });

  started[0]?.end(done(''));
  started[1]?.end(done(''));
  await tick();
  started[2]?.end(done('last'));
  assert.deepEqual(await chain, done('last'));
});

// which-project V14, amended 2026-09-28: every run that served is known by its token to the runs after it.
test('each run says its token once it serves, and every run after knows it and its folder', async () => {
  const { runIn, started, tick } = runs();
  const chain = runSwitching(runIn, '/work/shop', [], () => undefined, UNASKED);
  await tick();
  started[0]?.seams.served('shop-token');
  const toBlog = (started[0]?.seams as SwitchSeams).switchTo('/work/blog', '7d', 'window');
  await tick();
  started[1]?.seams.served('blog-token');
  started[1]?.seams.handedOver?.('blog');
  await toBlog;
  assert.deepEqual(started[1]?.seams.pastRuns(), [{ token: 'shop-token', folder: '/work/shop' }, { token: 'blog-token', folder: '/work/blog' }]);
  started[0]?.end(done(''));
  started[1]?.end(done(''));
  await chain;
});

// `2026-11-25-update-agentwhy-from-the-chat.md` UF3, UFD4: the phrase's fetch runs in a folder of agentwhy's own, and names
// the project to `start` by `--project`. A contract with every later release: an older hook starts the newest agentwhy with
// these words, so the flag's name and meaning - the project's folder, taken out before `start` reads its flags, the run
// made there - never change.
test('UF3: start --project <folder> runs in that folder, with neither word left', () => {
  assert.deepEqual(startFolderOf(['start', '--detach', '--project', '/Users/someone/shop'], '/Users/someone/.agentwhy/fetch'), {
    folder: '/Users/someone/shop', argv: ['start', '--detach'],
  });
  assert.deepEqual(startFolderOf(['start', '--project=/Users/someone/shop', '--quiet'], '/Users/someone/.agentwhy/fetch'), {
    folder: '/Users/someone/shop', argv: ['start', '--quiet'],
  });
  assert.deepEqual(startFolderOf(['start', '--project', 'shop', '--detach'], '/Users/someone'), {
    folder: '/Users/someone/shop', argv: ['start', '--detach'],
  }, 'a relative folder is resolved against the folder the command was started in');
});

test('UF3: without --project, and for any command but start, the folder and the words stay as they were', () => {
  assert.deepEqual(startFolderOf(['start', '--detach'], '/Users/someone/shop'), { folder: '/Users/someone/shop', argv: ['start', '--detach'] });
  assert.deepEqual(startFolderOf(['check', '--project', 'x'], '/Users/someone/shop'), { folder: '/Users/someone/shop', argv: ['check', '--project', 'x'] });
  assert.deepEqual(startFolderOf(['--project', 'x'], '/Users/someone/shop'), { folder: '/Users/someone/shop', argv: ['--project', 'x'] });
  assert.deepEqual(startFolderOf([], '/Users/someone/shop'), { folder: '/Users/someone/shop', argv: [] });
  // After `--` every word is an operand, which `start` refuses itself.
  assert.deepEqual(startFolderOf(['start', '--', '--project', 'x'], '/Users/someone/shop'), { folder: '/Users/someone/shop', argv: ['start', '--', '--project', 'x'] });
});

test('UF3: two --project, or one naming no folder, is an error naming the flag', () => {
  for (const argv of [
    ['start', '--project', '/Users/someone/shop', '--project', '/Users/someone/blog'],
    ['start', '--project=/Users/someone/shop', '--project=/Users/someone/blog'],
    ['start', '--detach', '--project'],
    ['start', '--project='],
    ['start', '--project', '--quiet'],
  ]) {
    const named = startFolderOf(argv, '/Users/someone');
    assert.ok('error' in named, JSON.stringify(argv));
    assert.match(named.error, /--project/, JSON.stringify(argv));
  }
});

test('UF3: runSwitching runs the first command in the folder --project names, and every run after knows it by that folder', async () => {
  const { runIn, started, tick } = runs();
  const chain = runSwitching(runIn, '/Users/someone/.agentwhy/fetch', ['start', '--detach', '--project', '/Users/someone/shop'], () => undefined,
    disk({ '/Users/someone/shop': 'directory' }));
  await tick();
  await tick();
  assert.deepEqual([started[0]?.folder, started[0]?.argv], ['/Users/someone/shop', ['start', '--detach']]);
  started[0]?.seams.served('shop-token');
  assert.deepEqual(started[0]?.seams.pastRuns(), [{ token: 'shop-token', folder: '/Users/someone/shop' }]);
  started[0]?.end(done(''));
  assert.deepEqual(await chain, done(''));
});

test('UF3: --project given twice, bare, or naming no folder is a usage error of start, and nothing runs', async () => {
  const cases: readonly (readonly [readonly string[], RegExp])[] = [
    [['start', '--project', '/Users/someone/shop', '--project', '/Users/someone/blog'], /--project/],
    [['start', '--detach', '--project'], /--project/],
    [['start', '--project', '/Users/someone/gone'], /--project.*\/Users\/someone\/gone/],
    [['start', '--project', '/Users/someone/notes.txt'], /--project.*\/Users\/someone\/notes\.txt/],
  ];
  for (const [argv, said] of cases) {
    const { runIn, started } = runs();
    const result = await runSwitching(runIn, '/Users/someone', argv, () => undefined,
      disk({ '/Users/someone/shop': 'directory', '/Users/someone/blog': 'directory', '/Users/someone/notes.txt': 'file' }));
    assert.equal(result.kind, 'usage-error', JSON.stringify(argv));
    assert.match(result.kind === 'usage-error' ? result.message : '', said, JSON.stringify(argv));
    assert.equal(result.kind === 'usage-error' ? result.usage : '', START_USAGE, 'start\'s own usage, as its other refusals give');
    assert.deepEqual(started, [], 'nothing is run');
  }
});

test('UF3: START_USAGE lists --project <dir>', () => {
  assert.match(START_USAGE, /\[--project <dir>\]/);
  assert.match(START_USAGE, /--project <dir> +the project's folder, for a run started elsewhere - a hook's/);
});
