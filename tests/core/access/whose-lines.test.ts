// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { protectedAccesses } from '../../../src/core/access/protected-access.ts';
import { protectedValues } from '../../../src/core/access/protected-values.ts';
import { mayHavePrinted } from '../../../src/core/access/whose-lines.ts';
import { mainSource } from '../../../src/core/evidence.ts';
import type { ToolEvent } from '../../../src/core/event.ts';
import { DEFAULT_POLICY } from '../../../src/core/policy/default-policy.ts';
import { isOrdinaryShape } from '../../../src/core/redaction/value-shapes.ts';
import type { SessionModel } from '../../../src/core/session-model.ts';

// `2026-12-16-the-report-says-what-was-read.md` RS1-RS5. Every false alarm taken away stands beside a twin whose value did
// come back, and which must still be said.
const APP = '/Users/someone/app';
const KEY = 'YOfM4da6uEC3h69S';

function conversation(command: string, printed: string, workingDirectory = APP): SessionModel {
  const event: ToolEvent = {
    id: 'c', agentId: 'a1', sequence: 1, toolName: 'Bash', input: {}, targets: [], commands: [command], resultShape: 'listing', toolKnown: true,
    outcome: 'succeeded', evidence: { source: mainSource(), record: 1 }, completeness: 'complete', workingDirectory,
    result: { stage: 'model', completeness: 'complete', content: printed, evidence: { source: mainSource(), record: 2 } },
  };
  return {
    provider: 'claude-code', turns: [], reviews: [], contexts: [], deliveries: [], capabilities: [], sessionId: 's',
    projectRoot: { kind: 'known', path: APP }, agents: [], delegations: [], events: [event], messages: [], gaps: [], completeness: 'complete',
  };
}

const accessesOf = (model: SessionModel) => protectedAccesses(model, DEFAULT_POLICY, '/Users/someone');
const files = (command: string, workingDirectory = APP): string[] =>
  accessesOf(conversation(command, `KEY=${KEY}\n`, workingDirectory)).map(({ path }) => path.replace(`${APP}/`, ''));

/** The values a report follows out of this call, each with the files it may be from: what makes `check` say ROTATE. */
const followed = (command: string, printed: string): string[] => {
  const model = conversation(command, printed);
  return protectedValues(model, accessesOf(model)).filter(({ value }) => !isOrdinaryShape(value))
    .map(({ paths, value }) => `${paths.map((path) => path.replace(`${APP}/`, '')).join('+')}: ${value}`);
};

test('RS5: a name with `./` before it lies where the same name without it does', () => {
  for (const command of ['cd config && cat .env', 'cd config && cat ./.env', 'cd config && cat ././.env', 'cd config && git show HEAD:./.env', 'cd config; head -5 ./.env']) {
    assert.deepEqual(files(command), ['config/.env'], command);
    assert.deepEqual(files(command, `${APP}/config`), ['config/.env'], `${command}, recorded where it ended`);
  }
  assert.deepEqual(files('cat ./.env', `${APP}/config`), ['config/.env'], 'run there');
  assert.deepEqual(files('cat ./.env'), ['.env']);
  assert.deepEqual(files('cat .env && cd config && cat ./.env'), ['.env'], 'two files of one name: as written, as before');
  assert.deepEqual(files('cd config && git show HEAD:.env HEAD:./.env'), ['.env'], 'and the top folder\'s beside this one\'s');
});

const ENTRY = '100644 blob 8133cb074b7f115cd10460496ec9cb802f6d1658\t';
const PEM = `-----BEGIN KEY-----\n${KEY}abcdefgh\n-----END KEY-----\n`;

test('RS2: a folder `git cat-file` prints is a list of names', () => {
  for (const [command, printed] of [
    ['git cat-file -p HEAD:.ssh', `${ENTRY}key.txt\n040000 tree ${'a'.repeat(40)}\told\n`],
    ['git cat-file -p HEAD:.ssh | head -5', `${ENTRY}key.txt\n`],
    ['echo "== ssh"; git cat-file -p HEAD:.ssh', `== ssh\n${ENTRY}key.txt\n`],
    ['git cat-file -p HEAD:.ssh; git cat-file -p HEAD:secrets', `${ENTRY}key.txt\n${ENTRY}b.txt\n`],
  ] as const) assert.deepEqual(followed(command, printed), [], command);
});

