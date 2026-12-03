// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { npmInstallScripts } from '../../../src/core/access/install-script-words.ts';
import { NPM_OUTPUT, SCRIPT_A, SCRIPT_DEP } from '../../helpers/npm-output.ts';


test('IA5 (a): one package, its script named and ran', () => {
  assert.deepEqual(npmInstallScripts(NPM_OUTPUT.one), {
    kind: 'ran', scripts: [{ package: 'fictional-setup-helper', event: 'postinstall', command: SCRIPT_A }],
  });
});

test('IA5 (b), plan B4: npm names the dependency whose script ran, not the package installed', () => {
  assert.deepEqual(npmInstallScripts(NPM_OUTPUT.dependency), {
    kind: 'ran', scripts: [{ package: 'fictional-dep-helper', event: 'preinstall', command: SCRIPT_DEP }],
  });
});

test('IA5 (c): two packages, each named once, in npm\'s order', () => {
  assert.deepEqual(npmInstallScripts(NPM_OUTPUT.two)?.scripts.map((one) => [one.package, one.event]), [
    ['fictional-lint-helper', 'install'], ['fictional-setup-helper', 'postinstall'],
  ]);
});

test('IA5 (d): under strict-allow-scripts npm stopped the script, and names it', () => {
  assert.deepEqual(npmInstallScripts(NPM_OUTPUT.strict), {
    kind: 'stopped', scripts: [{ package: 'fictional-setup-helper', event: 'postinstall', command: SCRIPT_A }],
  });
});

test('IA5 (e): cut by tail, what is left is read - the package line - and nothing is made up for the count cut away', () => {
  assert.deepEqual(npmInstallScripts(NPM_OUTPUT.cut), {
    kind: 'ran', scripts: [{ package: 'fictional-setup-helper', event: 'postinstall', command: SCRIPT_A }],
  });
  assert.deepEqual(npmInstallScripts('npm warn install-scripts 1 package has install scripts not yet covered by allowScripts:'), { kind: 'ran', scripts: [] });
});

test('IA5, TK2: where neither word is in the text nothing is said - never that no script ran', () => {
  assert.equal(npmInstallScripts('\nadded 1 package in 143ms'), undefined);
  assert.equal(npmInstallScripts("Running setup.py install for fictional-setup-helper: started\n  Running setup.py install for fictional-setup-helper: finished with status 'done'"), undefined);
  assert.equal(npmInstallScripts('Exit code 1\nnpm error code E404\nnpm error 404 Not Found - GET http://127.0.0.1:9/fictional-setup-helper-1.0.0.tgz'), undefined);
});

test('IA5: npm\'s words quoted inside a grep result of a document are no words of npm - the line shape decides', () => {
  assert.equal(npmInstallScripts(`docs/notes.md:npm warn install-scripts   fictional-setup-helper@1.0.0 (postinstall: ${SCRIPT_A})`), undefined);
});

test('IA5: a warning followed by an error is an install that ended in an error, never one whose script ran', () => {
  assert.equal(npmInstallScripts(`${NPM_OUTPUT.one}\nnpm error code ENOSPC`), undefined);
});

test('IA5: a scoped package keeps its scope', () => {
  assert.equal(npmInstallScripts('npm warn install-scripts   @fictional/setup@2.0.0 (postinstall: node x.js)')?.scripts[0]?.package, '@fictional/setup');
});
