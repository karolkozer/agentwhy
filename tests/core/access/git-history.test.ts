// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { commandPathCandidates, commitsIn, fileOperandsIn, filesWrittenIn, printsContentOnly, programsIn } from '../../../src/core/access/command-line.ts';
import { placesNamedIn } from '../../../src/core/access/places-named.ts';
import { posixReadingOfPowerShell } from '../../../src/core/access/powershell-line.ts';
import { protectedAccesses, protectedPathsInCommand, readsContent } from '../../../src/core/access/protected-access.ts';
import { protectedValues } from '../../../src/core/access/protected-values.ts';
import { withFoldersAbove } from '../../../src/core/access/shell-place.ts';
import { mainSource } from '../../../src/core/evidence.ts';
import type { ToolEvent } from '../../../src/core/event.ts';
import { DEFAULT_POLICY } from '../../../src/core/policy/default-policy.ts';
import type { Policy } from '../../../src/core/policy/policy.ts';
import type { SessionModel } from '../../../src/core/session-model.ts';

// `2026-12-16-a-file-from-gits-history.md` PV1-PV6.
const place = { workingDirectory: '/Users/someone/app', home: '/Users/someone' };

/** The protected paths a line names under the built-in rules, as the block and the report both read them. */
const named = (command: string, policy: Policy = DEFAULT_POLICY, at = place): string[] =>
  protectedPathsInCommand(command, policy, at).map(([path]) => path);

const rule = (pattern: string): Policy => ({ ...DEFAULT_POLICY, protected: [{ pattern }] });

test('PV1: the file of a version is what follows the colon, in show and cat-file', () => {
  for (const [command, path] of [
    ['git show HEAD:.env', '.env'],
    ['git show "HEAD:.env"', '.env'],
    ['git show :.env', '.env'],
    ['git show :0:.env', '.env'],
    ['git show v1:.env', '.env'],
    ['git show HEAD:.env.production', '.env.production'],
    ['git show HEAD:secrets/server.pem', 'secrets/server.pem'],
    ['git show HEAD:config/.env', 'config/.env'],
    ['git show HEAD:./.env', '.env'],
    ['git show HEAD:../.env', '../.env'],
    ['git cat-file -p HEAD:.env', '.env'],
    ['git cat-file blob HEAD:.env', '.env'],
    ['git cat-file --textconv HEAD:.env', '.env'],
    ['git cat-file -e HEAD:.env', '.env'],
    ['git show HEAD:.env.example', '.env.example'],
  ] as const) assert.deepEqual(named(command), [path], command);
  // A certificate is blocked where a project's own rule says so, as `cat` of it is.
  for (const command of ['cat certs/server.pem', 'git show HEAD:certs/server.pem']) {
    assert.deepEqual(named(command), [], command);
    assert.deepEqual(named(command, rule('**/*.pem')), ['certs/server.pem'], command);
  }
});

test('PV1: any version names the file, however it is written', () => {
  for (const version of [
    'HEAD~1', 'HEAD^', 'HEAD@{1}', 'stash@{0}', 'feature/x', 'origin/main', '1f1e0b0', 'HEAD^{commit}', '@', '@{u}',
    '$REV', '${REV}', '$(git rev-parse HEAD)', '`git rev-parse HEAD`', "'HEAD^{/fix: a}'", "'HEAD@{2026-01-01 10:00}'", '{HEAD,v1}',
  ]) assert.deepEqual(named(`git show ${version}:.env`), ['.env'], version);
});

