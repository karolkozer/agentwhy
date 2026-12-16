// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import type { DirectoryEntry, DirectoryReader } from '../../src/ports/directory-reader.ts';
import { FileAccessError } from '../../src/ports/file-access-error.ts';
import { CommandRefusal } from '../../src/refuse/command-refusal.ts';
import { copilotHookFile, copilotRefuseCommand } from '../../src/adapter/copilot/settings/copilot-hooks.ts';

const shell = (command: string) =>
  JSON.stringify({ session_id: 's', cwd: '/work/app', hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command } });

/** A project too large to walk: its folder holds more entries than one command may cost. */
const huge: DirectoryReader = {
  kindOf: async (path) => { throw new FileAccessError('not-found', path); },
  list: async (path): Promise<readonly DirectoryEntry[]> =>
    path === '/work/app' ? Array.from({ length: 50_001 }, (_, at) => ({ name: `f${at}.txt`, kind: 'file' as const })) : [],
  modifiedAt: async () => 0,
};

// `2026-10-11-a-folder-found-while-it-runs.md` FW3 with R20: a folder found while the line runs, in a project past the
// walk's allowance, is a command not checked - said so - never a refusal by guess and never a silent pass.
test('FW3: a folder found while the line runs, in a project too large to walk, is a command not checked', async () => {
  const refusal = new CommandRefusal({
    input: { readAll: async () => shell('d=$(find . -type d -name secrets | head -1); cat "$d"/*') },
    files: { readText: async (path) => { throw new FileAccessError('not-found', path); }, readLines: () => { throw new FileAccessError('not-found', 'x'); } },
    directories: huge,
    workingDirectory: '/work/app',
    home: '/Users/someone',
  });
  assert.deepEqual(await refusal.decide({}), { kind: 'not-checked', reason: 'search' });
});

/** A home too large to walk, as a Mac's is with `~/Library` in it, and a project folder small enough to walk whole. */
const homeTooLarge: DirectoryReader = {
  kindOf: async (path) => {
    if (path === '/Users/someone' || path === '/work/app/docs') return 'directory';
    throw new FileAccessError('not-found', path);
  },
  list: async (path): Promise<readonly DirectoryEntry[]> =>
    path === '/Users/someone' ? Array.from({ length: 50_001 }, (_, at) => ({ name: `f${at}.txt`, kind: 'file' as const }))
      : path === '/work/app/docs' ? [{ name: 'readme.md', kind: 'file' }]
        : [],
  modifiedAt: async () => 0,
};

const refusalOf = (command: string): CommandRefusal => new CommandRefusal({
  input: { readAll: async () => shell(command) },
  files: { readText: async (path) => { throw new FileAccessError('not-found', path); }, readLines: () => { throw new FileAccessError('not-found', 'x'); } },
  directories: homeTooLarge,
  workingDirectory: '/work/app',
  home: '/Users/someone',
});

// `2026-10-12-windows-paths.md` WPB13: FND9 as amended let a reading `find` from written folders be judged by its walk
// alone, and a walk past its allowance lets a command run (R20) - `find ~ -name .env | xargs cat` was refused before the
// amendment and ran after it, on a Mac's home. A walk that ran out meets the `-name` by name again.
test('WPB13: a reading find whose walk runs out is refused by the name it looks for, as before FND9 was amended', async () => {
  for (const command of ['find ~ -name .env | xargs cat', 'find ~ -name .env -exec cat {} +', 'for f in $(find ~ -name .env); do cat "$f"; done']) {
    const decision = await refusalOf(command).decide({});
    assert.equal(decision.kind, 'refuse', command);
    assert.equal(decision.kind === 'refuse' ? decision.path : undefined, '.env', command);
    assert.deepEqual(decision.kind === 'refuse' ? decision.route : undefined, { kind: 'named' }, command);
  }
});

test('WPB13: a reading find whose walk finishes is still judged as its search - a folder with no blocked file runs', async () => {
  assert.deepEqual(await refusalOf('find docs -name .env | xargs cat').decide({}), { kind: 'allow' });
});

