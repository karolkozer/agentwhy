// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { resolve } from 'node:path';
import { isDirectory, type DirectoryReader } from '../ports/directory-reader.ts';
import { printable } from '../shared/printable.ts';
import type { CommandResult } from './cli-command.ts';
import { START_USAGE } from './commands/start-cli-command.ts';

/** What a page is told when it asks for another project: the address of the run that shows it, or why none does. */
export type SwitchAnswer = { readonly url: string } | { readonly failed: string };

/** Where a page asked for another project: the onboarding's project step, or the window over any page (V16). */
export type SwitchFrom = 'step' | 'window';

/** A run this process has served: the token its pages were given, and the folder it was for. */
export interface PastRun {
  readonly token: string;
  readonly folder: string;
}

/** What one run is given: the way to start another project's run, and - where a switch started it - where to say its address. */
export interface SwitchSeams {
  readonly switchTo: (folder: string, since: string, from: SwitchFrom) => Promise<SwitchAnswer>;
  readonly handedOver?: (url: string) => void;
  /** Where the page that started this run asked from, which decides the page it opens at (V16). */
  readonly arrivedFrom?: SwitchFrom;
  /** Said by the run once it serves, with the token its pages carry: the pages of a run are known after it ends. */
  readonly served: (token: string) => void;
  /** Every run this process has served, this one included once it serves (V14, amended: a page of one still reaches the process). */
  readonly pastRuns: () => readonly PastRun[];
}

/** One command in one folder: the composition root built for it, and routed. */
export type RunIn = (workingDirectory: string, argv: readonly string[], seams: SwitchSeams) => Promise<CommandResult>;

/** The flag that names `start`'s project (UF3). A contract with every later release: its name and meaning never change. */
const PROJECT_FLAG = '--project';

/**
 * `start --project <folder>` (`2026-11-25-update-agentwhy-from-the-chat.md` UF3, UFD4): the folder a run is for, where the
 * command was started in another - the phrase's fetch runs in agentwhy's own folder, never in the project. For `start`
 * alone, `--project <folder>` or `--project=<folder>` is taken out of the words and resolved against `cwd`; every other
 * command, and a `start` without it, keeps `cwd` and its words as they were. A second one, or one naming nothing, is the
 * error said as a usage error. Whether the folder is there is asked apart, by whoever may look at the disk.
 */
export function startFolderOf(argv: readonly string[], cwd: string): { readonly folder: string; readonly argv: readonly string[] } | { readonly error: string } {
  if (argv[0] !== 'start') return { folder: cwd, argv };
  const kept: string[] = ['start'];
  const named: string[] = [];
  for (let at = 1; at < argv.length; at += 1) {
    const word = argv[at] as string;
    // After `--` every word is an operand, which `start` refuses itself.
    if (word === '--') {
      kept.push(...argv.slice(at));
      break;
    }
    if (word === PROJECT_FLAG) {
      const next = argv[at + 1];
      if (next === undefined || next === '' || next.startsWith('-')) return { error: `${PROJECT_FLAG} needs the project's folder` };
      named.push(next);
      at += 1;
    } else if (word.startsWith(`${PROJECT_FLAG}=`)) {
      const value = word.slice(PROJECT_FLAG.length + 1);
      if (value === '') return { error: `${PROJECT_FLAG} needs the project's folder` };
      named.push(value);
    } else {
      kept.push(word);
    }
  }
  if (named.length > 1) return { error: `${PROJECT_FLAG} names one folder, and was given ${named.length} times` };
  const [folder] = named;
  return folder === undefined ? { folder: cwd, argv } : { folder: resolve(cwd, folder), argv: kept };
}

/**
 * `agentwhy` in the folder it was typed in, and every project a page switches to after it, in this one process
 * (`.ai/specs/2026-09-27-which-project.md` V14, V18). A switch starts `start` for the chosen folder with the range the page
 * was drawn with; the page is answered with the new run's address once that run serves, and the run it came from ends.
 * A run that ends before it serves - nothing there to show, a folder that cannot be read - answers the page with what it
 * said, and nothing else changes. The terminal is given back when the last run shown has ended: Ctrl+C there stops it,
 * as it stopped the first.
 *
 * The first command runs in the folder `start --project` names (UF3), which must be a folder; a run without the flag - every
 * hook among them - looks at no folder here.
 *
 * `write` is given each run's result as it ends; the last one's is returned for the shell to write and exit with.
 */
export async function runSwitching(
  runIn: RunIn,
  startedIn: string,
  words: readonly string[],
  write: (result: CommandResult) => void,
  directories: DirectoryReader,
): Promise<CommandResult> {
  const named = startFolderOf(words, startedIn);
  if ('error' in named) return { kind: 'usage-error', message: named.error, usage: START_USAGE };
  const { folder: workingDirectory, argv } = named;
  if (argv !== words && !(await isDirectory(directories, workingDirectory))) {
    return { kind: 'usage-error', message: `${PROJECT_FLAG} names no folder: ${printable(workingDirectory)}`, usage: START_USAGE };
  }
  const shown: Promise<CommandResult>[] = [];
  const past: PastRun[] = [];
  // AP13: the process is the agentwhy plugin's whichever project it shows, so the runs a switch starts are its too. Only
  // a served page asks for a switch, so only `start --plugin` reaches here with the flag.
  const carried = argv.includes('--plugin') ? ['--plugin'] : [];
  const seams = (folder: string, handedOver?: (url: string) => void, arrivedFrom?: SwitchFrom): SwitchSeams => ({
    switchTo: (folder, since, from) =>
      new Promise((resolve) => {
        let answered = false;
        const run = runIn(folder, ['start', '--since', since, ...carried], seams(folder, (url) => {
          answered = true;
          shown.push(run);
          resolve({ url });
        }, from));
        run.then(
          (result) => {
            if (!answered) resolve({ failed: reasonOf(result) });
          },
          (error: unknown) => {
            if (!answered) resolve({ failed: error instanceof Error ? error.message : String(error) });
          },
        );
      }),
    ...(handedOver === undefined ? {} : { handedOver }),
    ...(arrivedFrom === undefined ? {} : { arrivedFrom }),
    served: (token) => { past.push({ token, folder }); },
    pastRuns: () => past,
  });

  let result = await runIn(workingDirectory, argv, seams(workingDirectory));
  for (let at = 0; at < shown.length; at += 1) {
    write(result);
    result = await (shown[at] as Promise<CommandResult>);
  }
  return result;
}

/** What a run that never served said, as one line a page can show. */
function reasonOf(result: CommandResult): string {
  const said = result.kind === 'completed' ? result.output : result.kind === 'hook-block' ? result.reason : result.kind === 'usage-error' ? result.message : result.usage;
  return said.trim().split('\n')[0] || 'agentwhy could not show that project.';
}
