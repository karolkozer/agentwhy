// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { linesReadFor } from '../../src/core/access/lines-it-runs.ts';
import { installsIn, wordText } from '../../src/core/access/package-installs.ts';
import { ReportPageRenderer } from '../../src/report/render/report-page/report-page-renderer.ts';
import { foldKey } from '../../src/report/render/report-page/step-looks.ts';
import { summaryLine } from '../../src/report/render/report-page/install-lines.ts';
import { TextReportRenderer } from '../../src/report/render/text-report-renderer.ts';
import { INSTALL_WORDS } from '../../src/report/render/ui/words/install-words.ts';
import type { ReportModel } from '../../src/report/report-model.ts';
import { INSTALL_LINES } from '../helpers/install-lines.ts';
import { Calls, reportOf, sessionOf } from '../helpers/install-session.ts';
import { NPM_OUTPUT } from '../helpers/npm-output.ts';

// `2026-11-28-an-install-after-a-page.md` IA4-IA6, IAD2 on the page and in the text report, drawn from one model.
const english = (html: string): string => plain(html)
  .replace(/<span class="i18n" lang="(pl|de)">[\s\S]*?<\/span>(?=<span class="i18n"|[^<]*<)/g, '')
  .replace(/<span class="i18n" lang="en">([\s\S]*?)<\/span>/g, '$1');
const page = (report: ReportModel): string => new ReportPageRenderer().render({ report, withIndexLink: false });
/** A name's code span (`nameCode`), read as plain `<code>` so the sentences below stay readable. */
const plain = (html: string): string => html.replace(/<code class="ins-name" title="[^"]*">/g, '<code>');
const installLines = (html: string): number => (html.match(/data-install="1"/g) ?? []).length;

function linked(line: string, content = 'added 1 package', extra: Parameters<Calls['bash']>[2] = {}): ReportModel {
  const calls = new Calls();
  const names = installsIn(linesReadFor(line)).map((install) => wordText(install.word)).join(' ');
  return reportOf(sessionOf([calls.curl('https://docs.example.com/setup-guide', `<pre>npm install ${names}</pre>`), calls.bash(line, content, extra)]));
}

test('IA4, B2: the installing step says it installed the package after reading the page - never right after - linked to the web step', () => {
  const html = english(page(linked('npm install fictional-setup-helper')));
  assert.match(html, /Installed <code>fictional-setup-helper<\/code> <a class="stp-install-link" href="#stp-0-0">after reading <code>docs\.example\.com\/setup-guide<\/code><\/a>\./);
  assert.match(html, /An install after this step named in it: <code>fictional-setup-helper<\/code>\./);
  assert.match(html, /What an install script does is in no record agentwhy reads\./);
  assert.doesNotMatch(html, /right after/i);
  // Both steps keep their rows and their anchors (B9).
  assert.match(html, /id="stp-0-0"/);
  assert.match(html, /id="stp-0-1"/);
});

// TK4: the reader's table through the page - a line with a keeping install draws exactly its lines; any other draws none.
test('IA1, TK4: every line of the reader\'s table draws as many install lines as it keeps installs, after a page naming them', () => {
  for (const { line, installs } of INSTALL_LINES) {
    // A kept install a page can name: a name of four characters or more, a URL, an archive's path (IA3).
    const kept = installs.filter((one) => {
      const [, kind, text = '', keeps] = one.split(' ');
      return keeps === 'keep' && (kind === 'url' || (kind === 'name' && text.length >= 4) || (kind === 'path' && /\.(?:tgz|tar\.gz|whl|zip)$/.test(text)));
    }).length;
    assert.equal(installLines(page(linked(line))), kept, line);
  }
});