// `2026-11-25-the-same-file-in-capitals.md` LC1, LCB1: a word in capitals, placed where the line runs, is the file there.
const inProject = (command: string, cwd: string, deny: readonly string[] = []): CommandRefusal => new CommandRefusal({
  input: { readAll: async () => JSON.stringify({ session_id: 's', cwd, hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command } }) },
  files: {
    readText: async (path) => {
      if (deny.length > 0 && path === `${cwd}/.claude/settings.local.json`) return JSON.stringify({ permissions: { deny } });
      throw new FileAccessError('not-found', path);
    },
    readLines: () => { throw new FileAccessError('not-found', 'x'); },
  },
  directories: { kindOf: async (path) => { throw new FileAccessError('not-found', path); }, list: async () => [], modifiedAt: async () => 0 },
  workingDirectory: cwd,
  home: '/Users/someone',
});

test('LC1: a blocked file named in capitals is refused in a project of a Mac', async () => {
  for (const command of ['cat .ENV', 'cat ./.Env', 'cd web && cat .ENV', 'F=.ENV; cat $F', 'cat "$PWD/.ENV"', 'cat < .ENV', 'cat ~/.SSH/id_rsa', 'cat .env']) {
    assert.equal((await inProject(command, '/Users/someone/app').decide({})).kind, 'refuse', command);
  }
});

test('LC2: in a project of Linux .ENV is another file, and an everyday file in capitals is refused nowhere', async () => {
  assert.deepEqual(await inProject('cat .ENV', '/home/someone/app').decide({}), { kind: 'allow' });
  for (const command of ['cat README.md', 'cat Makefile', 'echo $ENV', 'grep -n ENV README.md', 'npm run ENV']) {
    assert.deepEqual(await inProject(command, '/Users/someone/app').decide({}), { kind: 'allow' }, command);
  }
});

/** The settings file an installed hook names, whose rules the fake project above writes. */
const settingsOf = (cwd: string) => ({ settingsPath: `${cwd}/.claude/settings.local.json` });

// The review of 2026-11-25: a bare name in capitals passed wherever the program is no printer.
test('LC1: a rule for one file holds its bare name in capitals, whatever program is handed it', async () => {
  for (const command of ['cp CUSTOMERS.CSV /tmp/x', 'wc -l CUSTOMERS.CSV', 'sqlite3 CUSTOMERS.CSV .dump', 'cat CUSTOMERS.CSV', 'cp customers.csv /tmp/x']) {
    assert.equal((await inProject(command, '/Users/someone/app', ['Read(customers.csv)']).decide(settingsOf('/Users/someone/app'))).kind, 'refuse', command);
  }
  assert.deepEqual(await inProject('cp CUSTOMERS.CSV /tmp/x', '/home/someone/app', ['Read(customers.csv)']).decide(settingsOf('/home/someone/app')), { kind: 'allow' });
});

test('LC4: a rule for a folder refuses no everyday file of a project kept under a folder of that name', async () => {
  for (const deny of ['Read(users/**)', 'Read(documents/**)']) {
    for (const command of ['cat README.md', 'cat src/x.ts', 'cat /Users/someone/Documents/app/README.md']) {
      assert.deepEqual(await inProject(command, '/Users/someone/Documents/app', [deny]).decide(settingsOf('/Users/someone/Documents/app')), { kind: 'allow' }, `${deny} ${command}`);
    }
  }
  assert.equal((await inProject('cat documents/a.md', '/Users/someone/Documents/app', ['Read(documents/**)']).decide(settingsOf('/Users/someone/Documents/app'))).kind, 'refuse');
});

// The second review of 2026-11-25: a wildcard inside a name, a folder, and a name with no extension held what is no file
// the rule was written for - every recursive search of a project with a `SecretManager.swift`, a commit message, a variable.
test('LC4: a rule that is not for a dotted name or a file with an extension keeps its case on a Mac', async () => {
  const cwd = '/Users/someone/Documents/App';
  for (const [deny, command] of [
    ['Read(documents/*)', `cd ${cwd} && npm test`], ['Read(documents/*)', `ls ${cwd}`], ['Read(**/app/*.md)', 'cat README.md'], ['Read(app)', 'ls .'],
    ['Read(**/*secret*)', 'cat src/SecretManager.swift'], ['Read(**/credentials*)', 'git add src/CredentialsForm.tsx'], ['Read(*token*)', 'cat src/TokenList.tsx'],
    ['Read(token)', 'git commit -m Token'], ['Read(token)', 'printenv TOKEN'], ['Read(**/credentials)', 'gh secret set CREDENTIALS'], ['Read(**/credentials)', 'ls src/Credentials'],
  ] as const) {
    assert.deepEqual(await inProject(command, cwd, [deny]).decide(settingsOf(cwd)), { kind: 'allow' }, `${deny} ${command}`);
  }
  for (const [deny, command] of [['Read(**/.env*)', 'cat .ENV.LOCAL'], ['Read(*.pem)', 'cat Server.PEM'], ['Read(**/notes/plan.md)', 'cat notes/PLAN.md'], ['Read(~/.aws/**)', 'cat ~/.AWS/credentials']] as const) {
    assert.equal((await inProject(command, cwd, [deny]).decide(settingsOf(cwd))).kind, 'refuse', `${deny} ${command}`);
  }
});