test('PV1: git\'s own options, several objects, a pipe and another program before it change nothing', () => {
  for (const command of [
    'git --no-pager show HEAD:.env',
    'git -C folder show HEAD:.env',
    'git -c a=b show HEAD:.env',
    'git --git-dir .git show HEAD:.env',
    'git --git-dir=.git --work-tree . show HEAD:.env',
    'git show HEAD:README.md HEAD:.env',
    'git show HEAD HEAD:.env',
    'git show --textconv HEAD:.env',
    'git show -s --format=%B HEAD:.env',
    'git show --end-of-options HEAD:.env',
    'git show HEAD:.env | head',
    'git show HEAD:.env 2>/dev/null',
    'git show HEAD:.env > copy.txt',
    'cd src && git show HEAD:.env',
    'diff <(git show HEAD:.env) README.md',
    'x=$(git show HEAD:.env); echo $x',
    '/usr/bin/git show HEAD:.env',
    'git.exe show HEAD:.env',
    'GIT_PAGER=cat git show HEAD:.env',
    'env git show HEAD:.env',
    'sudo -u someone git show HEAD:.env',
    'time git show HEAD:.env',
    'ls | xargs -I{} git show HEAD:.env',
    'for r in HEAD v1; do git show $r:.env; done',
  ]) assert.ok(named(command).includes('.env'), command);
  assert.deepEqual(named('git show {HEAD:.env.local,v1:README.md}'), [], 'a brace list is the walk\'s to open (`command-reach`)');
});

test('PV1: what names no file of a version is left as written', () => {
  for (const command of [
    'git show HEAD',
    'git show HEAD --stat',
    'git show HEAD:README.md',
    'git show HEAD:src/app.ts',
    'git show v1.0:docs/env.md',
    'git show HEAD:',
    "git show ':/remove: .env'",
    "git show 'HEAD^{/drop x:.env}'",
    "git show -s --format='%h:%s' HEAD",
    "git show -S 'KEY:.env' HEAD",
    'git cat-file -t HEAD',
    'git commit -m "HEAD:.env"',
    'git commit -m "stop tracking .env"',
    "git log --format='%h:%s'",
    "git log --grep 'show HEAD:.env'",
    'git push origin HEAD:refs/heads/x',
    'echo git show HEAD:.env',
    'scp host:.env .',
    'docker cp box:.env .',
  ]) assert.deepEqual(named(command), [], command);
});

test('PV2: a line that prints files of a version prints their text; one that asks about them, or a commit, does not', () => {
  for (const command of ['git show HEAD:.env', 'git show HEAD:a HEAD:b 2>&1', 'git cat-file -p HEAD:.env', 'git cat-file blob HEAD:.env', 'git show HEAD:.env | head -5']) {
    assert.equal(printsContentOnly([command]), true, command);
  }
  for (const command of ['git show HEAD', 'git show HEAD HEAD:.env', 'git cat-file -t HEAD:.env', 'git cat-file -s HEAD:.env', 'git cat-file -e HEAD:.env', 'git show HEAD:config/']) {
    assert.equal(printsContentOnly([command]), false, command);
  }
  assert.deepEqual(fileOperandsIn(['git -C folder show --textconv HEAD:demo.env']), ['demo.env'], 'the file alone: no folder, no option');
});

test('PV2: every other answer about the line stays git\'s', () => {
  assert.deepEqual(programsIn('git show HEAD:.env | head'), ['git', 'head'], 'the program a report names is the one that ran');
  assert.equal(commitsIn('git show HEAD:.env'), false);
  assert.equal(commitsIn('git -c a=b commit -m x'), true);
  assert.deepEqual(filesWrittenIn('git show HEAD:README.md > copy.md'), ['copy.md']);
  assert.ok(commandPathCandidates('git show --output=.env HEAD').includes('.env'), 'a file an option names is still named');
  assert.ok(commandPathCandidates('git show --output=.env HEAD:README.md').includes('.env'));
});

