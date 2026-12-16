// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import type { ToolEvent } from '../event.ts';
import { addressesNothing, basename, commandsRead, fileOperandsIn, listsNames, operandsOf, ownOperands, printsContentOnly, printsHistory, simpleCommandsIn, type SimpleCommand } from './command-line.ts';
import { printedOutput } from './printed-output.ts';
import { foldersUnknown } from './shell-place.ts';

/**
 * Which of the files a call named its printed lines may have come from (`2026-12-16-the-report-says-what-was-read.md`). A file
 * is left out only where the record shows that nothing of it was printed (RS1): a warning too many costs a person minutes,
 * and one too few costs them the key. Read by a report alone - what the block refuses is decided before anything is printed.
 */

/** What `git show` prints above the names in a folder of a version: `tree HEAD:config`, then an empty line. */
const FOLDER_OF_A_VERSION = /^tree (.+)\r?\n\r?\n/gm;

/** What `git cat-file -p` prints of a folder, a line for each name in it: mode, type, object, a tab and the name. */
export const ENTRY = /^\d{6} (?:blob|tree|commit) (?:[0-9a-f]{40}|[0-9a-f]{64})\t/;

/** A command run beside the next one, so the two may print in any order: `&`, and not `&&`, `2>&1` or `&>`. */
const BESIDE_THE_NEXT = /(?<![&<>|])&(?![&>])/;

/**
 * `2026-12-16-a-file-from-gits-history.md` PV7: the line's own words that turned out to be folders of a version, of which
 * git printed the names and no text. Asked per word: `git show HEAD:config HEAD:.env` prints names, then a file.
 */
export function foldersPrinted(event: ToolEvent): readonly string[] {
  if (!printsHistory(event.commands)) return [];
  return [...foldersHeaded(event), ...foldersOfEntries(event)];
}

/** Those `git show` wrote a heading for. */
export function foldersHeaded(event: ToolEvent): readonly string[] {
  const headed = [...(printedOutput(event) ?? '').matchAll(FOLDER_OF_A_VERSION)].map((match) => (match[1] ?? ''));
  return headed.length === 0 ? [] : fileOperandsIn(event.commands).filter((word) => headed.some((object) => object.endsWith(`:${word}`)));
}

/**
 * RS2: those `git cat-file` printed. It writes no heading, and a file may hold such lines too, so a word is a folder only where
 * they stand where its own output must be: the whole of the line's, or its start or end beside other commands.
 */
function foldersOfEntries(event: ToolEvent): readonly string[] {
  const printers = event.commands.flatMap(commandsRead).filter(({ program, piped }) => program !== undefined && basename(program) !== 'cd' && piped !== true);
  const lines = linesOf(printedOutput(event) ?? '');
  if (lines.length === 0 || !printers.some(({ object }) => object === true)) return [];
  const given = fileOperandsIn(event.commands);
  const folder = (printer: SimpleCommand | undefined): readonly string[] =>
    printer?.object === true ? operandsOf(printer).slice(1).filter((word) => given.filter((other) => other === word).length === 1) : [];
  if (printers.length === 1) return lines.every((line) => ENTRY.test(line)) ? folder(printers[0]) : [];
  if (event.commands.some((command) => BESIDE_THE_NEXT.test(command))) return [];
  return [...(ENTRY.test(lines[0] ?? '') ? folder(printers[0]) : []), ...(ENTRY.test(lines.at(-1) ?? '') ? folder(printers.at(-1)) : [])];
}

/** Of the files a printing call named, as the line wrote them, those its printed lines may have come from. */
export function mayHavePrinted(event: ToolEvent, words: readonly string[]): string[] {
  if (nothingOpened(event)) return [];
  const listed = listedOnly(event);
  return words.filter((word) => !listed.has(bare(word)));
}

