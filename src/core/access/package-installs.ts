// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
/**
 * The packages a shell line installs (`.ai/specs/2026-11-28-an-install-after-a-page.md` IA1): each by its manager, the word
 * that names it - a name, a URL or a path - and whether the manager keeps it or runs it once.
 *
 * The line is read by `commandsRead`, as every reader of a command line is, so quoting, heredocs, pipes and redirections are
 * the shell's own: `echo npm install x` and a heredoc's body install nothing, and `npm install x > log` names `x` alone. A bare
 * install from the manifest (`npm install`, `npm ci`, `pip install -r requirements.txt`) names no package and is none. Which
 * managers are read is IAD4 (c): npm, pnpm, yarn, bun, pip, uv, poetry and pipx; brew, cargo, go and gem are not. What runs a
 * package once without keeping it - `npx`, `bunx`, `pnpm dlx`, `yarn dlx`, `bun x`, `uvx`, `pipx run` - is read with
 * `keeps: false` (IAD5: no install).
 */

import { basename, commandsRead, type SimpleCommand } from './command-line.ts';
import { programAt } from './lines-it-runs.ts';

/** IAD4: the managers IA1 reads. brew, cargo, go and gem are IAB9's too, and not read (IAD4 c). */
export type PackageManager = 'npm' | 'pnpm' | 'yarn' | 'bun' | 'pip' | 'uv' | 'poetry' | 'pipx';

/** A package as the line names it: by name (its bare name, version and extras cut), by URL, or by a path. **Raw content.** */
export type PackageWord =
  | { readonly kind: 'name'; readonly name: string }
  | { readonly kind: 'url'; readonly url: string }
  | { readonly kind: 'path'; readonly path: string };

export interface PackageInstall {
  readonly manager: PackageManager;
  readonly word: PackageWord;
  /** IAD5: false for what runs a package once without keeping it - npx, bunx, pnpm dlx, yarn dlx, bun x, uvx, pipx run. */
  readonly keeps: boolean;
  /** Which of the lines handed in named it: its index. */
  readonly line: number;
  /**
   * The install is the last command of that line and runs at its own level, so the line's exit status is the install's: a
   * runtime's word that the line failed or ended well is the install's word. False after `| tail`, before `; echo` or
   * `|| true`, and inside `$(...)`, where the line's status is another command's.
   */
  readonly endsLine: boolean;
}

type Verb = 'install' | 'run';

/** One manager's way in: the words that start it, and what each next word does. `''` takes no verb: the program runs. */
interface ManagerWords {
  readonly manager: PackageManager;
  readonly prefix: readonly string[];
  readonly verbs: Readonly<Record<string, Verb>>;
}

/** The verbs table IAB9 counted installs with, cut to IAD4's managers. */
const MANAGERS: readonly ManagerWords[] = [
  { manager: 'npm', prefix: ['npm'], verbs: { install: 'install', i: 'install', add: 'install', in: 'install' } },
  { manager: 'npm', prefix: ['npx'], verbs: { '': 'run' } },
  { manager: 'pnpm', prefix: ['pnpm'], verbs: { add: 'install', install: 'install', i: 'install', dlx: 'run' } },
  { manager: 'yarn', prefix: ['yarn'], verbs: { add: 'install', dlx: 'run', global: 'install' } },
  { manager: 'bun', prefix: ['bun'], verbs: { add: 'install', install: 'install', i: 'install', x: 'run' } },
  { manager: 'bun', prefix: ['bunx'], verbs: { '': 'run' } },
  { manager: 'pip', prefix: ['pip'], verbs: { install: 'install' } },
  { manager: 'pip', prefix: ['pip3'], verbs: { install: 'install' } },
  { manager: 'pip', prefix: ['python', '-m', 'pip'], verbs: { install: 'install' } },
  { manager: 'pip', prefix: ['python3', '-m', 'pip'], verbs: { install: 'install' } },
  { manager: 'uv', prefix: ['uv', 'pip'], verbs: { install: 'install' } },
  { manager: 'uv', prefix: ['uv'], verbs: { add: 'install', tool: 'install' } },
  { manager: 'uv', prefix: ['uvx'], verbs: { '': 'run' } },
  { manager: 'poetry', prefix: ['poetry'], verbs: { add: 'install' } },
  { manager: 'pipx', prefix: ['pipx'], verbs: { install: 'install', run: 'run' } },
];

