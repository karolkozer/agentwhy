// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { join } from 'node:path';
import { FileAccessError } from '../../../ports/file-access-error.ts';
import type { FileReader } from '../../../ports/file-reader.ts';
import { USER_HOOKS } from '../contract/hooks.ts';
import { copyCommand, copyOf } from '../../../shared/agentwhy-copy.ts';
import { isPlainInvocation } from '../../../shared/plain-invocation.ts';
import { tomlLines, type ConfigEdit } from './hook-approval.ts';

/**
 * The server of agentwhy's card as `~/.codex/config.toml` names it (`2026-11-25-the-card-in-codex.md` CCX1, CCX4): agentwhy's own table
 * with what it runs, one a person wrote, none, or a form a line edit does not read.
 */
export type CardServer =
  | { readonly kind: 'absent' }
  | { readonly kind: 'own'; readonly run: readonly string[]; readonly env?: CardEnv; readonly disabled: boolean }
  | { readonly kind: 'yours'; readonly disabled: boolean }
  | { readonly kind: 'unsafe'; readonly reason: string };

/** What a server's table sets in its environment. */
export type CardEnv = Readonly<Record<string, string>>;

/**
 * `2026-11-25-what-a-hook-runs.md` WR4, WR12: the one environment agentwhy's table sets, and only where it runs a copy kept in
 * the home folder - `NODE_OPTIONS` cleared, as the copy's hook command clears it, since Codex starts a server with no shell.
 */
export const COPY_ENV: CardEnv = { NODE_OPTIONS: '' };

