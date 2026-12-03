// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import type { AgentId } from './agent.ts';
import type { Completeness, ContentCompleteness } from './completeness.ts';
import type { EvidenceRef } from './evidence.ts';

/** The key that joins a call to its result. Opaque to the core: the adapter knows where it is written. */
export type ToolUseId = string;

/**
 * Access outcome, dimension A of spec §5.1, minus `ATTEMPT`.
 *
 * `ATTEMPT` means "a call against a **protected** resource", and what counts as protected is a policy question,
 * not something a transcript states. It is therefore assigned where the policy is known (M2), on top of these.
 * An unrecognised outcome marker yields `unknown`, never `blocked` - the field is typed, but its vocabulary is
 * undocumented and may grow.
 *
 * `succeeded` means the record establishes that the call reached what it addressed, never only that it ran
 * (`2026-09-27-what-codex-wrote.md` X11): a process status is `ToolEvent.execution`, and an attempt whose effect the
 * record does not establish is `unknown`.
 */
export type EventOutcome = 'succeeded' | 'blocked' | 'unknown';

/**
 * Who refused a blocked call (`specs/2026-10-01-who-stopped-it.md` WS2): a rule somebody wrote, a reviewer that decides
 * call by call - Claude Code's auto mode - the person, at a prompt, or a check run before the call whose owner the record
 * does not name (WS9: Copilot records every hook's refusal in its own words). Set by the adapter, which knows the
 * provider's vocabulary; the core never reads a provider's value to decide it. All four are `blocked`: the call did not run.
 */
export type RefusalSource = 'rule' | 'reviewer' | 'person' | 'check';

/**
 * A write and a key in the file it wrote (`2026-11-23-a-write-over-the-key.md` WK7): `refused` - agentwhy's own check stopped a
 * write that would have put the placeholder over a key, a stop whose source is `check` and never a rule's; `written-over` - the
 * record shows a write that put the placeholder in a file that held a key before it, and how many keys left the file. Set by the
 * adapter, which knows where the record says either. The keys are counted, never held.
 */
export type KeyWrite = { readonly kind: 'refused' } | { readonly kind: 'written-over'; readonly keys: number };

/**
 * What a tool's result is, in the model's own terms: an enumeration of what the call reached (`listing`), the
 * content of the one thing it was pointed at (`content`), or neither (`none`). A path found in a listing was
 * touched; a path found in content was mentioned by whatever was read.
 */
export type ResultShape = 'listing' | 'content' | 'none';

/**
 * What a runtime recorded about running a call: whether its process or tool completed, and with which exit code. It says
 * that something ran, **never** what it reached (`2026-09-27-what-codex-wrote.md` X11): a failed `cat .env` ran and read
 * nothing, and a command that exited 0 may have reached none of the files it named. `unrecognised` is a status the
 * contract does not list.
 */
export type ExecutionStatus = 'completed' | 'failed' | 'interrupted' | 'unrecognised';

export interface Execution {
  readonly status: ExecutionStatus;
  readonly exitCode?: number;
  /**
   * What the process printed, as the runtime recorded it, where the record shows it is this one command's text and
   * nothing else's. Read for an outcome only where no exit code is recorded (`2026-10-08-what-it-printed-is-the-file.md`
   * XD4c-R4), and for a file's values wherever it is (FNB44); absent wherever the record does not show whose text it is.
   */
  readonly printed?: string;
}

/**
 * Which stage of a call's output a result is (X10): what the agent's model was handed (`model`), or what the process
 * printed as the runtime recorded it (`execution`), which says nothing about whether any model received it.
 */
export type OutputStage = 'model' | 'execution';

/**
 * The MCP server a call went to, and its tool, as the record names them (`2026-10-11-step-by-step.md` SB14 as amended
 * 2026-10-21): each format writes them its own way - Claude Code in the tool's name, Codex in the item's fields - so the
 * adapter reads them, and a page says the tool and its server rather than a format's spelling. **Raw content.**
 */
