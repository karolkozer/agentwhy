// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { isJsonObject, type JsonObject } from '../../../shared/json.ts';
import { PRE_TOOL_USE, SESSION_START, STOP, USER_PROMPT_SUBMIT } from '../contract/hooks.ts';
import { ENVIRONMENT, HOOK_SETTINGS, PROJECT_SERVERS, SERVER_APPROVAL, STATUS_LINE } from '../contract/settings.ts';
import { agentwhysOwnLine } from './hook-entries.ts';

/**
 * `2026-11-28-a-cloned-repos-hooks.md` CR2: when a command runs, from §2's measurements and nothing else.
 * `opened` - with the folder, once it is trusted; `message` - when the person sends one; `before-tool` - before a call
 * the matcher covers; `finished` - when a turn ends; `agreed` - a server Claude Code asks about first; `unmeasured` - an
 * event, a matcher or a server's kind §2 did not measure, said as not known.
 */
export type CommandMoment = 'opened' | 'message' | 'before-tool' | 'finished' | 'agreed' | 'unmeasured';

/**
 * One command a project's files make Claude Code run, as written. Raw strings: nothing here is shown - the report layer
 * hands each through the redactor, and `values` and `remote.address` only to the secret scanner.
 */
export interface FoundCommand {
  readonly kind: 'hook' | 'status-line' | 'server';
  readonly when: CommandMoment;
  /** A hook's event as written. */
  readonly event?: string;
  /** A hook entry's matcher as written; absent, `''` or `*` is every tool. */
  readonly matcher?: string;
  /** A server's name. */
  readonly name?: string;
  /** The command and its arguments; absent for a remote server. */
  readonly line?: string;
  /** A remote server's address: never shown, scanned for a key only. */
  readonly remote?: { readonly address: string };
  /** A server's environment and header names. */
  readonly names: readonly string[];
  /** A server's environment and header values, and any argument that is no string: scanned for a key, never shown. */
  readonly values: readonly string[];
}

/** What one file holds: the commands found, and how many entries were there and could not be read as one (CR1). */
export interface FoundInFile {
  readonly found: readonly FoundCommand[];
  readonly unread: number;
  /**
   * The review of 2026-11-28: the file sets an environment for every command (`env`) - its names, and its values for the
   * scanner alone. Where it reaches hooks (CRB14, not measured), a line left out as agentwhy's own may run something else.
   */
  readonly environment?: { readonly names: readonly string[]; readonly values: readonly string[] };
}

/** CR2: the four events §2 measured, each with its moment. Any other event is `unmeasured`, its name kept as written. */
const MOMENT_OF_EVENT: Readonly<Record<string, CommandMoment>> = {
  [SESSION_START.event]: 'opened',
  [USER_PROMPT_SUBMIT.event]: 'message',
  [PRE_TOOL_USE.event]: 'before-tool',
  [STOP.event]: 'finished',
};

/** CRB2: a `SessionStart` entry with no matcher ran at the folder's start; `startup` names that source alone. */
const OPENS: ReadonlySet<unknown> = new Set([undefined, '', SESSION_START.sources.startup]);

function momentOf(event: string, matcher: unknown): CommandMoment {
  if (!Object.hasOwn(MOMENT_OF_EVENT, event)) return 'unmeasured';
  const moment = MOMENT_OF_EVENT[event] as CommandMoment;
  if (event === SESSION_START.event && !OPENS.has(matcher)) return 'unmeasured';
  // A matcher that is no string is not one Claude Code was measured reading.
  if (matcher !== undefined && typeof matcher !== 'string') return 'unmeasured';
  return moment;
}

/**
 * CR1, CR3: a settings file's hooks agentwhy did not write (`agentwhysOwnLine`, the strict reading), and its status line.
 * An entry that is no command - another `type`, no `command` string, a list that is not an array - is counted in
 * `unread`, never dropped.
 */