/** The options of these managers that take the word after them as their value, so that word is no package. */
const OPTIONS_WITH_A_VALUE = new Set([
  '-r', '--requirement', '-c', '--constraint', '-e', '--editable', '--registry', '-i', '--index-url', '--extra-index-url',
  '--prefix', '-C', '--cwd', '--dir', '-w', '--workspace', '--filter', '-p', '--package', '--target', '-t',
]);

/** The options of `OPTIONS_WITH_A_VALUE` a manager reads alone: npm's `-p` is `--parseable` (review of 2026-11-28). */
const TAKES_NO_VALUE: Readonly<Partial<Record<PackageManager, ReadonlySet<string>>>> = { npm: new Set(['-p']) };

/** pip's options that take a value, which `uv pip install` takes too; `-f` is npm's `--force`, so it is pip's alone here. */
const PIP_VALUES = [
  '-f', '--find-links', '--only-binary', '--no-binary', '--platform', '--python-version', '--implementation', '--abi', '--root',
  '--src', '--upgrade-strategy', '--progress-bar', '--trusted-host', '--cache-dir', '--log', '--report',
] as const;

/**
 * The options of one manager that take a value beside `OPTIONS_WITH_A_VALUE`'s (the second review of 2026-11-29): without them
 * `poetry add --group docs mkdocs` installed `docs`, and `pip install -f <url> x` a URL.
 */
const ALSO_TAKES_VALUE: Readonly<Partial<Record<PackageManager, ReadonlySet<string>>>> = {
  pip: new Set(PIP_VALUES),
  uv: new Set([...PIP_VALUES, '--group', '--optional', '--extra', '--python', '--index', '--default-index']),
  poetry: new Set(['-G', '--group', '-E', '--extras', '--source', '--python', '--platform']),
  pipx: new Set(['--python', '--pip-args', '--suffix']),
  npm: new Set(['--tag']),
};

/** Whether `word` is an option that takes the next word as its value, for this manager. */
function takesValue(manager: PackageManager, word: string): boolean {
  if (ALSO_TAKES_VALUE[manager]?.has(word) === true) return true;
  return OPTIONS_WITH_A_VALUE.has(word) && TAKES_NO_VALUE[manager]?.has(word) !== true;
}

/**
 * The verb and where it is: the first word that is no option and no option's value - so `npm --prefix app install x` and
 * `pip --index-url URL install x` find `install` (review of 2026-11-28).
 */
function verbAt(manager: PackageManager, rest: readonly string[]): number {
  for (let at = 0; at < rest.length; at += 1) {
    const word = rest[at] ?? '';
    if (takesValue(manager, word)) {
      at += 1;
      continue;
    }
    if (!word.startsWith('-')) return at;
  }
  return -1;
}

/** What a line must hold to install anything: a manager's name. A line without one is answered without being read. */
const MAY_INSTALL = /(?:^|[^\w-])(?:npm|npx|pnpm|yarn|bunx?|pip3?|python3?|uvx?|poetry|pipx)(?:$|[^\w-])/;

/** Each package the lines install or run by name, URL or path, once per manager and word; a bare install from a manifest is none. */
export function installsIn(commands: readonly string[]): PackageInstall[] {
  const found: PackageInstall[] = [];
  const seen = new Set<string>();
  commands.forEach((command, line) => {
    if (!MAY_INSTALL.test(command)) return;
    const simple = commandsRead(command);
    simple.forEach((each, at) => {
      for (const install of installsOf(each)) {
        const key = install.manager + '\u0000' + install.word.kind + '\u0000' + wordText(install.word);
        if (seen.has(key)) continue;
        seen.add(key);
        found.push({ ...install, line, endsLine: at === simple.length - 1 && each.substituted !== true });
      }
    });
  });
  return found;
}

