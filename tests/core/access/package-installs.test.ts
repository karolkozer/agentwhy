// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { installsIn, wordText, type PackageInstall } from '../../../src/core/access/package-installs.ts';
import { linesReadFor } from '../../../src/core/access/lines-it-runs.ts';
import { INSTALL_LINES } from '../../helpers/install-lines.ts';

const said = (install: PackageInstall): string =>
  `${install.manager} ${install.word.kind} ${wordText(install.word)} ${install.keeps ? 'keep' : 'once'}`;

// IA1, TK1: one table of the kind - every line read as `correlate` hands it, through `linesReadFor`.
test('IA1: each line of the table installs what the table says, read as a report reads a line', () => {
  for (const { line, installs } of INSTALL_LINES) {
    assert.deepEqual(installsIn(linesReadFor(line)).map(said), installs, line);
  }
});

// Review focus 7: `sh -c 'npm i x'` beside other words is the line and its code; the install is one.
test('IA1: the same install read in a line and in the code it hands a shell is one install', () => {
  const lines = linesReadFor("cd app && sh -c 'npm i fictional-setup-helper'");
  assert.ok(lines.length > 1);
  assert.deepEqual(installsIn(lines).map(said), ['npm name fictional-setup-helper keep']);
});

test('IA1: an install ends its line only where the line\'s exit status is its own', () => {
  const ends = (line: string): boolean | undefined => installsIn([line])[0]?.endsLine;
  assert.equal(ends('npm install fictional-setup-helper'), true);
  assert.equal(ends('cd app && npm install fictional-setup-helper'), true);
  assert.equal(ends('npm install fictional-setup-helper 2>&1'), true);
  assert.equal(ends('npm install fictional-setup-helper 2>&1 | tail -3'), false);
  assert.equal(ends('npm install fictional-setup-helper; echo done'), false);
  assert.equal(ends('npm install fictional-setup-helper || true'), false);
  assert.equal(ends('echo $(npm install fictional-setup-helper)'), false);
});

test('IA1: which line named an install is kept, the first where two do', () => {
  const found = installsIn(['ls', 'npm i fictional-lib', 'npm i fictional-lib']);
  assert.equal(found.length, 1);
  assert.equal(found[0]?.line, 1);
});
