// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import type { ContentFingerprints } from '../../core/access/content-fingerprints.ts';
import type { FingerprintSource } from '../private-files/project-fingerprints.ts';
import type { Policy } from '../../core/policy/policy.ts';
import type { SessionModel } from '../../core/session-model.ts';
import { join } from 'node:path';
import { HOME_PREFIX, HOOK_INPUT, STOP, SUBAGENT_STOP, USER_PROMPT_SUBMIT } from '../../adapter/claude-code/contract/hooks.ts';
import { SETTINGS_FILES } from '../../adapter/claude-code/contract/settings.ts';
import { everywhereWatchEvents, pinnedOlderThan, pinnedVersions, runsKeySwap, runsOwnWatch, runsOwnWatchOn, watchInvocation, watchInvocationsOn } from '../../adapter/claude-code/settings/hook-entries.ts';
import { blockNotice, chatNotice, terminalNotice } from '../../adapter/claude-code/hooks/hook-output.ts';
import { copyPresent, withoutGoneCopies } from '../../adapter/claude-code/settings/copy-present.ts';
import type { DirectoryReader } from '../../ports/directory-reader.ts';
import { copyOf } from '../../shared/agentwhy-copy.ts';
import { isOlder } from '../../shared/plain-version.ts';
import { parseJsonObject, type JsonObject } from '../../shared/json.ts';
import { parseStopInput, type FinishedTurn } from '../../adapter/claude-code/hooks/stop-input.ts';
import { parseSubagentStopInput, type FinishedAgent } from '../../adapter/claude-code/hooks/subagent-stop-input.ts';
import { withLateMessage } from '../../core/late-message.ts';
import type { ProjectRoot } from '../../core/project-root.ts';
import type { Redacted } from '../../core/redaction/redacted.ts';
import type { Redactor } from '../../core/redaction/redactor.ts';
import type { SessionSource } from '../../core/session-source.ts';
import type { AgentwhyInvocation } from '../../ports/agentwhy-invocation.ts';
import type { AlertStore, RememberedAlert, SessionCounts } from '../../ports/alert-store.ts';
import { FileAccessError } from '../../ports/file-access-error.ts';
import type { FileReader } from '../../ports/file-reader.ts';
import type { Notifier } from '../../ports/notifier.ts';
import type { TextInput } from '../../ports/text-input.ts';
import type { Renderer } from '../../shared/renderer.ts';
import { buildReport } from '../build-report.ts';
import type { ReportModel } from '../report-model.ts';
import type { TellListPaths } from '../private-files/tell-lists.ts';
import { choosePolicy, projectOfSettings, type PolicyChoice } from '../choose-policy.ts';
import { rulesOfConversation } from '../rules-elsewhere.ts';
import { ownInvocations } from '../own-checks.ts';
import { withProjects } from '../../core/policy/another-project.ts';
import { alertOf, alerts, DEFAULT_THRESHOLD, type AgentAlert, type AlertThreshold } from './agent-alert.ts';
import {
  DEFAULT_CHANNELS,
  DEFAULT_CLEAN,
  DEFAULT_CLEAN_EVERYWHERE,
  DEFAULT_LANG,
  DEFAULT_SAID_AS,
  langOfLocale,
  type CleanMode,
  type NoticeChannel,
  type NoticeLang,
  type SaidAs,
} from './notice-choices.ts';
import { CLAUDE_CODE_REQUESTS, reportCommand, type AgentRequests } from './render/instruction-words.ts';
import { preferencesFor, readPreferences } from './preferences.ts';
import { NOTICE_TITLE, withTitle, type WayIn } from './render/notice-words.ts';
import type { KeysSeen, ReadKind, WatchNotice } from './watch-notice.ts';
import { keysSeenIn } from './keys-seen.ts';
import { toDoItems } from '../render/report-page/to-do.ts';
import { openRequest, updateRequest, type OpenRequest } from '../../core/message/open-request.ts';
import { OPEN_FROM_CHAT_SINCE, WAIT_MS, type ChatOpener } from '../../open-from-chat/open-from-chat.ts';
import { UPDATE_FROM_CHAT_SINCE, type ChatUpdater } from '../../open-from-chat/update-from-chat.ts';
import { openFromChatIn } from '../../open-from-chat/where-it-works.ts';
import { runsAgentwhy } from '../start/settings-files.ts';
import { parseUserPromptSubmitInput } from '../../adapter/claude-code/hooks/user-prompt-submit-input.ts';
import type { MessageToCheck } from '../../core/message/keys-to-tell.ts';
import type { MessageCheck } from '../../message-check/key-message-check.ts';
import { entryPointNamed } from '../../adapter/claude-code/discovery/transcript-tail.ts';
import type { EntryPoint } from '../../core/entry-point.ts';

// Where they live now: both the notice and the preferences that choose it name them, and neither owns the other.
export { CLEAN_MODES, DEFAULT_CHANNELS, DEFAULT_CLEAN, DEFAULT_CLEAN_EVERYWHERE, NOTICE_CHANNELS, type CleanMode, type NoticeChannel } from './notice-choices.ts';

/**
 * The most a hook input is read to. The documented input is a few paths and the agent's last message; a megabyte of
 * message is already unusual, and past this the input is not held at all.
 */
const MAX_INPUT_BYTES = 16 * 1024 * 1024;

/**
 * What was last said about the session's own agent, kept under a name no agent has
 * (`the-agent-nobody-watches.md` R6): `alertOf` reads the whole transcript, so a value read in one turn is still
 * there in the next, and without this the same line would arrive after every turn for the rest of the session.
 */
const OWN_REACH_SAID = 'session:said';

/**
 * What the session has had said about it so far, kept under names no agent has, the way `OWN_REACH_SAID` is
 * (`the-agent-tells-you.md` R6, R7). `Stop` leaves them all where they are while it reads (B4j): a turn that finds
 * nothing new still has to know what earlier turns found, or a clean line would say "nothing reached" over a session
 * holding a value.
 */
const SESSION_COUNTS = 'session:counts';

/** That a clean line has been said once already, for the mode that says it once (R4). */
const CLEAN_SAID = 'session:clean';

/** That an unreadable preferences file has been said already: once a session, never after every turn (R24). */
const PREFERENCES_SAID = 'session:preferences';

/** That an agent which kept no record has been said already: once a session (`when-an-agent-finishes.md` R4a). */
const NO_RECORD_SAID = 'session:no-record';

/**
 * The ways into Claude Code that have a person reading, as `CLAUDE_CODE_ENTRYPOINT` names them - measured on the
 * terminal and on the editor extension (B9e2). `sdk-cli`, which is `claude -p`, is left out on purpose, and so is
 * any name this version has not seen. `claude-desktop`, the Claude desktop app, was measured too (B9e3): the agent's
 * message is shown there in the open, under folded rows for the hook's own words.
 */
const ATTENDED: readonly string[] = ['cli', 'claude-vscode', 'claude-desktop'];

/**
 * Where the first quiet turn of a session is said by the agent as well as the line (R5, amended 2026-10-02 by the
 * maintainer): the Claude desktop app, which folds the line away (B9e3), and the VS Code extension, a flow the
 * maintainer wants the same. Not the terminal, where the line is in the open under the reply.
 */
const CLEAN_SAID_BY_AGENT: readonly string[] = ['claude-desktop', 'claude-vscode'];

/** The records the display keeps about the session itself. None of them is an agent, and none is ever counted as one. */
const KEPT_NAMES: readonly string[] = [OWN_REACH_SAID, SESSION_COUNTS, CLEAN_SAID, PREFERENCES_SAID, NO_RECORD_SAID];

/**
 * What reading the session's own agent came to: a finding, a private file opened that the person did not ask to hear
 * about, nothing found, or no reading at all. The last three are kept apart on purpose - "nothing was opened",
 * "something was opened and not said" and "nothing was looked at" are different sentences, and only the first may be
 * said to a person as a clean turn.
 */
type OwnReach =
  | {
      readonly kind: 'alert';
      readonly alert: RememberedAlert;
      /**
       * The protected files the session reached, as the report shows them - relative to the project, redacted like
       * every path the report holds. Held for this one run, for the instruction R12 allows a path in, and never
       * written to the store, which keeps levels and counts and nothing that says which file (R7).
       */
      readonly files: readonly Redacted[];
      /**
       * What those files held, as the report's to-do list says (`the-chat-says-what-the-report-says.md` S1, S6): keys, a
       * template or private data - or `told`, every one a file the person lets their AI read (F57). The words and what
       * the agent is asked to say are that kind's. A reach without a value (`reached`, said only where asked for) is
       * `opened` where the record shows a read, and `named` where it holds the file's name alone (CX10).
       */
      readonly found: Found;
      /** HR3: the helpers whose reads this alert says, so their own kept alerts are not said beside it. */
      readonly helpers?: readonly string[];
    }
  /** Reached under a threshold that does not say it (`the-agent-tells-you.md` R6a): not said, and not clean either. */
  | { readonly kind: 'unsaid' }
  /**
   * `keys`: what the conversation's tools returned of keys, where the project hides them (KR11), asked only by the line that
   * says it, since it reads every result of the conversation.
   */
  | { readonly kind: 'nothing'; readonly keys?: () => Promise<KeysSeen | undefined> }
  | { readonly kind: 'not-looked' };

/** What a finding is said as, and which of the agent's requests says it (`AgentRequests`). */
type Found = ReadKind | 'told' | 'helperTold' | 'named' | 'opened' | 'blocked';