/** The text of a package word, whichever its kind. */
export function wordText(word: PackageWord): string {
  return word.kind === 'name' ? word.name : word.kind === 'url' ? word.url : word.path;
}

/** The installs of one simple command: past its assignments and the programs that run the rest, by the first manager it starts. */
function installsOf(simple: SimpleCommand): Omit<PackageInstall, 'line' | 'endsLine'>[] {
  if (simple.program === undefined) return [];
  const all = withoutRedirections(simple.words.slice(simple.words.indexOf(simple.program)), simple);
  const start = programAt(all);
  if (start === undefined) return [];
  const words = all.slice(start);
  for (const { manager, prefix, verbs } of MANAGERS) {
    if (!prefix.every((part, at) => (at === 0 ? basename(words[0] ?? '') === part : words[at] === part))) continue;
    let rest = words.slice(prefix.length);
    const verbIndex = '' in verbs ? -1 : verbAt(manager, rest);
    const verbWord = '' in verbs ? '' : rest[verbIndex];
    if (verbWord === undefined || !Object.hasOwn(verbs, verbWord)) continue;
    const verb = verbs[verbWord] as Verb;
    if (verbWord !== '') rest = rest.slice(verbIndex + 1);
    if (manager === 'yarn' && verbWord === 'global') rest = rest[0] === 'add' ? rest.slice(1) : [];
    if (manager === 'uv' && verbWord === 'tool') rest = rest[0] === 'install' ? rest.slice(1) : [];
    const packages = packageWords(manager, rest, verb);
    return packages.map((word) => ({ manager, word, keeps: verb === 'install' }));
  }
  return [];
}

/** The package words after the verb: options and their values left out; for what runs once, its first word alone. */
function packageWords(manager: PackageManager, rest: readonly string[], verb: Verb): PackageWord[] {
  const words: PackageWord[] = [];
  for (let at = 0; at < rest.length; at += 1) {
    const word = rest[at] ?? '';
    if (takesValue(manager, word)) {
      at += 1;
      continue;
    }
    if (word === '--' || word === '' || word.startsWith('-')) continue;
    words.push(packageOf(word));
    // What follows the package a manager runs once is that package's own arguments.
    if (verb === 'run') break;
  }
  return words;
}

/**
 * A package word's kind and text: `git+`, `github:`, `file:` and `http(s):` are a URL; a word opening with `.`, `/` or `~`, or an
 * archive's name, a path; anything else a name, its version and extras cut - `@scope/x@2` is `@scope/x`, `requests[socks]==2.0`
 * is `requests`.
 */
function packageOf(word: string): PackageWord {
  if (/^(?:https?:|git\+|git:|github:|file:)/.test(word)) return { kind: 'url', url: word };
  if (/^[./~]/.test(word) || /\.(?:tgz|tar\.gz|whl|zip)$/.test(word)) return { kind: 'path', path: word };
  return { kind: 'name', name: word.replace(/^(@[^/@]+\/[^@]+|[^@=<>~!\[;]+).*$/, '$1') };
}

/**
 * The words with the redirections' own words taken out (`SimpleCommand.redirects` keeps them among `words`): each descriptor
 * and target, from the end, where a redirection is written.
 */
function withoutRedirections(words: readonly string[], simple: SimpleCommand): string[] {
  const kept = [...words];
  for (const redirect of [...(simple.redirects ?? [])].reverse()) {
    for (const word of [redirect.target, ...(redirect.fd === undefined ? [] : [redirect.fd])]) {
      const at = kept.lastIndexOf(word);
      if (at > 0) kept.splice(at, 1);
    }
  }
  return kept;
}
