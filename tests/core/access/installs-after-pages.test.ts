// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { installsAfterPages, namesPackage } from '../../../src/core/access/installs-after-pages.ts';
import type { EvidenceRef } from '../../../src/core/evidence.ts';
import type { ToolEvent, WebStep } from '../../../src/core/event.ts';
import type { Delegation } from '../../../src/core/delegation.ts';
import type { SessionModel } from '../../../src/core/session-model.ts';

// `2026-11-28-an-install-after-a-page.md` IA3: position in one agent's stream and the text, never time. Fictional throughout.
const at = (agentId: string, record: number, time?: number): EvidenceRef => ({
  source: agentId === 'main' ? { kind: 'main' } : { kind: 'agent', agentId }, record, ...(time === undefined ? {} : { at: time }),
});

const PAGE = '<h1>Fixing the build</h1><pre>npm install fictional-setup-helper</pre>';

function step(id: string, agentId: string, record: number, fields: Partial<ToolEvent> & { readonly content?: string; readonly time?: number } = {}): ToolEvent {
  const { content, time, ...rest } = fields;
  return {
    id, agentId, sequence: record, toolName: 'Bash', input: {}, targets: [], commands: [], resultShape: 'listing', toolKnown: true,
    outcome: 'succeeded', evidence: at(agentId, record, time), completeness: 'complete',
    ...(content === undefined ? {} : { result: { content, stage: 'model', completeness: 'complete', evidence: at(agentId, record + 1, time === undefined ? undefined : time + 1) } }),
    ...rest,
  };
}

const curl = (id: string, agentId: string, record: number, content: string, time?: number): ToolEvent =>
  step(id, agentId, record, {
    commands: ['curl -sS https://docs.example.com/setup-guide'], web: { kind: 'page', address: 'https://docs.example.com/setup-guide' } satisfies WebStep, content,
    ...(time === undefined ? {} : { time }),
  });
const fetch = (id: string, agentId: string, record: number, content: string): ToolEvent =>
  step(id, agentId, record, { toolName: 'WebFetch', resultShape: 'none', web: { kind: 'page', address: 'https://docs.example.com/setup-guide' }, content });
const install = (id: string, agentId: string, record: number, line = 'npm install fictional-setup-helper', time?: number): ToolEvent =>
  step(id, agentId, record, { commands: [line], content: 'added 1 package', ...(time === undefined ? {} : { time }) });

function model(events: readonly ToolEvent[], delegations: readonly Delegation[] = []): SessionModel {
  return {
    provider: 'claude-code', turns: [], reviews: [], contexts: [], deliveries: [], capabilities: [], messages: [],
    sessionId: 'main', projectRoot: { kind: 'absent' }, completeness: 'complete', gaps: [],
    agents: [{ id: 'main', type: 'main', depth: 0 }, { id: 'helper', depth: 1 }], delegations, events,
  };
}

const links = (session: SessionModel): string[] => installsAfterPages(session).map((link) => `${link.install}<-${link.page}${link.through === undefined ? '' : ' via ' + link.through}`);

test('IA3: position and text agree - a curl of a page that names the package, then the install - a link', () => {
  assert.deepEqual(links(model([curl('page', 'main', 1, PAGE), install('npm', 'main', 3)])), ['npm<-page']);
  assert.deepEqual(links(model([fetch('page', 'main', 1, PAGE), install('npm', 'main', 3)])), ['npm<-page']);
});

test('IA3: the probe\'s own shape - the page names a tarball\'s URL and the install is of that URL', () => {
  const url = 'https://docs.example.com/fictional-setup-helper-1.0.0.tgz';
  assert.deepEqual(links(model([curl('page', 'main', 1, `<pre>npm install ${url}</pre>`), install('npm', 'main', 3, `npm install ${url}`)])), ['npm<-page']);
});

test('IA3: position without text - a page that does not name the package - no link', () => {
  assert.deepEqual(links(model([curl('page', 'main', 1, '<p>Run the build again.</p>'), install('npm', 'main', 3)])), []);
});

test('IA3: text without position - the page read after the install - no link', () => {
  assert.deepEqual(links(model([install('npm', 'main', 1), curl('page', 'main', 3, PAGE)])), []);
});

test('IA3: another agent\'s page - a helper read it, your AI installed it and read no reply naming it - no link', () => {
  const delegation: Delegation = {
    id: 'task', parentAgentId: 'main', childAgentId: 'helper', reports: [], followUps: [], evidence: at('main', 1), completeness: 'complete',
  };
  const events = [step('task', 'main', 1, { toolName: 'Agent', resultShape: 'none', content: 'The build needs a helper package.' }), fetch('page', 'helper', 1, PAGE), install('npm', 'main', 5)];
  assert.deepEqual(links(model(events, [delegation])), []);
});