/**
 * How many protected files the conversation came across by name alone, where that is all it did to any of them
 * (`the-chat-says-what-the-report-says.md` S20, `name`): read from the tally the row climbs, so the line says what the
 * row says - "Only saw a name". Nothing where a file's text reached an agent, a program opened one, or an attempt has no
 * known end: those keep the `reached` line, S20's `unknown` half waiting on an alert that says an attempt at all.
 */
function namesOnly(report: ReportModel): number | undefined {
  const { tally } = report;
  const more = tally.contentsSeen > 0 || (tally.filesRead ?? 0) > 0 || (tally.filesOpened ?? 0) > 0 || tally.unknownAttempts > 0;
  return more || tally.filesReached === 0 ? undefined : tally.filesReached;
}

/**
 * The protected files a rule kept from the conversation, where that is what its row says - "Stopped": read from the
 * tally the row climbs, so nothing of a file's text reached an agent, no program opened one, no attempt has an end the
 * record does not give, and a rule refused every attempt (WS5). `own` the ones the session's own agent was kept from,
 * which it may be asked to say (R12b); `all` every one, which the line counts. Nothing where any of that does not hold.
 */
function stoppedFrom(report: ReportModel): { readonly all: readonly Redacted[]; readonly own: readonly Redacted[] } | undefined {
  const { tally } = report;
  const more = tally.contentsSeen > 0 || (tally.filesRead ?? 0) > 0 || (tally.filesOpened ?? 0) > 0 || tally.unknownAttempts > 0;
  if (more || tally.refusedAttempts === 0 || tally.refusedByOthers !== undefined) return undefined;
  const stops = report.stories.filter((story) => story.outcome === 'blocked');
  const all = [...new Set(stops.map((story) => story.path))];
  const own = [...new Set(stops.filter((story) => story.agentIndex === report.graph.main.index).map((story) => story.path))];
  return all.length === 0 ? undefined : { all, own };
}

/** WS5: remembered with the alert, so the turn's own line knows a rule did not refuse everything it counts. */
function notByRule(alert: AgentAlert): { readonly notByRule?: true } {
  return alert.level === 'refused' && alert.refusedByOthers !== undefined ? { notByRule: true } : {};
}

/**
 * What the session had said about it before, plus what is being said now. Levels only, never what they were about. A
 * value from a file the person lets their AI read is counted apart: a later quiet turn must not call it a key (F57a).
 * Names seen alone are counted apart too (S20): the line said there was nothing to do, and "earlier your AI opened a
 * private file" would say otherwise - but it was said, so a later quiet turn is not the conversation's first.
 */
function countedWith(before: SessionCounts | undefined, saying: readonly RememberedAlert[]): SessionCounts {
  const told = (before?.told ?? 0) + saying.filter((alert) => alert.told === true).length;
  const data = (before?.data ?? 0) + saying.filter((alert) => alert.level === 'value' && alert.data === true).length;
  const named = (before?.named ?? 0) + saying.filter((alert) => alert.level === 'reached' && alert.named === true).length;
  const stopped = (before?.stopped ?? 0) + saying.filter((alert) => alert.stopped === true).length;
  return {
    values: (before?.values ?? 0) + saying.filter((alert) => alert.level === 'value' && alert.told !== true && alert.data !== true).length,
    reached: (before?.reached ?? 0) + saying.filter((alert) => alert.level === 'reached' && alert.told !== true && alert.named !== true).length,
    ...(told > 0 ? { told } : {}),
    ...(data > 0 ? { data } : {}),
    ...(named > 0 ? { named } : {}),
    ...(stopped > 0 ? { stopped } : {}),
  };
}

/** Whether a session has had anything said about it: a key, a private file opened, one it lets it read, names, or a stop. */
function anythingSaid(counts: SessionCounts): boolean {
  return counts.values > 0 || counts.reached > 0 || (counts.told ?? 0) > 0 || (counts.data ?? 0) > 0 || (counts.named ?? 0) > 0 ||
    (counts.stopped ?? 0) > 0;
}

/**
 * What the hook's own command line asked for. Every choice is optional, because a flag that was not written is not a
 * choice: it leaves the answer to what the person set (R22-R25), and only then to the built-in default. A flag that
 * *was* written wins over both - someone who put it in a hook command meant it.
 */
export interface WatchOptions extends PolicyChoice {
  /**
   * The computer's `watch`, from the person's own Claude Code settings (`protected-everywhere` GD23): it runs in every
   * project, and says nothing in one whose own settings run `watch`, which watches the same turn.
   */
  readonly everywhere?: boolean;
  /**
   * `2026-10-15-agentwhy-as-a-plugin.md` AP5: this is the agentwhy plugin's copy of the computer's `watch`. Claude Code runs
   * a plugin's hook beside the same hook in a settings file, both at once, so where the person's own settings run the
   * computer's `watch` too, this copy says nothing and that one speaks.
   */
  readonly plugin?: boolean;
  readonly on?: AlertThreshold;
  readonly channels?: readonly NoticeChannel[];
  readonly clean?: CleanMode;
  readonly say?: SaidAs;
}

/** The same choices with every question answered: what the run actually does. */
interface Settled extends PolicyChoice {
  readonly on: AlertThreshold;
  readonly channels: readonly NoticeChannel[];
  readonly clean: CleanMode;
  /** How a value in the conversation is said: the line, or by the session's own agent (R8). */
  readonly say: SaidAs;
  /** The language a clean line is written in (R29). */
  readonly lang: NoticeLang;
  /** The preferences file exists and could not be read, which is said once a session and never again (R24). */
  readonly preferencesUnusable: boolean;
  /** The folder the hook input names - where the session runs, and the folder macOS lets this run read (V10b, RX4). */
  readonly folder?: string;
  /** RO7 (`open-agentwhy-from-the-chat`): how this run's lines send the reader to agentwhy's page. */
  readonly wayIn: WayIn;
}

export interface WatchResult {
  readonly notice: WatchNotice;
  /** What the hook prints: one JSON object, or nothing. */
  readonly output: string;
}

export interface WatchUseCase {
  run(options: WatchOptions): Promise<WatchResult>;
  /** Shows a notice made elsewhere - the command's own, about arguments it cannot use - on the same channels. */
  announce(notice: WatchNotice, channels: readonly NoticeChannel[], plugin?: boolean): Promise<WatchResult>;
}

export interface SubagentWatchDependencies {
  /** The lists of files a person asked only to be told about (F57), read with the policy wherever it is chosen. */
  readonly tell?: TellListPaths;
  readonly source: SessionSource;
  readonly files: FileReader;
  /** The project's private files known by their text (`2026-10-11-the-file-by-its-text.md` CT8): the chat says what the row says. */
  readonly fingerprints?: FingerprintSource;
  /** Where the hook input arrives. */
  readonly input: TextInput;
  /** A fresh redactor per run, as `report` has: its salt belongs to this one reading. */
  readonly createRedactor: (projectRoot: ProjectRoot) => Redactor;
  /** The notice in words. */
  /** A notice in words, for the way to agentwhy's page that works where it is said (`open-agentwhy-from-the-chat` RO7). */
  readonly words: (wayIn: WayIn) => Renderer<WatchNotice>;
  readonly notifier: Notifier;
  readonly home: string;
  /** What is kept between the hook that finds an alert and the hook that says it (R6, R7). */
  readonly store: AlertStore;
  /** Where this person's answers about being told are kept: outside every project, and read on every run (R22, R25). */
  readonly preferencesPath: string;
  /**
   * Which way into Claude Code ran this hook (`CLAUDE_CODE_ENTRYPOINT`), or absent where nothing said. The hook
   * input carries no such field (B9e); the environment does (B9e2), and it is what R14 rests on.
   */
  readonly entryPoint?: string;
  /** The system's locale, for a person who chose no language: `pl_PL.UTF-8` writes the line in Polish (R29). */
  readonly locale?: string;
  /**
   * The project the hook runs for (`CLAUDE_PROJECT_DIR`), whose settings say how the hook runs agentwhy - and so how
   * the agent is asked to (R18). Absent where nothing said.
   */
  readonly projectDirectory?: string;
  /** How this process runs agentwhy, for where the project's settings do not say (`a-hook-runs-what-you-ran.md` J6). */
  readonly invocation: AgentwhyInvocation;
  /**
   * `2026-11-25-what-a-hook-runs.md` WR10: where a copy of agentwhy a hook runs is looked for - one that is gone checks nothing,
   * so no copy steps aside for it. Absent: every hook is read as its text says, as before.
   */
  readonly directories?: DirectoryReader;
  /**
   * What differs where the hook is another AI's (`2026-10-02-codex-says-it-too.md`): how its `Stop` is read, who reads
   * the session, what it stopped, what its agent is asked and in which language. Absent: Claude Code's, as measured.
   */
  readonly turnFormat?: TurnFormat;
  /**
   * `2026-11-01-a-key-in-your-message.md` PKD9: the same hook, run on `UserPromptSubmit` as well, stops a person's message
   * holding a key before the AI gets it. Absent: that event is answered with nothing.
   */
  readonly messages?: MessageCheck;
  /** `2026-11-24-open-agentwhy-from-the-chat.md` RO2: what opens agentwhy's page for a person who asked. Absent: nobody does. */
  readonly opens?: ChatOpener;
  /**
   * `2026-11-25-update-agentwhy-from-the-chat.md` UF2: what fetches the newest agentwhy for a person who wrote *update agentwhy*.
   * Absent: nobody does.
   */
  readonly updates?: ChatUpdater;
  /**
   * UFD6: what the 15 s of *update agentwhy* are counted by, from the phrase matched. Absent: nothing is counted, and the fetch is
   * given the whole of them.
   */
  readonly clock?: () => number;
}