/**
 * RS3: the words the line only listed, or that turned out to be folders of a version: `ls .ssh && cat settings.txt` printed no
 * text of `.ssh`. None where the line may have opened them another way - text of one command becomes another's words, a printer
 * was given a variable or a pattern, a folder is not known - and not one whose name stands anywhere else in the line.
 */
function listedOnly(event: ToolEvent): ReadonlySet<string> {
  if (event.commands.some((command) => /[$<>]\(|`|\bxargs\b|\s-(?:exec|ok)/.test(command) || foldersUnknown(command, movers(command)))) return new Set();
  if (fileOperandsIn(event.commands).some((word) => /[$*?[{]/.test(word))) return new Set();
  const folders = new Set(foldersPrinted(event));
  const listed = new Set<string>(folders);
  const elsewhere = new Set<string>();
  for (const simple of event.commands.flatMap(commandsRead)) {
    const lists = simple.program !== undefined && listsNames(simple.program);
    if (simple.program !== undefined && addressesNothing(basename(simple.program))) continue;
    for (const word of simple.words) {
      if (lists) listed.add(word);
      else if (!(simple.typed !== undefined && folders.has(word))) for (const part of word.split(/[/\\=:,\s]+/)) elsewhere.add(part);
    }
  }
  return new Set([...listed].map(bare).filter((word) => !elsewhere.has(word.slice(word.lastIndexOf('/') + 1))));
}

/** A line's programs but `find`, which walks folders and, given no `-exec`, opens nothing in them. */
function movers(command: string): ReturnType<typeof simpleCommandsIn> {
  return simpleCommandsIn(command).filter(({ program }) => basename(program) !== 'find');
}

/** A word without the `./` before it and the `/` after it, neither of which is a part of the name. */
function bare(word: string): string {
  return word.replace(/^(?:\.\/)+/, '').replace(/(?<=.)\/+$/, '');
}

/** Why a file was not opened. Not `Input/output error`, which comes after a part of a file was printed. */
const UNOPENED = '(?:no such file or directory|permission denied|operation not permitted|is a directory|not a directory)';
/** What programs and shells say of a file they could not open, each with the file's name: `cat: .env: No such file or directory`. */
const NOT_OPENED: readonly RegExp[] = [
  // A program, or bash for a `cd` and a redirection: `head: cannot open '.env' for reading: …`, `bash: line 1: .env: …`.
  new RegExp(`^[^\\s:]+: (?:line \\d+: )?(?:cd: )?(?:cannot open )?(.+?)(?: for reading)?: ${UNOPENED}$`, 'i'),
  new RegExp(`^jq: error: Could not open file (.+?): ${UNOPENED}$`, 'i'),
  // zsh: `zsh:1: no such file or directory: .env`, `(eval):cd:1: no such file or directory: config`.
  new RegExp(`^[^\\s:]+:(?:cd:)?\\d+: ${UNOPENED}: (.+)$`, 'i'),
  new RegExp(`^(?:error: )?\\S*strings: can't open file: (.+?) \\(${UNOPENED}\\)$`, 'i'),
];
/** What git says of a version's file it could not print, which it says before it prints any. */
const NOT_IN_GIT: readonly RegExp[] = [
  /^fatal: path '([^']+)' (?:does not exist in|exists on disk, but not in) '[^']+'$/,
  /^fatal: path '([^']+)' exists, but not '[^']+'$/,
  /^fatal: (?:invalid object name|bad revision) '([^']+)'\.?$/,
  /^fatal: Not a valid object name (\S+)$/,
  /^fatal: ambiguous argument '([^']+)': unknown revision or path not in the working tree\.$/,
];
/** What git adds under those: how a command is written, with nothing of a file. */
const GIT_ADDS = /^(?:Use '--' to separate paths from revisions, like this:|'git <command> \[<revision>\.\.\.\] -- \[<file>\.\.\.\]')$/;