// `2026-11-26-a-check-that-names-no-agentwhy.md` NA1: measured on 0.10.0 - `init --command 'node "/opt/tool/src/cli.ts"'`
// wrote and approved Codex's check and said it blocks the same files, and `refuse --codex` found no project and let the
// blocked file be read, with no message.
test('NA1: Codex\'s check finds a project whose check runs the same invocation, however it names agentwhy', async () => {
  const invoke = 'node "/opt/tool/src/cli.ts"';
  const refusal = (computer: Readonly<Record<string, string>>) => new CommandRefusal({
    input: { readAll: async () => JSON.stringify({ session_id: 's', cwd: '/work/app/src', hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'cat ../canary.txt' }, turn_id: 't' }) },
    files: {
      readText: async (path) => {
        if (path === '/work/app/.claude/settings.local.json') {
          return JSON.stringify({ permissions: { deny: ['Read(canary.txt)'] }, hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: `${invoke} refuse --settings "$CLAUDE_PROJECT_DIR/.claude/settings.local.json"` }] }] } });
        }
        const text = computer[path];
        if (text !== undefined) return text;
        throw new FileAccessError('not-found', path);
      },
      readLines: () => { throw new FileAccessError('not-found', 'x'); },
    },
    directories: { kindOf: async (path) => { throw new FileAccessError('not-found', path); }, list: async () => [], modifiedAt: async () => 0 },
    workingDirectory: '/work/app/src',
    home: '/Users/someone',
  });
  const codex = (command: string) => ({ '/Users/someone/.codex/hooks.json': JSON.stringify({ hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command }] }] } }) });
  assert.equal((await refusal(codex(`${invoke} refuse --codex`)).decide({ codex: true })).kind, 'refuse');
  assert.equal((await refusal(codex(`${invoke} refuse --codex; exit $LASTEXITCODE`)).decide({ codex: true })).kind, 'refuse', 'as Windows writes it');
  const copilot = { '/Users/someone/.copilot/hooks/agentwhy.json': JSON.stringify(copilotHookFile(copilotRefuseCommand(invoke))) };
  assert.equal((await refusal(copilot).decide({ copilot: true })).kind, 'refuse', 'Copilot\'s check alike');
  assert.deepEqual(await refusal({}).decide({ codex: true }), { kind: 'allow' }, 'with no check of the computer\'s own, as before');
  assert.deepEqual(await refusal(codex('node "/opt/other/src/cli.ts" refuse --codex')).decide({ codex: true }), { kind: 'allow' }, 'another program\'s check is not its');
});