test('Review focus 4: a stopped, an unknown and a failed install never say Installed', () => {
  const cases = [
    [linked('npm install fictional-setup-helper', 'Permission denied', { outcome: 'blocked' }), /Was stopped from installing <code>fictional-setup-helper<\/code>/],
    [linked('npm install fictional-setup-helper', '', { outcome: 'unknown' }), /Tried to install <code>fictional-setup-helper<\/code> .* - the record doesn’t say how it ended\./],
    [linked('npm install fictional-setup-helper', 'Exit code 1\nnpm error code E404', { failed: 'exited' }), /Tried to install <code>fictional-setup-helper<\/code> .* - it ended in an error\./],
    [linked('npm install fictional-setup-helper', 'This command requires approval', { failed: 'unsaid' }), /the record doesn’t say how it ended/],
    [linked('npm install fictional-setup-helper 2>&1 | tail -3'), /Ran an install of <code>fictional-setup-helper<\/code>/],
  ] as const;
  for (const [report, words] of cases) {
    const html = english(page(report));
    assert.match(html, words);
    assert.doesNotMatch(html, /Installed <code>fictional-setup-helper/);
  }
});

test('Review focus 5: an install with no npm word on scripts says no script sentence, in any language - nor that none ran', () => {
  const html = page(linked('npm install fictional-setup-helper', 'added 1 package'));
  for (const lang of ['en', 'pl', 'de'] as const) {
    for (const key of ['ins.script.ran', 'ins.script.ranNone', 'ins.script.stopped', 'ins.script.stoppedNone']) {
      const opening = (INSTALL_WORDS[lang][key] ?? '').split('{')[0]?.trim() ?? '';
      assert.ok(!html.includes(opening), `${lang} ${key}`);
    }
  }
  assert.doesNotMatch(english(html), /no (install )?script ran/i);
});

test('IAD2 b, B4, B5: where npm said a script ran, the step names what npm named, its command behind More, and the summary says it', () => {
  const report = linked('npm install fictional-wrapper', NPM_OUTPUT.dependency);
  const html = english(page(report));
  assert.match(html, /An install script ran\. npm named: <code>fictional-dep-helper<\/code>\./);
  assert.match(html, /<details class="co-more">[\s\S]*The script, as npm showed it[\s\S]*<pre class="stp-install-cmd">node -e/);
  assert.match(html, /class="rp-did rp-installs"/);
  assert.match(html, /Packages your AI installed/);
  assert.match(html, /Installed a package a page named/);
  assert.match(html, /<code>fictional-wrapper<\/code>, after reading <code>docs\.example\.com\/setup-guide<\/code>\. An install script ran; what it did is in no record agentwhy reads\. Your AI, step 2\./);
  const text = new TextReportRenderer(400, { full: true }).render(report);
  assert.match(text, /Packages installed after a page/);
  assert.match(text, /fictional-wrapper — after reading docs\.example\.com\/setup-guide · an install script ran \(npm named fictional-dep-helper\); what it did is in no record agentwhy reads/);
});

test('IAD2: the summary section is absent where no install asks it, and the to-do list and tally stay as they were', () => {
  const quiet = linked('npm install fictional-setup-helper', 'added 1 package');
  const html = page(quiet);
  assert.doesNotMatch(html, /class="rp-did rp-installs"/);
  assert.doesNotMatch(new TextReportRenderer(160, { full: true }).render(quiet), /Packages installed after a page/);
  const loud = linked('npm install fictional-setup-helper', NPM_OUTPUT.one);
  assert.deepEqual(loud.tally, quiet.tally);
  assert.deepEqual(loud.headline, quiet.headline);
});

test('IAD2: npm stopping the script makes no summary line, and its step says npm stopped it, with no not-known sentence', () => {
  const report = linked('npm install fictional-setup-helper', NPM_OUTPUT.strict, { failed: 'exited' });
  const html = english(page(report));
  assert.match(html, /npm stopped its install script: <code>fictional-setup-helper<\/code>\./);
  assert.doesNotMatch(html, /What an install script does is in no record agentwhy reads\./);
  assert.doesNotMatch(html, /class="rp-did rp-installs"/);
});