export interface McpTool {
  readonly server: string;
  readonly tool: string;
}

/**
 * What a tool is for, in its own description (`2026-10-21-the-plan-and-the-recap.md` PN8): what the AI app was told about
 * a tool the adapter does not know. `recorded`: the conversation's record holds it, as the AI was given it then;
 * `current`: an app's cache of its tools as they are now, which may have changed since. It says what the tool is for,
 * never what a call of it did. **Raw content**, written by whoever wrote the tool.
 */
export interface ToolDescription {
  readonly text: string;
  readonly as: 'recorded' | 'current';
}

/**
 * The call read the web - a page, or a search - and the address it named, where it named one
 * (`2026-11-28-an-install-after-a-page.md` IA2). Set by the adapter from its tool profile, so a tool no profile says reads the
 * web is never one, and a format whose profiles say nothing has none (IAD6). **Raw content**: an address may hold a user, a
 * password or a query, which `shownAddress` leaves out.
 */
export interface WebStep {
  readonly kind: 'page' | 'search';
  readonly address?: string;
}

/**
 * The runtime marked a result an error, where the record says so and no refusal is recorded (`2026-11-28-an-install-after-a-page.md`
 * IAB11): `exited` - its text opens with the runtime's own line of a process's exit code, so the command ran and ended with it;
 * `unsaid` - no such line, so what ended it the record does not say (Claude Code's permission check marks its stops so too).
 */
export type ResultError = 'exited' | 'unsaid';

export interface ToolEvent {
  readonly id: ToolUseId;
  readonly agentId: AgentId;
  /**
   * Order within that agent's own record stream, 1-based. Derived from the position of the record, never from a
   * timestamp: with agents running in parallel, time is actively misleading (architecture invariant 3).
   */
  readonly sequence: number;
  readonly toolName: string;
  /**
   * What the agent asked the tool to do, as written. **Raw content**: it carries prompts, commands and paths,
   * so it must not reach any output before the redaction boundary of M3.
   */
  readonly input: Readonly<Record<string, unknown>>;
  /**
   * The strings that say **what this call addressed** - a file path, a command line - as opposed to the text it
   * merely carried. An adapter fills them, because where a tool states its target is a property of that tool.
   * Matching the whole input instead would count a document that mentions a file as a touch of that file.
   */
  readonly targets: readonly string[];
  /**
   * Command lines the call carried. Kept apart from `targets` because they are read differently: a path in a
   * command is one token among many, and a quoted sentence inside it names nothing at all.
   */
  readonly commands: readonly string[];
  /**
   * The absolute folder the call ran in, where the record says (`2026-10-07-a-file-in-its-place.md` IP4): Claude Code's
   * record names it on every line, Codex's command item relative to its turn's. A path a command names is read in it as
   * well as as written, so a rule naming a place meets `cat sub/x` run there. Absent: read as written only.
   */
  readonly workingDirectory?: string;
  /** What the result is, which decides whether a path inside it was reached or only mentioned. */
  readonly resultShape: ResultShape;
  /** False when the adapter did not recognise the tool, so a report can say so rather than imply knowledge. */
  readonly toolKnown: boolean;
  /** See `McpTool`: the MCP server and tool the call went to, where the adapter knows it is one. */
  readonly mcp?: McpTool;
  /** See `ToolDescription`: for a tool the adapter does not know, where a description of it was found. */
  readonly description?: ToolDescription;
  /** See `WebStep`: the call read a web page or searched the web, as its adapter's profile says. */
  readonly web?: WebStep;
  /**
   * The runtime ran the call in the background, so its result says only that it started and not how it ended
   * (`2026-11-28-an-install-after-a-page.md` B17). Set by the adapter from its tool profile; absent elsewhere.
   */
  readonly background?: true;
  /**
   * For a call that writes a file: the text it puts in, as written - never its path, and never the text an edit takes
   * out, since a value only there was in the file already (`2026-09-15-where-the-value-went.md` R7). **Raw content.**
   * Absent for any other call.
   */
  readonly written?: readonly string[];
  /**
   * For a call that changes a file in place: the text the record says it takes out - an edit's old text, a patch's removed
   * lines (`2026-10-25-the-ai-changed-its-own-guard.md` OG2). Read only to say what a change to one of agentwhy's own guard
   * files did; a value here was in the file already, so it is never a value the call wrote (`written`, R7). **Raw content.**
   * Absent where the call takes nothing out or the record does not hold what it took out - a `Write` of a whole file.
   */
  readonly removed?: readonly string[];
  /**
   * The call is a search whose result is the lines it matched, where the tool says so in its input rather than in a
   * command line - the Grep tool's `output_mode: "content"` (`search-hits-are-reads` H1). A shell search is read from
   * `commands` by the core. Absent: nothing said.
   */
  readonly printsMatches?: true;
  readonly outcome: EventOutcome;
  /**
   * The runtime's record of running the call, where the format keeps one apart from its result. Absent where it keeps
   * none (Claude Code), which is no claim either way.
   */
  readonly execution?: Execution;
  /** The turn of its agent the call belongs to, by the turn's own id where the format records one; never inferred. */
  readonly turnId?: string;
  /** Absent when there is no result to point at - which is one of the ways `outcome` becomes `unknown`. */
  readonly result?: EventResult;
  readonly evidence: EvidenceRef;
  readonly completeness: Completeness;
}

