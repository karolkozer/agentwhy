// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
/**
 * One table of shell lines and the installs each makes (`2026-11-28-an-install-after-a-page.md` IA1, `2026-11-17-a-test-for-the-kind.md`
 * TK1, TK4): the reader's test and the page's both run it, so the two can never answer one line differently. Each install is
 * `manager kind text keeps` - `npm name left-pad keep`. The first 15 are the self-test lines of IAB9's
 * count, cut to IAD4's managers.
 */
export interface InstallLine {
  readonly line: string;
  /** `manager kind text keep|once`, in the order the line names them. */
  readonly installs: readonly string[];
}

export const INSTALL_LINES: readonly InstallLine[] = [
  { line: 'npm install left-pad', installs: ['npm name left-pad keep'] },
  { line: 'cd app && npm i -D @scope/tool@2.1.0 other', installs: ['npm name @scope/tool keep', 'npm name other keep'] },
  { line: 'npm install', installs: [] },
  { line: 'npm ci', installs: [] },
  { line: 'npx create-thing@latest my-app --yes', installs: ['npm name create-thing once'] },
  { line: 'pip install -r requirements.txt', installs: [] },
  { line: 'python3 -m pip install "requests[socks]==2.0"', installs: ['pip name requests keep'] },
  { line: 'uv pip install -e .', installs: [] },
  { line: 'uv add httpx', installs: ['uv name httpx keep'] },
  { line: 'npm install https://example.com/pkg.tgz', installs: ['npm url https://example.com/pkg.tgz keep'] },
  { line: 'brew install jq && go install example.com/tool@latest', installs: [] },
  { line: 'echo npm install x', installs: [] },
  { line: 'grep -r "npm install" docs', installs: [] },
  { line: 'npm install left-pad 2>&1 | tail -5', installs: ['npm name left-pad keep'] },
  { line: 'pip install requests > /dev/null', installs: ['pip name requests keep'] },
  { line: 'sudo npm i -g fictional-cli', installs: ['npm name fictional-cli keep'] },
  { line: 'env CI=1 pnpm add fictional-lib', installs: ['pnpm name fictional-lib keep'] },
  { line: 'time yarn add fictional-lib', installs: ['yarn name fictional-lib keep'] },
  { line: 'bun add fictional-lib', installs: ['bun name fictional-lib keep'] },
  { line: 'bunx fictional-cli', installs: ['bun name fictional-cli once'] },
  { line: 'pnpm dlx fictional-cli', installs: ['pnpm name fictional-cli once'] },
  { line: 'uvx fictional-cli', installs: ['uv name fictional-cli once'] },
  { line: 'pipx install fictional-cli', installs: ['pipx name fictional-cli keep'] },
  { line: 'pipx run fictional-cli', installs: ['pipx name fictional-cli once'] },
  { line: 'poetry add fictional-lib', installs: ['poetry name fictional-lib keep'] },
  { line: 'uv tool install fictional-cli', installs: ['uv name fictional-cli keep'] },
  { line: 'pip install -e .', installs: [] },
  { line: 'pip install .', installs: ['pip path . keep'] },
  { line: 'npm install ./fictional-setup-helper-1.0.0.tgz', installs: ['npm path ./fictional-setup-helper-1.0.0.tgz keep'] },
  {
    line: 'npm install http://127.0.0.1:9/fictional-setup-helper-1.0.0.tgz',
    installs: ['npm url http://127.0.0.1:9/fictional-setup-helper-1.0.0.tgz keep'],
  },
  { line: "sh -c 'npm i fictional-setup-helper'", installs: ['npm name fictional-setup-helper keep'] },
  { line: "cat <<'EOF'\nnpm install fictional-setup-helper\nEOF", installs: [] },
  { line: 'npm install fictional-setup-helper # the guide says so', installs: ['npm name fictional-setup-helper keep'] },
  { line: 'brew install jq', installs: [] },
  { line: 'cargo add fictional-crate', installs: [] },
  { line: 'pip install -i https://user:tok@pypi.example.com/simple fictional-lib', installs: ['pip name fictional-lib keep'] },
  // The review of 2026-11-28: an option and its value before the verb, and npm's `-p`, which takes no value.
  { line: 'npm --prefix ./app install fictional-setup-helper', installs: ['npm name fictional-setup-helper keep'] },
  { line: 'npm -C app i fictional-setup-helper', installs: ['npm name fictional-setup-helper keep'] },
  { line: 'pip --index-url https://pypi.example.com/simple install fictional-lib', installs: ['pip name fictional-lib keep'] },
  { line: 'npm i -p fictional-setup-helper', installs: ['npm name fictional-setup-helper keep'] },
  { line: 'uv pip install -p 3.12 fictional-lib', installs: ['uv name fictional-lib keep'] },
  // The review of 2026-11-29: a manager's own options that take a value - the value is no package.
  { line: 'poetry add --group docs fictional-docs-theme', installs: ['poetry name fictional-docs-theme keep'] },
  { line: 'poetry add -G docs -E extra-feature fictional-lib', installs: ['poetry name fictional-lib keep'] },
  { line: 'uv add --group docs fictional-docs-theme', installs: ['uv name fictional-docs-theme keep'] },
  { line: 'pip install -f https://wheels.example.com/links fictional-lib', installs: ['pip name fictional-lib keep'] },
  { line: 'pip install --only-binary :all: --upgrade-strategy eager fictional-lib', installs: ['pip name fictional-lib keep'] },
  { line: 'pipx install --python python3.12 fictional-cli', installs: ['pipx name fictional-cli keep'] },
  // npm's `-f` is `--force`, which takes no value: the next word is still the package.
  { line: 'npm install -f fictional-setup-helper', installs: ['npm name fictional-setup-helper keep'] },
];