/**
 * RS4: nothing this line printed is a file's. Each file its printers were given has an error of its own saying it was not
 * opened, and each other line is such an error, or one an `echo` or `printf` of the line writes, once for each. Anything the
 * line does not spell out leaves a line over, and one line left over is a file's.
 */
function nothingOpened(event: ToolEvent): boolean {
  if (!printsContentOnly(event.commands) || event.commands.some((command) => /[$<>]\(|`|<</.test(command))) return false;
  const left = linesOf(printedOutput(event) ?? '');
  const take = (matches: (line: string) => boolean): boolean => {
    const at = left.findIndex(matches);
    if (at !== -1) left.splice(at, 1);
    return at !== -1;
  };
  const simples = event.commands.flatMap(commandsRead).filter(({ program }) => program !== undefined);
  let files = 0;
  for (const simple of simples) {
    const program = basename(simple.program ?? '');
    if (program === 'cd' || addressesNothing(program)) continue;
    if (simple.typed !== undefined) {
      files += 1;
      if (!take((line) => gitsError(line, event.commands))) return false;
      continue;
    }
    const given = [...ownOperands(program, simple), ...(simple.redirects ?? []).filter(({ op }) => op === '<').map(({ target }) => target)];
    files += given.length;
    if (!given.every((word) => take((line) => names(unopened(line), word)))) return false;
  }
  if (files === 0) return false;
  const said = simples.flatMap(linesSaid);
  for (const line of said) take((printed) => line.test(printed));
  const words = simples.flatMap((simple) => simple.words);
  return left.every((line) => words.some((word) => names(unopened(line), word)) || GIT_ADDS.test(line));
}

/** The file a line says was not opened. */
function unopened(line: string): string | undefined {
  for (const says of NOT_OPENED) {
    const name = says.exec(line)?.[1];
    if (name !== undefined) return name.replace(/^['"‘`](.+)['"’]$/, '$1');
  }
  return undefined;
}

/** Whether a name an error gave is the word the line wrote, `~` being the home folder the shell put in its place. */
function names(name: string | undefined, word: string): boolean {
  if (name === undefined || word === '') return false;
  return bare(name) === bare(word) || (word.startsWith('~/') && name.startsWith('/') && name.endsWith(word.slice(1)));
}

/** Whether a line is git's word that it printed nothing of an object this line names. */
function gitsError(line: string, commands: readonly string[]): boolean {
  return NOT_IN_GIT.some((says) => {
    const named = says.exec(line)?.[1];
    return named !== undefined && commands.some((command) => command.includes(named.slice(named.lastIndexOf('/') + 1)));
  });
}

/** The lines an `echo` or a `printf` writes, where its words say them: `$?` is a number, and any other variable is not known. */
function linesSaid(simple: SimpleCommand): RegExp[] {
  const program = basename(simple.program ?? '');
  if (program !== 'echo' && program !== 'printf') return [];
  const redirects = simple.redirects ?? [];
  if (redirects.some(({ op, fd }) => op.startsWith('>') && op !== '>&' && fd !== '2')) return [];
  const apart = new Set(redirects.flatMap(({ at, fd }) => (fd === undefined ? [at] : [at - 1, at])));
  const from = simple.words.indexOf(simple.program ?? '') + 1;
  const args = simple.words.filter((_, at) => at >= from && !apart.has(at));
  while (program === 'echo' && /^-[neE]+$/.test(args[0] ?? '')) args.shift();
  const text = args.join(' ');
  if (/\$(?!\?)/.test(text) || (program === 'printf' && (args.length !== 1 || text.includes('%')))) return [];
  return linesOf(text.replaceAll('\\n', '\n')).map((line) =>
    new RegExp(`^${line.split('$?').map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('(?:\\d{1,3}|\\$\\?)')}$`));
}

/** The lines of an output that hold anything. */
function linesOf(text: string): string[] {
  return text.split('\n').map((line) => line.trimEnd()).filter((line) => line !== '');
}