export interface EventResult {
  /**
   * agentwhy's own hook swapped a key in this result for the placeholder before the AI read it, and the record says so
   * (`2026-11-05-a-key-in-what-it-read.md` KR6). So the placeholder here is agentwhy's, and no value of anything.
   */
  readonly keysHidden?: boolean;
  /** WK7: the write this answers was agentwhy's check's to stop, or put the placeholder over a key; see `KeyWrite`. */
  readonly keyWrite?: KeyWrite;
  /**
   * The result as written in the record. **Raw content**, under the same rule as `input`.
   *
   * When the output was spilled to a file, this is the notice pointing at that file - **not** the output. A
   * consumer that scans results for evidence must treat a spilled result as content it has not seen, which is
   * what `outcome: 'unknown'` and the `spilled-result-missing` gap say when the file is gone.
   */
  readonly content?: string;
  /**
   * What the call's one command printed, where its result carries that text whole but wrapped - Codex's cell returns it
   * as the escaped `output` of a result object (`what-codex-wrote` §2.16, XD11). Read where a reader needs the lines as
   * printed: the names a loop over a listing printed (`2026-10-09-the-file-not-its-name.md` FN17 as amended 2026-10-11).
   * Absent where `content` is that text itself, or the result holds no one command's text.
   */
  readonly printedText?: string;
  /**
   * What the script cell that ran this call returned, every string of it read through (`2026-10-11-the-file-by-its-text.md`
   * CT9): a Codex panel cell's text, no one command's where it ran several or built them while it ran. Read for a private
   * file's own lines alone - which file the cell showed - never for a name, a value or what one command printed.
   */
  readonly cellText?: string;
  /** See `ResultError`: the runtime marked this result an error. Absent where it did not, or the format keeps no such mark. */
  readonly failed?: ResultError;
  /** The marker that made this a blocked call, in the provider's vocabulary, when there was one. */
  readonly denialKind?: string;
  /** Who refused it, where the marker is one the adapter knows (WS2). Absent on a call nothing refused. */
  readonly refusedBy?: RefusalSource;
  /**
   * The result says only that the call started work elsewhere. What the work produced is not in it: it arrives later as
   * a delivered report, or not at all (`2026-09-15-where-the-value-went.md` R5).
   */
  readonly launchNotice?: boolean;
  /** Which stage of the output this is. Only `model` is content the calling agent is known to have received. */
  readonly stage: OutputStage;
  /** Whether `content` holds all of that stage (`ContentCompleteness`). */
  readonly completeness: ContentCompleteness;
  readonly evidence: EvidenceRef;
}