/** What a person's whole message asked of agentwhy: its page, a conversation's report, or the newest release (RO1, UF1). */
type ChatRequest = OpenRequest | 'update';

/** A phrase matched, and the message it was read from - read once (`#chatRequest`). */
interface ChatAsked {
  readonly request: ChatRequest;
  readonly message: MessageToCheck;
}

/** Who reads a session: whether the agent may be asked to speak (R14), and to say the first quiet turn (R5, SW8). */
export interface SessionReader {
  readonly attended: boolean;
  readonly quietSaidByAgent: boolean;
  /** The app folds the turn's answer away when a block arrives (Codex's desktop app, CXB5): the request asks it back. */
  readonly foldsTurn?: boolean;
  /**
   * The app shows a Stop hook's line: Claude Code's apps do, folded or in the open, and so does Codex's terminal app;
   * Codex's desktop app (CXB4) and VS Code panel (CXB7) show a block alone. Absent, it is shown. Where it is not, a reach
   * the person asked to hear of is asked of the agent instead (`codex-says-it-too` CX10), or it reaches nobody.
   */
  readonly showsLine?: boolean;
}

/** One AI's end of a turn, where it is not Claude Code's (`2026-10-02-codex-says-it-too.md` CX1-CX7). */
export interface TurnFormat {
  readStop(text: string): { readonly turn: FinishedTurn } | { readonly unusable: string };
  /** CX4: who reads it, from the session's own record. */
  readerOf(turn: FinishedTurn): Promise<SessionReader>;
  /** RO3 (`open-agentwhy-from-the-chat`): who reads the conversation a message was written in. */
  readerOfPrompt(text: string): Promise<SessionReader>;
  /** RO4: the set-up project a message was written in, if any. */
  projectOf(text: string): Promise<string | undefined>;
  /** CX2: the commands agentwhy stopped in this turn - said first, and alone. */
  stoppedIn(text: string): Promise<readonly { readonly path: string }[]>;
  /** CX3: what the agent is asked, in the person's language, since this AI shows the request whole. */
  readonly requests: AgentRequests & { stopped(paths: readonly string[], lang: NoticeLang, foldsTurn?: boolean): string };
  /** CX6: the key `start --session` lists this session under. */
  sessionKey(sessionId: string): string;
  /** CX5: the project's rules, found from where the hook ran, where no flag named them. */
  settingsFor(text: string): Promise<string | undefined>;
  /** PKD9: this AI's `UserPromptSubmit` input as the message a check reads, or nothing where the input is another event. */
  readPrompt(text: string): { readonly message: MessageToCheck } | { readonly unusable: string };
  /** PK11: the app this AI's conversation is held in, from its own record - asked of a refused first message alone. */
  heldIn(text: string): Promise<EntryPoint | undefined>;
  /**
   * CX9: whether this AI is watched where the turn ran - a project the person set up holds the hook's file above the
   * turn's folder. A hook installed at the user level fires for every conversation on the computer, including the
   * app's own scratch folders (CXB6), and there agentwhy says nothing: nobody asked for that folder to be watched.
   */
  watchedHere(text: string): Promise<boolean>;
  /**
   * `2026-11-09-codex-hides-keys.md` CHO4: whether the project of the folder the turn ran in hides keys from its AI - the one
   * switch, asked as this AI's own hook asks it. Absent: never, and the line is what it was (KR10).
   */
  keysHiddenAt?(folder: string): Promise<boolean>;
}

/** WR10: where no reader is given, no copy is found there - nothing is vouched for from a guess. */
const NOTHING_THERE: DirectoryReader = {
  kindOf: async (path) => { throw new FileAccessError('not-found', path); },
  list: async (path) => { throw new FileAccessError('not-found', path); },
  modifiedAt: async (path) => { throw new FileAccessError('not-found', path); },
};

/**
 * `agentwhy watch`: one finished agent, read the way `report` reads a session, and one notice about it
 * (`specs/2026-09-16-when-an-agent-finishes.md`). Every way it can fail to look is a notice saying so - never an
 * exception and never silence - because a hook that failed quietly reads exactly like an agent that did nothing.
 */
export class SubagentWatch implements WatchUseCase {
  readonly #dependencies: SubagentWatchDependencies;

  constructor(dependencies: SubagentWatchDependencies) {
    this.#dependencies = dependencies;
  }