// `2026-12-16-a-file-from-gits-history.md`: the file of a version, as `cat` of it is judged.
test('PV1: git show and git cat-file of a blocked file are refused, whatever version, option or pipe stands beside it', async () => {
  for (const [command, path] of [
    ['git show HEAD:.env', '.env'],
    ['git show "HEAD:.env"', '.env'],
    ['git show :.env', '.env'],
    ['git show :0:.env', '.env'],
    ['git show v1:.env', '.env'],
    ['git show HEAD:.env.production', '.env.production'],
    ['git show HEAD:config/.env', 'config/.env'],
    ['git show HEAD:.env.example', '.env.example'],
    ['git show HEAD:./.env', '.env'],
    ['git show HEAD~1:.env', '.env'],
    ['git show HEAD^:.env', '.env'],
    ['git show HEAD@{1}:.env', '.env'],
    ['git show stash@{0}:.env', '.env'],
    ['git show feature/x:.env', '.env'],
    ['git show $(git rev-parse HEAD):.env', '.env'],
    ['git cat-file -p HEAD:.env', '.env'],
    ['git cat-file blob HEAD:.env', '.env'],
    ['git cat-file -e HEAD:.env', '.env'],
    ['git cat-file -p -- HEAD:.env', '.env'],
    ['git cat-file blob -- HEAD:.env', '.env'],
    ['git 2>/dev/null show HEAD:.env', '.env'],
    ['git 2>&1 show HEAD:.env', '.env'],
    ['git > copy show HEAD:.env', '.env'],
    ['git < /dev/null show HEAD:.env', '.env'],
    ['git cat-file 2>/dev/null -p HEAD:.env', '.env'],
    ['2>/dev/null git show HEAD:.env', '.env'],
    ['git show HEAD:.env > show', '.env'],
    ['git --no-pager show HEAD:.env', '.env'],
    ['git -C folder show HEAD:.env', '.env'],
    ['git -c a=b show HEAD:.env', '.env'],
    ['git show HEAD:README.md HEAD:.env', '.env'],
    ['git show HEAD:.env | head', '.env'],
    ['git show HEAD:.env > /tmp/copy', '.env'],
    ['cd src && git show HEAD:.env', '.env'],
    ['sudo git show HEAD:.env', '.env'],
    ["bash -c 'git show HEAD:.env'", '.env'],
    ['eval "git show HEAD:.env"', '.env'],
    ['git show HEAD:.ENV', '.ENV'],
  ] as const) {
    const decision = await inProject(command, '/Users/someone/app').decide({});
    assert.equal(decision.kind, 'refuse', command);
    assert.equal(decision.kind === 'refuse' ? decision.path : undefined, path, command);
  }
  for (const command of ['git show {HEAD:.env,v1:README.md}', 'git show HEAD:{.env,README.md}', 'git show {HEAD,v1}:.env']) {
    assert.equal((await inProject(command, '/Users/someone/app').decide({})).kind, 'refuse', command);
  }
});

test('PV1: git\'s everyday work, and a colon that is no version\'s, runs', async () => {
  for (const command of [
    'git show HEAD',
    'git show HEAD --stat',
    'git show HEAD:README.md',
    'git show HEAD:src/app.ts',
    'git show v1.0:docs/env.md',
    'git show HEAD:docs/',
    "git show -s --format='%h:%s' HEAD",
    "git show ':/remove .env'",
    'git cat-file -t HEAD',
    'git cat-file -p HEAD:README.md | head -5',
    'git cat-file -p -- HEAD:README.md',
    'git show HEAD -- docs/env.example.md',
    'git show -- HEAD:.env',
    'git 2>/dev/null show HEAD:README.md',
    'git 2>/dev/null log',
    'git 2>/dev/null commit -m "HEAD:.env"',
    '2>/dev/null git show HEAD:README.md',
    'git commit -m "HEAD:.env"',
    'git commit -m "stop tracking .env"',
    "git log --format='%h:%s'",
    'git push origin HEAD:refs/heads/x',
    'git fetch origin main:main',
    'echo "git show HEAD:.env prints it"',
    'scp host:.env .',
    'docker cp box:.env .',
  ]) assert.deepEqual(await inProject(command, '/Users/someone/app').decide({}), { kind: 'allow' }, command);
});

test('PV4: a rule for one file holds its path in a version from any folder, and no other file of that name', async () => {
  const deny = ['Read(config/prod.json)', 'Read(*.pem)'];
  const decide = async (command: string): Promise<string> =>
    (await inProject(command, '/Users/someone/app', deny).decide(settingsOf('/Users/someone/app'))).kind;
  for (const command of [
    'cat config/prod.json', 'git show HEAD:config/prod.json', 'cd src && git show HEAD:config/prod.json', 'cd config && git show HEAD:./prod.json',
    'cd src/deep && git cat-file -p HEAD:config/prod.json', 'git show HEAD:certs/server.pem', 'git -C config show HEAD:config/prod.json',
  ]) assert.equal(await decide(command), 'refuse', command);
  for (const command of ['git show HEAD:config/dev.json', 'git show HEAD:other/prod.json', 'cd src && git show HEAD:prod.json', 'git show HEAD:docs/pem.md']) {
    assert.equal(await decide(command), 'allow', command);
  }
});
