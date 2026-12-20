// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
/**
 * A port for a place where nobody can be asked. The served Settings view runs setup with its own confirm step as
 * the consent (R58, `interactive: false`), so a question here would be a question with no one at the other end:
 * it is refused loudly rather than answered with a guess.
 */
function unaskable(what: string): Chooser & MultiChooser & Asker {
  const refuse = (): never => {
    throw new Error(`agentwhy tried to ask for ${what} where nobody can be asked.`);
  };
  return { choose: refuse, chooseMany: refuse, ask: refuse };
}

import { randomUUID } from 'node:crypto';
import { join, relative } from 'node:path';
import { TellLists, tellListPaths } from './report/private-files/tell-lists.ts';
import { projectDirectoryName } from './adapter/claude-code/contract/projects.ts';
import { SETTINGS_FILES } from './adapter/claude-code/contract/settings.ts';
import { ClaudeCodeCallFinder } from './adapter/claude-code/discovery/claude-code-call-finder.ts';
import { ClaudeCodeSessionCatalogue } from './adapter/claude-code/discovery/claude-code-session-catalogue.ts';
import { ClaudeCodeSessionDiscovery } from './adapter/claude-code/discovery/claude-code-session-discovery.ts';
import { ClaudeCodeSessionTitles } from './adapter/claude-code/discovery/claude-code-session-titles.ts';
import { ClaudeDesktopTitles } from './adapter/claude-code/discovery/claude-desktop-titles.ts';
import { DESKTOP_SESSIONS } from './adapter/claude-code/contract/desktop-sessions.ts';
import { ClaudeCodeProjectCatalogue } from './adapter/claude-code/discovery/claude-code-project-catalogue.ts';
import { ClaudeCodeSessionSource } from './adapter/claude-code/events/claude-code-session-source.ts';
import { ClaudeCodeProbe } from './adapter/claude-code/probe/claude-code-probe.ts';
import { recogniseClaudeCode } from './adapter/claude-code/discovery/claude-code-recognition.ts';
import { pluginPresence } from './adapter/claude-code/settings/plugin-state.ts';
import { codexCopyTrouble, type CopyTrouble } from './adapter/codex/settings/codex-check.ts';
import { claudeCodeCheckGone } from './report/gone-checks.ts';
import { recogniseCodex } from './adapter/codex/discovery/codex-recognition.ts';
import { CodexSessionDiscovery } from './adapter/codex/discovery/codex-session-discovery.ts';
import { CodexSessionIndex } from './adapter/codex/discovery/codex-session-index.ts';
import { CodexSessionCatalogue } from './adapter/codex/discovery/codex-session-catalogue.ts';
import { CodexSessionTitles } from './adapter/codex/discovery/codex-session-titles.ts';
import { codexOnThisComputer } from './adapter/codex/discovery/codex-on-this-computer.ts';
import { CodexProjectCatalogue } from './adapter/codex/discovery/codex-project-catalogue.ts';
import { SESSIONS_ROOT as CODEX_SESSIONS_ROOT, THREAD_NAMES } from './adapter/codex/contract/session.ts';
import { CodexSessionSource } from './adapter/codex/events/codex-session-source.ts';
import { SESSIONS_ROOT as COPILOT_SESSIONS_ROOT } from './adapter/copilot/contract/session.ts';
import { copilotOnThisComputer } from './adapter/copilot/discovery/copilot-on-this-computer.ts';
import { VsCodeChatDiscovery } from './adapter/copilot/discovery/vs-code-chats.ts';
import { VsCodeChatCatalogue } from './adapter/copilot/discovery/vs-code-chat-catalogue.ts';
import { VsCodeChatTitles } from './adapter/copilot/discovery/vs-code-chat-titles.ts';
import { VsCodeProjectCatalogue } from './adapter/copilot/discovery/vs-code-project-catalogue.ts';
import { copilotCheckState } from './adapter/copilot/settings/copilot-check.ts';
import { recogniseCopilot } from './adapter/copilot/discovery/copilot-recognition.ts';
import { CopilotProjectCatalogue } from './adapter/copilot/discovery/copilot-project-catalogue.ts';
import { CopilotSessionCatalogue } from './adapter/copilot/discovery/copilot-session-catalogue.ts';
import { CopilotSessionDiscovery } from './adapter/copilot/discovery/copilot-session-discovery.ts';
import { CopilotSessionIndex } from './adapter/copilot/discovery/copilot-session-index.ts';
import { CopilotSessionTitles } from './adapter/copilot/discovery/copilot-session-titles.ts';
import { CopilotSessionSource } from './adapter/copilot/events/copilot-session-source.ts';
import { CopilotSourceRouter, CopilotTitlesRouter, recogniseCopilotRecord, recogniseVsCodeChat } from './adapter/copilot/chat-log/copilot-source-router.ts';
import { VsCodeChatSource } from './adapter/copilot/chat-log/vs-code-chat-source.ts';
import type { CopilotDoctorReport } from './adapter/copilot/probe/copilot-doctor-report.ts';
import { CopilotProbe } from './adapter/copilot/probe/copilot-probe.ts';
import { CombinedProjectCatalogue } from './core/combined-project-catalogue.ts';
import { CombinedSessionCatalogue } from './core/combined-session-catalogue.ts';
import { EveryProjectCatalogue } from './core/every-project-catalogue.ts';
import { ProviderTitles } from './core/provider-titles.ts';
import { FormatSelectingReader } from './core/session-reader.ts';
import type { CodexDoctorReport } from './adapter/codex/probe/codex-doctor-report.ts';
import { CodexProbe } from './adapter/codex/probe/codex-probe.ts';
import { CommandRouter } from './cli/command-router.ts';
import { CheckCliCommand } from './cli/commands/check-cli-command.ts';
import { conversationOfTheAi, runByAnAi } from './cli/run-by-an-ai.ts';
import { InitCliCommand } from './cli/commands/init-cli-command.ts';
import { ProtectCliCommand } from './cli/commands/protect-cli-command.ts';
import { RefuseCliCommand } from './cli/commands/refuse-cli-command.ts';
import { CodexStopCliCommand } from './cli/commands/codex-stop-cli-command.ts';
import { SessionStartCliCommand } from './cli/commands/session-start-cli-command.ts';
import { codexTurnFormat } from './report/watch/codex-turn-format.ts';
import { DetachedStart } from './report/start/detached-start.ts';
import { FilePageServers } from './infrastructure/file-page-servers.ts';
import { NodeDetachedRun } from './infrastructure/node-detached-run.ts';
import { NodeFetchedRun } from './infrastructure/node-fetched-run.ts';
import { NodeBackgroundRun } from './infrastructure/node-background-run.ts';
import { NodePageProbe } from './infrastructure/node-page-probe.ts';
import { CodexTurnRefusals } from './adapter/codex/hooks/stop-refusals.ts';
import { DoctorCliCommand } from './cli/commands/doctor-cli-command.ts';
import { ReportCliCommand } from './cli/commands/report-cli-command.ts';
import { SessionsCliCommand } from './cli/commands/sessions-cli-command.ts';
import { MenuCliCommand } from './cli/commands/menu-cli-command.ts';
import { StartCliCommand } from './cli/commands/start-cli-command.ts';
import { NotifyCliCommand } from './cli/commands/notify-cli-command.ts';
import { WatchCliCommand } from './cli/commands/watch-cli-command.ts';
import { widthFor } from './cli/commands/report-usage.ts';
import { projectRootOf, type ProjectRoot } from './core/project-root.ts';
import { Redactor } from './core/redaction/redactor.ts';
import { SessionFormats, type Provider } from './core/session-format.ts';
import { SessionReport } from './report/session-report.ts';
import { cardAnswers } from './cards/card-answers.ts';
import { CardsCliCommand } from './cli/commands/cards-cli-command.ts';
import { NodeAnswerSource } from './infrastructure/node-answer-source.ts';
import { NodeLineStream } from './infrastructure/node-line-stream.ts';
import { standingMarks } from './report/check/marks.ts';
import { ServerAnswers } from './report/answers/server-answers.ts';
import { ChatAnswerRenderer } from './report/render/chat/chat-answer-renderer.ts';
import type { ReportOptions } from './report/report-use-case.ts';
import type { ReportModel } from './report/report-model.ts';
import type { Renderer } from './shared/renderer.ts';
import { WhyCliCommand } from './cli/commands/why-cli-command.ts';
import { ProjectFingerprints } from './report/private-files/project-fingerprints.ts';
import { NamesOnDisk } from './report/names-on-disk.ts';
import { TextDigestRenderer } from './report/check/render/text-digest-renderer.ts';
import { SessionCheck } from './report/check/session-check.ts';
import { CommandRefusal } from './refuse/command-refusal.ts';
import { KeyMessageCheck } from './message-check/key-message-check.ts';
import { OpenFromChat } from './open-from-chat/open-from-chat.ts';
import { UpdateFromChat } from './open-from-chat/update-from-chat.ts';
import { refusalMemory } from './message-check/refusal-memory.ts';
import { ShellCommandTrial } from './infrastructure/shell-command-trial.ts';
import { SpawnServerTrial } from './infrastructure/spawn-server-trial.ts';
import { CodexCard } from './setup/codex-card.ts';
import { CodexMirror } from './setup/codex-mirror.ts';
import { CopilotMirror } from './setup/copilot-mirror.ts';
import { notAProject } from './setup/not-a-project.ts';
import { GlobalProtect } from './setup/global-protect.ts';
import { Everywhere } from './report/start/onboarding/everywhere.ts';
import { SessionStartNote } from './report/start/onboarding/session-start-note.ts';
import { GlobalSetup } from './setup/global-setup.ts';
import { CopyCleanup, copyHookFiles } from './setup/copy-cleanup.ts';
import { FileCopyUsers } from './infrastructure/file-copy-users.ts';
import { ProjectSetup, type SetupUseCase } from './setup/project-setup.ts';
import { ReportPageRenderer } from './report/render/report-page/report-page-renderer.ts';
import { ConversationsRenderer } from './report/start/conversations/conversations-renderer.ts';
import { SettingsRenderer } from './report/start/settings/settings-renderer.ts';
import { MonthRenderer } from './report/start/month/month-renderer.ts';
import { ToFixRenderer } from './report/start/to-fix/to-fix-renderer.ts';
import { projectName, type AppLinks } from './report/start/app-nav.ts';
import { welcomeIn } from './report/start/onboarding/welcome-decision.ts';
import { SessionStart, type GeneratedReport } from './report/start/session-start.ts';
import { projectCommandsIn } from './report/start/project-commands.ts';
import { ReportShelf } from './report/start/report-shelf.ts';
import { NoticeWordsRenderer, type WayIn } from './report/watch/render/notice-words.ts';
import { NoticeSettings } from './report/watch/notice-settings.ts';
import { preferencesFile } from './report/watch/preferences.ts';
import { chosenLanguage } from './cli/chosen-language.ts';
import { langOfLocale } from './report/watch/notice-choices.ts';
import { SubagentWatch } from './report/watch/subagent-watch.ts';
import { TextReportRenderer } from './report/render/text-report-renderer.ts';
import { createDoctorAttentionRules } from './doctor/render/attention/doctor-attention-rules.ts';
import { JsonDoctorRenderer } from './doctor/render/json-doctor-renderer.ts';
import { TextDoctorRenderer } from './doctor/render/text-doctor-renderer.ts';
import { SessionDoctor } from './doctor/session-doctor.ts';
import { CodexDoctor } from './doctor/codex-doctor.ts';
import { CopilotDoctor } from './doctor/copilot-doctor.ts';
import { FormatSelectingDoctor } from './doctor/format-selecting-doctor.ts';
import { CopilotTextDoctorRenderer } from './doctor/render/copilot-text-doctor-renderer.ts';
import { CodexTextDoctorRenderer } from './doctor/render/codex-text-doctor-renderer.ts';
import { NodeBrowser } from './infrastructure/node-browser.ts';
import { SystemPlaceChooser } from './infrastructure/system-place-chooser.ts';
import { OsascriptFolderChooser } from './infrastructure/osascript-folder-chooser.ts';
import { PowershellFolderChooser } from './infrastructure/powershell-folder-chooser.ts';
import type { Asker } from './ports/asker.ts';
import type { Chooser } from './ports/chooser.ts';
import type { MultiChooser } from './ports/multi-chooser.ts';
import type { FetchedRun } from './ports/fetched-run.ts';
import type { DirectoryReader } from './ports/directory-reader.ts';
import { ClackAsker } from './infrastructure/clack-asker.ts';
import { ClackChooser } from './infrastructure/clack-chooser.ts';
import { ClackMultiChooser } from './infrastructure/clack-multi-chooser.ts';
import { FileMarkStore } from './infrastructure/file-mark-store.ts';
import { FileComputerView } from './infrastructure/file-computer-view.ts';
import { FileCheckedStore } from './infrastructure/file-checked-store.ts';
import { FileOnboardingStore } from './infrastructure/file-onboarding-store.ts';
import { FileStartNoteStore } from './infrastructure/file-start-note-store.ts';
import { FileRemovedProjects } from './infrastructure/file-removed-projects.ts';
import { OnboardingRenderer } from './report/start/onboarding/onboarding-renderer.ts';
import { NodeFileSystem } from './infrastructure/node-file-system.ts';
import { realDirectory } from './infrastructure/real-directory.ts';
import { NodeAgentwhyCopier } from './infrastructure/node-agentwhy-copier.ts';
import { typedInvocation } from './shared/typed-invocation.ts';
import { NodeAgentwhyInvocation } from './infrastructure/node-agentwhy-invocation.ts';
import { NodeLocalServer } from './infrastructure/node-local-server.ts';
import type { LocalServer } from './ports/local-server.ts';
import { NodeTextInput } from './infrastructure/node-text-input.ts';
import { StreamPrinter } from './infrastructure/stream-printer.ts';
import { TerminalBanner } from './infrastructure/terminal-banner.ts';
import { FileAlertStore } from './infrastructure/file-alert-store.ts';
import { OsNotifier } from './infrastructure/os-notifier.ts';
import { shellWord } from './shared/shell-word.ts';
import { TAGLINE, terminalLogo } from './shared/terminal-logo.ts';
import { leftAlone } from './core/guarded-places.ts';

