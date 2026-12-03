// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
/**
 * What a report page says of a package installed after a web step named it (`.ai/specs/2026-11-28-an-install-after-a-page.md`
 * IA4-IA6, IAD2, plan B2-B9), drawn by Step by step and the summary alike from one module, so the two never say it apart (TK4).
 * Grey throughout: no colour says danger, and nothing here asks the person to do anything (IA4, IAD2).
 */

import type { InstallView, ReportModel } from '../../report-model.ts';
import { escapeHtml as e } from '../html-report-components.ts';
import { inLanguages, type Translate } from '../report-copy.ts';
import { callout } from '../ui/callout.ts';

/**
 * A package's name or a page's address in a code span that never breaks inside itself (guidelines §4, the kit's `file-path`
 * rule): one line, cut with `…` where it is wider than its row, whole in its title.
 */
function nameCode(text: string): string {
  return '<code class="ins-name" title="' + e(text) + '">' + e(text) + '</code>';
}

/** Where each step of each AI stands among its AI's steps, as Step by step numbers and anchors them: `agentIndex:sequence`. */
export function stepPlaces(report: Pick<ReportModel, 'runs'>): ReadonlyMap<string, number> {
  const places = new Map<string, number>();
  for (const agent of report.runs ?? []) {
    let place = 0;
    for (const run of agent.runs) {
      for (const step of run.steps) {
        places.set(agent.agentIndex + ':' + step.sequence, place);
        place += 1;
      }
    }
  }
  return places;
}

/** The outcome's sentence (B3): only `installed` says *Installed*. */
const OUTCOME_WORDS: Readonly<Record<InstallView['outcome'], string>> = {
  installed: 'ins.installed',
  ran: 'ins.ran',
  failed: 'ins.failed',
  stopped: 'ins.stopped',
  unknown: 'ins.unknown',
};

/** What the page knows to say an install's step: the AIs' numbers, and where each step stands. */
export interface InstallContext {
  readonly report: Pick<ReportModel, 'graph' | 'runs'>;
  readonly places: ReadonlyMap<string, number>;
}

/**
 * The step a web step is, as a page names it: the number Step by step gives it. Undefined where it has no row - a step past
 * those Step by step keeps - which the page says in words, never by its action number, which counts otherwise (the review of
 * 2026-11-28).
 */
function stepNumber(context: InstallContext, agentIndex: number, sequence: number): number | undefined {
  const place = context.places.get(agentIndex + ':' + sequence);
  return place === undefined ? undefined : place + 1;
}

/** A word's key with its number, or its `Unlisted` twin where the step has no row. */
function numbered(key: string, n: number | undefined): string {
  return n === undefined ? key + 'Unlisted' : key;
}

/** A helper's number, where the record numbers it. */
function ordinalOf(context: InstallContext, agentIndex: number): number | undefined {
  return context.report.graph.agents.find((agent) => agent.index === agentIndex)?.ordinal;
}

/**
 * B2, B7, B9: *after reading `<address>`*, *after reading a web page*, *after a web search* - or, by IA3's helper route, *after a
 * helper read* it. Linked to the web step's row where both steps are your AI's and the web step has a row; else its number.
 */
function afterWords(install: InstallView, context: InstallContext, t: Translate, linked = true): string {
  const page = install.page.address === undefined ? undefined : nameCode(install.page.address);
  const helper = install.through !== undefined;
  const words = install.page.kind === 'search' ? t(helper ? 'ins.after.helperSearch' : 'ins.after.search')
    : page === undefined ? t(helper ? 'ins.after.helperUnnamed' : 'ins.after.unnamed')
      : t(helper ? 'ins.after.helperPage' : 'ins.after.page', { page });
  const main = context.report.graph.main.index;
  const place = context.places.get(install.page.agentIndex + ':' + install.page.step);
  if (install.page.agentIndex === main && install.agentIndex === main && place !== undefined) {
    // B11: the summary stands in another view than Step by step, whose rows a link there would not show.
    if (!linked) return words;
    return '<a class="stp-install-link" href="#stp-' + main + '-' + place + '">' + words + '</a>';
  }
  const n = stepNumber(context, install.page.agentIndex, install.page.step);
  const vars = n === undefined ? {} : { n };
  if (install.page.agentIndex === main || install.page.agentIndex === install.agentIndex) return words + ' ' + t(numbered('ins.where.step', n), vars);
  const ordinal = ordinalOf(context, install.page.agentIndex);
  return words + ' ' + (ordinal === undefined ? t(numbered('ins.where.someHelper', n), vars) : t(numbered('ins.where.helper', n), { ...vars, ordinal }));
}

