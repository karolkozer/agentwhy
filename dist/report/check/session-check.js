// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { noStoreAnywhere } from '../../core/session-catalogue.js';
import { splitBySince } from '../../core/session-filter.js';
import { choosePolicy, policyRefusal } from '../choose-policy.js';
import { asksOf, digestOf } from './actions-digest.js';
import { checkOf } from './check-lines.js';
import { noteProblem, recordMark, recordUnmark } from './mark-request.js';
import { actionsAfterMarks, marksInRange, standingMarks } from './marks.js';
import { nothingSavedHere } from '../nothing-saved-here.js';
import { goneChecks } from '../gone-checks.js';
import { PACKAGE } from '../../shared/package-name.js';
import { INSTALLED_COMMAND } from '../../shared/typed-invocation.js';
/** Each report is run for its actions; the text it also renders is discarded, so this only has to be a valid width. */
const DISCARDED_WIDTH = 100;
/** WR10: each file of the person's own whose check runs a copy that is gone, as a terminal names it. */
const GONE_WHERE = {
    project: "this project's own settings (.claude/settings.local.json)",
    computer: 'your own Claude Code settings (~/.claude/settings.json)',
    codex: 'your own Codex settings (~/.codex)',
};
/**
 * `agentwhy check`: every session of this project active in the range, read the way `report` reads one, and what a
 * person can do about them in the terminal (`specs/2026-09-16-worth-running-every-day.md` R11-R16). A check writes
 * nothing; a mark appends one line to the person's record, outside the project (R31-R35).
 */
export class SessionCheck {
    #dependencies;
    constructor(dependencies) {
        this.#dependencies = dependencies;
    }
    async run(options) {
        const result = await this.#checked(options);
        if (result.outcome === 'policy-refused')
            return result;
        const gone = await this.#gone();
        return gone === '' ? result : { ...result, output: `${gone}\n${result.output}` };
    }
    /**
     * WR10: that a check of the person's own does not run - its copy of agentwhy gone - where, and the command that puts it back:
     * the update, which gives each such hook the copy kept now. Empty where every copy is there, or nothing here can look.
     */
    async #gone() {
        const { files, directories, home, workingDirectory } = this.#dependencies;
        if (directories === undefined || home === undefined)
            return '';
        const places = await goneChecks(files, directories, home, workingDirectory);
        if (places.length === 0)
            return '';
        const where = places.map((place) => GONE_WHERE[place]);
        const listed = where.length === 1 ? where[0] : `${where.slice(0, -1).join(', ')} and ${where.at(-1)}`;
        return `agentwhy's check does not run in ${listed}: the copy of agentwhy it runs is gone from your home folder, so nothing your AI does is checked.\n` +
            `Put it back: npx ${PACKAGE} init --update\n`;
    }
    async #checked(options) {
        const analysis = await this.#analyse(options, options.share);
        if ('answer' in analysis)
            return analysis.answer;
        const reading = await this.#dependencies.marks.read();
        const standing = standingMarks(reading.records);
        const before = analysis.sessions.map((session) => session.actions);
        const after = analysis.sessions.map((session) => actionsAfterMarks(session.actions, session.summary.modifiedAt, standing));
        const { done, reopened } = marksInRange(before, after, standing);
        const digest = digestOf(after, {
            asked: options.since.asked,
            sessionsUnreadable: analysis.unreadable,
            policyKind: analysis.policyKind,
            ...(standing.size === 0 && !reading.failed
                ? {}
                : { marks: { done, reopened: reopened.map(({ path, result, at }) => ({ path, result, at })), unreadable: reading.failed } }),
        });
        return { outcome: 'checked', output: this.#dependencies.createRenderer(options, await this.#typed()).render(digest), asks: asksOf(digest) };
    }
    async mark(options) {
        // A note that cannot be recorded is said before a single session is read.
        const problem = noteProblem(options.note);
        if (problem !== undefined)
            return problem;
        // Marked against the full answer, marks or not: a file marked yesterday can be marked again today.
        const analysis = await this.#analyse(options, false);
        if ('answer' in analysis)
            return analysis.answer;
        const lines = checkOf(analysis.sessions.map((session) => ({ name: session.summary.id, actions: session.actions }))).rows;
        return recordMark(this.#dependencies.marks, lines, options, {
            asked: options.since.asked, now: this.#dependencies.now, command: await this.#typed(),
        });
    }
    async unmark(options) {
        return recordUnmark(this.#dependencies.marks, options.path, this.#dependencies.now);
    }
    #typed() {
        return this.#dependencies.typed?.() ?? Promise.resolve(INSTALLED_COMMAND);
    }
    async #analyse(options, share) {
        const { catalogue, report, files, workingDirectory } = this.#dependencies;
        const chosen = await choosePolicy(options, files, this.#dependencies.tell, this.#dependencies.home, workingDirectory);
        if ('errors' in chosen)
            return { answer: { outcome: 'policy-refused', output: policyRefusal(chosen.errors) } };
        const listing = await catalogue.list(workingDirectory);
        if (!listing.found && noStoreAnywhere(listing)) {
            const command = await this.#typed();
            const ways = `use Claude Code here, then run ${command} check again - or run ${command} init now, to be protected before there is history to check.`;
            return { answer: { outcome: 'no-sessions', output: nothingSavedHere('Claude Code', listing.directory, ways, command) } };
        }
        if (!listing.found || listing.sessions.length === 0) {
            const command = await this.#typed();
            return {
                answer: {
                    outcome: 'no-sessions',
                    output: `No sessions are stored for this directory, so there is nothing to check.\nLooked in ${listing.directory}\n` +
                        `agentwhy reads sessions Claude Code already keeps, so either this directory has not been used with Claude Code yet, or it is not the one being worked in.\n` +
                        `Use Claude Code here, then run ${command} check again - or run ${command} init now, to be protected before there is history to check.\n`,
                },
            };
        }
        const { inRange } = splitBySince(listing.sessions, options.since.since);
        const sessions = [];
        let unreadable = 0;
        for (const summary of inRange) {
            const result = await report.run({
                input: summary.path,
                policy: chosen.policy,
                open: false,
                ascii: false,
                full: false,
                colour: false,
                share,
                width: DISCARDED_WIDTH,
            });
            // Asked of the result, never of its text, as `start` asks it.
            if (result.actions === undefined || result.outcome === 'session-unreadable')
                unreadable += 1;
            else
                sessions.push({ summary, actions: result.actions });
        }
        return { policyKind: chosen.policy.origin.kind, sessions, unreadable };
    }
}
