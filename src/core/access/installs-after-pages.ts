// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
/**
 * An install after a page (`.ai/specs/2026-11-28-an-install-after-a-page.md` IA3): an install is linked to a web step when, **in
 * the same agent's stream**, the web step's result record comes before the install's call (`2026-10-19-what-it-did-next.md` DN3,
 * invariant 3) **and** that result names the package. Position alone makes no link - most installs after a web step came 11 or
 * more calls later (IAB9) - and text alone makes none either; time is read nowhere. The page linked is the nearest earlier one
 * whose result named the package (plan B2).
 *
 * A helper's web step links to its own installs. The main agent's install links to a helper's page only where the helper's reply,
 * which the main agent read before the install, names the package, and the helper's own web result did too (IA3's helper route).
 * The reply is the delegating call's own result alone: a helper that has returned has taken every step it took, so its page came
 * before. A report a background helper delivered while it went on working is not taken - no stream orders its later steps
 * against it, and time is read nowhere (the review of 2026-11-28).
 * What runs a package once without keeping it is no install (IAD5) and is never linked.
 */

import type { EvidenceRef } from '../evidence.ts';
import type { ToolEvent, ToolUseId } from '../event.ts';
import type { SessionModel } from '../session-model.ts';
import { installsIn, type PackageInstall, type PackageWord } from './package-installs.ts';
import { shownAddress } from './web-steps.ts';

export interface InstallAfterPage {
  /** The install's call, and which install of its line. */
  readonly install: ToolUseId;
  readonly what: PackageInstall;
  /** The nearest earlier web step whose result named it, in the same agent's stream (B2). */
  readonly page: ToolUseId;
  /** IA3's helper route: the delegation whose reply the installing agent read, naming the package; `page` is then the helper's. */
  readonly through?: ToolUseId;
}

/** IA3: a name shorter than this is not looked for - `vue` would meet every page about Vue, which links nothing (a known miss). */
const SHORTEST_NAME = 4;

/** The archives a path names, whose base name a page can hold. */
const ARCHIVE = /\.(?:tgz|tar\.gz|whl|zip)$/;

/** Each install of every agent linked to the web step that named it before it, in that agent's own stream. */
export function installsAfterPages(model: SessionModel): InstallAfterPage[] {
  const found: InstallAfterPage[] = [];
  for (const event of model.events) {
    const installs = installsIn(event.commands).filter((install) => install.keeps);
    if (installs.length === 0) continue;
    for (const what of installs) {
      const own = pageNaming(model, event.agentId, event.evidence, what.word);
      if (own !== undefined) {
        found.push({ install: event.id, what, page: own.id });
        continue;
      }
      const helper = helperPage(model, event, what.word);
      if (helper !== undefined) found.push({ install: event.id, what, page: helper.page, through: helper.through });
    }
  }
  return found;
}

/**
 * IA3: the text names the package - a name of four characters or more as a whole word, a URL as written or as `shownAddress`
 * shows it, a path's archive name. pip's folding of `_` into `-` is not done: a miss says nothing, never more.
 */
export function namesPackage(text: string, word: PackageWord): boolean {
  if (word.kind === 'name') {
    if (word.name.length < SHORTEST_NAME) return false;
    const escaped = word.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(?:^|[^\\w@/.-])${escaped}(?:$|[^\\w-])`, 'i').test(text);
  }
  if (word.kind === 'url') {
    const shown = shownAddress(word.url);
    return text.includes(word.url) || (shown !== undefined && shown.includes('/') && text.includes(shown));
  }
  const base = word.path.split('/').at(-1) ?? '';
  return ARCHIVE.test(base) && text.includes(base);
}

/** The nearest web step of `agentId` whose result came before `before` in its stream and names the package. */
function pageNaming(model: SessionModel, agentId: string, before: EvidenceRef | undefined, word: PackageWord): ToolEvent | undefined {
  return model.events
    .filter((step) => step.agentId === agentId && step.web !== undefined && step.result?.stage === 'model' && step.result.content !== undefined)
    .filter((step) => before === undefined || earlier(step.result?.evidence, before))
    .sort((first, second) => (second.result?.evidence.record ?? 0) - (first.result?.evidence.record ?? 0))
    .find((step) => namesPackage(step.result?.content ?? '', word));
}

/**
 * IA3's helper route: a delegation of the installing agent whose reply - the delegating call's own result, never a report
 * delivered while the helper went on - came before the install in that agent's stream and names the package, and whose
 * helper's own web result named it too. The nearest such reply first.
 */
function helperPage(model: SessionModel, install: ToolEvent, word: PackageWord): { readonly page: ToolUseId; readonly through: ToolUseId } | undefined {
  const replies = model.delegations
    .filter((delegation) => delegation.parentAgentId === install.agentId && delegation.childAgentId !== undefined)
    .flatMap((delegation) => {
      const call = model.events.find((event) => event.id === delegation.id);
      const texts = call?.result?.stage === 'model' && call.result.content !== undefined ? [{ text: call.result.content, evidence: call.result.evidence }] : [];
      return texts
        .filter((reply) => earlier(reply.evidence, install.evidence) && namesPackage(reply.text, word))
        .map((reply) => ({ delegation, record: reply.evidence.record }));
    })
    .sort((first, second) => second.record - first.record);
  for (const { delegation } of replies) {
    const page = pageNaming(model, delegation.childAgentId as string, undefined, word);
    if (page !== undefined) return { page: page.id, through: delegation.id };
  }
  return undefined;
}

/** `first` is a record of the same stream as `second`, and before it. Never by time (invariant 3). */
function earlier(first: EvidenceRef | undefined, second: EvidenceRef): boolean {
  return first !== undefined && sameSource(first, second) && first.record < second.record;
}

function sameSource(first: EvidenceRef, second: EvidenceRef): boolean {
  const a = first.source;
  const b = second.source;
  if (a.kind !== b.kind) return false;
  if (a.kind === 'agent' && b.kind === 'agent') return a.agentId === b.agentId;
  if (a.kind === 'review' && b.kind === 'review') return a.reviewId === b.reviewId;
  return true;
}