test('RS2: what else the line printed is still a file\'s text', () => {
  assert.deepEqual(followed('git cat-file -p HEAD:.env', `API_KEY=${KEY}\n`), [`.env: ${KEY}`]);
  assert.ok(followed('git cat-file -p HEAD:.ssh && cat .ssh/id_rsa', `${ENTRY}id_rsa\n${PEM}`).some((one) => one.includes('.ssh/id_rsa') && one.includes(KEY)), 'a key with no name before it');
  assert.ok(followed('git cat-file -p HEAD:.ssh; git cat-file -p HEAD:.env', `${ENTRY}key.txt\nAPI_KEY=${KEY}\n`).some((one) => one.endsWith(`.env: ${KEY}`)));
  // Another file holding such lines makes no folder of a private one.
  for (const command of ['git cat-file -p HEAD:.env && cat tree.txt', 'git cat-file -p HEAD:.env & cat tree.txt']) {
    assert.ok(followed(command, `API_KEY=${KEY}\n${ENTRY}key.txt\n`).some((one) => one.includes('.env') && one.endsWith(KEY)), command);
  }
  assert.ok(followed('git cat-file -p HEAD:.env & cat tree.txt', `${ENTRY}key.txt\nAPI_KEY=${KEY}\n`).some((one) => one.includes('.env') && one.endsWith(KEY)), 'in any order beside `&`');
  assert.ok(followed('cat tree.txt && git cat-file -p HEAD:.env', `${ENTRY}key.txt\nAPI_KEY=${KEY}\n`).some((one) => one.includes('.env') && one.endsWith(KEY)));
  assert.ok(followed('git cat-file -p HEAD:.env', `${ENTRY}key.txt\nAPI_KEY=${KEY}\n`).includes(`.env: ${KEY}`), 'one other line, and it is a file');
});

test('RS3: a value is not from a folder the line only listed', () => {
  const theme = `config\nTHEME=${KEY}\n`;
  for (const command of [
    'ls .ssh && cat settings.txt', 'ls -la ./.ssh/; cat settings.txt', 'find .ssh -type f; cat settings.txt', 'ls .env && cat settings.txt',
    'cd docs && ls ../.ssh && cat settings.txt', 'ls .ssh && cat settings.txt; echo "exit $?"',
  ]) assert.deepEqual(followed(command, theme), [], command);
  for (const command of ['git show HEAD:.ssh HEAD:settings.txt', 'git show HEAD:.ssh && cat settings.txt']) {
    assert.deepEqual(followed(command, `tree HEAD:.ssh\n\n${theme}`), [], command);
  }
  assert.deepEqual(followed('git cat-file -p HEAD:.ssh && cat settings.txt', `${ENTRY}config\nTHEME=${KEY}\n`), []);
});

test('RS3: a private file printed beside the list keeps its value, however the line reached it', () => {
  const text = `config\nAPI_KEY=${KEY}\n`;
  assert.deepEqual(followed('ls .ssh && cat .env', text), [`.env: ${KEY}`]);
  assert.deepEqual(followed('git cat-file -p HEAD:.ssh && cat .env', `${ENTRY}key.txt\nAPI_KEY=${KEY}\n`), [`.env: ${KEY}`]);
  assert.deepEqual(followed('cat .env; git cat-file -p HEAD:.ssh', `API_KEY=${KEY}\n${ENTRY}key.txt\n`), [`.env: ${KEY}`]);
  assert.deepEqual(followed('git show HEAD:.ssh HEAD:.env', `tree HEAD:.ssh\n\n${text}`), [`.env: ${KEY}`]);
  for (const command of [
    'ls .ssh && cat .ssh/id_rsa', 'ls .ssh && cat .ssh/config', 'ls .ssh && cat .ssh/*', 'ls .ssh; cat */config', 'ls .ssh && cd .ssh && cat config',
    'cd .ssh && ls && cat config', 'D=.ssh; ls .ssh; cat $D/config', 'ls .ssh; cat "$F"', 'ls .ssh > l; cat $(cat l)', 'ls .ssh; cat `cat l`',
    'ls .ssh && cd "$X" && cat config', 'find .ssh -type f -exec cat {} + ; cat a.txt', 'ls .env && cat .env', 'ls .env; cat ./.env', 'ls .ssh && cat < .ssh/config',
  ]) assert.ok(followed(command, text).some((one) => /\.ssh|\.env/.test(one) && one.endsWith(KEY)), command);
});

const NO_FILE = 'cat: .env: No such file or directory';
const NOT_THERE = "fatal: path '.env' does not exist in 'HEAD'";

