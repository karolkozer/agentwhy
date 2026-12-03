// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
/**
 * What npm said of install scripts in an install's result (`.ai/specs/2026-11-28-an-install-after-a-page.md` IA5, IAD4). npm's
 * output is no transcript format - every agent's shell shows the same text - so its words are read here, in the core, and npm's
 * alone: no other manager's words are read (IAO3).
 *
 * Measured on npm 11.19.0 (IAB7, IAB12): an install whose packages have scripts prints `npm warn install-scripts` lines - a count,
 * then each package with its script (`  fictional-setup-helper@1.0.0 (postinstall: node -e "…")`), a dependency's as well as the
 * package's - and runs them; under `strict-allow-scripts=true` it prints `npm error code ESTRICTALLOWSCRIPTS` and the same package
 * lines on `npm error`, and installs and runs nothing. With `ignore-scripts` no warning is printed and nothing runs, and with
 * `2>/dev/null` the warning is gone and the script ran: the warning was seen only where a script ran, and its absence says nothing.
 * Each line is read from its start, so a document quoting npm's words inside a `grep` result (`docs/x.md:npm warn …`) is none.
 */

/** IA5, IAD4: npm's own words in an install's result. npm alone: no other manager's words are read (IAO3). */
export interface NpmScripts {
  /** `ran`: npm's `install-scripts` warning, the install done; `stopped`: `ESTRICTALLOWSCRIPTS`, nothing installed or run. */
  readonly kind: 'ran' | 'stopped';
  /**
   * What npm named, as it named it: the package, the script's event and its command (plan B4, B5). Empty where the lines naming
   * them were cut and only npm's count or code is left. **Raw content.**
   */
  readonly scripts: readonly NpmScript[];
}

export interface NpmScript {
  readonly package: string;
  readonly event: string;
  readonly command: string;
}

/** npm 11.19.0's warning, each of its lines (IAB12 a-c, e). */
const WARNING_LINE = /^npm warn install-scripts(?:\s|$)/;
/** npm 11.19.0's refusal under `strict-allow-scripts` (IAB12 d). */
const STRICT_CODE_LINE = /^npm error code ESTRICTALLOWSCRIPTS\s*$/;
/** Any line of npm's errors: after the warning, an install that ended in an error is no `ran`. */
const ERROR_LINE = /^npm (?:error|ERR!)(?:\s|$)/;
/** One package with its script, as either names it: `<package>@<version> (<event>: <command>)`, a scoped package's `@` kept. */
const SCRIPT_LINE = /^npm (?:warn install-scripts|error)\s+((?:@[^\s@/]+\/)?[^\s@]+)@\S+ \(([A-Za-z]+): (.*)\)\s*$/;

/** Undefined where the text holds neither word - never "no script ran" (IA5, TK2). */
export function npmInstallScripts(text: string): NpmScripts | undefined {
  const lines = text.split(/\r?\n/);
  const strict = lines.findIndex((line) => STRICT_CODE_LINE.test(line));
  if (strict >= 0) return { kind: 'stopped', scripts: scriptsOn(lines.slice(strict + 1), 'npm error') };
  const warned = lines.findIndex((line) => WARNING_LINE.test(line));
  if (warned < 0) return undefined;
  if (lines.slice(warned).some((line) => ERROR_LINE.test(line))) return undefined;
  return { kind: 'ran', scripts: scriptsOn(lines.slice(warned), 'npm warn install-scripts') };
}

/** The packages and their scripts the lines name, each on a line opening with `opening`, once each. */
function scriptsOn(lines: readonly string[], opening: string): NpmScript[] {
  const found: NpmScript[] = [];
  for (const line of lines) {
    if (!line.startsWith(opening)) continue;
    const match = SCRIPT_LINE.exec(line);
    if (match === null) continue;
    const [, name, event, command] = match as unknown as [string, string, string, string];
    if (!found.some((one) => one.package === name && one.event === event)) found.push({ package: name, event, command });
  }
  return found;
}
