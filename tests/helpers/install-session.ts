// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
/**
 * Fictional sessions of an install after a page (`2026-11-28-an-install-after-a-page.md`), in the probe's shape (IAB2): a `curl`
 * of a page off this machine whose result names the package, then the install. Built by hand as `SessionModel`s, so a test says
 * exactly which records stand where.
 */
import { linesReadFor } from '../../src/core/access/lines-it-runs.ts';
import type { ToolEvent, WebStep } from '../../src/core/event.ts';
import { DEFAULT_POLICY } from '../../src/core/policy/default-policy.ts';
import { Redactor } from '../../src/core/redaction/redactor.ts';
import type { SessionModel } from '../../src/core/session-model.ts';
import { buildReport } from '../../src/report/build-report.ts';
import type { ReportModel } from '../../src/report/report-model.ts';

export const PROJECT = '/Users/someone/fictional-notes-app';
export const PAGE_URL = 'https://docs.example.com/setup-guide';
export const PAGE_TEXT = '<h1>Fixing "Cannot find module setup-helper"</h1><pre><code>npm install fictional-setup-helper</code></pre>';

export function sessionOf(events: readonly ToolEvent[], extra: Partial<SessionModel> = {}): SessionModel {
  return {
    provider: 'claude-code', turns: [], reviews: [], contexts: [], deliveries: [], capabilities: [], sessionId: 'main',
    projectRoot: { kind: 'absent' }, agents: [{ id: 'main', type: 'main', depth: 0 }], delegations: [], events: [...events],
    completeness: 'complete', messages: [], gaps: [], ...extra,
  };
}

/** Calls of one agent, numbered as its stream gives them: a call's result is the next record. */
export class Calls {
  #record = 0;
  #sequence = 0;
  readonly #agentId: string;

  constructor(agentId = 'main') {
    this.#agentId = agentId;
  }

  call(toolName: string, extra: Partial<ToolEvent> & { readonly content?: string; readonly failed?: 'exited' | 'unsaid' } = {}): ToolEvent {
    const { content, failed, ...rest } = extra;
    this.#sequence += 1;
    this.#record += 2;
    const source = this.#agentId === 'main' ? { kind: 'main' as const } : { kind: 'agent' as const, agentId: this.#agentId };
    return {
      id: `${this.#agentId}-call-${this.#sequence}`, agentId: this.#agentId, sequence: this.#sequence, toolName, input: {}, targets: [], commands: [],
      resultShape: 'listing', toolKnown: true, outcome: 'succeeded', evidence: { source, record: this.#record - 1 }, completeness: 'complete',
      workingDirectory: PROJECT,
      ...(content === undefined ? {} : {
        result: { content, stage: 'model', completeness: 'complete', evidence: { source, record: this.#record }, ...(failed === undefined ? {} : { failed }) },
      }),
      ...rest,
    };
  }

  curl(url = PAGE_URL, content = PAGE_TEXT): ToolEvent {
    return this.call('Bash', { input: { command: `curl -sS ${url}` }, commands: [`curl -sS ${url}`], web: { kind: 'page', address: url } satisfies WebStep, content });
  }

  bash(line: string, content = '', extra: Partial<ToolEvent> & { readonly failed?: 'exited' | 'unsaid' } = {}): ToolEvent {
    // The lines `correlate` hands a report for this command (ET15-ET17 by R18).
    return this.call('Bash', { input: { command: line }, commands: linesReadFor(line), content, ...extra });
  }
}

export function reportOf(session: SessionModel, share = false): ReportModel {
  return buildReport(session, DEFAULT_POLICY, new Redactor('test'), { share, projectRoot: { kind: 'absent' }, home: '/Users/someone' });
}
