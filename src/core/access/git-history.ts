// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
/**
 * Files a command reads from git's history (`2026-12-16-a-file-from-gits-history.md`). `git show HEAD:.env` prints a file as
 * a commit holds it, and the word that names it is a version, a colon and the path. Read as one path, `HEAD:.env` met no
 * rule. Here the word becomes the path, so everything that reads a command line reads the file it names.
 */
import type { SimpleCommand } from './command-line.ts';

/** Options git takes before its subcommand that consume the word after them. */
const GIT_OPTIONS_WITH_A_VALUE = new Set([
  '-C', '-c', '--git-dir', '--work-tree', '--namespace', '--exec-path', '--config-env', '--attr-source', '--super-prefix',
]);

/** Those that send git to another repository, so the folder its paths count from is not known (PV5). */
const ELSEWHERE = /^(?:-C$|--git-dir(?:=|$)|--work-tree(?:=|$))/;
const ELSEWHERE_VARIABLE = /^GIT_(?:DIR|WORK_TREE)=/;

/** Options of `show` and `cat-file` that consume the word after them: that word is a text to look for, or another file. */
const VALUED = new Set(['-S', '-G', '--grep', '--author', '--committer', '-n', '--max-count', '--output', '--path', '-O']);

/** Those that name a file of their own, so the line is about more than the files of a version. */
const NAMES_A_FILE = /^(?:--output|--path|-O)(?:=|$)/;

/** Options that make `cat-file` print what it is given rather than a fact about it. */
const PRINTS_AN_OBJECT = new Set(['-p', '--textconv', '--filters']);

const ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*=/;

const GIT = /(?:^|[\\/])git(?:\.exe)?$/i;

/**
 * Where the subcommand of the git at `git` stands, past git's own options, or -1 where there is none. A word in
 * `redirected` is the shell's and never git's, wherever it stands: `git 2>/dev/null show` runs `show`.
 */
export function gitSubcommandAt(words: readonly string[], git: number, redirected: ReadonlySet<number>): number {
  let value = false;
  for (let at = git + 1; at < words.length; at += 1) {
    const word = words[at] ?? '';
    if (redirected.has(at)) continue;
    if (value) value = false;
    else if (GIT_OPTIONS_WITH_A_VALUE.has(word)) value = true;
    else if (!word.startsWith('-')) return at;
  }
  return -1;
}

/**
 * PV1, PV2: the command with each `<version>:<path>` of a `git show` or `git cat-file` read as its path. Where git was
 * given only such files and prints them, it is `cat <files>` with its redirections, and `typed` keeps the program that ran.
 * Anything else keeps its program and its other words. Git started by another program (`sudo`, `env`, `xargs`, `find
 * -exec`) is found by its name among the words, so no list of such programs is kept; a word of that name may also be a user
 * (`sudo -u git git show`) or another git (`git submodule foreach git show`), so the one followed by the subcommand is meant.
 * What git's own options were given stands before `cat` as an assignment does: `git -C ~/.ssh show HEAD:config` names `~/.ssh`.
 *
 * `redirected` holds the places of the words that belong to a redirection: never an object git is given.
 */
export function readingHistory(simple: SimpleCommand, redirected: ReadonlySet<number>): SimpleCommand {
  const { words, program } = simple;
  const git = words.findIndex((word, at) =>
    GIT.test(word) && !ASSIGNMENT.test(word) && !redirected.has(at) && /^(?:show|cat-file)$/.test(words[gitSubcommandAt(words, at, redirected)] ?? ''));
  if (program === undefined || git === -1) return simple;
  const start = gitSubcommandAt(words, git, redirected);

  const read = [...words];
  const files: number[] = [];
  const fromRoot: string[] = [];
  // Whether git prints the text of its files and nothing else, as far as the words read so far say.
  let printing = words[start] === 'show';
  let only = words.slice(0, git).every((word, at) => ASSIGNMENT.test(word) || redirected.has(at));
  let first = true;
  let value = false;
  for (let at = start + 1; at < words.length; at += 1) {
    const word = words[at] ?? '';
    if (redirected.has(at)) continue;
    if (value) {
      value = false;
      continue;
    }
    if (word === '--') {
      // Past it `cat-file` still takes its object, and `show` only paths to keep to, never a version.
      if (words[start] === 'cat-file') continue;
      if (words.some((_, after) => after > at && !redirected.has(after))) only = false;
      break;
    }
    if (word.startsWith('-')) {
      if (PRINTS_AN_OBJECT.has(word)) printing = true;
      if (NAMES_A_FILE.test(word)) only = false;
      value = VALUED.has(word);
      continue;
    }
    const path = pathOfObject(word);
    if (path !== undefined) {
      read[at] = path;
      files.push(at);
      if (!/^\.{1,2}(?:\/|$)/.test(path)) fromRoot.push(path);
      // PV7: a folder's names, where the word itself says it is one.
      if (path.endsWith('/')) only = false;
    } else if (words[start] === 'cat-file' && first && word === 'blob') printing = true;
    else only = false;
    first = false;
  }
  if (files.length === 0) return simple;

  const marks = {
    ...(fromRoot.length > 0 ? { fromRoot } : {}),
    ...(words.slice(0, start).some((word, at) => (at < git ? ELSEWHERE_VARIABLE : ELSEWHERE).test(word)) ? { elsewhere: true as const } : {}),
  };
  if (!only || !printing) return { ...simple, words: read, ...marks };
  const kept = new Set([...files, ...redirected]);
  const given = words.slice(git + 1, start).filter((word, at) => !redirected.has(git + 1 + at) && (!word.startsWith('-') || word.includes('=')));
  return {
    ...simple, program: 'cat', typed: words[git] ?? program,
    words: [...words.slice(0, git), ...given.map((word) => `GIT_OPTION=${word.slice(word.indexOf('=') + 1)}`), 'cat', ...read.filter((_, at) => at > git && kept.has(at))],
    ...marks,
    ...(words[start] === 'cat-file' ? { object: true as const } : {}),
  };
}

/**
 * The path a word names inside a version, or `undefined` where it names none: a version alone, a message to look for
 * (`:/text`), a pattern (`:(glob)…`), an empty path. Its colon is the first one outside `{…}`, as git reads it - a message
 * or a date inside braces may hold one - and `:0:` to `:3:` is the index. Braces the shell opens (`{HEAD:a,v1:b}`) are
 * read part by part and left as braces, which every reader of a line opens already.
 */
function pathOfObject(word: string): string | undefined {
  if (word.startsWith('{') && word.endsWith('}')) {
    const parts = word.slice(1, -1).split(',');
    const paths = parts.map(pathOfObject);
    return paths.every((path) => path === undefined) ? undefined : `{${parts.map((part, at) => paths[at] ?? part).join(',')}}`;
  }
  if (/^:[/(!^]/.test(word)) return undefined;
  const staged = /^:[0-3]:(.+)$/s.exec(word);
  const colon = staged === null ? colonOutsideBraces(word) : -1;
  const path = staged?.[1] ?? (colon === -1 ? '' : word.slice(colon + 1));
  return path === '' || path.startsWith('-') ? undefined : path;
}

function colonOutsideBraces(word: string): number {
  let depth = 0;
  for (let at = 0; at < word.length; at += 1) {
    const character = word.charAt(at);
    if (character === '{') depth += 1;
    else if (character === '}') depth -= 1;
    else if (character === ':' && depth === 0) return at;
  }
  return -1;
}