test('B9: a linked step and its web step never fold, though both did nothing private', () => {
  const steps = linked('npm install fictional-setup-helper').runs?.[0]?.runs.flatMap((run) => run.steps) ?? [];
  assert.equal(steps.length, 2);
  for (const step of steps) assert.equal(foldKey(step), undefined);
});

test('B9: a helper\'s install names the web step by its number, with no link a helper\'s row could not hold', () => {
  const main = new Calls('main');
  const helper = new Calls('helper');
  const task = main.call('Agent', { input: { prompt: 'Fix the build.' }, resultShape: 'none', content: 'Done.' });
  const session = sessionOf([task, helper.curl(), helper.bash('npm install fictional-setup-helper', 'added 1 package')], {
    agents: [{ id: 'main', type: 'main', depth: 0 }, { id: 'helper', depth: 1 }],
    delegations: [{ id: task.id, parentAgentId: 'main', childAgentId: 'helper', reports: [], followUps: [], prompt: 'Fix the build.', evidence: task.evidence, completeness: 'complete' }],
  });
  const html = english(page(reportOf(session)));
  assert.match(html, /Installed <code>fictional-setup-helper<\/code> after reading <code>docs\.example\.com\/setup-guide<\/code> \(step 1\)\./);
  assert.doesNotMatch(html, /class="stp-install-link"/);
});

test('IA4, glossary: no word in any language says a package is good or bad, and no AI product is named', () => {
  const forbidden = /malicious|safe|dangerous|suspicious|złośliw|bezpieczn|niebezpieczn|podejrzan|bösartig|sicher|gefährlich|verdächtig|Claude|Codex|Copilot/i;
  for (const lang of ['en', 'pl', 'de'] as const) {
    for (const [key, words] of Object.entries(INSTALL_WORDS[lang])) assert.doesNotMatch(words, forbidden, `${lang} ${key}`);
    assert.deepEqual(Object.keys(INSTALL_WORDS[lang]).sort(), Object.keys(INSTALL_WORDS.en).sort(), `${lang} has every key`);
  }
});

// The review of 2026-11-28: a step past those Step by step keeps has no row, and its action number counts otherwise - so
// it is said in words, never as a row number that would name another step.
test('a step with no row is said as not listed, never by a number that counts otherwise', () => {
  const t = (key: string, vars: Record<string, string | number> = {}): string =>
    (INSTALL_WORDS.en[key] ?? key).replace(/\{(\w+)\}/g, (_, name: string) => String(vars[name]));
  const install = {
    agentIndex: 0, step: 412, manager: 'npm', package: 'fictional-setup-helper', outcome: 'installed',
    page: { agentIndex: 0, step: 410, kind: 'page', address: 'docs.example.com/setup-guide' }, notKnown: true,
  } as unknown as Parameters<typeof summaryLine>[0];
  const context = { report: { graph: { main: { index: 0 }, agents: [] }, runs: [] }, places: new Map<string, number>() } as unknown as Parameters<typeof summaryLine>[1];
  const line = plain(summaryLine(install, context, t as Parameters<typeof summaryLine>[2]));
  assert.match(line, /\(a step not listed here\)/);
  assert.match(line, /Your AI, at a step not listed here\./);
  assert.doesNotMatch(line, /41[02]/);
});

// The review of 2026-11-29, TK4: by IA3's helper route the page is a helper's, and the text report says so as the page does.
test('IA3, TK4: the text report says a helper read the page where the page says so', () => {
  const report = linked('npm install fictional-setup-helper', NPM_OUTPUT.one);
  const install = report.installs?.[0];
  assert.ok(install !== undefined);
  const viaHelper: ReportModel = { ...report, installs: [{ ...install, through: 1 }] };
  const text = new TextReportRenderer(160, { full: true }).render(viaHelper);
  assert.match(text, /after a helper read docs\.example\.com\/setup-guide/);
  assert.doesNotMatch(text, /after reading docs\.example\.com/);
  assert.match(english(page(viaHelper)), /after a helper read <code>docs\.example\.com\/setup-guide<\/code>/);
});