  /**
   * One hook run, whichever event it was. `Stop` says what the turn remembered; anything else is read as the
   * `SubagentStop` this command began as. The event is read from the input rather than from a flag (R5), because
   * the first attempt at measuring this put the probe on the wrong event and nothing ran at all.
   */
  async run(options: WatchOptions): Promise<WatchResult> {
    const text = await this.#dependencies.input.readAll(MAX_INPUT_BYTES);
    if (text === undefined) return this.announce({ kind: 'not-checked', reason: 'input' }, options.channels ?? DEFAULT_CHANNELS, options.plugin);

    const format = this.#dependencies.turnFormat;
    // PK7: a person's message steps aside only for a copy that runs on that event too - a project, or a person's own
    // computer-wide `watch`, set up before the event was written checks no message, and nothing else would.
    const promptEvent = parseJsonObject(text)?.[USER_PROMPT_SUBMIT.fields.event] === USER_PROMPT_SUBMIT.event ? USER_PROMPT_SUBMIT.event : undefined;
    // RO1, UF1: the phrase is matched before any file is read, and UFD6's 15 s are counted from here.
    const asked = promptEvent === undefined ? undefined : this.#chatRequest(text);
    const started = asked === undefined ? undefined : this.#dependencies.clock?.();
    // GD23: one turn is never alerted twice - a project that runs its own `watch` is watched by it, under its own rules.
    // AP5: one turn is never said twice - the plugin's copy steps aside for the person's own.
    if (options.everywhere === true && format === undefined &&
      ((await this.#watchesItself(directoryIn(text), promptEvent)) || (options.plugin === true && (await this.#personWatchesEverywhere(promptEvent))))) {
      // RO2, UF2: a copy pinned to a release before the phrase checks the message and cannot answer it, so this one does that
      // alone - asked only of a phrase, against the release that first answers that phrase. A message that is none reads nothing more.
      if (asked === undefined) return { notice: { kind: 'quiet' }, output: '' };
      const since = asked.request === 'update' ? UPDATE_FROM_CHAT_SINCE : OPEN_FROM_CHAT_SINCE;
      if (await this.#answersThePhrase(directoryIn(text), options, since)) return { notice: { kind: 'quiet' }, output: '' };
      // UFD9: every copy ahead runs a release before the phrase, so this one answers for it.
      return { notice: { kind: 'quiet' }, output: await this.#answered(text, options, asked, started, true) };
    }

    // PKD9: a person's message, before it is sent - stopped where it holds a key, and silent in every other case, a
    // failure included (PK6, PKD5): a check that could not run must not cost a person the message, nor a line under it.
    // An input of this event it cannot use is no `Stop` either, and is answered with nothing. The person's choices are
    // read only to word a refusal: most messages hold no key.
    if (promptEvent !== undefined) {
      const prompt = format === undefined ? parseUserPromptSubmitInput(text) : format.readPrompt(text);
      if (!('message' in prompt)) return { notice: { kind: 'quiet' }, output: '' };
      const lang = async () => (await this.#settle(options, directoryIn(text))).lang;
      // PK11: Claude Code tells a hook its way in; Codex's is the rollout's first line. Asked only of a first message refused.
      const entryPoint = this.#dependencies.entryPoint;
      const heldIn = format === undefined
        ? async () => (entryPoint === undefined ? undefined : entryPointNamed(entryPoint))
        : () => format.heldIn(text);
      const checked = (await this.#dependencies.messages?.answer(prompt.message, lang, heldIn).catch(() => '')) ?? '';
      // RO5: what is kept from an earlier refusal is said first. A message that is refused is no phrase (RO1), so never both.
      const answered = asked === undefined ? '' : await this.#answered(text, options, asked, started, false);
      const output = [checked, answered].filter((part) => part !== '').join('\n\n');
      return { notice: { kind: 'quiet' }, output };
    }

    // Where the session runs decides which project's answers apply, and it is on every input this hook is given.
    const settled: Settled = { ...(await this.#settle(options, directoryIn(text))), wayIn: await this.#wayIn(text, options) };

    // CX2, CK13: a command agentwhy stopped this turn is the turn's message, and nothing else is asked of the agent. Looked
    // for before the turn is read: it needs the turn and its rollout alone, as the Stop hook it replaced did, so a `Stop`
    // without a session id (CKB12) still says it. Its continuation finds nothing.
    if (format !== undefined) {
      const stopped = await format.stoppedIn(text);
      if (stopped.length > 0) {
        const paths = [...new Set(stopped.map((one) => one.path))];
        const folds = await this.#answerAskedBack(format, text, settled);
        return { notice: { kind: 'quiet' }, output: blockNotice(format.requests.stopped(paths, settled.lang, folds), '') };
      }
      // CX9, after the refusals: a command agentwhy refused is said wherever the hook ran, but outside a project the
      // person set up, nothing else is - a user-level hook fires in every conversation, the app's scratch folders too.
      if (!(await format.watchedHere(text))) return { notice: { kind: 'quiet' }, output: '' };
    }
    const stop = format === undefined ? parseStopInput(text) : format.readStop(text);
    if (!('unusable' in stop)) return this.#sayWhatTheTurnFound(stop.turn, await this.#rulesFor(settled, text));
    // CX1, §4 of its specification: another AI's hook says what `Stop` says, and nothing for any other event.
    if (format !== undefined) return { notice: { kind: 'quiet' }, output: '' };

    const { notice, agent } = await this.#noticeFor(text, settled);
    if (await this.#saidBefore(notice, agent)) return { notice: { kind: 'quiet' }, output: '' };
    await this.#remember(notice, agent, settled);
    return this.#announced(notice, settled.channels, settled.wayIn);
  }

  /** CT8: the same evidence the report reads, for the same root and policy. */
  async #fingerprintsOf(projectRoot: ProjectRoot, policy: Policy): Promise<{ readonly fingerprints?: ContentFingerprints }> {
    const fingerprints = await this.#dependencies.fingerprints?.of(projectRoot, policy);
    return fingerprints === undefined ? {} : { fingerprints };
  }

  /**
   * `2026-10-12-the-whole-answer-after-a-stop.md` WA1-WA3: whether a stopped command's request asks the answer back -
   * only in an app that folds the turn away (CXB5), and only where no key and no private data reached the conversation,
   * every value traced being from a file the person tracks, as told's repeat carries. The whole conversation, not the
   * turn: an answer may repeat what an earlier turn read. A `Stop` naming no session (CKB12), a reader that cannot be
   * read, or a conversation that cannot be looked at keeps the one short sentence - what cannot be read is never taken
   * for clean.
   */
  async #answerAskedBack(format: TurnFormat, text: string, settled: Settled): Promise<boolean> {
    const stop = format.readStop(text);
    if ('unusable' in stop) return false;
    if ((await format.readerOf(stop.turn)).foldsTurn !== true) return false;
    const read = await this.#reportOf(stop.turn, await this.#rulesFor(settled, text));
    if (read === undefined) return false;
    const told = toldFiles(read.report);
    return valuesFrom(read.report).every((path) => told.has(path));
  }

  /**
   * An agent that kept no record is said once a session (R4a). The Claude desktop app finishes one after many of its
   * turns (B4g), and the same sentence after each is a line a person learns to skip. Said once is still said
   * (invariant 4), and recorded before it is said, so a hook that fires again stays quiet - and so does one that fires
   * at the same moment, or while the turn's `Stop` is still reading the conversation (B4j). A session the input does not
   * name has no "once", and hears it every time.
   */
  async #saidBefore(notice: WatchNotice, agent: FinishedAgent | undefined): Promise<boolean> {
    if (notice.kind !== 'no-record' || agent?.sessionId === undefined) return false;
    return !(await this.#dependencies.store.rememberOnce(agent.sessionId, { agentId: NO_RECORD_SAID, level: 'no-record', words: '' }));
  }

  /**
   * CX5: where the hook is another AI's and no flag named the rules, the project's own, found from where it ran - the
   * rules Claude Code's hooks read there, so one list is read by both (CK2).
   */
  async #rulesFor(settled: Settled, text: string): Promise<Settled> {
    const format = this.#dependencies.turnFormat;
    if (format === undefined || settled.policyPath !== undefined || settled.settingsPath !== undefined) return settled;
    const settingsPath = await format.settingsFor(text);
    return settingsPath === undefined ? settled : { ...settled, settingsPath };
  }

  /**
   * One question at a time, in the order R24 sets: the flag if it was written, then this project's answer, then this
   * person's, then what this tool does when nobody has said anything. A file that cannot be read answers nothing and
   * is remembered as unusable - the run still happens, on the built-in answers, because a hook that refused to work
   * over a settings file is a hook that stops watching.
   */
  async #settle(options: WatchOptions, directory: string | undefined): Promise<Omit<Settled, 'wayIn'>> {
    const { files, preferencesPath } = this.#dependencies;
    const read = readPreferences(await textOf(files, preferencesPath));
    const chosen = read.kind === 'read' ? preferencesFor(read.preferences, directory) : {};

    return {
      ...options,
      on: options.on ?? chosen.on ?? DEFAULT_THRESHOLD,
      // GD23: the computer's own run is quiet about a quiet turn unless asked; a project's own says it once.
      clean: options.clean ?? chosen.clean ?? (options.everywhere === true ? DEFAULT_CLEAN_EVERYWHERE : DEFAULT_CLEAN),
      channels: options.channels ?? chosen.notify ?? DEFAULT_CHANNELS,
      say: options.say ?? chosen.say ?? DEFAULT_SAID_AS,
      // Chosen on the page or with `notify --lang`, then the system's, then English: never a flag, since no hook
      // command line has one.
      lang: chosen.lang ?? langOfLocale(this.#dependencies.locale) ?? DEFAULT_LANG,
      preferencesUnusable: read.kind === 'unusable',
      ...(directory === undefined ? {} : { folder: directory }),
    };
  }

  /**
   * RO7 (`2026-11-24-open-agentwhy-from-the-chat.md`): the plugin's copy names the report as the plugin opens it (APO7);
   * else the phrase, where this AI answers it and a person is known to be reading (RO3); else Claude Code's line names
   * the command this hook is run with, and Codex's none (CX6).
   */
  async #wayIn(text: string, options: WatchOptions): Promise<WayIn> {
    if (options.plugin === true) return { kind: 'plugin' };
    const { files, home, invocation, projectDirectory, turnFormat: format } = this.#dependencies;
    if (await this.#attended(text)) {
      // WR10: Codex's check that runs a copy answers the phrase only where that copy is there, with this run's Node.
      const copies = { directories: this.#dependencies.directories ?? NOTHING_THERE, node: await invocation.copyNode() };
      const here = await openFromChatIn({ files, home, invoke: await invocation.find(), plugin: false, copies }, projectDirectory ?? directoryIn(text)).catch(() => undefined);
      if (format === undefined ? here?.claudeCode : here?.codex) return { kind: 'phrase' };
    }
    return format === undefined ? { kind: 'command', command: await this.#invocation() } : { kind: 'none' };
  }

  /** RO3: a person is known to be reading this conversation - the one test for saying the phrase and for answering it. */
  async #attended(text: string): Promise<boolean> {
    const { turnFormat: format, entryPoint } = this.#dependencies;
    if (format !== undefined) return (await format.readerOfPrompt(text)).attended;
    return entryPoint !== undefined && ATTENDED.includes(entryPoint);
  }

  async announce(notice: WatchNotice, channels: readonly NoticeChannel[], plugin?: boolean): Promise<WatchResult> {
    return this.#announced(notice, channels, plugin === true ? { kind: 'plugin' } : { kind: 'command', command: await this.#invocation() });
  }

  async #announced(notice: WatchNotice, channels: readonly NoticeChannel[], wayIn: WayIn): Promise<WatchResult> {
    const words = this.#dependencies.words(wayIn).render(notice);
    // The system notification is shown by this process; whether it was accepted changes nothing a hook could act on.
    if (words !== '' && channels.includes('os')) await this.#dependencies.notifier.notify(NOTICE_TITLE, words);
    return { notice, output: channels.includes('terminal') ? terminalNotice(NOTICE_TITLE, words) : '' };
  }

  /**
   * At `Stop`: what the turn's delegated agents left behind, and what the session's own agent reached itself - the
   * one agent with no `SubagentStop` of its own (`the-agent-nobody-watches.md` R2). Said once, and then not again
   * unless it changes.
   */
  async #sayWhatTheTurnFound(turn: FinishedTurn, options: Settled): Promise<WatchResult> {
    const format = this.#dependencies.turnFormat;
    // Taking clears the store, so a run that cannot show the words must not take them: they are shown as the line in the
    // conversation, or as a system notification (`when-an-agent-finishes.md` R15a).
    const chat = options.channels.includes('chat');
    if (!chat && !options.channels.includes('os')) return { notice: { kind: 'quiet' }, output: '' };

    // What is said once a conversation is remembered under the conversation, which is the session: a thread Codex continues
    // in a second file keeps its id (XD10). CX8 as amended 2026-10-10: no longer the threads Codex titled alike - the
    // maintainer asked one question in the desktop app and the terminal, Codex titled both the same, and the second to
    // finish heard nothing of the tracked file it had read, the first having been told.
    const conversation = turn.sessionId;
    const { store } = this.#dependencies;
    const own = await this.#ownReach(turn, options);
    const reach = own.kind === 'alert' ? own.alert : undefined;

    // Taken once the conversation is read, which takes seconds on a long one, and only what the turn says: what was said
    // once stays where it is. Cleared before the reading and written back after, it was not there for a helper that
    // finished in between, and "once per chat" was said at the end of every such turn; and a run that was ended while it
    // read took with it what was said and what nobody had been told yet (B4j).
    const remembered = await store.take(conversation, KEPT_NAMES);
    const kept = new Map(remembered.map((alert) => [alert.agentId, alert]));
    const said = kept.get(OWN_REACH_SAID);
    const delegated = remembered.filter((alert) => !KEPT_NAMES.includes(alert.agentId));

    if (reach !== undefined) await store.remember(conversation, { ...reach, agentId: OWN_REACH_SAID });
    // A turn nobody looked at, or one that opened a file nobody asked to hear about (R6a), changes nothing that was
    // said: forgotten there, the same finding was a new one to the turn after it, which blocked a second time (R10).
    else if (own.kind === 'nothing') await store.forget(conversation, OWN_REACH_SAID);
    const fresh = reach !== undefined && reach.words !== said?.words ? [reach] : [];

    // HR3: a helper whose reads the turn's alert says is said there, once.
    const covered = new Set(own.kind === 'alert' ? own.helpers ?? [] : []);
    const saying = [...fresh, ...delegated.filter((alert) => !covered.has(alert.agentId))];
    // A clean line said once is let go on a turn with a finding, on purpose: the next quiet turn then says what the
    // session holds (R4, R6). Nowhere else - a continuation that says nothing (`2026-11-05-a-key-in-what-it-read.md`
    // KRO10: the first quiet line was asked of the agent again after every turn) or a turn nobody looked at leaves it.
    if (saying.length > 0 && own.kind !== 'not-looked' && own.kind !== 'unsaid') await store.forget(conversation, CLEAN_SAID);
    // What this session has had said about it, this turn included.
    const counts = countedWith(kept.get(SESSION_COUNTS)?.counts, saying);
    if (saying.length > 0 && anythingSaid(counts)) {
      await store.remember(conversation, { agentId: SESSION_COUNTS, level: 'counts', words: '', counts });
    }

    /*
     * A turn this run could not look at is not a quiet turn, and must never be said as one: every way of failing to
     * look is silence on this event (`the-agent-nobody-watches` R9), and a clean line over a reading that did not
     * happen is the one sentence this tool must never write. Nor is a turn that opened a private file the person did
     * not ask to hear about (R6a): the clean line says no private file was opened.
     */
    // R13: the turn a block caused is the agent saying what was found, and a quiet line after it - "nothing new now,
    // earlier a key was read" - repeats it, in the chat and as a notification. Only something new is said there.
    const notice = saying.length > 0
      ? ({ kind: 'turn', remembered: saying } as const)
      : own.kind === 'not-looked' || turn.active
        ? ({ kind: 'quiet' } as const)
        : (await this.#preferencesNotice(conversation, options)) ??
          (own.kind === 'unsaid' ? ({ kind: 'quiet' } as const) : await this.#cleanNotice(conversation, options, counts, own.kind === 'nothing' ? own.keys : undefined));
    await this.#notifyTurn(notice, fresh, options);
    if (!chat) return { notice, output: '' };
    // The other two channels carry a title of their own; a line in the conversation has none, so it says who speaks.
    const words = this.#dependencies.words(options.wayIn).render(notice);
    const files = own.kind === 'alert' ? own.files : [];
    const reader = await this.#readerOf(turn);
    const requests = format?.requests ?? CLAUDE_CODE_REQUESTS;
    const found = own.kind === 'alert' ? own.found : 'keys';
    if (this.#agentSpeaks(turn, options, fresh, reader, requests[found] !== undefined ? found : undefined)) {
      const command = reportCommand(format === undefined ? turn.sessionId : format.sessionKey(turn.sessionId), await this.#invocation());
      const asked = requests[found] ?? requests.keys;
      return { notice, output: blockNotice(asked(files, command, options.lang, reader.foldsTurn === true), withTitle(words)) };
    }
    if (this.#agentSaysClean(turn, options, notice, reader)) {
      const keys = notice.kind === 'clean' ? notice.keys : undefined;
      return { notice, output: blockNotice(requests.quiet(options.lang, reader.foldsTurn === true, keys, options.wayIn.kind === 'phrase'), withTitle(words)) };
    }
    return { notice, output: chatNotice(withTitle(words)) };
  }

  /**
   * The end of a turn as a system notification, where one was chosen (`when-an-agent-finishes.md` R15a): the Claude
   * desktop app shows no line in the conversation (B4h), and this is what reaches a person there. Only what this turn
   * adds: a delegated agent's notice went out on it when that agent finished, so where the conversation is told as
   * well, the new part is the turn's own reach or the line of a quiet turn. Without the conversation it is the whole turn.
   */
  async #notifyTurn(notice: WatchNotice, fresh: readonly RememberedAlert[], options: Pick<Settled, 'channels' | 'wayIn'>): Promise<void> {
    const { channels } = options;
    if (!channels.includes('os')) return;
    const shown: WatchNotice = notice.kind !== 'turn' || !channels.includes('chat')
      ? notice
      : fresh.length > 0 ? { kind: 'turn', remembered: fresh } : { kind: 'quiet' };
    const words = this.#dependencies.words(options.wayIn).render(shown);
    if (words !== '') await this.#dependencies.notifier.notify(NOTICE_TITLE, words);
  }

  /**
   * Whether this turn's finding is said by the session's own agent rather than as a line (R9-R14). Every condition
   * is a measurement or a reason written down beside it, and all of them must hold:
   *
   * - **a value is being said now, for the first time, by the session's own agent** - the only level the agent
   *   speaks for (R8, R12b), and only where it is the one who found it. `fresh` holds the own-reach alert alone,
   *   never a delegated agent's: the instruction tells the agent "you read this file in this conversation" (R12,
   *   R12b), which is false, and checkable as false, of a file only a delegated subagent reached. A delegated
   *   agent's finding still reaches the person, as the line `saying` renders - just never as a claim this agent is
   *   asked to make about its own context. The finding was recorded as said before this is asked, because `Stop`
   *   fires twice for one turn (B8a), so the same finding never blocks twice (R10);
   * - **the person asked for it**, or asked for nothing and has the default (R8);
   * - **this is not already a continuation a block caused** - `stop_hook_active` read `true` there (B9c, R13);
   * - **a person is reading** - the entry point is one measured attended (B9e2, R14). One this version does not
   *   know, or none at all, gets the line: a scripted run continued by a block prints an answer it never asked for.
   *
   * One more, for an app that shows no line (`codex-says-it-too` CX10, CXB4, CXB7): a reach the person asked to hear of
   * (`on: reached`) is asked of the agent there too - said as what the record holds, a name or a read with nothing
   * traced (`found`) - because a line in such an app reaches nobody, and the person asked.
   */
  #agentSpeaks(turn: FinishedTurn, options: Settled, fresh: readonly RememberedAlert[], reader: SessionReader, found: Found | undefined): boolean {
    const unseenReach = reader.showsLine === false && (found === 'named' || found === 'opened') && fresh.some((alert) => alert.level === 'reached' && alert.told !== true);
    // 2026-10-10: a stop the session's own agent met is said by it, in every interface measured as read by a person.
    const ownStop = found === 'blocked' && fresh.some((alert) => alert.stopped === true);
    return (fresh.some((alert) => alert.level === 'value' || alert.told === true) || unseenReach || ownStop) &&
      options.say === 'agent' &&
      !turn.active &&
      reader.attended;
  }

  /**
   * Who reads the session (R14, R5): for Claude Code, the entry point its hooks are handed (B9e2, B9e3); for another
   * AI, what its own record says (`codex-says-it-too` CX4).
   */
  async #readerOf(turn: FinishedTurn): Promise<SessionReader> {
    const format = this.#dependencies.turnFormat;
    if (format !== undefined) return format.readerOf(turn);
    const { entryPoint } = this.#dependencies;
    return {
      attended: entryPoint !== undefined && ATTENDED.includes(entryPoint),
      quietSaidByAgent: entryPoint !== undefined && CLEAN_SAID_BY_AGENT.includes(entryPoint),
    };
  }

  /**
   * Whether the first quiet turn of a session is said by the agent too (R5, amended 2026-10-02): the line that says the
   * watch is running and nothing has been opened - never a later quiet turn, never one over an earlier finding (R6),
   * never every turn - where the person left `say` at `agent`, outside a continuation (R13), and in an interface the
   * maintainer asked it for (`CLEAN_SAID_BY_AGENT`). The line was marked said before this is asked, so it blocks once.
   */
  #agentSaysClean(turn: FinishedTurn, options: Settled, notice: WatchNotice, reader: SessionReader): boolean {
    return notice.kind === 'clean' && notice.first && !anythingSaid(notice.counts) &&
      options.say === 'agent' &&
      !turn.active &&
      reader.quietSaidByAgent;
  }

  /**
   * AP5: whether the person's own `~/.claude/settings.json` runs the computer's `watch` on both its events, as GD23 counts
   * it on. A file that cannot be read runs nothing anybody can know of, so the plugin's copy speaks: never two silences.
   */
  async #personWatchesEverywhere(event?: string): Promise<boolean> {
    const { home, invocation } = this.#dependencies;
    const settings = await this.#running(join(home, SETTINGS_FILES.directory, SETTINGS_FILES.shared));
    if (settings === undefined) return false;
    const events = everywhereWatchEvents(settings, await invocation.find());
    // PK7: a message is the person's copy's only where that copy runs on it.
    if (event !== undefined) return events.has(event);
    return events.has(SUBAGENT_STOP.event) && events.has(STOP.event);
  }

  /**
   * Whether the project this hook runs for runs `watch` from its own settings (GD23) - the folder Claude Code names
   * (`CLAUDE_PROJECT_DIR`), else the one the session ran in. The person's own settings, read in the home folder, are the
   * computer's, and the computer's `watch` there is not a project's.
   */
  async #watchesItself(folder: string | undefined, event?: string): Promise<boolean> {
    const { projectDirectory, invocation } = this.#dependencies;
    const project = projectDirectory ?? folder;
    if (project === undefined) return false;
    const invoke = await invocation.find();
    for (const name of [SETTINGS_FILES.local, SETTINGS_FILES.shared]) {
      const settings = await this.#running(join(project, SETTINGS_FILES.directory, name));
      if (settings !== undefined && (event === undefined ? runsOwnWatch(settings, invoke) : runsOwnWatchOn(settings, event, invoke))) return true;
    }
    return false;
  }

  /**
   * A settings file as its hooks run: parsed, every hook whose copy of agentwhy is gone taken out (`2026-11-25-what-a-hook-runs.md`
   * WR10) - such a hook fails, and checks nothing, so no copy steps aside for it. `undefined` where the file cannot be read.
   */
  async #running(path: string): Promise<JsonObject | undefined> {
    const { files, home, directories } = this.#dependencies;
    const settings = parseJsonObject((await textOf(files, path)) ?? '');
    return settings === undefined || directories === undefined ? settings : withoutGoneCopies(settings, home, directories);
  }

