// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { ReportPageRenderer } from '../../src/report/render/report-page/report-page-renderer.ts';
import { TextReportRenderer } from '../../src/report/render/text-report-renderer.ts';
import { asksSummary } from '../../src/report/installs.ts';
import { Calls, PAGE_TEXT, reportOf, sessionOf } from '../helpers/install-session.ts';
import { NPM_OUTPUT } from '../helpers/npm-output.ts';

// `2026-11-28-an-install-after-a-page.md` IA4-IA7 in the model.

test('IA4: an install a curl of a page named is in the model, its step and the web step marked, and npm\'s word read', () => {
  const calls = new Calls();
  const report = reportOf(sessionOf([calls.curl(), calls.bash('npm install fictional-setup-helper', NPM_OUTPUT.one)]));
  assert.equal(report.installs?.length, 1);
  const install = report.installs?.[0];
  assert.equal(install?.package, 'fictional-setup-helper');
  assert.equal(install?.outcome, 'installed');
  assert.deepEqual(install?.page, { agentIndex: 0, step: 1, kind: 'page', address: 'docs.example.com/setup-guide' });
  assert.equal(install?.scripts?.kind, 'ran');
  assert.equal(install?.notKnown, true);
  assert.ok(install !== undefined && asksSummary(install));
  const steps = report.runs?.[0]?.runs.flatMap((run) => run.steps) ?? [];
  assert.deepEqual(steps.map((step) => [step.sequence, step.named, step.installs]), [[1, [0], undefined], [2, undefined, [0]]]);
});

test('B3, B10: how an install ended - only a line whose status is its own and no error mark says installed', () => {
  const outcome = (line: string, extra: Parameters<Calls['bash']>[2] = {}, content = 'added 1 package'): string | undefined => {
    const calls = new Calls();
    return reportOf(sessionOf([calls.curl(), calls.bash(line, content, extra)])).installs?.[0]?.outcome;
  };
  assert.equal(outcome('npm install fictional-setup-helper'), 'installed');
  assert.equal(outcome('npm install fictional-setup-helper 2>&1 | tail -3'), 'ran');
  assert.equal(outcome('npm install fictional-setup-helper', { failed: 'exited' }, 'Exit code 1\nnpm error code E404'), 'failed');
  assert.equal(outcome('npm install fictional-setup-helper', { failed: 'unsaid' }, 'This command requires approval'), 'unknown');
  assert.equal(outcome('npm install fictional-setup-helper', { outcome: 'blocked' }), 'stopped');
  assert.equal(outcome('npm install fictional-setup-helper', { outcome: 'unknown' }), 'unknown');
});

// The review of 2026-11-29: an exit code is the install's only where the line's status is its own; a background call's result
// says only that it started; npm's warning, printed after the install was done, says it was installed.
test('B3, B17: a later command\'s failure is not the install\'s, a background install is not known, npm\'s warning says installed', () => {
  const outcome = (line: string, extra: Parameters<Calls['bash']>[2] = {}, content = 'added 1 package'): string | undefined => {
    const calls = new Calls();
    return reportOf(sessionOf([calls.curl(), calls.bash(line, content, extra)])).installs?.[0]?.outcome;
  };
  assert.equal(outcome('npm install fictional-setup-helper && tsc', { failed: 'exited' }, 'Exit code 2\nadded 1 package\nsrc/a.ts: error'), 'ran');
  assert.equal(outcome('npm install fictional-setup-helper && tsc', { failed: 'exited' }, `Exit code 2\n${NPM_OUTPUT.one}`), 'installed');
  assert.equal(outcome('npm install fictional-setup-helper 2>&1 | tail -3', {}, NPM_OUTPUT.cut), 'installed');
  assert.equal(outcome('npm install fictional-setup-helper', { background: true }, 'Command running in background with ID: b1'), 'unknown');
});

test('IAD2 b, TK4: the summary is asked only where the step says Installed - never over a step that says otherwise', () => {
  const asked = (extra: Parameters<Calls['bash']>[2], content: string = NPM_OUTPUT.one): boolean | undefined => {
    const calls = new Calls();
    const install = reportOf(sessionOf([calls.curl(), calls.bash('npm install fictional-setup-helper', content, extra)])).installs?.[0];
    return install === undefined ? undefined : asksSummary(install);
  };
  assert.equal(asked({}), true);
  assert.equal(asked({ outcome: 'unknown' }), false);
  assert.equal(asked({ background: true }), false);
});

test('IA6: an install stopped before it ran says nothing of a script', () => {
  const calls = new Calls();
  const install = reportOf(sessionOf([calls.curl(), calls.bash('npm install fictional-setup-helper', 'Permission denied', { outcome: 'blocked' })])).installs?.[0];
  assert.equal(install?.outcome, 'stopped');
  assert.equal(install?.notKnown, false);
});