// The only module that chooses implementations and wires them together; everything else receives what it needs
// through its constructor. New commands and output formats are registered here, without changing existing code.
/** Where the shell is standing. The composition root may not ask `process` itself, so it is told. */
export interface Environment {
  readonly workingDirectory: string;
  readonly home: string;
  /**
   * The person's home as the system answers it (`os.userInfo().homedir`), never `HOME`, which a project's `env` reaches: the
   * fetch `update agentwhy` starts runs under it (`2026-11-25-update-agentwhy-from-the-chat.md` UFD8). Absent where the system has
   * no answer, and then nothing is fetched.
   */
  readonly systemHome?: string | undefined;
  /** Which opener to call for a file. Read here rather than asked for, because only the shell touches `process`. */
  readonly platform: string;
  /** Where a report goes when someone asked to see one and not to keep one (§7.5). Never the working directory. */
  readonly temporaryDirectory: string;
  /**
   * Which account this process runs as, or `undefined` where the platform has no such notion. Read in the shell,
   * like `platform`, and used by the one store that writes into the shared temporary directory.
   */
  readonly user: number | undefined;
  /** Both streams are terminals, so a person is watching and can answer. Decided in the shell and nowhere else. */
  readonly interactive: boolean;
  /** Stdout is a terminal, so what is drawn for a person - the wordmark above an answer - is drawn. */
  readonly terminal: boolean;
  /** Standard input alone is a terminal, so nothing is piping into this process - a hook never runs it that way. */
  readonly inputIsTerminal: boolean;
  /**
   * Stdout is a terminal and `NO_COLOR` is not set, so a report may be coloured. `--no-color` and `--ascii` can still
   * turn it off; nothing can turn it on.
   */
  readonly colour: boolean;
  /** How wide the terminal is, or `undefined` where stdout is not one. Read in the shell, like `colour`. */
  readonly columns: number | undefined;
  readonly input: NodeJS.ReadStream;
  readonly output: NodeJS.WriteStream;
  /** The moment the command started, read once in the shell so that every range and age is measured from it. */
  readonly now: number;
  /** Which way into Claude Code ran a hook, or `undefined` where nothing said (`the-agent-tells-you.md` B9e2). */
  readonly entryPoint?: string | undefined;
  /** The system's locale (`pl_PL.UTF-8`), or `undefined` where none is set (`the-agent-tells-you.md` R29). */
  readonly locale?: string | undefined;
  /** The project a hook runs for (`CLAUDE_PROJECT_DIR`), or `undefined` outside a hook (`the-agent-tells-you.md` R18). */
  readonly projectDirectory?: string | undefined;
  /** The script this process runs, as it was started (`argv[1]`): half of how this agentwhy runs (`a-hook-runs-what-you-ran.md` J2). */
  readonly script?: string | undefined;
  /** The process's `PATH`: the other half (J2). */
  readonly path?: string | undefined;
  /**
   * The person's shell (`$SHELL`) and this process's environment, for the one trial run setup makes of the check it is
   * about to write into `~/.codex`, run as Codex runs a hook (`2026-10-02-codex-approves-its-own-hook.md` AO14). Absent:
   * no trial can be made, and nothing is written there.
   */
  readonly shell?: string | undefined;
  readonly variables?: Readonly<Record<string, string | undefined>> | undefined;
  /** This process, which a page server it runs is remembered under (`2026-10-02-a-page-not-a-file.md` PF2). */
  readonly pid?: number | undefined;
  /** The Node that runs this process, which starts agentwhy again in the background (PF3). */
  readonly node?: string | undefined;
  /**
   * Show another project in the tab a page is open in (`.ai/specs/2026-09-27-which-project.md` V14): the shell starts
   * `start` for that folder in this process and answers with its page's address. Absent where nothing can be shown so.
   */
  readonly switchTo?: (folder: string, since: string, from: 'step' | 'window') => Promise<{ readonly url: string } | { readonly failed: string }>;
  /** This run was started for a page that switched to it: it opens no browser, and hands its page's address here. */
  readonly handedOver?: (url: string) => void;
  /** Where that page asked from - the onboarding's project step, or the window - so the run opens the page it should (V16). */
  readonly arrivedFrom?: 'step' | 'window';
  /** The run says the token its pages carry, once it serves; `pastRuns` is every run this process has served so. */
  readonly served?: (token: string) => void;
  readonly pastRuns?: () => readonly { readonly token: string; readonly folder: string }[];
  /** The page server every run of this process shares (V14, amended): absent, this run has one of its own. */
  readonly server?: LocalServer;
  /** V14, amended 2026-10-07: the reports every run of this process wrote, shared by them (`processReports`). */
  readonly reports?: ReportShelf<GeneratedReport>;
}