  /**
   * RO2, UF2: whether a copy this one steps aside for answers the phrase - one not pinned to a release before `since`, the
   * release that first answers it. Every copy ahead is asked: the project's own, and for the plugin's the person's too.
   */
  async #answersThePhrase(folder: string | undefined, options: WatchOptions, since: string): Promise<boolean> {
    const { home, projectDirectory, invocation } = this.#dependencies;
    const invoke = await invocation.find();
    const project = projectDirectory ?? folder;
    const ahead = [
      ...(project === undefined ? [] : [SETTINGS_FILES.local, SETTINGS_FILES.shared].map((name) => [join(project, SETTINGS_FILES.directory, name), 'own'] as const)),
      ...(options.plugin === true ? [[join(home, SETTINGS_FILES.directory, SETTINGS_FILES.shared), 'everywhere'] as const] : []),
    ];
    for (const [path, scope] of ahead) {
      // WR10: a copy that is gone answers nothing.
      const settings = await this.#running(path);
      const running = settings === undefined ? [] : watchInvocationsOn(settings, USER_PROMPT_SUBMIT.event, scope, invoke);
      if (running.some((one) => !pinnedOlderThan(one, since, home))) return true;
    }
    return false;
  }

  /**
   * RO1, UF1: what the person's whole message asks of agentwhy, read from the prompt alone - no file. Where both lists could
   * read it, the update: its fetched release opens the page too.
   */
  #chatRequest(text: string): ChatAsked | undefined {
    const format = this.#dependencies.turnFormat;
    const prompt = format === undefined ? parseUserPromptSubmitInput(text) : format.readPrompt(text);
    if (!('message' in prompt)) return undefined;
    const { message } = prompt;
    const request = updateRequest(message.text, message.pastes) ? 'update' : openRequest(message.text, message.pastes);
    return request === undefined ? undefined : { request, message };
  }

  /**
   * RO2-RO4: agentwhy's page, for a person whose whole message asked for it - in the project they wrote it in, else the
   * computer's own (ROD8). UF2, UF3: for *update agentwhy*, the newest release fetched for that same folder, given what is left
   * of 15 s since `started` (UFD6); `olderCopy` where this copy answers beside a copy of the project's own pinned before the
   * phrase (UFD9) - `aheadOlder`, every copy this one stepped aside for, or one on any event of the project's own files. Nothing
   * of the message is handed on. Nothing where nobody is known to be reading: a script never starts a server (PFD3), nor a fetch.
   */
  async #answered(text: string, options: WatchOptions, asked: ChatAsked, started: number | undefined, aheadOlder: boolean): Promise<string> {
    const { opens, updates, turnFormat: format, files, home, projectDirectory } = this.#dependencies;
    const { request, message } = asked;
    if (request === 'update' ? updates === undefined : opens === undefined) return '';
    try {
      if (!(await this.#attended(text))) return '';
      const own = projectDirectory ?? message.workingDirectory;
      const project = format !== undefined ? await format.projectOf(text) : own !== undefined && (await setUpIn(files, own)) ? own : undefined;
      const plugin = options.plugin === true;
      if (request === 'update') {
        const olderCopy = aheadOlder || (await this.#ownCopyOlder(projectDirectory ?? directoryIn(text)));
        // UFD10 as amended: `start` is for the project, else the home's page, while the fetch keeps off the project, else the folder
        // the conversation works in - the home's own folders are the person's, and `FetchedRun` keeps nothing off for them.
        const ask = { folder: project ?? home, keptOff: project ?? own, plugin, codex: format !== undefined, olderCopy };
        return (await updates?.answer(ask, this.#timeLeft(started))) ?? '';
      }
      if (opens === undefined) return '';
      if (project === undefined) return await opens.answer({ request: 'page', folder: home, plugin });
      const key = message.sessionId === undefined ? undefined : format === undefined ? message.sessionId : format.sessionKey(message.sessionId);
      return await opens.answer({ request, folder: project, ...(key === undefined ? {} : { sessionKey: key }), plugin });
    } catch {
      return '';
    }
  }

  /** UFD6: what is left of the 15 s since the phrase was matched - all of them where nothing counts, never less than none. */
  #timeLeft(started: number | undefined): number {
    const clock = this.#dependencies.clock;
    return started === undefined || clock === undefined ? WAIT_MS : Math.min(WAIT_MS, Math.max(0, WAIT_MS - (clock() - started)));
  }

  /**
   * UFD9, as ruled for this task's review: whether the project's own settings - the folder `#watchesItself` reads - run an agentwhy
   * hook pinned before `UPDATE_FROM_CHAT_SINCE` on any event, a project set up before PK7 among them. Asked of an update alone.
   */
  async #ownCopyOlder(folder: string | undefined): Promise<boolean> {
    if (folder === undefined) return false;
    const { home } = this.#dependencies;
    for (const name of [SETTINGS_FILES.local, SETTINGS_FILES.shared]) {
      // WR10: a copy that is gone runs nothing.
      const settings = await this.#running(join(folder, SETTINGS_FILES.directory, name));
      if (settings !== undefined && pinnedVersions(settings, home).some((version) => isOlder(version, UPDATE_FROM_CHAT_SINCE))) return true;
    }
    return false;
  }

  /**
   * How the agent is to run agentwhy: the way the `Stop` hook running now does, read from the project's settings -
   * the local file first, the one `init` writes. Found by a measurement (B9d): the offer named `agentwhy`, which was on
   * no path in that project, and the command failed with exit 126. Where no settings say, or say it in anything but
   * plain words, the way this hook's own process was started (`a-hook-runs-what-you-ran.md` J6).
   */
  async #invocation(): Promise<string> {
    const { files, home, projectDirectory, invocation } = this.#dependencies;
    if (projectDirectory === undefined) return invocation.find();
    for (const name of [SETTINGS_FILES.local, SETTINGS_FILES.shared]) {
      const settings = parseJsonObject((await textOf(files, join(projectDirectory, SETTINGS_FILES.directory, name))) ?? '');
      // `2026-11-25-what-a-hook-runs.md` WR5: a copy under another folder, or another home, is never handed on.
      const running = settings === undefined ? undefined : watchInvocation(settings, home);
      if (running === undefined) continue;
      // WR5: a copy is handed on from the person's own file alone, and only with the Node this run would write; any other copy
      // gets the published form. The shared file is the project's: a copy there could name any file called `node`.
      const copy = copyOf(running);
      if (copy === undefined) return running;
      // WR10: and only a copy that is there - a gone one would fail the agent's command as it fails the hook.
      const there = this.#dependencies.directories === undefined || (await copyPresent(running, home, this.#dependencies.directories));
      return name === SETTINGS_FILES.local && copy.node === (await invocation.copyNode()) && there ? running : invocation.find();
    }
    return invocation.find();
  }

  /**
   * That the person's choices could not be read (R24): said once a session, on a turn with nothing else to say, and
   * never as a block. Without it a broken file reads exactly like choices that were honoured - the person who set
   * `off` and still hears a line, or set `every-turn` and hears nothing, would have no way to know why.
   */
  async #preferencesNotice(conversation: string, options: Settled): Promise<WatchNotice | undefined> {
    if (!options.preferencesUnusable) return undefined;
    const first = await this.#dependencies.store.rememberOnce(conversation, { agentId: PREFERENCES_SAID, level: 'preferences', words: '' });
    return first ? { kind: 'preferences-unusable' } : undefined;
  }

  /**
   * A turn that found nothing, where that is worth saying (R4-R6). It is the one notice that reports no finding, so
   * it is held to two things: it never speaks where the person asked for silence, and it never says a session is
   * clean when an earlier turn of it was not - what the turn found and what the session holds are said apart.
   */
  async #cleanNotice(
    conversation: string,
    options: Settled,
    counts: SessionCounts,
    seen?: () => Promise<KeysSeen | undefined>,
  ): Promise<WatchNotice> {
    const mode = options.clean;
    if (mode === 'off') return { kind: 'quiet' };
    // Said once means once.
    const first = mode === 'once' && (await this.#dependencies.store.rememberOnce(conversation, { agentId: CLEAN_SAID, level: 'clean', words: '' }));
    if (mode === 'once' && !first) return { kind: 'quiet' };
    // KR11: only the first line says keys, and only one that says no earlier finding, which the words put first.
    const keys = first && !anythingSaid(counts) ? await seen?.() : undefined;
    return { kind: 'clean', first, counts, lang: options.lang, ...(keys === undefined ? {} : { keys }) };
  }

  /**
   * `2026-11-05-a-key-in-what-it-read.md` KR11: the keys the conversation's tools returned, where the project the hook runs for
   * hides keys from its AI - the switch's entry on `PostToolUse` in its own settings. Another AI's hook asks it as that AI's own
   * hook does, from the turn's folder (`2026-11-09-codex-hides-keys.md` CHD1, CHO4: one switch, the same line); nothing where
   * the switch is off: the line is then what it was (KR10).
   */
  async #keysSeen(model: SessionModel, folder: string | undefined): Promise<KeysSeen | undefined> {
    const format = this.#dependencies.turnFormat;
    if (format !== undefined) {
      if (folder === undefined || format.keysHiddenAt === undefined) return undefined;
      return (await format.keysHiddenAt(folder)) ? keysSeenIn(model) : undefined;
    }
    const { files, projectDirectory } = this.#dependencies;
    const project = projectDirectory ?? folder;
    if (project === undefined) return undefined;
    for (const name of [SETTINGS_FILES.local, SETTINGS_FILES.shared]) {
      const settings = parseJsonObject((await textOf(files, join(project, SETTINGS_FILES.directory, name))) ?? '');
      if (settings !== undefined && runsKeySwap(settings)) return keysSeenIn(model);
    }
    return undefined;
  }

  /**
   * The session's report, read from the primary transcript the input names and nothing else (R3), with the policy and
   * evidence `report` reads; nothing where it cannot be read.
   */
  async #reportOf(turn: FinishedTurn, options: Settled): Promise<{ readonly report: ReportModel; readonly model: SessionModel } | undefined> {
    const { source, files, createRedactor, home } = this.#dependencies;
    if (turn.transcriptPath === undefined) return undefined;

    const policy = await choosePolicy(options, files, this.#dependencies.tell, this.#dependencies.home);
    if ('errors' in policy) return undefined;

    const read = await source.read(expandHome(turn.transcriptPath, home));
    if (read.gaps.some((gap) => gap.kind === 'session-missing')) return undefined;
    // B8b: the turn's last words are on the input, and B4c measured the same words missing from disk at hook time.
    const model = turn.lastMessage === undefined ? read : withLateMessage(read, read.sessionId, turn.lastMessage);
    // `2026-10-12-a-read-outside-the-project.md` RX4: each file under the rules of the project it is in too, as the report
    // reads it (RW7) - the line called a file the report said was blocked one the person lets their AI read (RXB2).
    const own = options.settingsPath === undefined ? undefined : projectOfSettings(options.settingsPath);
    // NA1: projects found as `refuse` finds them, by the computer's own checks too.
    const elsewhere = await rulesOfConversation(files, home, model, own, options.folder ?? home, { invocations: await ownInvocations(files, home) });
    const rules = withProjects(policy.policy, elsewhere.projects);

    const report = buildReport(model, rules, createRedactor(model.projectRoot), {
      share: false, projectRoot: model.projectRoot, home: this.#dependencies.home, ...(await this.#fingerprintsOf(model.projectRoot, rules)),
    });
    return { report, model };
  }

  /**
   * What the session's own agent reached, read from the session's report (`#reportOf`). Every way of failing to look is
   * silence here, not a notice: at the end of every turn, a line saying it could not look would arrive for the rest of
   * the session, and `check` finds the same thing without a hook.
   */
  async #ownReach(turn: FinishedTurn, options: Settled): Promise<OwnReach> {
    const renderer = this.#dependencies.words(options.wayIn);
    const read = await this.#reportOf(turn, options);
    if (read === undefined) return { kind: 'not-looked' };
    const { report, model } = read;
    const alert: AgentAlert | undefined = alertOf(report, report.graph.main.index);
    /*
     * `2026-10-11-a-helper-read-is-said.md` HR1, HR4: where the conversation's own agent read no private file and its
     * helpers read only tracked ones, the turn is told as S1 tells the agent's own - in Codex too, which raises no hook
     * when a helper finishes. Found on the maintainer's round of that day: the Codex desktop app and its panel said
     * nothing, Claude Code's terminal "CHECK: 2 agents reached protected files". Whatever the agent's own level: a
     * helper's read makes it `reached` at least, and a value from a blocked file never gets here (HR6).
     */
    const byHelpers = this.#toldReadBy(report) === undefined ? toldReadByHelpers(report, model) : undefined;
    if (byHelpers !== undefined) {
      const words = renderer.render({ kind: 'told', lang: options.lang });
      return {
        kind: 'alert',
        alert: { agentId: OWN_REACH_SAID, level: 'reached', words, told: true },
        files: byHelpers.files,
        found: 'helperTold',
        helpers: byHelpers.agents,
      };
    }
    /*
     * S1 of `the-chat-says-what-the-report-says`: a read of files the person tracks is `told` at every threshold -
     * choosing Tell me is asking to be told, and only switching alerts off silences it. Asked before the threshold,
     * because a tracked read without a traced value is `reached`, which the default threshold never says: the person
     * heard "no value found", in English, over a read they had asked to hear about - and in the ChatGPT/Codex app,
     * which shows no plain line, nothing at all (seen by the maintainer, 2026-10-02).
     */
    if (alert !== undefined && (alert.level === 'value' || alert.level === 'reached')) {
      const readByMain = this.#toldReadBy(report);
      if (readByMain !== undefined) {
        const words = renderer.render({ kind: 'told', lang: options.lang });
        return {
          kind: 'alert',
          alert: { agentId: OWN_REACH_SAID, level: alert.level, words, ...notByRule(alert), told: true },
          files: readByMain,
          found: 'told',
        };
      }
    }
    /*
     * 2026-10-10, the maintainer ("A", and "musi być, że agentwhy, tak jak Codex"): a conversation a rule kept from
     * protected files, and that reached no more of them, is said at every threshold - its row says "Stopped", and Codex's
     * agent says agentwhy stopped it (CX2). Said by the session's own agent where it was the one stopped, as Codex's is;
     * a stop only a helper met is the line alone (R12b). A refusal by auto mode or the person is no rule of agentwhy's,
     * and keeps the threshold (WS5).
     */
    // Codex says its stops from its rollout, before the turn is read (CX2), and said again here they would be twice.
    const stops = alert === undefined || this.#dependencies.turnFormat !== undefined ? undefined : stoppedFrom(report);
    if (alert !== undefined && stops !== undefined) {
      const words = renderer.render({ kind: 'stopped', count: stops.all.length, lang: options.lang });
      return {
        kind: 'alert',
        alert: { agentId: OWN_REACH_SAID, level: 'refused', words, stopped: true },
        files: stops.own.length > 0 ? stops.own : stops.all,
        found: stops.own.length > 0 ? 'blocked' : 'keys',
      };
    }
    // A refusal opened nothing, so a clean line stays true over it; a reach did, so it does not (R6a).
    if (alert !== undefined && alert.level === 'reached' && !alerts(alert.level, options.on)) return { kind: 'unsaid' };
    if (alert === undefined || !alerts(alert.level, options.on)) return { kind: 'nothing', keys: () => this.#keysSeen(model, options.folder) };

    const opened = readFrom(report, report.graph.main.index);
    if (alert.level !== 'value') {
      // S20 `name`: a conversation that only came across names is said as its row says it, with nothing to do.
      const names = alert.level === 'reached' ? namesOnly(report) : undefined;
      const words = names === undefined ? renderer.render({ kind: 'alert', alert }) : renderer.render({ kind: 'names', count: names, lang: options.lang });
      // CX10: what the conversation's own record holds of the reach - read by the page's word (S3), or a name alone - so an
      // app that shows no line can ask the agent to say that much, and no more than the record establishes (R12b).
      const stories = report.stories.filter((story) => story.agentIndex === report.graph.main.index && (story.read === true || story.outcome === 'succeeded'));
      const reached = [...new Set(stories.map((story) => story.path))];
      const found = alert.level === 'reached' && reached.length > 0 ? (stories.some((story) => story.read === true) ? 'opened' : 'named') : 'keys';
      return {
        kind: 'alert',
        alert: { agentId: OWN_REACH_SAID, level: alert.level, words, ...notByRule(alert), ...(names === undefined ? {} : { named: true as const }) },
        files: reached.length > 0 ? reached : opened,
        found,
      };
    }
    const found = foundIn(report, opened);
    const { what } = found;
    const words = renderer.render(what === 'told' ? { kind: 'told', lang: options.lang } : { kind: 'read', what, lang: options.lang });
    const remembered = what === 'told' ? { told: true as const } : what === 'data' ? { data: true as const } : {};
    return { kind: 'alert', alert: { agentId: OWN_REACH_SAID, level: alert.level, words, ...notByRule(alert), ...remembered }, files: found.files, found: what };
  }

  /**
   * The files the session's own agent read where every one is tracked (S1, `told`): their paths, or nothing where any
   * is blocked - one blocked file among them keeps the stronger words - or where nothing was read at all. Read from
   * the stories, by the page's word for read (S3): a call that printed the file's text, never a name seen in a
   * listing, never a write, and never a delegated agent's read (R12b).
   *
   * Nor where a value the conversation holds came from a file the person blocks (`2026-10-11-a-helper-read-is-said.md`
   * HR6): a key grepped from a blocked `.env` beside a tracked file read was said as "nothing needs to change" - the
   * tracked file's words over the blocked one's, which `foundIn` never lets stand.
   */
  #toldReadBy(report: ReportModel): readonly Redacted[] | undefined {
    const main = report.graph.main.index;
    const read = [...new Set(report.stories
      .filter((story) => story.agentIndex === main && story.read === true)
      .map((story) => story.path))];
    if (read.length === 0) return undefined;
    const told = toldFiles(report);
    return read.every((path) => told.has(path)) && valuesFrom(report).every((path) => told.has(path)) ? read : undefined;
  }

  /**
   * What `chat` does at `SubagentStop`: keep the words for the end of the turn, because this event discards a
   * `systemMessage` (B4d, B4f) and the agent's last text is not on disk for anyone to read later (B4c).
   */
  async #remember(notice: WatchNotice, agent: FinishedAgent | undefined, options: Settled): Promise<void> {
    if (!options.channels.includes('chat')) return;
    if (notice.kind !== 'alert' && notice.kind !== 'not-checked' && notice.kind !== 'no-record') return;
    // Without a session there is no conversation to speak in; the immediate channels said it if they were asked to.
    if (agent?.sessionId === undefined) return;

    const words = this.#dependencies.words(options.wayIn).render(notice);
    if (words === '') return;
    // A reason it could not look is remembered under the reason, so a hook that fires again says it once (R8). An agent
    // that kept no record is one that could not be checked, and is counted as one where a turn sums several.
    const which = notice.kind === 'alert'
      ? { agentId: agent.agentId, level: notice.alert.level, ...notByRule(notice.alert) }
      : { agentId: `not-checked:${notice.kind === 'no-record' ? 'no-record' : notice.reason}`, level: 'not-checked' };
    await this.#dependencies.store.remember(agent.sessionId, { ...which, words });
  }

  async #noticeFor(text: string, options: Settled): Promise<{ notice: WatchNotice; agent?: FinishedAgent }> {
    const { source, files, createRedactor, home } = this.#dependencies;

    const parsed = parseSubagentStopInput(text);
    if ('unusable' in parsed) return { notice: { kind: 'not-checked', reason: 'input' } };
    const { agent } = parsed;

    const policy = await choosePolicy(options, files, this.#dependencies.tell, this.#dependencies.home);
    if ('errors' in policy) return { notice: { kind: 'not-checked', reason: 'policy' }, agent };

    const read = await source.read(expandHome(agent.transcriptPath, home));
    if (read.gaps.some((gap) => gap.kind === 'session-missing')) return { notice: { kind: 'not-checked', reason: 'session' }, agent };

    // R9: the last words the hook was handed, which B4c measured as not yet on disk on 4 of 4 agents.
    const model = agent.lastMessage === undefined ? read : withLateMessage(read, agent.agentId, agent.lastMessage);

    // R3: by the id the hook names, and by nothing else.
    const agentIndex = model.agents.findIndex((candidate) => candidate.id === agent.agentId);
    if (agentIndex < 0 && (await leftNoRecord(files, agent, home))) return { notice: { kind: 'no-record', lang: options.lang }, agent };
    if (agentIndex < 0 || model.agents[agentIndex]?.id === model.sessionId) {
      return { notice: { kind: 'not-checked', reason: 'agent-not-found' }, agent };
    }

    const report = buildReport(model, policy.policy, createRedactor(model.projectRoot), {
      share: false, projectRoot: model.projectRoot, home: this.#dependencies.home, ...(await this.#fingerprintsOf(model.projectRoot, policy.policy)),
    });
    const alert = alertOf(report, agentIndex);
    if (alert === undefined) return { notice: { kind: 'not-checked', reason: 'agent-not-found' }, agent };
    // HR3: a helper that touched only tracked files is said once, by the end of the turn (HR1) - never "ROTATE" over a
    // file the person lets their AI read, as Claude Code's VS Code extension said of a course's lesson.
    if (onlyTracked(report, agentIndex)) return { notice: { kind: 'quiet' }, agent };

    return { notice: alerts(alert.level, options.on) ? { kind: 'alert', alert } : { kind: 'quiet' }, agent };
  }
}