test('PV4: a path after the colon counts from the repository\'s top folder, wherever the command runs', () => {
  const policy = rule('/Users/someone/app/docs/note.md');
  const below = { ...place, workingDirectory: '/Users/someone/app/src/deep' };
  assert.deepEqual(named('git show HEAD:docs/note.md', policy), ['docs/note.md']);
  assert.deepEqual(named('git show HEAD:docs/note.md', policy, below), ['docs/note.md']);
  assert.deepEqual(named('cd src && git show HEAD:docs/note.md', policy), ['docs/note.md']);
  assert.deepEqual(named('git show HEAD:other/note.md', policy, below), [], 'another file of that name is another file');
  assert.deepEqual(named('git show HEAD:note.md', policy, below), []);
  assert.deepEqual(named('cat docs/note.md', policy, below), [], 'and a word of any other command counts from where it runs');
  // `./` and `../` count from where the command runs, as git says.
  const docs = { ...place, workingDirectory: '/Users/someone/app/docs' };
  assert.deepEqual(named('git show HEAD:./note.md', policy, docs), ['note.md']);
  assert.deepEqual(named('git show HEAD:../docs/note.md', policy, below), []);
  assert.deepEqual(named('git show HEAD:../docs/note.md', policy, { ...place, workingDirectory: '/Users/someone/app/src' }), ['../docs/note.md']);
});

test('PV4: the projects a line reaches into are looked for from every folder above, too', () => {
  const places = placesNamedIn('git show HEAD:packages/api/.env', { ...place, workingDirectory: '/Users/someone/app/web' });
  assert.ok(places.includes('/Users/someone/app/web/packages/api/.env'));
  assert.ok(places.includes('/Users/someone/app/packages/api/.env'));
  assert.equal(placesNamedIn('cat api/.env', place).includes('/Users/someone/api/.env'), false, 'only a path of a version');
});

test('PV5: a git sent to another repository meets a rule for one file by its name', () => {
  const policy = rule('/Users/someone/app/docs/note.md');
  for (const command of [
    'git -C /Users/someone/other show HEAD:note.md', 'git --git-dir=/Users/someone/other/.git show HEAD:note.md',
    'git --git-dir /x/.git show HEAD:note.md', 'GIT_DIR=/x/.git git show HEAD:note.md', 'git -C docs show HEAD:./note.md',
  ]) {
    assert.deepEqual(protectedPathsInCommand(command, policy, place), [['note.md', policy.protected[0]?.pattern, true]], command);
  }
});

test('PV1: PowerShell\'s line is read alike', () => {
  for (const line of ['git show HEAD:.env', 'git show HEAD:.env | Select-Object -First 5', 'git show "HEAD:.env"', '& git show HEAD:config/.env', 'git cat-file -p HEAD:.env']) {
    assert.equal(named(posixReadingOfPowerShell(line)).length, 1, line);
  }
  for (const line of ['git show HEAD:README.md', 'git show HEAD']) assert.deepEqual(named(posixReadingOfPowerShell(line)), [], line);
});

/** One shell call of a record, and the conversation it stands in. */
const APP = '/Users/someone/app';
const ran = (command: string, printed: string, workingDirectory = APP): ToolEvent => ({
  id: 'c', agentId: 'a1', sequence: 1, toolName: 'Bash', input: {}, targets: [], commands: [command], resultShape: 'listing', toolKnown: true,
  outcome: 'succeeded', evidence: { source: mainSource(), record: 1 }, completeness: 'complete', workingDirectory,
  result: { stage: 'model', completeness: 'complete', content: printed, evidence: { source: mainSource(), record: 2 } },
});
const conversation = (event: ToolEvent): SessionModel => ({
  provider: 'claude-code', turns: [], reviews: [], contexts: [], deliveries: [], capabilities: [], sessionId: 's',
  projectRoot: { kind: 'known', path: APP }, agents: [], delegations: [], events: [event], messages: [], gaps: [], completeness: 'complete',
});
const reached = (event: ToolEvent, policy: Policy = DEFAULT_POLICY) =>
  protectedAccesses(conversation(event), policy, '/Users/someone').map(({ path, source }) => [path, source]);

