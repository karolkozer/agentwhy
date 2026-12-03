// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { PACKAGE } from './package-name.ts';
import { plainVersion } from './plain-version.ts';
import { shellWord } from './shell-word.ts';

/**
 * A copy of agentwhy kept in the person's home folder, and the command a hook runs it with
 * (`2026-11-25-what-a-hook-runs.md` WR1, WR2, WR7a, WR12). Written and read here alone, so the two cannot drift: the
 * writers name the folder and build the command, and every reader of a hook - J4's plain words among them - knows the
 * copy by `copyOf`.
 */

/** Where the copies are, under the home folder. `@agentwhy/` in it is what every released agentwhy knows a hook by (WR2). */
const VERSIONS = `.agentwhy/versions/${PACKAGE}`;

/** WR1: 8 lower-case hex letters of a hash of the copy's files. */
const CONTENT = /^[0-9a-f]{8}$/;

/** The copy's folder: its release, then its content. Never named from anything `copyOf` would not read back. */
export function copyFolderName(version: string, content: string): string {
  if (plainVersion(version) === undefined || !CONTENT.test(content)) {
    throw new Error(`A copy of agentwhy is named by a release and 8 lower-case hex letters, not ${JSON.stringify(version)} and ${JSON.stringify(content)}.`);
  }
  return `${version}-${content}`;
}

/** The script a hook runs in the copy named `folder`: `<home>/.agentwhy/versions/@agentwhy/cli/<folder>/dist/cli.js`. */
export function copyScript(home: string, folder: string): string {
  return `${withoutClosingSlash(home)}/${VERSIONS}/${folder}/dist/cli.js`;
}

/**
 * The invocation a hook runs the copy with: `NODE_OPTIONS=` cleared, so no project's `env` loads code into its Node
 * (WR12, WRD11), then Node and the script, each one shell word (WR7a).
 */
export function copyCommand(node: string, script: string): string {
  return `${CLEARED} ${shellWord(node)} ${shellWord(script)}`;
}

/** The copy's command read back. */
export interface AgentwhyCopy {
  readonly node: string;
  readonly script: string;
  readonly version: string;
  readonly content: string;
}

/**
 * The copy's command read back - exactly `copyCommand`'s shape - or `undefined`: Node an absolute path whose last part is
 * `node`, the script an absolute path ending `/.agentwhy/versions/@agentwhy/cli/<release>-<8 hex>/dist/cli.js`, and with a
 * `home`, the copy in that home's own folder alone (WR8). A shape only narrows this, as J4's other forms do; it does not
 * prove the files are agentwhy's.
 */
export function copyOf(invocation: string, home?: string): AgentwhyCopy | undefined {
  const match = COPY_INVOCATION.exec(invocation);
  if (match === null) return undefined;
  const [, nodeWord, scriptWord, version, content] = match;
  if (nodeWord === undefined || scriptWord === undefined || version === undefined || content === undefined) return undefined;
  const node = unquoted(nodeWord);
  const script = unquoted(scriptWord);
  if (home !== undefined && script !== copyScript(home, `${version}-${content}`)) return undefined;
  return { node, script, version, content };
}

const CLEARED = 'NODE_OPTIONS=';

/**
 * One character of a path inside the copy's quotes: anything but `/`, a quote, a control or line-separating character, and
 * a Unicode format character (category Cf: U+200B, U+202E, U+FEFF and the like, invisible or turning the text's direction)
 * - none of which a shell reads inside single quotes, but each would make a path that is not what it shows to the AI
 * handed it (R18). A quote is written as `shellWord` writes one, `'\''`. `\p{Cf}` needs the `u` flag: **every pattern built
 * from this source is built with it**, else the class would refuse the letters `p`, `C`, `f` and braces instead.
 */
const CHAR = "[^\\x00-\\x1f\\x7f-\\x9f\\u2028\\u2029\\p{Cf}'/]";
const INNER_QUOTE = "'\\\\''";
/** The quote that closes a word: one not opening `'\''`. */
const CLOSING = "'(?!\\\\'')";
/** One part of a path, not `.` or `..`, which lead back up to where a path is not what it says (J4). */
const SEGMENT = `(?!\\.\\.?(?:/|${CLOSING}))(?:${CHAR}|${INNER_QUOTE})+`;
/** Anywhere but `/proc` and `/dev`: `/proc/self/cwd/…` is the working directory, the project a hook runs in (J4). */
const ROOTED = '(?!/(?:proc|dev)/)';
const RELEASE = '(?:0|[1-9]\\d*)\\.(?:0|[1-9]\\d*)\\.(?:0|[1-9]\\d*)';

/** The two words, as a pattern's source with no anchors and no groups: what J4's plain words take (`plain-invocation.ts`). Built with the `u` flag. */
export const COPY_INVOCATION_SOURCE = copySource(false);

const COPY_INVOCATION = new RegExp(`^${copySource(true)}$`, 'u');

const COPY_HEAD = new RegExp(`^([ \\t]*)(${copySource(false)})([\\s\\S]*)$`, 'u');

/** A command that starts with a copy's invocation, split after its quoted script: what leads, the invocation, what follows. */
export interface CopyHead {
  readonly lead: string;
  readonly invocation: string;
  readonly rest: string;
}

/**
 * WR7a: a command that starts with the copy's invocation, split after its quoted script, so every reader of what follows - a
 * subcommand, a flag - reads it in `rest` alone and a home folder whose name holds ` refuse --codex` or a flag is read as the
 * copy's path, never as the command. `undefined` where the command does not start with a copy.
 */
export function copyHead(command: string): CopyHead | undefined {
  const match = COPY_HEAD.exec(command);
  return match === null ? undefined : { lead: match[1] ?? '', invocation: match[2] ?? '', rest: match[3] ?? '' };
}

/** The copy's invocation; with `groups`, Node's word, the script's word, the release and the content captured. */
function copySource(groups: boolean): string {
  const open = groups ? '(' : '(?:';
  const node = `'${open}${ROOTED}(?:/${SEGMENT})*/node)'`;
  const script = `'${open}${ROOTED}(?:/${SEGMENT})*/\\.agentwhy/versions/${PACKAGE}/${open}${RELEASE})-${open}[0-9a-f]{8})/dist/cli\\.js)'`;
  return `${CLEARED} ${node} ${script}`;
}

function unquoted(word: string): string {
  return word.replaceAll("'\\''", "'");
}

function withoutClosingSlash(path: string): string {
  return path.replace(/\/+$/, '');
}

/** A copy's folder named in a file's text: `/@agentwhy/cli/<release>-<8 hex>/`. */
const NAMED = new RegExp(`/${PACKAGE}/(${RELEASE}-[0-9a-f]{8})/`, 'g');
/** Only to read a name back through `copyOf`, which asks for a Node. */
const PROBE_NODE = '/usr/bin/node';

/**
 * WR11: the scripts of the copies a file's text names, each confirmed through `copyOf` with this `home`. A JSON file writes
 * `/` as `\/` where another writer chose to, so that is read as `/` first; a name read either way is the same copy.
 */
export function copiesNamed(text: string, home: string): readonly string[] {
  const scripts = new Set<string>();
  for (const match of text.replaceAll('\\/', '/').matchAll(NAMED)) {
    const folder = match[1];
    if (folder === undefined) continue;
    const copy = copyOf(copyCommand(PROBE_NODE, copyScript(home, folder)), home);
    if (copy !== undefined) scripts.add(copy.script);
  }
  return [...scripts];
}