/**
 * The protected files a value in this session was **read from** by one agent - not every file the session touched,
 * and not every file another agent in the same session touched. The instruction tells the agent "you read these",
 * and a session checks that against its own context and argues with a claim that does not hold (R12b): a file only
 * a delegated subagent reached is a file this agent never read, naming it is the same false sentence as naming a
 * file the session only wrote a value into. Found by the first test of this, on a session that read `.env` and
 * wrote into `.env.production`.
 */
/**
 * HR1: the files the conversation's helpers read, where its own agent read none and every one they read is tracked, with
 * the helpers that read them - by the page's word for read (S3). `undefined` where a helper read a blocked file, or none
 * read anything: those are said as before.
 */
function toldReadByHelpers(report: ReportModel, model: SessionModel): { readonly files: readonly Redacted[]; readonly agents: readonly string[] } | undefined {
  // Asked only where the agent's own reads say nothing (`#toldReadBy`): a read of its own is then of a file not tracked,
  // which the check below turns away.
  const reads = report.stories.filter((story) => story.read === true);
  if (reads.length === 0) return undefined;
  const told = toldFiles(report);
  const files = [...new Set(reads.map((story) => story.path))];
  // HR6: a value from a blocked file is said in the blocked file's words, whoever found it.
  if (!files.every((path) => told.has(path)) || !valuesFrom(report).every((path) => told.has(path))) return undefined;
  const agents = [...new Set(reads.flatMap((story) => {
    const id = story.agentIndex === undefined ? undefined : model.agents[story.agentIndex]?.id;
    return id === undefined ? [] : [id];
  }))];
  return { files, agents };
}

