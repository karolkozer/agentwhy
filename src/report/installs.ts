// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
/**
 * A report's installs after a page (`.ai/specs/2026-11-28-an-install-after-a-page.md` IA4-IA7): each link `installsAfterPages`
 * makes, said as a page may say it. Every string crosses the redaction boundary here, on the way into the model: a package word
 * and a script's command through the redactor's scan, a path through its path, a URL and a page's address as `shownAddress` shows
 * them - never a user, a password, a query or a fragment (IA7). Under `--share` no address and no command is in the model.
 */

import { installsAfterPages } from '../core/access/installs-after-pages.ts';
import { npmInstallScripts } from '../core/access/install-script-words.ts';
import { installsIn, type PackageInstall } from '../core/access/package-installs.ts';
import { shownAddress } from '../core/access/web-steps.ts';
import type { ToolEvent } from '../core/event.ts';
import type { Redacted } from '../core/redaction/redacted.ts';
import type { Redactor } from '../core/redaction/redactor.ts';
import type { SessionModel } from '../core/session-model.ts';
import type { AgentRuns, InstallView } from './report-model.ts';

/** Plan B5: a script's command is a fragment, as a delegation's quoted fragment is - at most this many characters. */
export const SCRIPT_COMMAND_SHOWN = 160;

/** Each install after a page, in the order of the records: its AI, its step, its package, how it ended, the page and npm's word. */
export function installsOf(model: SessionModel, redactor: Redactor, view: { readonly share: boolean }): InstallView[] {
  const agentIndex = new Map(model.agents.map((agent, index) => [agent.id, index]));
  const events = new Map(model.events.map((event) => [event.id, event]));
  const delegations = new Map(model.delegations.map((delegation) => [delegation.id, delegation]));
  return installsAfterPages(model).flatMap((link): InstallView[] => {
    const install = events.get(link.install);
    const page = events.get(link.page);
    const index = install === undefined ? undefined : agentIndex.get(install.agentId);
    const pageIndex = page === undefined ? undefined : agentIndex.get(page.agentId);
    if (install === undefined || page?.web === undefined || index === undefined || pageIndex === undefined) return [];
    const helper = link.through === undefined ? undefined : delegations.get(link.through)?.childAgentId;
    const helperIndex = helper === undefined ? undefined : agentIndex.get(helper);
    const address = view.share || page.web.address === undefined ? undefined : shownAddress(page.web.address);
    // npm's words are of the call's whole output, so they are this install's only where the call ran no other npm install.
    const scripts = link.what.manager === 'npm' && onlyNpmInstall(install) && install.result?.stage === 'model' && install.result.content !== undefined
      ? npmInstallScripts(install.result.content) : undefined;
    const outcome = outcomeOf(install, link.what, scripts?.kind === 'ran');
    return [{
      agentIndex: index,
      step: install.sequence,
      manager: link.what.manager,
      package: packageShown(link.what, redactor, view.share),
      outcome,
      page: { agentIndex: pageIndex, step: page.sequence, kind: page.web.kind, ...(address === undefined ? {} : { address: redactor.scan(address) }) },
      ...(helperIndex === undefined ? {} : { through: helperIndex }),
      ...(scripts === undefined ? {} : {
        scripts: {
          kind: scripts.kind,
          named: scripts.scripts.map((one) => ({
            package: redactor.scan(one.package),
            event: redactor.term(one.event),
            // Scanned whole first, so a key cut in two is never let through as a fragment no pattern meets.
            ...(view.share ? {} : { command: redactor.scan(cut(redactor.scan(one.command))) }),
          })),
        },
      }),
      // IA6: an install stopped before it ran, or whose script npm stopped, ran no script to say anything of.
      notKnown: scripts?.kind !== 'stopped' && outcome !== 'stopped',
    }];
  });
}