/** The installing step's line (IA4): what was done with the package, after which web step. */
export function installSentence(install: InstallView, context: InstallContext, t: Translate): string {
  return t(OUTCOME_WORDS[install.outcome], { package: nameCode(install.package), after: afterWords(install, context, t) });
}

/**
 * IAD2 b: the summary's line for an install npm said a script ran - the package, the web step, npm's word and what no record
 * holds, and which AI did it at which step. No link: Step by step is another view (B11).
 */
export function summaryLine(install: InstallView, context: InstallContext, t: Translate): string {
  const line = t('ins.line', { package: nameCode(install.package), after: afterWords(install, context, t, false) });
  const n = stepNumber(context, install.agentIndex, install.step);
  const main = context.report.graph.main.index;
  const ordinal = install.agentIndex === main ? undefined : ordinalOf(context, install.agentIndex);
  const vars = n === undefined ? {} : { n };
  const who = install.agentIndex === main ? t(numbered('ins.byYourAi', n), vars) : ordinal === undefined ? t(numbered('ins.bySomeHelper', n), vars) : t(numbered('ins.byHelper', n), { ...vars, ordinal });
  return line + ' ' + who;
}

/** IA5, IA6: what npm said of scripts, and what no record holds - grey, each command behind *More* (B5). Empty where neither is said. */
export function scriptNote(install: InstallView): string {
  const scripts = install.scripts;
  const packages = [...new Set((scripts?.named ?? []).map((one) => one.package as string))].map(nameCode).join(', ');
  const said = scripts === undefined ? undefined
    : scripts.kind === 'ran' ? (packages === '' ? 'ins.script.ranNone' : 'ins.script.ran')
      : packages === '' ? 'ins.script.stoppedNone' : 'ins.script.stopped';
  if (said === undefined && !install.notKnown) return '';
  const body = inLanguages((t) => [...(said === undefined ? [] : [t(said, { packages })]), ...(install.notKnown ? [t('ins.notKnown')] : [])].join(' '));
  const commands = (scripts?.named ?? []).filter((one) => one.command !== undefined);
  const more = commands.length === 0 ? undefined
    : '<p class="stp-install-shown">' + inLanguages((t) => t('ins.script.shown')) + '</p><ul class="stp-install-scripts">' +
      commands.map((one) => '<li>' + nameCode(one.package) + ' · <code>' + e(one.event) + '</code><pre class="stp-install-cmd">' + e(one.command as string) + '</pre></li>').join('') + '</ul>';
  return '<div class="stp-install-note">' + callout({ tone: 'grey', body, ...(more === undefined ? {} : { more }) }) + '</div>';
}

/** IA4: the web step's line - the packages an install after it named in it. */
export function namedSentence(installs: readonly InstallView[], t: Translate): string {
  const packages = [...new Set(installs.map((install) => install.package as string))].map(nameCode).join(', ');
  return t('ins.named', { packages });
}

export const INSTALL_LINES_STYLE = String.raw`
.stp-install{margin-top:6px;font-size:14px;line-height:1.5;color:var(--text-2)}
.stp-install code,.stp-install-scripts code{font-size:13px;color:var(--text-soft)}
.ins-name{display:inline-block;max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;vertical-align:bottom}
.stp-install-link{color:inherit;text-decoration:underline;text-underline-offset:2px}
.stp-install-link:hover{color:var(--text)}
.stp-install-note{margin-top:8px}
.stp-install-shown{margin:0 0 6px;font-size:13px;color:var(--text-3)}
.stp-install-scripts{list-style:none;margin:0;padding:0}
.stp-install-scripts li+li{margin-top:8px}
.stp-install-cmd{margin:4px 0 0;padding:8px 10px;border-radius:8px;background:var(--white-06);font-size:12.5px;line-height:1.45;white-space:pre-wrap;overflow-wrap:anywhere;color:var(--text-soft)}
`;