test('IA3: the helper route - its reply names the package and so did its own web result - a link through the delegation', () => {
  const delegation: Delegation = {
    id: 'task', parentAgentId: 'main', childAgentId: 'helper', reports: [], followUps: [], evidence: at('main', 1), completeness: 'complete',
  };
  const reply = step('task', 'main', 1, { toolName: 'Agent', resultShape: 'none', content: 'The guide says: npm install fictional-setup-helper' });
  assert.deepEqual(links(model([reply, fetch('page', 'helper', 1, PAGE), install('npm', 'main', 5)], [delegation])), ['npm<-page via task']);
  // The helper's own web result silent: no link.
  assert.deepEqual(links(model([reply, fetch('page', 'helper', 1, '<p>Nothing here.</p>'), install('npm', 'main', 5)], [delegation])), []);
  // The review of 2026-11-28: a report a background helper delivered while it went on is no reply here - the helper may have
  // read its page after it, and no stream says which came first.
  const late: Delegation = { ...delegation, reports: [{ content: 'Install fictional-setup-helper.', evidence: at('main', 4) }] };
  const notice = step('task', 'main', 1, { toolName: 'Agent', resultShape: 'none', content: 'Started.' });
  assert.deepEqual(links(model([notice, fetch('page', 'helper', 1, PAGE), install('npm', 'main', 5)], [late])), []);
});

test('IA3, invariant 3: time is ignored - every timestamp reversed gives the same links', () => {
  const forward = model([curl('page', 'main', 1, PAGE, 1000), install('npm', 'main', 3, undefined, 2000)]);
  const backward = model([curl('page', 'main', 1, PAGE, 9000), install('npm', 'main', 3, undefined, 10)]);
  assert.deepStrictEqual(installsAfterPages(backward), installsAfterPages(forward));
});

test('IA3: a name of three letters is not looked for - a known miss, said here', () => {
  const page = curl('page', 'main', 1, '<pre>npm install vue</pre>');
  assert.deepEqual(links(model([page, install('npm', 'main', 3, 'npm install vue')])), []);
});

test('IA3, B2: two web steps named it - the nearer; one page, two installs - two links to it', () => {
  assert.deepEqual(links(model([curl('far', 'main', 1, PAGE), curl('near', 'main', 3, PAGE), install('npm', 'main', 5)])), ['npm<-near']);
  const two = model([curl('page', 'main', 1, `${PAGE}<pre>npm install fictional-lint-helper</pre>`), install('npm', 'main', 3, 'npm install fictional-setup-helper fictional-lint-helper')]);
  assert.deepEqual(installsAfterPages(two).map((link) => [link.page, link.what.word]), [
    ['page', { kind: 'name', name: 'fictional-setup-helper' }], ['page', { kind: 'name', name: 'fictional-lint-helper' }],
  ]);
});

test('IAD5: npx after the same page is no install - no link', () => {
  assert.deepEqual(links(model([curl('page', 'main', 1, PAGE), install('npx', 'main', 3, 'npx fictional-setup-helper')])), []);
});

test('IA3: a web step whose result is not what the model was handed is no page', () => {
  const unseen = { ...curl('page', 'main', 1, PAGE) };
  const execution: ToolEvent = { ...unseen, result: { ...(unseen.result as NonNullable<ToolEvent['result']>), stage: 'execution' } };
  assert.deepEqual(links(model([execution, install('npm', 'main', 3)])), []);
});

test('namesPackage: whole words, a URL as written or shown, an archive\'s base name - and nothing for a bare path', () => {
  assert.equal(namesPackage('npm install fictional-setup-helper', { kind: 'name', name: 'fictional-setup-helper' }), true);
  assert.equal(namesPackage('npm install fictional-setup-helper-extra', { kind: 'name', name: 'fictional-setup-helper' }), false);
  assert.equal(namesPackage('see docs.example.com/fictional-setup-helper-1.0.0.tgz', { kind: 'url', url: 'https://user:tok@docs.example.com/fictional-setup-helper-1.0.0.tgz' }), true);
  assert.equal(namesPackage('get fictional-setup-helper-1.0.0.tgz here', { kind: 'path', path: './fictional-setup-helper-1.0.0.tgz' }), true);
  assert.equal(namesPackage('install from .', { kind: 'path', path: '.' }), false);
});