/**
 * HR3: this agent read a private file, and every one it touched - read, named or stopped from - is one the person tracks:
 * the end of the turn says it (HR1). One that read none is said as before.
 */
function onlyTracked(report: ReportModel, agentIndex: number): boolean {
  const told = toldFiles(report);
  const touched = report.stories.filter((story) => story.agentIndex === agentIndex);
  return touched.length > 0 && touched.some((story) => story.read === true) && touched.every((story) => told.has(story.path)) &&
    readFrom(report, agentIndex).every((path) => told.has(path));
}

/** The files the person tracks among those the conversation touched (F57). */
function toldFiles(report: ReportModel): ReadonlySet<Redacted> {
  return new Set(report.findings.filter((finding) => finding.told === true).map((finding) => finding.path));
}

/** HR6: every file a value traced in the conversation was read from - used, written, or carried back by a helper. */
function valuesFrom(report: ReportModel): Redacted[] {
  return [...new Set([
    ...report.uses.flatMap((use) => use.files),
    ...report.returns.flatMap((statement) => [...(statement.strength === 'value' ? statement.paths : []), ...statement.writtenFrom]),
  ])];
}

/**
 * What the files the conversation read held (`the-chat-says-what-the-report-says.md` S1): `told` where every one is a
 * file the person lets their AI read (F57); else the strongest kind among the others, as the report's to-do list says it -
 * keys, then a template, then private data - with the files of that kind alone, the rest being the report's. A tracked
 * file beside a blocked one keeps the blocked one's words, the safer of the two. A file the list does not hold is said as
 * keys, the words used for every value before S1.
 */