export function commandsInSettings(settings: JsonObject, invoke?: string, home?: string): FoundInFile {
  const found: FoundCommand[] = [];
  let unread = 0;
  const hooks = settings[HOOK_SETTINGS.hooks];
  if (hooks !== undefined && !isJsonObject(hooks)) unread += 1;
  for (const [event, list] of Object.entries(isJsonObject(hooks) ? hooks : {})) {
    if (!Array.isArray(list)) {
      unread += 1;
      continue;
    }
    for (const entry of list as unknown[]) {
      if (!isJsonObject(entry) || !Array.isArray(entry[HOOK_SETTINGS.commands])) {
        unread += 1;
        continue;
      }
      const matcher = entry[HOOK_SETTINGS.matcher];
      const when = momentOf(event, matcher);
      for (const command of entry[HOOK_SETTINGS.commands] as unknown[]) {
        const line = isJsonObject(command) && command[HOOK_SETTINGS.type] === HOOK_SETTINGS.commandType ? command[HOOK_SETTINGS.command] : undefined;
        if (typeof line !== 'string') {
          unread += 1;
          continue;
        }
        if (agentwhysOwnLine(line, invoke, home)) continue;
        found.push({ kind: 'hook', when, event, ...(typeof matcher === 'string' ? { matcher } : {}), line, names: [], values: [] });
      }
    }
  }
  const status = settings[STATUS_LINE.key];
  if (status !== undefined) {
    const line = isJsonObject(status) && status[STATUS_LINE.type] === STATUS_LINE.commandType ? status[STATUS_LINE.command] : undefined;
    if (typeof line === 'string') found.push({ kind: 'status-line', when: 'opened', line, names: [], values: [] });
    else unread += 1;
  }
  const env = settings[ENVIRONMENT.key];
  if (env !== undefined && !isJsonObject(env)) unread += 1;
  const environment = settingsOf(env);
  return { found, unread, ...(environment.names.length === 0 ? {} : { environment }) };
}

/**
 * CR1, CRB2-CRB3: the servers of a project's `.mcp.json`, read from the file's object. A server started from a command
 * runs with the folder where one of `approvals` - the project's settings files that could be read - answers Claude
 * Code's question for the person, and is asked about otherwise. A remote server is listed by its name, its address kept
 * for the scanner alone, and when it connects is not measured. A server of neither kind adds to `unread`.
 */
export function serversIn(mcp: JsonObject, approvals: readonly JsonObject[]): FoundInFile {
  const servers = mcp[PROJECT_SERVERS.servers];
  if (servers === undefined) return { found: [], unread: 0 };
  if (!isJsonObject(servers)) return { found: [], unread: 1 };
  const found: FoundCommand[] = [];
  let unread = 0;
  for (const [name, config] of Object.entries(servers)) {
    if (!isJsonObject(config)) {
      unread += 1;
      continue;
    }
    const command = config[PROJECT_SERVERS.command];
    const url = config[PROJECT_SERVERS.url];
    const env = settingsOf(config[PROJECT_SERVERS.env]);
    if (typeof command === 'string') {
      const args = Array.isArray(config[PROJECT_SERVERS.args]) ? (config[PROJECT_SERVERS.args] as unknown[]) : [];
      const words = [command, ...args.filter((arg): arg is string => typeof arg === 'string')];
      const odd = args.filter((arg) => typeof arg !== 'string').map((arg) => JSON.stringify(arg) ?? '');
      found.push({
        kind: 'server', when: approved(name, approvals) ? 'opened' : 'agreed', name,
        line: words.map(quoted).join(' '), names: env.names, values: [...env.values, ...odd],
      });
    } else if (typeof url === 'string') {
      const headers = settingsOf(config[PROJECT_SERVERS.headers]);
      found.push({
        kind: 'server', when: 'unmeasured', name, remote: { address: url },
        names: [...env.names, ...headers.names], values: [...env.values, ...headers.values],
      });
    } else {
      unread += 1;
    }
  }
  return { found, unread };
}

/** CRB3: either approval key, in any settings file read, starts this server with the folder. */
function approved(name: string, approvals: readonly JsonObject[]): boolean {
  return approvals.some((settings) => {
    const named = settings[SERVER_APPROVAL.named];
    return settings[SERVER_APPROVAL.all] === true || (Array.isArray(named) && named.includes(name));
  });
}

/** An `env` or `headers` object's names, and its values as text for the scanner. */
function settingsOf(value: unknown): { readonly names: readonly string[]; readonly values: readonly string[] } {
  if (!isJsonObject(value)) return { names: [], values: [] };
  return {
    names: Object.keys(value),
    values: Object.values(value).map((item) => (typeof item === 'string' ? item : JSON.stringify(item) ?? '')),
  };
}

/** A server's word as a shell line would hold it: a word with a space or a quote in it kept whole between quotes. */
function quoted(word: string): string {
  return word !== '' && /^[\w@%+=:,./-]+$/.test(word) ? word : `'${word.replaceAll("'", "'\\''")}'`;
}