/** Where this person's answers about being told are kept. */
export function preferencesPath(environment: Pick<Environment, 'home'>): string {
  return preferencesFile(environment.home);
}

/** Where the pages `start` writes lead to one another. */
const APP_LINKS = { conversations: 'index.html', toFix: 'to-fix.html', month: 'month.html', settings: 'settings.html', onboarding: 'onboarding.html' } satisfies AppLinks;

/**
 * The page server for a whole process (`.ai/specs/2026-09-27-which-project.md` V14, amended 2026-09-28): every project a
 * page switches to is served at the same address, so the pages of the one before still reach it.
 */
export function processServer(): LocalServer {
  return new NodeLocalServer();
}

/**
 * The reports of a whole process (V14, amended 2026-10-07): a switch to another project, to the computer's view, or back
 * copies a report another run drew from exactly the same, instead of reading its conversation again.
 */
export function processReports(): ReportShelf<GeneratedReport> {
  return new ReportShelf();
}

/** The disk a run's own folder is looked at on, before any composition root is built for it: `start --project` (UF3). */
export function processDirectories(): DirectoryReader {
  return new NodeFileSystem();
}

export function createCommandRouter(environment: Environment): CommandRouter {
  const files = new NodeFileSystem();
  // CT1, CT6: one walk of a project a run, its lines hashed with this run's salt and kept nowhere.
  const fingerprints = new ProjectFingerprints({ directories: files, files, salt: randomUUID() });
  // which-project V6: the home directory as a working directory is given, every link followed - read only to tell a
  // run started there. Every other use keeps `home` as the shell gave it.
  const realHome = realDirectory(environment.home);
  // J1-J3: how this agentwhy runs, for every hook written in this run and for the command `watch` offers.
  // WR4: a hook in a file of the person's own runs a copy of agentwhy kept in the home folder, placed by the Node running
  // this, for the package it runs from; asked by `forWriting` alone, never by `find`.
  const node = environment.node;
  // WR11: the projects whose own settings run a copy, recorded by every setup that writes one.
  const copyUsers = new FileCopyUsers(join(environment.home, '.agentwhy', 'copy-users.jsonl'));
  const invocation = new NodeAgentwhyInvocation({
    script: environment.script,
    path: environment.path,
    platform: environment.platform,
    // The home folder or a disk's root is no project (`notAProject`): no Node under it is a project's own.
    workingDirectory: notAProject(environment.workingDirectory, environment.home, realHome) === undefined ? environment.workingDirectory : undefined,
    ...(node === undefined ? {} : {
      copier: (packageRoot: string | undefined) => new NodeAgentwhyCopier({
        packageRoot, execPath: node, home: environment.home, platform: environment.platform, user: environment.user,
        // WR3 as amended: a copy placed for a trial is taken back only where none of these names it.
        hookFiles: (project) => copyHookFiles(environment.home, project === undefined ? [] : [project]),
      }),
    }),
  });
  // `check` lists Claude Code's sessions alone: the Codex and Copilot specifications cover `doctor`, `report` and the pages
  // `start` serves, and nothing else (`.ai/plans/2026-09-29-what-codex-wrote.md` step 8's audit, and Copilot's CP23).
  // `watch` and every hook read Claude Code alone too, by their own source - Codex's Stop hook its own.
  const claudeCatalogue = new ClaudeCodeSessionCatalogue(files, environment.home);
  // XD7: the one registry that tells formats apart by content - Codex's strict first-line rule first - read by `doctor`,
  // `report`, `start` and `sessions`. One listing of Codex's root serves the catalogue and the reports it lists.
  const codexDiscovery = new CodexSessionDiscovery({ directories: files, files });
  const codexIndex = new CodexSessionIndex(codexDiscovery);
  const codexRoot = join(environment.home, ...CODEX_SESSIONS_ROOT);
  const codexCatalogue = new CodexSessionCatalogue({ index: codexIndex, directories: files, sessionsRoot: codexRoot });
  // Copilot's desktop app and CLI keep their sessions in one store, listed once for every list that asks at the same time.
  const copilotDiscovery = new CopilotSessionDiscovery({ directories: files, files });
  const copilotIndex = new CopilotSessionIndex(copilotDiscovery);
  const copilotRoot = join(environment.home, ...COPILOT_SESSIONS_ROOT);
  const copilotCatalogue = new CopilotSessionCatalogue({ index: copilotIndex, directories: files, files, sessionsRoot: copilotRoot });
  // VCD1: Copilot's chats in VS Code are Copilot's rows too, read from the log VS Code keeps of each.
  const vsCodeChats = new VsCodeChatDiscovery({ directories: files, files, home: environment.home, platform: environment.platform });
  // XD5: one list of a project's conversations for every AI, each row naming its AI.
  const catalogue = new CombinedSessionCatalogue([claudeCatalogue, codexCatalogue, copilotCatalogue, new VsCodeChatCatalogue(vsCodeChats)]);
  // CK6 with AO1: Codex is used on this computer where its `~/.codex` folder is - the one gate the setup and
  // Settings' Codex line ask, since the check agentwhy writes is the person's own, outside every project.
  const codexHere = (): Promise<boolean> => codexOnThisComputer(files, environment.home);
  // AO14: the one trial run of the check before it is written into `~/.codex`, as Codex runs a hook, from a folder no
  // project is above. Absent `variables`, no trial can be made and the mirror writes nothing there.
  const codexTrial = environment.variables === undefined
    ? {}
    : { trial: new ShellCommandTrial({ platform: environment.platform, ...(environment.shell === undefined ? {} : { shell: environment.shell }), environment: environment.variables }) };
  // `2026-11-25-what-a-hook-runs.md` WR10: a copy Codex's check or key swap runs is looked for, so a gone one is rewritten.
  const codexMirrorShared = { ...codexTrial, trialFolder: environment.temporaryDirectory, home: environment.home, codexOnThisComputer: codexHere, platform: environment.platform, directories: files };
  // CCX1: round the check's setup, with the same files, chooser and folder to try a command in.
  const withCodexCard = (setup: SetupUseCase, chooser: Chooser, interactive: boolean): SetupUseCase => new CodexCard({
    setup, files, directories: files, chooser, interactive, invocation, home: environment.home, codexOnThisComputer: codexHere, trialFolder: environment.temporaryDirectory,
    ...('trial' in codexTrial ? { serverTrial: new SpawnServerTrial(environment.variables ?? {}) } : {}),
  });
  // `copilot-blocks-too` CB9, CBD9: Copilot's check runs this agentwhy by its absolute paths - the Node running it and its
  // own script - never a name looked up on the `PATH` Copilot hands a hook (CB19), and is tried as Codex's is first.
  const copilotMirrorShared = {
    ...codexTrial,
    // WR10: a copy Copilot's check runs is looked for, so a gone one is rewritten from Copilot's window.
    directories: files,
    trialFolder: environment.temporaryDirectory,
    home: environment.home,
    copilotOnThisComputer: (): Promise<boolean> => copilotOnThisComputer(files, environment.home),
    // WR4: a copy kept in the home folder where one is placed, by its whole paths; else this agentwhy's own.
    invocation,
    ...(environment.node === undefined || environment.script === undefined ? {} : { ownInvocation: `${shellWord(environment.node)} ${shellWord(environment.script)}` }),
  };
  const formats = new SessionFormats([
    { provider: 'codex', recognise: (input) => recogniseCodex(codexDiscovery, files, input) },
    // CP1a: the runtime's first line, never VS Code's transcript, which shares its type and producer; and VCD1, the log VS
    // Code keeps of a Copilot chat, by its own first line.
    {
      provider: 'copilot',
      recognise: recogniseCopilotRecord((input) => recogniseCopilot(files, files, input), (input) => recogniseVsCodeChat(files, files, input)),
    },
    { provider: 'claude-code', recognise: (input) => recogniseClaudeCode(files, input) },
  ]);
  const doctor = new FormatSelectingDoctor({
    formats,
    doctors: {
      codex: new CodexDoctor({
        probe: new CodexProbe({ discovery: codexDiscovery, directories: files, files }),
        renderers: { text: new CodexTextDoctorRenderer(), json: new JsonDoctorRenderer<CodexDoctorReport>() },
      }),
      copilot: new CopilotDoctor({
        probe: new CopilotProbe({ directories: files, files }),
        renderers: { text: new CopilotTextDoctorRenderer(), json: new JsonDoctorRenderer<CopilotDoctorReport>() },
      }),
      'claude-code': new SessionDoctor({
        discovery: new ClaudeCodeSessionDiscovery(files),
        probe: new ClaudeCodeProbe(files),
        renderers: {
          text: new TextDoctorRenderer(createDoctorAttentionRules()),
          json: new JsonDoctorRenderer(),
        },
      }),
    },
    whenUnavailable: 'claude-code',
  });

  // One opener, so a report and an index are shown the same way.
  const browser = new NodeBrowser(environment.platform);
  // F57: the files a person asked only to be told about, read with the policy by every command that chooses one, so
  // an alert, a report and a refusal never read the same file differently.
  const tell = tellListPaths(environment.home, environment.workingDirectory);
  const tellLists = new TellLists({ files, writer: files, paths: tell, home: environment.home });
  /*
   * `protected-everywhere.md` G1, G10, G17: the computer-wide writer stands beside `init`, not inside it - it writes one
   * file in the person's home directory and needs no project, which is the point of it - and then agentwhy's check into
   * Codex, which sees those rules only through it, by `init`'s own route with its trial and consent. `agentwhy protect`
   * and the onboarding's computer-wide path build it alike; only who can be asked differs.
   */
  const globalProtect = (chooser: Chooser, interactive: boolean): GlobalProtect => {
    const global = new GlobalSetup({ files, directories: files, chooser, interactive, home: environment.home, invocation, platform: environment.platform });
    return new GlobalProtect({
      global,
      // Its rules to follow are the global file's, and it has no project to move entries out of: from the home folder
      // its "project" file would be the person's own.
      codex: new CodexMirror({
        // Never reached: `GlobalProtect` runs this mirror on its own (`--codex` and nothing else), which skips `setup`.
        setup: { run: async () => ({ outcome: 'unchanged', output: '' }) },
        files,
        chooser,
        interactive,
        workingDirectory: environment.home,
        invocation,
        ...codexMirrorShared,
        refuseRuns: () => global.holds(),
        migrate: false,
      }),
      codexOnThisComputer: codexHere,
    });
  };

  // One way of reading a report, drawn by the renderer each command chooses: the terminal's for `report`, the chat's for
  // `why` (`2026-11-20-ask-your-ai-why.md` AY1), so the two read the same and only say it differently.
  // A report reads its rules from a folder: the working one, or - for `why` - the project a conversation is kept under.
  /**
   * `2026-11-25-what-a-hook-runs.md` WR10: why the check that would keep a file from this AI does not run as agentwhy set it up, with
   * nothing of agentwhy's checking beside it - `gone`, it runs a copy of agentwhy that is gone; for Codex `unvouched` too, a copy
   * on a Node this run would not write. The plugin's copy, on in the project, checks in its place. Read for a page, and for the
   * key a page is kept under.
   */
  const checkGone = async (provider: Provider, folder: string): Promise<CopyTrouble | undefined> => {
    if (provider === 'codex') return codexCopyTrouble(files, environment.home, { directories: files, node: await invocation.copyNode() });
    if (provider !== 'claude-code') return undefined;
    if ((await pluginPresence(files, environment.home, environment.platform, folder)) === 'on') return undefined;
    return (await claudeCodeCheckGone(files, files, environment.home, folder)) ? 'gone' : undefined;
  };
  const sessionReport = (createRenderer: (options: ReportOptions) => Renderer<ReportModel>, workingDirectory = environment.workingDirectory): SessionReport => new SessionReport({
    home: environment.home,
    reader: new FormatSelectingReader({
      formats,
      sources: {
        codex: new CodexSessionSource({ discovery: codexDiscovery, files, sessionsRoot: codexRoot, index: codexIndex }),
        'claude-code': new ClaudeCodeSessionSource({ discovery: new ClaudeCodeSessionDiscovery(files), files }),
        copilot: new CopilotSourceRouter({
          runtime: new CopilotSessionSource({ directories: files, files }),
          vsCode: new VsCodeChatSource({ files }),
          isVsCodeChat: (input) => recogniseVsCodeChat(files, files, input),
        }),
      },
      whenUnavailable: 'claude-code',
    }),
    files,
    tell,
    fingerprints,
    names: new NamesOnDisk({ directories: files }),
    // A salt per run, so a pseudonym says "the same value" inside one report and nothing at all outside it.
    createRedactor: (projectRoot, share) => new Redactor(randomUUID(), projectRoot, share),
    createRenderer,
    htmlRenderer: new ReportPageRenderer(),
    // A record's time on the page is this machine's, as the days on Conversations are (the report page spec M4).
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    // CB10: a Copilot conversation's page promises a block only where agentwhy's check in Copilot runs.
    // Fix round 1: a copy it runs, only on this run's Node.
    copilotCheck: async () => copilotCheckState(files, files, environment.home, await invocation.copyNode()),
    checkGone,
    catalogue,
    workingDirectory,
    browser,
    temporaryDirectory: environment.temporaryDirectory,
    now: environment.now,
  });
  const report = sessionReport((options) =>
    new TextReportRenderer(options.width, {
      ascii: options.ascii,
      full: options.full,
      colour: environment.colour && options.colour,
    }));

  // Its own salt: a pseudonym in a title means "the same value" within one list of sessions and nothing beyond it.
  // One process runs one command, so `start` and `sessions` never share a list; both AIs' titles are one list's.
  // Codex's are the names Codex gave its threads (`THREAD_NAMES`, measured 2026-09-30); a thread it named nothing - a
  // `codex exec` run - keeps the missing-title state rather than a message guessed at.
  const titleRedactor = new Redactor(randomUUID());
  // The Claude desktop app writes no `ai-title`; its own file names the conversation (`claude-desktop-conversations.md`
  // CD2). macOS and, since CDB5, Windows are the systems where that file's place is measured (CD6) - elsewhere nothing is
  // looked for. One reader for both lists below, so a file is read once however many lists ask (CD5).
  const desktopFolder = environment.platform === 'darwin' ? DESKTOP_SESSIONS.folder : environment.platform === 'win32' ? DESKTOP_SESSIONS.windowsFolder : undefined;
  const desktopTitles = desktopFolder === undefined
    ? undefined
    : new ClaudeDesktopTitles({ directories: files, files, folder: join(environment.home, ...desktopFolder) });
  const titles = new ProviderTitles({
    'claude-code': new ClaudeCodeSessionTitles({ transcripts: files, redactor: titleRedactor, ...(desktopTitles === undefined ? {} : { desktop: desktopTitles }) }),
    codex: new CodexSessionTitles({ files, directories: files, path: join(environment.home, ...THREAD_NAMES.file), redactor: titleRedactor }),
    // CPB35: the title the apps show, from `workspace.yaml`; where it was held from `client_name`; its last record's time.
    // VC5: a chat in VS Code by its own log - its title, a code editor, its last request's time.
    copilot: new CopilotTitlesRouter({
      runtime: new CopilotSessionTitles({ files, tails: files, redactor: titleRedactor }),
      vsCode: new VsCodeChatTitles({ discovery: vsCodeChats, redactor: titleRedactor }),
      isVsCodeChat: (input) => recogniseVsCodeChat(files, files, input),
    }),
  });
  // which-project V9-V11: the person's projects, for the window the sidebar's card opens. A title from another project
  // passes a redactor of its own, as this project's titles do.
  // A folder only Codex worked in is listed under the id Claude Code would give it, so a folder in both is one project
  // (decided 2026-09-29).
  // which-project V10b: on macOS, another project's folder where the system asks before an app reads is not looked into.
  const leaveAlone = environment.platform === 'darwin'
    ? (folder: string): boolean => leftAlone(folder, environment.workingDirectory, environment.home)
    : undefined;
  const projects = new CombinedProjectCatalogue([
    new ClaudeCodeProjectCatalogue({ directories: files, transcripts: files, redactor: new Redactor(randomUUID()), home: environment.home, ...(leaveAlone === undefined ? {} : { leaveAlone }), ...(desktopTitles === undefined ? {} : { desktop: desktopTitles }) }),
    new CodexProjectCatalogue({ index: codexIndex, directories: files, sessionsRoot: codexRoot, projectId: projectDirectoryName, ...(leaveAlone === undefined ? {} : { leaveAlone }) }),
    new CopilotProjectCatalogue({
      index: copilotIndex, directories: files, sessionsRoot: copilotRoot, projectId: projectDirectoryName, redactor: new Redactor(randomUUID()),
      ...(leaveAlone === undefined ? {} : { leaveAlone }),
    }),
    // VC5: a folder only Copilot in VS Code worked in is a project too - the projects window, the computer's page.
    new VsCodeProjectCatalogue({
      discovery: vsCodeChats, directories: files, projectId: projectDirectoryName, redactor: new Redactor(randomUUID()),
      ...(leaveAlone === undefined ? {} : { leaveAlone }),
    }),
  ]);

  // One person's record of what they did about a file, beside nothing else and outside every project
  // (`worth-running-every-day` R33). The directory is named the way Claude Code names the project's sessions.
  const recordsOf = (folder: string): string => join(environment.home, '.agentwhy', 'projects', projectDirectoryName(folder));
  const projectRecords = recordsOf(environment.workingDirectory);
  const marks = new FileMarkStore(join(projectRecords, 'marks.jsonl'));
  // Beside it, the conversations a person asked to check although they were older than a run (F55).
  const checked = new FileCheckedStore(join(projectRecords, 'checked.jsonl'));
  // Whether this person finished the onboarding, here and anywhere: one file for every project, since the intro plays
  // once per person (`.ai/specs/2026-09-24-onboarding.md` W21, N1, N2). Outside every project, as the marks are.
  const onboarding = new FileOnboardingStore(join(environment.home, '.agentwhy', 'onboarding.jsonl'), projectDirectoryName(environment.workingDirectory));
  // GD26: the computer's own line in the same record - a name no project's folder can have, which all start with a dash.
  const computerOnboarding = new FileOnboardingStore(join(environment.home, '.agentwhy', 'onboarding.jsonl'), 'this-computer');
  // Which projects this person took off their own list (`remove-a-project-from-the-list` RM6): one file for every
  // project, beside the record above, since the list is the person's and not a project's.
  const removedProjects = new FileRemovedProjects(join(environment.home, '.agentwhy', 'removed-projects.jsonl'));

  // One set of rules for the preferences file, with two ways in: this command, and the page's Notifications panel.
  const notices = new NoticeSettings({
    files,
    writer: files,
    path: preferencesPath(environment),
    workingDirectory: environment.workingDirectory,
  });

  // PF2: the page server running for this project, remembered in the person's own folder under the project's key.
  const pageServers = new FilePageServers(join(environment.home, '.agentwhy'));
  const thisProject = projectDirectoryName(environment.workingDirectory);
  const pid = environment.pid;

  // R58 with RMD1: a page's change runs the setup a terminal runs, built for the folder it is about. Nothing here can
  // ask a question - the page's own confirm step is the consent - so the choosers are never reached and say so if they
  // ever are.
  const setupFor = (folder: string): SetupUseCase => new CopilotMirror({
    setup: withCodexCard(new CodexMirror({
      setup: new ProjectSetup({
        files,
        // `2026-11-25-what-a-hook-runs.md` WR10: a copy that is gone is never repeated, and an update puts its hooks back.
        directories: files,
        copyUsers,
        chooser: unaskable('a choice'),
        hookChooser: unaskable('a list'),
        asker: unaskable('a question'),
        interactive: false,
        workingDirectory: folder,
        home: environment.home,
        realHome,
        invocation,
        platform: environment.platform,
      }),
      files,
      chooser: unaskable('a choice'),
      interactive: false,
      workingDirectory: folder,
      invocation,
      ...codexMirrorShared,
    }), unaskable('a choice'), false),
    files,
    chooser: unaskable('a choice'),
    interactive: false,
    workingDirectory: folder,
    ...copilotMirrorShared,
    // CB9, R7: a page writes Copilot's file only from Copilot's own window, whose confirmation names it - never as a
    // part of another write, whose window does not.
    onlyWhenNamed: true,
  });

  // G7-G10: the computer's rules from a page, whose confirmation window is the consent - nothing here can ask.
  const pageProtect = globalProtect(unaskable('a choice'), false);
  const start = new SessionStart({
    // PWO1: on Windows a project's `refuse` that does not cover `PowerShell` is half installed.
    platform: environment.platform,
    ...(pid === undefined
      ? {}
      : {
          pageServer: {
            // PF7: the version too, so a later `--detach` of another agentwhy starts its own rather than handing this over.
            write: async (url: string) => {
              const version = await invocation.version();
              await pageServers.write(thisProject, { url, pid, startedAt: Date.now(), ...(version === undefined ? {} : { version }) });
            },
            remove: () => pageServers.remove(thisProject, pid),
          },
        }),
    catalogue,
    // everything-on-this-computer step 2 (G11, GD17): the computer's view lists every project's conversations, each read
    // under its own project's told lists - the projects the window lists, each by the one-folder catalogue.
    everyProject: new EveryProjectCatalogue(projects, catalogue),
    tellIn: (folder: string) => tellListPaths(environment.home, folder),
    // GD18: a file on the computer's page is its project's, and its mark is read from that project's own record.
    marksIn: (folder: string) => new FileMarkStore(join(recordsOf(folder), 'marks.jsonl')),
    computerOnboarding,
    // GD21: what the computer's page shows, as the person last chose it - kept beside agentwhy's other records.
    computerView: new FileComputerView(join(environment.home, '.agentwhy', 'computer-view.json')),
    report,
    files,
    tell,
    tellLists,
    // live-pages L4: a clock that only moves forward, to space out reading a session the agent is still writing.
    elapsed: () => performance.now(),
    // `the-page-first` PR1: a served run stops waiting for its reading, and serves the page first.
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    policyFiles: files,
    directories: files,
    browser,
    // The Conversations page is the index; To fix, This month and Settings are pages of their own, on the UI kit.
    // The earlier page they were views of is gone (`.ai/plans/2026-09-23-to-fix-redesign.md` step 4).
    renderer: new ConversationsRenderer(APP_LINKS),
    pages: {
      [APP_LINKS.month]: new MonthRenderer(APP_LINKS),
      [APP_LINKS.toFix]: new ToFixRenderer(APP_LINKS),
      [APP_LINKS.settings]: new SettingsRenderer(APP_LINKS),
    },
    // Days and times on the page are this machine's (`for-people-who-build-with-ai.md` O2).
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    digest: new TextDigestRenderer('counts', { colour: environment.colour }),
    marks,
    checked,
    // The first page a project's first served run opens (W23), and written with every served run (W25).
    onboarding: { page: new OnboardingRenderer(APP_LINKS), file: APP_LINKS.onboarding, store: onboarding },
    // G7-G10: the onboarding's computer-wide path; its confirmation is the consent, so nothing here can ask (R58).
    everywhere: new Everywhere({
      files,
      home: environment.home,
      platform: environment.platform,
      tellLists,
      protect: pageProtect,
      codexOnThisComputer: codexHere,
      invoke: () => invocation.find(),
      // `2026-11-25-what-a-hook-runs.md` WR10: Codex's check that runs a copy is `on` only with this run's Node.
      copyNode: () => invocation.copyNode(),
      // AP9: agentwhy's Claude Code plugin, read for the computer's Alerts and the onboarding's computer step.
      plugin: () => pluginPresence(files, environment.home, environment.platform),
      // GD23: alerts in every project, from the computer's Alerts; its window is the consent.
      // WR10: the switch reads whether the alerts run, their copy there; Uninstall takes out what is written.
      alerts: { on: () => pageProtect.alertsOn(), written: () => pageProtect.alertsWritten(), set: (on: boolean) => pageProtect.alerts(on, { yes: true }) },
      // RW14: the computer's check of shell commands, taken out by the computer's Uninstall with the rest.
      check: { on: () => pageProtect.refuseOn(), written: () => pageProtect.refuseWritten(), set: (on: boolean) => pageProtect.refuse(on, { yes: true }) },
    }),
    titles,
    projects,
    // which-project V14, V15: another project shown in the same tab, by a run the shell starts beside this one.
    ...(environment.switchTo === undefined ? {} : { switchTo: environment.switchTo }),
    ...(environment.handedOver === undefined ? {} : { handedOver: environment.handedOver }),
    ...(environment.arrivedFrom === undefined ? {} : { arrivedFrom: environment.arrivedFrom }),
    ...(environment.served === undefined ? {} : { served: environment.served }),
    ...(environment.pastRuns === undefined ? {} : { pastRuns: environment.pastRuns }),
    // V12: the computer's own folder window - macOS's, measured (VB1), or Windows', not yet (VB7). Elsewhere none.
    folderChooser: environment.platform === 'win32' ? new PowershellFolderChooser(environment.platform) : new OsascriptFolderChooser(environment.platform),
    // a-file-in-its-place IP2: the system's own window for the places a computer rule is for.
    placeChooser: new SystemPlaceChooser(environment.platform),
    // R50-R54: the page `start` opens is served from the loopback address, behind a token only that page is given.
    server: environment.server ?? new NodeLocalServer(),
    ...(environment.reports === undefined ? {} : { shelf: environment.reports }),
    // R58: a change made in Settings runs through the same setup a terminal runs. Nothing here can ask a question:
    // the page's own confirm step is the consent, so the choosers are never reached and say so if they ever are.
    // nothing-updates-by-itself U2: the version this run is, beside the hooks' own, for the update notice.
    invocation,
    // codex-blocks-too CK5: every write of Claude Code's `refuse` - a switch, Finish blocking, the onboarding - writes
    // Codex's with it, in a project that uses Codex.
    setup: setupFor(environment.workingDirectory),
    // RMD1: the same setup, built for another listed project - for taking agentwhy out of it, and (GD32) for a row's
    // Block or Track on the computer's page, written into the project its file is in.
    setupIn: setupFor,
    // WR11: after an uninstall, the copies kept in the home folder that no hook of a known project, the computer, Codex or
    // Copilot runs are taken away. Where there is no Node, no copy was ever placed.
    ...(node === undefined ? {} : {
      copiesNotRun: (project?: string): Promise<string> => new CopyCleanup({
        copier: new NodeAgentwhyCopier({ packageRoot: undefined, execPath: node, home: environment.home, platform: environment.platform, user: environment.user }),
        files, home: environment.home, users: copyUsers, ...(leaveAlone === undefined ? {} : { leaveAlone }),
      }).run(project),
    }),
    // GD32: and that project's told lists, for a row's Track on the computer's page - beside its settings, as its own run's.
    tellListsIn: (folder: string) => new TellLists({ files, writer: files, paths: tellListPaths(environment.home, folder), home: environment.home }),
    removedProjects,
    // CK6, amended 2026-10-01: Settings' Codex line, in a project with no Codex conversation of its own.
    codexOnThisComputer: codexHere,
    // CB11: and Copilot's, in a project with no Copilot conversation of its own.
    copilotOnThisComputer: copilotMirrorShared.copilotOnThisComputer,
    // VC6: Copilot's chats in VS Code no row reads, counted for Conversations' line.
    vsCodeChats: async (folder: string) => (await vsCodeChats.list(folder)).unread,
    // AP9, AP12: agentwhy's Claude Code plugin, read for each project's Settings and its Uninstall.
    plugin: (project: string) => pluginPresence(files, environment.home, environment.platform, project),
    // `2026-11-25-what-a-hook-runs.md` WR10: a report is kept only with the state of its AI's check it was drawn with.
    checkGone,
    // a-cloned-repos-hooks CRD4 a: what the project's own files make Claude Code run that is not agentwhy's, a salt per read;
    // the home folder, so a copy of agentwhy is agentwhy's only where it is this person's own (WR7a).
    projectCommands: (folder: string, invoke?: string) => projectCommandsIn(files, folder, new Redactor(randomUUID(), projectRootOf([folder])), invoke, environment.home),
    // R26a: the panel that says what a person is told, writing the one file outside every project.
    notices,
    printer: new StreamPrinter(environment.output),
    // The wordmark above the answer, and colour over it: both decided in the shell, neither read from a stream here.
    terminal: { colour: environment.colour, decorated: environment.terminal },
    token: () => randomUUID(),
    clock: () => Date.now(),
    workingDirectory: environment.workingDirectory,
    home: environment.home,
    realHome,
    temporaryDirectory: environment.temporaryDirectory,
    now: environment.now,
  });

  // `worth-running-every-day` R15b: what `check` says to type next, as the person running it can type it.
  const typed = async () => typedInvocation(await invocation.published());
  const check = new SessionCheck({
    catalogue: claudeCatalogue,
    report,
    files,
    tell,
    home: environment.home,
    createRenderer: (options, command) => new TextDigestRenderer(options.full ? 'full' : 'brief', { colour: environment.colour, command }),
    typed,
    marks,
    workingDirectory: environment.workingDirectory,
    now: environment.now,
    // `2026-11-25-what-a-hook-runs.md` WR10: a check whose copy of agentwhy is gone is said first.
    directories: files,
  });

  // What both hooks share - Claude Code's `watch` and Codex's Stop (`codex-says-it-too` CX1): the redactor, the words,
  // the store, the person's choices and how agentwhy runs. What differs is handed to each below.
  const alertStore = new FileAlertStore(environment.temporaryDirectory, environment.user);
  const chatClock = () => Date.now();
  const fetchedRun: FetchedRun = environment.systemHome === undefined || environment.node === undefined
    ? { latest: async () => undefined }
    : new NodeFetchedRun({
      execPath: environment.node,
      systemHome: environment.systemHome,
      platform: environment.platform,
      variables: environment.variables,
      temporary: environment.temporaryDirectory,
      user: environment.user,
    });
  const watching = {
    files,
    // `2026-11-25-what-a-hook-runs.md` WR10: a copy a hook runs is looked for before any copy steps aside for it.
    directories: files,
    tell,
    // Its own salt, as every report has: nothing it redacts means anything outside this one run.
    createRedactor: (projectRoot: ProjectRoot) => new Redactor(randomUUID(), projectRoot, false),
    words: (wayIn: WayIn) => new NoticeWordsRenderer(wayIn),
    notifier: new OsNotifier(environment.platform),
    home: environment.home,
    // What one hook run leaves for the next: outside every project, and swept by age (`a-notice-in-the-conversation` R7).
    store: alertStore,
    // What a person chose about being told: their own file, outside every project, read on every run (R22, R25).
    preferencesPath: preferencesPath(environment),
    // R29: the language of a line nobody chose one for.
    ...(environment.locale === undefined ? {} : { locale: environment.locale }),
    invocation,
    fingerprints,
    // `2026-11-01-a-key-in-your-message.md` PKD9: the same hooks stop a person's message holding a key. PK4: whether `.env`
    // is closed to the AI where the message was written is what `refuse` answers for `cat .env` there, under the rules it
    // would apply - the project found above the folder and the computer's - so the words promise no more than holds.
    messages: new KeyMessageCheck({
      envBlocked: async (workingDirectory) => {
        // No hook input is read: the line is asked of the rules directly.
        const refusal = new CommandRefusal({
          input: { readAll: async () => undefined },
          files, directories: files, workingDirectory, home: environment.home, tell, tail: files,
        });
        return (await refusal.decideLine('cat .env', workingDirectory, { everywhere: true })).kind === 'refuse';
      },
      // PK10: the same store `watch` keeps a turn's alerts in, under a key of its own, so `Stop` never takes it for one.
      memory: refusalMemory(alertStore),
    }),
    // `2026-11-24-open-agentwhy-from-the-chat.md` RO4: the same hooks open agentwhy's page for a person who asked.
    opens: new OpenFromChat({ run: new NodeDetachedRun(environment.node ?? 'node', environment.script, environment.variables, environment.temporaryDirectory) }),
    // `2026-11-25-update-agentwhy-from-the-chat.md` UF2, UF3: and fetch the newest for a person who wrote *update agentwhy*. Without
    // the system's home or this Node's path nothing is fetched, which the AI is told as a failure to fetch (UFD5, UFD8).
    updates: new UpdateFromChat({ fetch: fetchedRun, clock: chatClock }),
    // UFD6: the 15 s of that fetch are counted from the phrase matched.
    clock: chatClock,
  };
  const codexWatch = new SubagentWatch({
    ...watching,
    source: new CodexSessionSource({ discovery: codexDiscovery, files, sessionsRoot: codexRoot, index: codexIndex }),
    input: new NodeTextInput(environment.input),
    turnFormat: codexTurnFormat(files, new CodexTurnRefusals(files), environment.home),
  });

  const watch = new SubagentWatch({
    ...watching,
    source: new ClaudeCodeSessionSource({ discovery: new ClaudeCodeSessionDiscovery(files), files }),
    input: new NodeTextInput(environment.input),
    // R14: the agent is asked to speak only where a person is reading, and the entry point is what says so.
    ...(environment.entryPoint === undefined ? {} : { entryPoint: environment.entryPoint }),
    // R18: the agent runs agentwhy the way this project's hook does; J6: else the way this hook was started.
    ...(environment.projectDirectory === undefined ? {} : { projectDirectory: environment.projectDirectory }),
  });

  // Drawn above the first question each of these commands asks, and not again: one banner per command.
  const logo = (): TerminalBanner => new TerminalBanner(terminalLogo([TAGLINE], { colour: environment.colour, ascii: false }));
  const setupBanner = logo();

  // Registration order is the order `--help` lists them in, so the way in comes first.
  // PF3-PF6: the pages served from the background - the running server reused, else one started, else files.
  const detached = new DetachedStart({
    servers: pageServers,
    // PF7: a running server is reused only where its record names this agentwhy's version.
    version: () => invocation.version(),
    probe: new NodePageProbe(),
    background: new NodeBackgroundRun(environment.node ?? 'node', environment.script, environment.variables),
    browser,
    project: thisProject,
    // UF3: the folder this run is for - the one `--project` named, where it was given - which the server is told.
    folder: environment.workingDirectory,
    files: start,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    clock: () => Date.now(),
    // AW1: the address `--detach` hands over names the welcome where this project is to meet it, as the address a
    // served run prints does. The same decision the run itself asks (W23), from the same record and settings files.
    welcome: {
      file: APP_LINKS.onboarding,
      project: projectName(environment.workingDirectory),
      opens: async () =>
        (await welcomeIn(environment.workingDirectory, {
          store: onboarding,
          files,
          home: environment.home,
          realHome,
          now: () => Date.now(),
        })).opens,
    },
    // UF3: `--update-asked` reads what the opened page offers about updating from the model that page's notice is drawn from.
    updateAsked: (setupOpens) => start.updateFound(setupOpens),
  });
  const callFinder = new ClaudeCodeCallFinder({ catalogue: claudeCatalogue, transcripts: files, sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)) });
  const start_ = new StartCliCommand({ start, detached, now: environment.now });
  const why = new WhyCliCommand({
    catalogue,
    // AYO7, AYD10, AYD12: a conversation the working folder does not list is looked for in Claude Code's store - the
    // skill is Claude Code's - in the folders above, then by its record's name, opening nothing to find it.
    elsewhere: { catalogue: claudeCatalogue, finder: claudeCatalogue },
    reportFor: (choice, folder) => sessionReport(() => new ChatAnswerRenderer(choice), folder),
    workingDirectory: environment.workingDirectory,
    // The language as `hide-keys` reads it - the folder's choice, then the system's, then English - with the reader
    // `watch`'s line is in (`chosenLanguage`), so the line and the answer beside it are in one language.
    lang: async (folder) =>
      (await chosenLanguage((path) => files.readText(path), folder).catch(() => undefined)) ?? langOfLocale(environment.locale) ?? 'en',
    // AYO9: a view's command names no conversation; it is the one Claude Code says the AI is in.
    thisConversation: conversationOfTheAi(environment.variables),
    done: async (folder, lastActive) => {
      const { records } = await new FileMarkStore(join(recordsOf(folder), 'marks.jsonl')).read();
      return new Set([...standingMarks(records)].filter(([, mark]) => lastActive <= mark.at).map(([path]) => path));
    },
  });
  // RB7: a mark is the person's own word, so the command knows whether an AI ran it.
  const check_ = new CheckCliCommand({ check, now: environment.now, runByAnAi: runByAnAi(environment.variables, environment.inputIsTerminal), typed });
  const setupChooser = new ClackChooser(environment.input, environment.output, setupBanner);
  const init_ = new InitCliCommand(
    new CopilotMirror({
      setup: withCodexCard(new CodexMirror({
        setup: new ProjectSetup({
          files,
          // WR10, as above.
          directories: files,
          copyUsers,
          chooser: setupChooser,
          hookChooser: new ClackMultiChooser(environment.input, environment.output, setupBanner),
          asker: new ClackAsker(environment.input, environment.output, setupBanner),
          interactive: environment.interactive,
          workingDirectory: environment.workingDirectory,
          home: environment.home,
          realHome,
          invocation,
          platform: environment.platform,
        }),
        files,
        chooser: setupChooser,
        interactive: environment.interactive,
        workingDirectory: environment.workingDirectory,
        invocation,
        ...codexMirrorShared,
      }), setupChooser, environment.interactive),
      files,
      chooser: setupChooser,
      interactive: environment.interactive,
      workingDirectory: environment.workingDirectory,
      ...copilotMirrorShared,
    }),
  );
  const protect_ = new ProtectCliCommand(globalProtect(setupChooser, environment.interactive));
  // One banner for both ports this command can ask through - the range question, then the list - so it is drawn once.
  const sessionsBanner = logo();
  const sessions_ = new SessionsCliCommand({
    catalogue,
    workingDirectory: environment.workingDirectory,
    chooser: new ClackChooser(environment.input, environment.output, sessionsBanner),
    asker: new ClackAsker(environment.input, environment.output, sessionsBanner),
    titles,
    report,
    width: widthFor(environment.columns),
    interactive: environment.interactive,
    now: environment.now,
  });

  // `agentwhy menu`: the few things to do here, in the order most people want them.
  const menu = new MenuCliCommand({
    chooser: new ClackChooser(environment.input, environment.output, logo()),
    printer: new StreamPrinter(environment.output),
    interactive: environment.interactive,
    // Named by what a person gets, with the command beside it. `start` leads while `check`'s rows are unmeasured
    // (spec §5): a page carries a row that turns out to be a mention far better than a list in a terminal does.
    entries: [
      { label: 'Open the last 7 days of sessions', detail: 'agentwhy start', command: start_ },
      { label: 'List what to rotate or check', detail: 'agentwhy check', command: check_ },
      { label: 'Open one session', detail: 'agentwhy sessions', command: sessions_ },
      // The hint carries the words a person searches by - the list filters on both, and "settings" is what
      // this is called out loud, while `init` is what the command is called.
      { label: 'Set up protection for this project', detail: "agentwhy init · what agents can do, what's protected", command: init_ },
    ],
  });

  // R72-R73: a bare `agentwhy` opens the page, and only where a person is there to see it. With no terminal there is
  // no such command, so the router's usage error stands and nothing is opened or served.
  return new CommandRouter([
    start_,
    menu,
    // Then the command a person runs every day, and the one that sets a project up to be told without asking.
    check_,
    init_,
    // Beside it, the one for the files no project holds (G1): it needs no project, and says so.
    protect_,
    sessions_,
    // What a person wants to be told, and where: the file the hook reads, changed from a terminal or from the page.
    new NotifyCliCommand({ settings: notices }),
    new ReportCliCommand(report, environment.columns),
    why,
    new CardsCliCommand({
      stream: new NodeLineStream(environment.input, environment.output),
      answers: cardAnswers({
        lang: async () =>
          (await chosenLanguage((path) => files.readText(path), environment.workingDirectory).catch(() => undefined)) ?? langOfLocale(environment.locale) ?? 'en',
        why,
        atHome: relative(environment.home, environment.workingDirectory) === '',
        now: () => Date.now(),
        server: new ServerAnswers({
          servers: pageServers,
          keyOf: projectDirectoryName,
          version: () => invocation.version(),
          source: new NodeAnswerSource(),
          run: new NodeDetachedRun(environment.node ?? 'node', environment.script, environment.variables, environment.temporaryDirectory),
          sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
          elapsed: () => performance.now(),
          project: environment.workingDirectory,
          home: environment.home,
        }),
        // CVB22: a call says which it is; a server started before a `/clear` was told of the conversation before it.
        self: async (callId) => (callId === undefined ? undefined : await callFinder.conversationOf(callId, environment.workingDirectory).catch(() => undefined)) ?? conversationOfTheAi(environment.variables),
      }),
      version: () => invocation.version(),
      inputIsTerminal: environment.inputIsTerminal,
    }),
    new DoctorCliCommand(doctor),
    // Last: it is run by a hook, not by a person looking for where to begin.
    new WatchCliCommand({ watch, interactive: environment.inputIsTerminal }),
    new RefuseCliCommand({
      refusal: new CommandRefusal({
        input: new NodeTextInput(environment.input),
        files,
        directories: files,
        workingDirectory: environment.workingDirectory,
        home: environment.home,
        tell,
        // RW15: where a Codex command runs, from the end of its rollout.
        tail: files,
      }),
      interactive: environment.inputIsTerminal,
    }),
    new CodexStopCliCommand(codexWatch, environment.inputIsTerminal),
    // `2026-10-15-agentwhy-as-a-plugin.md` AP6: the plugin's `SessionStart` hook, one paragraph where nothing is set up.
    new SessionStartCliCommand(new SessionStartNote({
      input: new NodeTextInput(environment.input),
      files,
      home: environment.home,
      realHome,
      temporaryDirectory: environment.temporaryDirectory,
      onboardingOf: (project) => new FileOnboardingStore(join(environment.home, '.agentwhy', 'onboarding.jsonl'), project),
      computerOnboarding,
      told: new FileStartNoteStore(join(environment.home, '.agentwhy', 'plugin-said.jsonl')),
      now: () => Date.now(),
    }), environment.inputIsTerminal),
    // R73 stands (`a-page-not-a-file` PFD3): off a terminal a bare `agentwhy` opens nothing and serves nothing. But the
    // reader of that refusal is usually an AI agent asked to start agentwhy and send a link, and the usage alone left it
    // guessing: measured 2026-10-04 in three apps, one guessed `start --detach` and one gave up. So the refusal names it.
  ], environment.interactive ? start_ : undefined,
  'There is no terminal here, so a bare agentwhy opens nothing and serves nothing.\n' +
  'To serve a page and return at once - what an agent asked to send someone a link needs - run:\n' +
  '  agentwhy start --detach');
}