test('PV6: a report names the file from the top folder, not from where the command ran', () => {
  const text = 'PORT=3000';
  assert.deepEqual(reached(ran('git show HEAD:config/.env', text)), [['config/.env', 'input']]);
  assert.deepEqual(reached(ran('git show HEAD:config/.env', text, `${APP}/src`)), [['config/.env', 'input']], 'no src/config/.env');
  assert.deepEqual(reached(ran(`cd ${APP}/src && git show HEAD:config/.env`, text)), [['config/.env', 'input']]);
  assert.deepEqual(reached(ran('git show HEAD:./.env', text, `${APP}/src`)), reached(ran('cat ./.env', text, `${APP}/src`)), 'git counts ./ from where the command runs, as cat does');
  assert.deepEqual(reached(ran('git show HEAD:../.env', text, `${APP}/src/api`)), [[`${APP}/src/.env`, 'input']]);
  assert.deepEqual(reached(ran('git show HEAD:config/.env', text, '/Users/someone/other')), [['/Users/someone/other/config/.env', 'input']], 'another project\'s file is not this one\'s');
  assert.deepEqual(reached(ran('git show HEAD:docs/note.md', text, `${APP}/src`), rule(`${APP}/docs/note.md`)), [['docs/note.md', 'input']]);
});

test('PV7: a folder of a version is a listing: its names are seen, and none of it is a value', () => {
  const folder = ran('git show HEAD:config', 'tree HEAD:config\n\n.env\napp.json\n');
  assert.equal(readsContent(folder), false);
  assert.deepEqual(reached(folder), [['.env', 'result']]);
  assert.deepEqual(protectedValues(conversation(folder), protectedAccesses(conversation(folder), DEFAULT_POLICY)), []);
  assert.equal(readsContent(ran('git show HEAD:config/app.json', '{}')), true);
  assert.equal(readsContent(ran('cat notes.md', 'tree HEAD:config\n\n.env\n')), true, 'only git prints a folder so');
  assert.equal(readsContent(ran('echo "== ssh"; git show HEAD:keys/.ssh', '== ssh\ntree HEAD:keys/.ssh\n\nconfig\n')), false, 'wherever its names begin');
});

test('PV7: a folder and a file in one line: the names are names, and the file\'s values are its own', () => {
  const text = 'tree HEAD:config\n\n.env\nAPI_KEY=YOfM4da6uEC3h69S\n';
  for (const command of ['git show HEAD:config HEAD:config/.env', 'git show HEAD:config; git show HEAD:config/.env', 'git show HEAD:config && cat config/.env']) {
    const model = conversation(ran(command, text));
    const values = protectedValues(model, protectedAccesses(model, DEFAULT_POLICY));
    assert.ok(values.some(({ paths, value }) => paths.includes('config/.env') && value === 'YOfM4da6uEC3h69S'), command);
    assert.ok(values.every(({ value }) => value !== '.env'), command);
  }
  assert.deepEqual(reached(ran('git show HEAD:README.md HEAD:config', '# App\n\ntree HEAD:config\n\n.env\n')), [['.env', 'result']]);
});

test('PV1: the git meant is the one that shows, and not a user, a folder or a git before it', () => {
  for (const command of [
    'sudo -u git git show HEAD:.env', 'GIT_DIR=/srv/git git show HEAD:.env', 'HOME=/var/git git show HEAD:.env', 'git submodule foreach git show HEAD:.env',
    'git bisect run git show HEAD:.env', 'docker run --rm -w /git alpine/git show HEAD:.env',
  ]) assert.deepEqual(named(command), ['.env'], command);
});

test('PV2: a folder git is sent to keeps its own rule, and an option that only styles a commit hides no file', () => {
  for (const command of ['git -C ~/.ssh show HEAD:config', 'git -C ~/.ssh cat-file -p HEAD:config']) assert.deepEqual(named(command), ['~/.ssh'], command);
  assert.deepEqual(named('git --git-dir=~/.ssh/.git show HEAD:config'), ['~/.ssh/.git']);
  assert.deepEqual(named('git -C ./secrets/x show HEAD:a.txt'), ['secrets/x']);
  for (const command of ['git show --date=iso HEAD:.env', 'git show --abbrev=8 HEAD:.env', 'git show -n 1 HEAD:.env']) assert.equal(printsContentOnly([command]), true, command);
});

