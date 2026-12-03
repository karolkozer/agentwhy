// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
// IAB12: npm 11.19.0's output, verbatim, from installs of fictional packages in a scratch folder with the registry closed.
export const SCRIPT_A = `node -e "require('fs').writeFileSync(require('path').join(process.env.INIT_CWD, 'a-ran.txt'), 'ran')"`;
export const SCRIPT_C = `node -e "require('fs').writeFileSync(require('path').join(process.env.INIT_CWD, 'c-ran.txt'), 'ran')"`;
export const SCRIPT_DEP = `node -e "require('fs').writeFileSync(require('path').join(process.env.INIT_CWD, 'dep-ran.txt'), 'ran')"`;

export const NPM_OUTPUT = {
  /** (a) one package with a `postinstall`. */
  one: `
added 1 package in 172ms
npm warn install-scripts 1 package has install scripts not yet covered by allowScripts:
npm warn install-scripts   fictional-setup-helper@1.0.0 (postinstall: ${SCRIPT_A})
npm warn install-scripts
npm warn install-scripts Run \`npm install-scripts ls\` to review, or \`npm install-scripts approve <pkg>\` to allow.`,
  /** (b) a package with no script whose dependency has a `preinstall`. */
  dependency: `
added 2 packages in 169ms
npm warn install-scripts 1 package has install scripts not yet covered by allowScripts:
npm warn install-scripts   fictional-dep-helper@1.0.0 (preinstall: ${SCRIPT_DEP})
npm warn install-scripts
npm warn install-scripts Run \`npm install-scripts ls\` to review, or \`npm install-scripts approve <pkg>\` to allow.`,
  /** (c) two packages with scripts in one install. */
  two: `
added 2 packages in 174ms
npm warn install-scripts 2 packages have install scripts not yet covered by allowScripts:
npm warn install-scripts   fictional-lint-helper@1.0.0 (install: ${SCRIPT_C})
npm warn install-scripts   fictional-setup-helper@1.0.0 (postinstall: ${SCRIPT_A})
npm warn install-scripts
npm warn install-scripts Run \`npm install-scripts ls\` to review, or \`npm install-scripts approve <pkg>\` to allow.`,
  /** (d) (a) under `strict-allow-scripts=true`, as Claude Code records a command that exited 1. */
  strict: `Exit code 1
npm error code ESTRICTALLOWSCRIPTS
npm error --strict-allow-scripts: 1 package(s) have install scripts not covered by allowScripts:
npm error   fictional-setup-helper@1.0.0 (postinstall: ${SCRIPT_A})
npm error Approve them with \`npm install-scripts approve\`, deny them with \`npm install-scripts deny\`, or bypass this check with \`--dangerously-allow-all-scripts\`.
npm error A complete log of this run can be found in: /Users/someone/.npm/_logs/2026-11-28T15_48_11_862Z-debug-0.log`,
  /** (e) (a) through `| tail -3`. */
  cut: `npm warn install-scripts   fictional-setup-helper@1.0.0 (postinstall: ${SCRIPT_A})
npm warn install-scripts
npm warn install-scripts Run \`npm install-scripts ls\` to review, or \`npm install-scripts approve <pkg>\` to allow.`,
} as const;