test('IA5: npm\'s words are an install\'s only where its call ran no other npm install', () => {
  const calls = new Calls();
  const line = 'npm i fictional-setup-helper; npm i fictional-other-tool';
  const install = reportOf(sessionOf([calls.curl(), calls.bash(line, NPM_OUTPUT.one)])).installs?.[0];
  assert.equal(install?.package, 'fictional-setup-helper');
  assert.equal(install?.scripts, undefined);
  assert.equal(install?.notKnown, true);
});

test('B6: what an install script did is said as not known on every install but one npm stopped the script of', () => {
  const notKnown = (content: string): boolean | undefined => {
    const calls = new Calls();
    return reportOf(sessionOf([calls.curl(), calls.bash('npm install fictional-setup-helper', content)])).installs?.[0]?.notKnown;
  };
  assert.equal(notKnown('added 1 package'), true);
  assert.equal(notKnown(NPM_OUTPUT.one), true);
  assert.equal(notKnown(NPM_OUTPUT.strict), false);
});

test('IA5, IAD4: pip prints no script words that are read - no scripts field, and the not-known sentence stands', () => {
  const calls = new Calls();
  const page = calls.curl('https://docs.example.com/setup-guide', '<pre>pip install fictional-setup-helper</pre>');
  const install = reportOf(sessionOf([page, calls.bash('pip install fictional-setup-helper', NPM_OUTPUT.one)])).installs?.[0];
  assert.equal(install?.manager, 'pip');
  assert.equal(install?.scripts, undefined);
  assert.equal(install?.notKnown, true);
});

// IA7, TK2: asserted from the output's side - the JSON, the page and the text report.
const KEY = ['ghp', 'Q7mZp2Lx9TaV4cBn8RwE3yKu1SdF6gHj0PoI'].join('_');
const SECRETS = ['fictional-user', 'fictional-pass', 'token=', 'frag-part', KEY] as const;

test('IA7: a URL\'s user, password, query, fragment and a key in its query are in no field, page or text report', () => {
  const url = `https://fictional-user:fictional-pass@docs.example.com/fictional-setup-helper-1.0.0.tgz?token=${KEY}#frag-part`;
  const pageUrl = `https://fictional-user:fictional-pass@docs.example.com/setup-guide?token=${KEY}#frag-part`;
  for (const share of [false, true]) {
    const calls = new Calls();
    const report = reportOf(sessionOf([calls.curl(pageUrl, `<pre>npm install ${url}</pre>`), calls.bash(`npm install ${url}`, NPM_OUTPUT.one)]), share);
    assert.equal(report.installs?.length, 1, 'the link is made');
    const outputs = [
      JSON.stringify(report.installs),
      new ReportPageRenderer().render({ report, withIndexLink: false }),
      new TextReportRenderer(120, { full: true }).render(report),
      new TextReportRenderer(120).render(report),
    ];
    outputs.forEach((output, at) => {
      for (const secret of SECRETS) assert.ok(!output.includes(secret), `${secret} in output ${at} (share: ${share})`);
    });
  }
});

test('IA7, B5: under --share no address and no script command is in the model', () => {
  const calls = new Calls();
  const report = reportOf(sessionOf([calls.curl(), calls.bash('npm install fictional-setup-helper', NPM_OUTPUT.one)]), true);
  const install = report.installs?.[0];
  assert.equal(install?.page.address, undefined);
  assert.ok(install?.scripts?.named.every((one) => one.command === undefined));
});

test('B5: a script\'s command is cut at 160 characters', () => {
  const long = `npm warn install-scripts 1 package has install scripts not yet covered by allowScripts:\nnpm warn install-scripts   fictional-setup-helper@1.0.0 (postinstall: node -e "${'x'.repeat(400)}")`;
  const calls = new Calls();
  const command = reportOf(sessionOf([calls.curl(), calls.bash('npm install fictional-setup-helper', long)])).installs?.[0]?.scripts?.named[0]?.command;
  assert.equal(command?.length, 160);
  assert.ok(command?.endsWith('…'));
});

test('a session with no install after a page builds the model it did before: no installs, no step marked', () => {
  const calls = new Calls();
  const report = reportOf(sessionOf([calls.curl(), calls.bash('npm run build', 'ok'), calls.bash('npm install fictional-lint-helper', 'added 1 package')]));
  assert.equal(report.installs, undefined);
  assert.ok(!('installs' in report));
  const steps = report.runs?.flatMap((agent) => agent.runs.flatMap((run) => run.steps)) ?? [];
  assert.ok(steps.every((step) => !('installs' in step) && !('named' in step)));
  assert.equal(PAGE_TEXT.includes('fictional-lint-helper'), false, 'the page names another package');
});