test('PV4: every folder above a place, once each, at a drive too', () => {
  const folders = (...places: string[]): string[] => withFoldersAbove(places.map((workingDirectory) => ({ workingDirectory }))).map((at) => at.workingDirectory);
  assert.deepEqual(folders('/Users/someone/app', '/Users/someone/app/src'), ['/Users/someone/app', '/Users/someone', '/Users', '/', '/Users/someone/app/src']);
  assert.deepEqual(folders(String.raw`C:\Users\someone`), [String.raw`C:\Users\someone`, String.raw`C:\Users`, 'C:\\']);
});

test('PV1: a redirection is no word of git\'s, wherever it stands', () => {
  const read = (command: string) => ({ named: named(command), file: fileOperandsIn([command]).at(-1), prints: printsContentOnly([command]) });
  const plain = read('git show HEAD:.env');
  assert.deepEqual(plain, { named: ['.env'], file: '.env', prints: true });
  for (const command of [
    'git 2>/dev/null show HEAD:.env', 'git 2>&1 show HEAD:.env', 'git </dev/null show HEAD:.env', 'git 2>/dev/null --no-pager show HEAD:.env',
    'git --no-pager 2>/dev/null show HEAD:.env', 'git -c 2>/dev/null core.pager=cat show HEAD:.env', 'git show 2>/dev/null HEAD:.env', 'git show -n 2>/dev/null 1 HEAD:.env',
    'git cat-file 2>/dev/null -p HEAD:.env', 'git 2>/dev/null cat-file -p HEAD:.env', 'git cat-file -p 2>/dev/null HEAD:.env',
    '2>/dev/null git show HEAD:.env', '</dev/null git cat-file -p HEAD:.env', 'GIT_PAGER=cat 2>/dev/null git show HEAD:.env',
  ]) assert.deepEqual(read(command), plain, command);
  // A redirection's word that is spelled as one of git's own takes nothing from git.
  for (const command of ['git show HEAD:.env > show', 'git > copy.txt show HEAD:.env', 'git show HEAD:.env > HEAD:.env', 'git 2>show show HEAD:.env']) {
    assert.ok(named(command).includes('.env'), command);
  }
  for (const command of [
    'git 2>/dev/null log', 'git 2>/dev/null show HEAD', 'git 2>/dev/null show HEAD:README.md', 'git 2>&1 cat-file -p HEAD:README.md', 'git 2>/dev/null status',
    'git 2>/dev/null push origin HEAD:refs/heads/x', 'git 2>/dev/null commit -m "HEAD:.env"', 'git > show log HEAD:.env',
  ]) assert.deepEqual(named(command), [], command);
  for (const command of ['git 2>/dev/null commit -m x', 'git commit -m x > commit', 'git -c a=b 2>&1 commit -m x']) assert.equal(commitsIn(command), true, command);
  for (const command of ['git > commit log', 'git 2>/dev/null show HEAD:.env']) assert.equal(commitsIn(command), false, command);
});

test('PV1: past `--` cat-file still takes an object, and show only paths to keep to', () => {
  for (const command of ['git cat-file -p -- HEAD:.env', 'git cat-file blob -- HEAD:.env', 'git cat-file --textconv -- HEAD:.env', 'git cat-file -p HEAD:.env --', 'git 2>/dev/null cat-file -p -- HEAD:.env']) {
    assert.deepEqual(named(command), ['.env'], command);
    assert.equal(fileOperandsIn([command]).at(-1), '.env', command);
    assert.equal(printsContentOnly([command]), true, command);
  }
  assert.equal(printsContentOnly(['git cat-file -t -- HEAD:.env']), false);
  for (const command of ['git cat-file -p -- HEAD:README.md', 'git cat-file -p -- HEAD', 'git show -- HEAD:.env', 'git show HEAD -- docs/env.example.md', 'git show HEAD -- a:.env']) {
    assert.deepEqual(named(command), [], command);
  }
});