function foundIn(report: ReportModel, opened: readonly Redacted[]): { readonly what: ReadKind | 'told'; readonly files: readonly Redacted[] } {
  const told = new Set(report.findings.filter((finding) => finding.told === true).map((finding) => finding.path as string));
  if (opened.length > 0 && opened.every((file) => told.has(file))) return { what: 'told', files: opened };

  const items = new Map(toDoItems(report).map((item) => [item.path as string, item]));
  const kindOf = (file: Redacted): ReadKind => {
    const item = items.get(file);
    return item === undefined ? 'keys' : item.template ? 'template' : item.kind;
  };
  const blocked = opened.filter((file) => !told.has(file));
  for (const what of ['keys', 'template', 'data'] as const) {
    const files = blocked.filter((file) => kindOf(file) === what);
    if (files.length > 0) return { what, files };
  }
  return { what: 'keys', files: opened };
}

function readFrom(report: ReportModel, agentIndex: number): Redacted[] {
  return [...new Set([
    ...report.uses.filter((use) => use.agentIndex === agentIndex).flatMap((use) => use.files),
    ...report.returns
      .filter((statement) => statement.agentIndex === agentIndex)
      .flatMap((statement) => [...(statement.strength === 'value' ? statement.paths : []), ...statement.writtenFrom]),
  ])];
}

/** The working directory the hook input names, whichever event it was: what decides which project's answers apply. */
function directoryIn(text: string): string | undefined {
  const input = parseJsonObject(text);
  const directory = input?.[HOOK_INPUT.fields.workingDirectory];
  return typeof directory === 'string' && directory !== '' ? directory : undefined;
}

/** Whether agentwhy runs in this folder, from its two settings files (`runsAgentwhy`). */
async function setUpIn(files: FileReader, folder: string): Promise<boolean> {
  const read = [SETTINGS_FILES.local, SETTINGS_FILES.shared].map(async (name) => parseJsonObject((await textOf(files, join(folder, SETTINGS_FILES.directory, name))) ?? ''));
  return runsAgentwhy(await Promise.all(read));
}

/** A file that is not there is not a file that failed: both are `undefined`, and `readPreferences` tells them apart. */
async function textOf(files: FileReader, path: string): Promise<string | undefined> {
  try {
    return await files.readText(path);
  } catch {
    return undefined;
  }
}

/**
 * Whether a finished agent kept no record at all: the input names its own file, and the file is not there (R4a, B4g).
 * One line is read, enough to know the file exists. A file that cannot be read, or an input that names none, is not
 * this - it stays an agent that was not found (R4).
 */
async function leftNoRecord(files: FileReader, agent: FinishedAgent, home: string): Promise<boolean> {
  if (agent.agentTranscriptPath === undefined) return false;
  const lines = files.readLines(expandHome(agent.agentTranscriptPath, home))[Symbol.asyncIterator]();
  try {
    await lines.next();
    return false;
  } catch (error) {
    if (error instanceof FileAccessError) return error.failure === 'not-found';
    throw error;
  } finally {
    await lines.return?.();
  }
}

/** A path the hooks reference writes with a leading `~/` in its examples: expanded, never read as relative. */
function expandHome(path: string, home: string): string {
  return path.startsWith(HOME_PREFIX) ? join(home, path.slice(HOME_PREFIX.length)) : path;
}
