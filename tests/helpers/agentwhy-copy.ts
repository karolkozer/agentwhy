// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { copyCommand } from '../../src/shared/agentwhy-copy.ts';

/** A home whose name a shell must have quoted: a space, a letter outside ASCII and a quote (WR7, WR7a). */
export const HOME = "/Users/someone/Home Folder ą'x";
export const NODE = '/opt/homebrew/bin/node';
export const FOLDER = '0.11.0-3f9a1c2e';
export const SCRIPT = `${HOME}/.agentwhy/versions/@agentwhy/cli/${FOLDER}/dist/cli.js`;
/** The copy's command as a hook runs it, before its subcommand. */
export const COPY = copyCommand(NODE, SCRIPT);

/** Commands shaped near the copy's that are not it: `copyOf` reads none, with or without a home, and J4 takes none. */
export const NOT_A_COPY: readonly string[] = [
  copyCommand(NODE, `${HOME}/.agentwhy/versions/@agentwhy/cli/0.11.0/dist/cli.js`),
  copyCommand(NODE, `${HOME}/.agentwhy/versions/@agentwhy/cli/latest-3f9a1c2e/dist/cli.js`),
  copyCommand(NODE, `${HOME}/.agentwhy/versions/@agentwhy/cli/0.11.0-3F9A1C2E/dist/cli.js`),
  copyCommand(NODE, `${HOME}/.agentwhy/versions/@agentwhy/cli/0.11.0-3f9a1c2/dist/cli.js`),
  copyCommand(NODE, `${HOME}/.agentwhy/versions/@agentwhy/cli/0.11.0-beta.1-3f9a1c2e/dist/cli.js`),
  copyCommand(NODE, `${HOME}/.agentwhy/versions/0.11.0-3f9a1c2e/dist/cli.js`),
  copyCommand(NODE, `${HOME}/.agentwhy/versions/@agentwhy/cli/0.11.0-3f9a1c2e/dist/evil.js`),
  copyCommand(NODE, `${HOME}/.agentwhy/versions/@agentwhy/cli/0.11.0-3f9a1c2e/src/cli.ts`),
  copyCommand(NODE, 'relative/.agentwhy/versions/@agentwhy/cli/0.11.0-3f9a1c2e/dist/cli.js'),
  copyCommand(NODE, `/proc/self/cwd/.agentwhy/versions/@agentwhy/cli/${FOLDER}/dist/cli.js`),
  copyCommand(NODE, `/Users/someone/../../proc/self/cwd/.agentwhy/versions/@agentwhy/cli/${FOLDER}/dist/cli.js`),
  copyCommand(NODE, `/Users/someone/./.agentwhy/versions/@agentwhy/cli/${FOLDER}/dist/cli.js`),
  copyCommand(NODE, `/Users//someone/.agentwhy/versions/@agentwhy/cli/${FOLDER}/dist/cli.js`),
  copyCommand(NODE, `/Users/someone/a\nb/.agentwhy/versions/@agentwhy/cli/${FOLDER}/dist/cli.js`),
  copyCommand(NODE, `/Users/someone/a\u{2028}b/.agentwhy/versions/@agentwhy/cli/${FOLDER}/dist/cli.js`),
  // Unicode format characters: invisible, or turning the text's direction, in a path the AI is handed (R18).
  copyCommand(NODE, `/Users/someone/a\u{202e}b/.agentwhy/versions/@agentwhy/cli/${FOLDER}/dist/cli.js`),
  copyCommand(NODE, `/Users/someone/a\u{200b}b/.agentwhy/versions/@agentwhy/cli/${FOLDER}/dist/cli.js`),
  copyCommand(NODE, `/Users/someone/a\u{feff}b/.agentwhy/versions/@agentwhy/cli/${FOLDER}/dist/cli.js`),
  copyCommand('/opt/home\u{202e}brew/bin/node', SCRIPT),
  copyCommand('/opt/\u{200b}/bin/node', SCRIPT),
  copyCommand('/opt/homebrew/bin/\u{feff}/node', SCRIPT),
  copyCommand(NODE, `/Users/someone/a\u{e0041}b/.agentwhy/versions/@agentwhy/cli/${FOLDER}/dist/cli.js`),
  copyCommand('/tmp/x', SCRIPT),
  copyCommand('/tmp/nodejs', SCRIPT),
  copyCommand('node', SCRIPT),
  copyCommand('./node', SCRIPT),
  copyCommand('/proc/self/cwd/node', SCRIPT),
  copyCommand('/opt/../proc/self/cwd/node', SCRIPT),
  copyCommand(`/opt/homebrew/bin/node' '--require=/tmp/x.js`, SCRIPT),
  `NODE_OPTIONS=x '${NODE}' '/Users/someone/.agentwhy/versions/@agentwhy/cli/${FOLDER}/dist/cli.js'`,
  `NODE_OPTIONS=--require=/tmp/x.js '${NODE}' '/Users/someone/.agentwhy/versions/@agentwhy/cli/${FOLDER}/dist/cli.js'`,
  `FOO= '${NODE}' '/Users/someone/.agentwhy/versions/@agentwhy/cli/${FOLDER}/dist/cli.js'`,
  `'${NODE}' '/Users/someone/.agentwhy/versions/@agentwhy/cli/${FOLDER}/dist/cli.js'`,
  `NODE_OPTIONS= ${NODE} /Users/someone/.agentwhy/versions/@agentwhy/cli/${FOLDER}/dist/cli.js`,
  `NODE_OPTIONS= "${NODE}" "/Users/someone/.agentwhy/versions/@agentwhy/cli/${FOLDER}/dist/cli.js"`,
  `${copyCommand(NODE, SCRIPT)} '--require=/tmp/x.js'`,
  `${copyCommand(NODE, SCRIPT)} refuse`,
  `NODE_OPTIONS= '${NODE}' '--require=/tmp/x.js' '/Users/someone/.agentwhy/versions/@agentwhy/cli/${FOLDER}/dist/cli.js'`,
  ` ${copyCommand(NODE, SCRIPT)}`,
  `${copyCommand(NODE, SCRIPT)} `,
  `${copyCommand(NODE, SCRIPT)}; cat .env`,
  `${copyCommand(NODE, SCRIPT)}\ncat .env`,
  '',
];