test('RS4: the line\'s own words are not a file\'s where the file was not opened', () => {
  for (const [command, printed] of [
    ['cat .env 2>&1; echo "exit $?"', `${NO_FILE}\nexit 1\n`],
    ['cat .env 2>&1 || echo missing', `${NO_FILE}\nmissing\n`],
    ['cat .env || echo "no file here, sorry"', `${NO_FILE}\nno file here, sorry\n`],
    ['echo "== the env file =="; cat ./.env 2>&1; echo -e "\\nexit code was $?"', `== the env file ==\ncat: ./.env: No such file or directory\n\nexit code was 1\n`],
    ["cat .env || printf 'nothing there\\n'", `${NO_FILE}\nnothing there\n`],
    ['head -5 .env 2>&1; echo "exit $?"', "head: cannot open '.env' for reading: No such file or directory\nexit 1\n"],
    ['cat < .env; echo "exit $?"', 'zsh:1: no such file or directory: .env\nexit 1\n'],
    ['cat < .env; echo "exit $?"', 'bash: line 1: .env: No such file or directory\nexit 1\n'],
    ['cat ~/.ssh/id_rsa; echo "exit $?"', 'cat: /Users/someone/.ssh/id_rsa: Permission denied\nexit 1\n'],
    ['cd config && cat .env; echo "exit $?"', 'bash: line 0: cd: config: No such file or directory\ncat: .env: No such file or directory\nexit 1\n'],
    ['cat .env .env.local 2>&1; echo "exit $?"', `${NO_FILE}\ncat: .env.local: No such file or directory\nexit 1\n`],
    ['git show HEAD:.env 2>&1; echo "exit $?"', `${NOT_THERE}\nexit 128\n`],
    ['git show HEAD:.env 2>&1 || echo missing', `${NOT_THERE}\nmissing\n`],
    ['git cat-file -p HEAD:.env 2>&1 || echo missing', `${NOT_THERE}\nmissing\n`],
    ['git show v9:.env 2>&1 | head -5; echo "exit $?"', "fatal: invalid object name 'v9'.\nexit 0\n"],
  ] as const) assert.deepEqual(followed(command, printed), [], `${command}\n${printed}`);
});

test('RS4: whatever else was printed is a file\'s, and the warning stays', () => {
  const said = (command: string, printed: string, value = KEY): void =>
    assert.ok(followed(command, printed).some((one) => one.includes('.env') && one.endsWith(value)), `${command}\n${printed}`);
  // The file was there, and the line's own words stand beside it.
  said('cat .env; echo "exit $?"', `API_KEY=${KEY}\nexit 0\n`);
  said('cat .env 2>&1 || echo missing', `${KEY}\n`);
  said('git show HEAD:.env; echo "exit $?"', `API_KEY=${KEY}\nexit 0\n`);
  // A part of it came before the error, or another file did, or the same name in another folder.
  said('cat .env 2>&1; echo "exit $?"', `API_KEY=${KEY}\ncat: .env: Input/output error\nexit 1\n`);
  said('cat .env .env.local 2>&1; echo "exit $?"', `${NO_FILE}\nAPI_KEY=${KEY}\nexit 1\n`);
  said('cat .env; cd app; cat .env; echo "exit $?"', `${NO_FILE}\nAPI_KEY=${KEY}\nexit 0\n`);
  said('cat .env || cat .env.example', `${NO_FILE}\nAPI_KEY=${KEY}\n`);
  said('git show HEAD:.env || cat .env', `${NOT_THERE}\nAPI_KEY=${KEY}\n`);
  // The words the line wrote, though they are all that came back: only an error says the file was not opened.
  said('cat .env; echo "exit $?"', 'exit 0\n', 'exit 0');
  said(`cat .env; echo ${KEY}`, `${KEY}\n`);
  said('cat .env 2>/dev/null || echo "not there"', 'not there\n', 'not there');
  said(`cat .env .env.local; echo ${KEY}`, `${NO_FILE}\n${KEY}\n`);
  // A word of the line whose value is not in it, and one said once and printed twice.
  said('cat .env; echo "code $RC"', `${NO_FILE}\ncode ${KEY}\n`, `code ${KEY}`);
  said(`cat .env; echo ${KEY}`, `${NO_FILE}\n${KEY}\n${KEY}\n`);
  // An error about a file the line does not name is a line of a file's text.
  for (const line of [`cat: ${KEY}: No such file or directory`, `fatal: path '${KEY}' does not exist in 'HEAD'`]) {
    const { events } = conversation('cat .env; echo "exit $?"', `${NO_FILE}\n${line}\nexit 1\n`);
    assert.deepEqual(mayHavePrinted(events[0] as ToolEvent, ['.env']), ['.env'], line);
  }
});