/** For whoever reads the file. Codex drops comments from these tables when it writes one itself, so nothing is told from it. */
const OWN_COMMENT = '# agentwhy\'s card in Codex\'s desktop app; `agentwhy init --remove --codex-card` takes it out.';
const HEADER = /^\s*\[/;
const OWN_HEADER = /^\[mcp_servers\.agentwhy\]\s*(?:#.*)?$/;
/** Any other header that names it: quoted, spaced, an array, or a table under it. */
const NAMED_HEADER = /^\s*\[\[?\s*(?:mcp_servers|"mcp_servers"|'mcp_servers')\s*\.\s*(?:agentwhy|"agentwhy"|'agentwhy')\s*(?:\.|\])/;
const SUB_HEADER = /^\[mcp_servers\.agentwhy\./;
const SERVERS_HEADER = /^\s*\[\s*(?:mcp_servers|"mcp_servers"|'mcp_servers')\s*\]/;
export const DISABLED = /^\s*("?)enabled\1\s*=\s*false\s*(?:#.*)?$/;
const COMMAND = /^command\s*=\s*("(?:[^"\\]|\\.)*")\s*$/;
const ARGS = /^args\s*=\s*(\[.*\])\s*$/;
/** `env` written inline, as agentwhy writes it: its keys and values read by `envOf`. */
const ENV = /^env\s*=\s*\{(.*)\}\s*$/;
/** The table of its own Codex may write the env in, under agentwhy's. */
const ENV_HEADER = /^\[mcp_servers\.agentwhy\.env\]\s*(?:#.*)?$/;
/** One key of an env, bare or quoted, and its value, a basic string. */
const ENV_PAIR = /^\s*(?:([A-Za-z0-9_-]+)|"([A-Za-z0-9_-]+)")\s*=\s*("(?:[^"\\]|\\.)*")\s*$/;
const STARTUP_SECONDS = 30;
/** As agentwhy writes it, and as Codex writes it again. */
const STARTUP = /^startup_timeout_sec\s*=\s*30(?:\.0+)?\s*$/;
/** An answer may wait 40 s for a first reading (CV17), and a report 45. */
const TOOL_SECONDS = 120;
const OTHERWISE = 'a server named agentwhy is written there in a form agentwhy does not edit';

interface Found {
  readonly lines: readonly string[];
  /** Inside a multi-line string, or an array written over several lines: no header, whatever it starts with. */
  readonly opaque: readonly boolean[];
  /** Its table and every table under it, as line ranges; the first is its own. */
  readonly ranges: ReadonlyArray<readonly [number, number]>;
}

/**
 * The invocation a card runs, as a hook's command would name it - a copy's in its one quoted form (`2026-11-25-what-a-hook-runs.md`
 * WR7a) - for the readers of a hook's: what keeps it, and what reads its release (WR8).
 */
export function cardInvocation(card: { readonly run: readonly string[]; readonly env?: CardEnv }): string | undefined {
  const [node, script] = card.run;
  if (card.env !== undefined) return node === undefined || script === undefined ? undefined : copyCommand(node, script);
  return card.run.slice(0, -1).join(' ');
}

export function cardServerIn(toml: string): CardServer {
  const found = find(toml);
  if (typeof found === 'string') return { kind: 'unsafe', reason: found };
  const own = found.ranges[0];
  if (own === undefined) return { kind: 'absent' };
  const body = found.lines.slice(own[0] + 1, own[1]);
  const disabled = body.some((line, at) => !found.opaque[own[0] + 1 + at] && DISABLED.test(line));
  const command = textOf(body.map((line) => COMMAND.exec(line)?.[1]).find((one) => one !== undefined));
  const args = listOf(body.map((line) => ARGS.exec(line)?.[1]).find((one) => one !== undefined));
  const env = envIn(found);
  // agentwhy's own by what it holds: agentwhy in plain words, run as the setup runs it. Anything else there is the person's. An
  // env in a form not read here leaves an `npx` card agentwhy's, as before the copy; a copy's card needs its `NODE_OPTIONS`.
  const ours = command !== undefined && args !== undefined && isCardRun([command, ...args], env ?? undefined) && body.some((line) => STARTUP.test(line));
  return ours ? { kind: 'own', run: [command, ...args], ...(env === undefined || env === null ? {} : { env }), disabled } : { kind: 'yours', disabled };
}

/**
 * Whether these words, and this environment, run agentwhy's card: agentwhy named in plain words (J4) with no environment, or
 * - `2026-11-25-what-a-hook-runs.md` WR4, WR12 - Node and the script of a copy kept in a home folder, as `copyOf` reads one,
 * with `COPY_ENV` and nothing else. Codex starts a server with no shell, so the copy's hook command split into words -
 * `NODE_OPTIONS=` first - is no card: Codex would run `NODE_OPTIONS=` as a program.
 */
export function isCardRun(run: readonly string[], env?: CardEnv): boolean {
  if (run.at(-1) !== 'cards') return false;
  const [node, script, ...rest] = run;
  // A copy's card: its `NODE_OPTIONS` cleared, whatever else the person set beside it.
  if (rest.length === 1 && node !== undefined && script !== undefined && copyOf(copyCommand(node, script)) !== undefined) return env?.['NODE_OPTIONS'] === '';
  // Any other: agentwhy in plain words, and whatever env the person gave it.
  const invocation = run.slice(0, -1).join(' ');
  return isPlainInvocation(invocation) && copyOf(invocation) === undefined;
}

/**
 * The file with agentwhy's table running this, added at its end or brought up to date; every other line as it was. `env` is what
 * this run needs set - `COPY_ENV` for a copy - merged over the env the person gave the table: a card moved to the copy keeps their
 * keys and has `NODE_OPTIONS = ""` set; moved back, that cleared `NODE_OPTIONS` goes and their keys stay.
 */
export function withCardServer(toml: string, run: readonly string[], env?: CardEnv): ConfigEdit {
  const held = cardServerIn(toml);
  if (held.kind === 'unsafe') return held;
  if (held.kind === 'yours') {
    return isCardRun(run, env) ? { kind: 'unsafe', reason: 'a server named agentwhy is there already, added by you' } : { kind: 'unsafe', reason: 'what would run the card is not agentwhy in plain words' };
  }
  const found = held.kind === 'own' ? (find(toml) as Found) : undefined;
  const heldEnv = found === undefined ? undefined : envIn(found);
  const copying = env?.['NODE_OPTIONS'] === '';
  if (copying && heldEnv === null) return { kind: 'unsafe', reason: 'its env is written in a form agentwhy does not edit' };
  // `keep`: the env lines stay exactly as they are.
  const next: CardEnv | undefined | 'keep' = heldEnv === null ? 'keep' : copying ? { ...heldEnv, ...env } : withoutCleared(heldEnv);
  if (!isCardRun(run, next === 'keep' ? undefined : next)) return { kind: 'unsafe', reason: 'what would run the card is not agentwhy in plain words' };
  const command = `command = ${quoted(run[0] ?? '')}`;
  const args = `args = [${run.slice(1).map(quoted).join(', ')}]`;
  const envLine = next === 'keep' || next === undefined || Object.keys(next).length === 0 ? undefined : `env = { ${Object.entries(next).map(([key, value]) => `${key} = ${quoted(value)}`).join(', ')} }`;
  if (found !== undefined) {
    const { lines, opaque, ranges } = found;
    const [start, end] = ranges[0] as readonly [number, number];
    const same = next === 'keep' || heldEnv === null || (heldEnv === undefined ? envLine === undefined : next !== undefined && sameEnv(heldEnv, next));
    const envTable = ranges.slice(1).find(([at]) => ENV_HEADER.test(lines[at] ?? ''));
    // A changed env is written inline, after `args`; the table of its own Codex may have written goes with the old one.
    const gone = new Set<number>(!same && envTable !== undefined ? rangeLines(lines, opaque, envTable) : []);
    const edited = lines.flatMap((line, at): string[] => {
      if (gone.has(at)) return [];
      if (at <= start || at >= end) return [line];
      if (COMMAND.test(line)) return [command];
      if (ARGS.test(line)) return !same && envLine !== undefined ? [args, envLine] : [args];
      if (ENV.test(line) && !opaque[at]) return same ? [line] : [];
      return [line];
    });
    return { kind: 'edited', text: edited.join('\n') };
  }
  const base = toml === '' || toml.endsWith('\n') ? toml : `${toml}\n`;
  const table = ['[mcp_servers.agentwhy]', OWN_COMMENT, command, args, ...(envLine === undefined ? [] : [envLine]), `startup_timeout_sec = ${STARTUP_SECONDS}`, `tool_timeout_sec = ${TOOL_SECONDS}`].join('\n');
  return { kind: 'edited', text: `${base}${base === '' ? '' : '\n'}${table}\n` };
}

/** The env with the cleared `NODE_OPTIONS` a copy's card sets taken out; the person's own value of it stays. */
function withoutCleared(env: CardEnv | undefined): CardEnv | undefined {
  if (env === undefined || env['NODE_OPTIONS'] !== '') return env;
  const { NODE_OPTIONS: _cleared, ...rest } = env;
  return rest;
}

/**
 * The env agentwhy's table sets - inline, or in the table of its own Codex may write - `undefined` where it sets none, and
 * `null` where it sets one in a form not read here, or in both places: a table agentwhy does not edit.
 */
function envIn(found: Found): CardEnv | undefined | null {
  const own = found.ranges[0];
  if (own === undefined) return undefined;
  const inline = found.lines.slice(own[0] + 1, own[1]).flatMap((line, at) => (found.opaque[own[0] + 1 + at] ? [] : [ENV.exec(line)?.[1]])).filter((one) => one !== undefined);
  const tables = found.ranges.slice(1).filter(([at]) => ENV_HEADER.test(found.lines[at] ?? ''));
  if (inline.length + tables.length > 1) return null;
  if (inline[0] !== undefined) return envOf(inline[0].split(','));
  const table = tables[0];
  if (table === undefined) return undefined;
  return envOf(found.lines.slice(table[0] + 1, table[1]).filter((line, at) => !found.opaque[table[0] + 1 + at] && !/^\s*(?:#.*)?$/.test(line)));
}

/** `key = "value"` pairs as an env; `null` where any is in another form, or a key is named twice. */
function envOf(pairs: readonly string[]): CardEnv | null {
  const env: Record<string, string> = {};
  for (const pair of pairs.filter((one) => one.trim() !== '')) {
    const match = ENV_PAIR.exec(pair);
    const key = match?.[1] ?? match?.[2];
    const value = textOf(match?.[3]);
    if (key === undefined || value === undefined || key in env) return null;
    env[key] = value;
  }
  return env;
}

function sameEnv(one: CardEnv, other: CardEnv): boolean {
  const keys = Object.keys(one);
  return keys.length === Object.keys(other).length && keys.every((key) => Object.hasOwn(other, key) && other[key] === one[key]);
}

/** A table's lines up to its last key, and the blank line before it, which was written with it: what `withoutCardServer` takes out. */
function rangeLines(lines: readonly string[], opaque: readonly boolean[], [start, end]: readonly [number, number]): number[] {
  let last = end - 1;
  while (last > start && !opaque[last] && /^\s*(?:#.*)?$/.test(lines[last] ?? '')) last -= 1;
  const taken: number[] = [];
  for (let at = start; at <= last; at += 1) taken.push(at);
  if (start > 0 && (lines[start - 1] ?? '').trim() === '') taken.push(start - 1);
  return taken;
}

/**
 * The file without agentwhy's table and the tables Codex may have written under it - left behind, they would be a server with no command,
 * on which Codex does not start. A person's own stays.
 */
export function withoutCardServer(toml: string): ConfigEdit {
  const held = cardServerIn(toml);
  if (held.kind === 'unsafe') return held;
  if (held.kind !== 'own') return { kind: 'edited', text: toml };
  const { lines, opaque, ranges } = find(toml) as Found;
  // Each up to its last key - a comment or a blank after that is the person's, or the next table's - and the blank before it.
  const gone = new Set<number>(ranges.flatMap((range) => rangeLines(lines, opaque, range)));
  return { kind: 'edited', text: lines.filter((_, at) => !gone.has(at)).join('\n') };
}

/** Where agentwhy's table and those under it are; why a line edit would not read the file, where it would not. */
function find(toml: string): Found | string {
  const read = structureOf(toml);
  if (read === undefined) return 'it holds a list written in a form agentwhy does not read';
  const { lines, opaque } = read;
  const ranges: Array<readonly [number, number]> = [];
  let context: 'root' | 'servers' | 'other' = 'root';
  let sub = false;
  lines.forEach((line, at) => {
    if (opaque[at]) return;
    if (!HEADER.test(line)) return;
    const own = OWN_HEADER.test(line);
    if (!own && !SUB_HEADER.test(line)) return;
    let end = at + 1;
    while (end < lines.length && (opaque[end] || !HEADER.test(lines[end] ?? ''))) end += 1;
    if (own) ranges.unshift([at, end]);
    else {
      sub = true;
      ranges.push([at, end]);
    }
  });
  const owns = lines.filter((line, at) => !opaque[at] && OWN_HEADER.test(line)).length;
  if (owns > 1 || (owns === 0 && sub)) return OTHERWISE;
  for (let at = 0; at < lines.length; at += 1) {
    if (opaque[at]) continue;
    const line = lines[at] ?? '';
    if (HEADER.test(line)) {
      if (NAMED_HEADER.test(line) && !OWN_HEADER.test(line) && !SUB_HEADER.test(line)) return OTHERWISE;
      context = SERVERS_HEADER.test(line) ? 'servers' : 'other';
      continue;
    }
    if (context === 'root' && /^\s*(?:mcp_servers|"mcp_servers"|'mcp_servers')\s*[=.]/.test(line)) return 'its servers are written inline there';
    if (context === 'servers' && /^\s*(?:agentwhy|"agentwhy"|'agentwhy')\s*[=.]/.test(line)) return OTHERWISE;
  }
  return { lines, opaque, ranges };
}

/**
 * The file's lines, and which are inside a multi-line string or a list written over several lines - a line of a list may start with `[` as
 * a header does. Nothing where the two meet, or a list is never closed: a wrong reading there could write a file Codex does not start on.
 */
function structureOf(toml: string): { readonly lines: readonly string[]; readonly opaque: readonly boolean[] } | undefined {
  const { lines, opaque } = tomlLines(toml);
  const inside: boolean[] = [];
  let depth = 0;
  for (let at = 0; at < lines.length; at += 1) {
    const line = lines[at] ?? '';
    inside.push(opaque[at] === true || depth > 0);
    if (opaque[at]) {
      if (depth > 0) return undefined;
      continue;
    }
    if (depth === 0 && HEADER.test(line)) continue;
    const after = depthAfter(line, depth);
    if (after === undefined) return undefined;
    depth = after;
  }
  return depth === 0 ? { lines, opaque: inside } : undefined;
}

/** How many lists and inline tables are open after a line; nothing where a multi-line string opens inside one. */
function depthAfter(line: string, before: number): number | undefined {
  let depth = before;
  for (let at = 0; at < line.length; at += 1) {
    const char = line[at];
    if (char === '#') break;
    if (char === '"' || char === "'") {
      if (line.startsWith(char.repeat(3), at)) {
        if (depth > 0) return undefined;
        const close = line.indexOf(char.repeat(3), at + 3);
        if (close < 0) break;
        at = close + 2;
        continue;
      }
      at += 1;
      while (at < line.length && line[at] !== char) at += char === '"' && line[at] === '\\' ? 2 : 1;
      continue;
    }
    if (char === '[' || char === '{') depth += 1;
    if (char === ']' || char === '}') depth = Math.max(0, depth - 1);
  }
  return depth;
}

/** A TOML basic string, whose escapes JSON's are. */
const quoted = (text: string): string => JSON.stringify(text);

function textOf(raw: string | undefined): string | undefined {
  try {
    const value: unknown = raw === undefined ? undefined : JSON.parse(raw);
    return typeof value === 'string' ? value : undefined;
  } catch {
    return undefined;
  }
}

function listOf(raw: string | undefined): readonly string[] | undefined {
  try {
    const value: unknown = raw === undefined ? undefined : JSON.parse(raw);
    return Array.isArray(value) && value.every((one) => typeof one === 'string') ? value : undefined;
  } catch {
    return undefined;
  }
}

/** CCX5: the card as a page may say it. A file that is there and cannot be read for it says nothing either way. */
export async function codexCardState(files: FileReader, home: string): Promise<'on' | 'yours' | 'off' | 'unknown'> {
  let toml: string;
  try {
    toml = await files.readText(join(home, USER_HOOKS.directory, USER_HOOKS.config));
  } catch (error) {
    if (!(error instanceof FileAccessError)) throw error;
    return error.failure === 'not-found' ? 'off' : 'unknown';
  }
  const held = cardServerIn(toml);
  if (held.kind === 'unsafe') return 'unknown';
  if (held.kind === 'yours') return 'yours';
  return held.kind === 'absent' || held.disabled ? 'off' : 'on';
}