/** Whether the call runs one npm install that keeps a package, so npm's words in its output are that install's. */
function onlyNpmInstall(event: ToolEvent): boolean {
  return installsIn(event.commands).filter((install) => install.manager === 'npm' && install.keeps).length === 1;
}

/**
 * IAD2 b: one rule for the summary - npm said an install script ran, and the install's step says *Installed*, so the summary's
 * title never says more than the step does (TK4). The page and the text report both ask it (L018).
 */
export function asksSummary(install: InstallView): boolean {
  return install.scripts?.kind === 'ran' && install.outcome === 'installed';
}

/**
 * IA4: each step of `runs` that installed a package a page named carries the indexes of those installs, and each web step that
 * named one carries theirs. Nothing else of a step changes; runs with no such step are handed back as they were.
 */
export function markInstalls(runs: readonly AgentRuns[], installs: readonly InstallView[]): readonly AgentRuns[] {
  if (installs.length === 0) return runs;
  const indexes = (match: (install: InstallView) => boolean): number[] => installs.flatMap((install, at) => (match(install) ? [at] : []));
  return runs.map((agent) => ({
    ...agent,
    runs: agent.runs.map((run) => ({
      ...run,
      steps: run.steps.map((step) => {
        const own = indexes((install) => install.agentIndex === agent.agentIndex && install.step === step.sequence);
        const named = indexes((install) => install.page.agentIndex === agent.agentIndex && install.page.step === step.sequence);
        return own.length === 0 && named.length === 0 ? step : { ...step, ...(own.length === 0 ? {} : { installs: own }), ...(named.length === 0 ? {} : { named }) };
      }),
    })),
  }));
}

/**
 * B3, B10: how the install ended, as far as the record says. `installed` only where the runtime marked no error and the line's
 * status is the install's own (`PackageInstall.endsLine`, on the call's first line); never where it was refused, where its end is
 * not recorded, or where the runtime marked an error without saying it ran.
 *
 * A call the runtime ran in the background has a result that says only that it started (`ToolEvent.background`), so how its
 * install ended is not known. `failed` is the install's only where the line's status is its own: after `npm install x && tsc`
 * an exit code is the last command's, and the install ran. Where the line's status is another command's, npm's own warning that
 * a script ran - printed after the install was done (IAB7, IAB12 e) - says it was installed (TK4: the summary asks the same).
 */
function outcomeOf(event: ToolEvent, what: PackageInstall, scriptsRan: boolean): InstallView['outcome'] {
  if (event.outcome === 'blocked') return 'stopped';
  if (event.background === true) return 'unknown';
  if (event.outcome === 'unknown' || event.result?.failed === 'unsaid') return 'unknown';
  const ownStatus = what.line === 0 && what.endsLine;
  if (event.result?.failed === 'exited') return ownStatus ? 'failed' : scriptsRan ? 'installed' : 'ran';
  if (event.execution !== undefined) return event.execution.status === 'completed' && event.execution.exitCode === 0 && ownStatus ? 'installed' : 'unknown';
  return ownStatus || scriptsRan ? 'installed' : 'ran';
}

/** A package as a page may name it: a name scanned, a path as every path, a URL as its shown address - under `--share` its archive's name. */
function packageShown(what: PackageInstall, redactor: Redactor, share: boolean): Redacted {
  const word = what.word;
  if (word.kind === 'name') return redactor.scan(word.name);
  if (word.kind === 'path') return redactor.path(word.path);
  const shown = shownAddress(word.url) ?? word.url.replace(/[?#].*$/, '');
  return redactor.scan(share ? shown.split('/').at(-1) ?? '' : shown);
}

/** B5: a command cut at `SCRIPT_COMMAND_SHOWN` characters, `…` where it was cut. */
function cut(command: string): string {
  return command.length > SCRIPT_COMMAND_SHOWN ? command.slice(0, SCRIPT_COMMAND_SHOWN - 1).trimEnd() + '…' : command;
}
