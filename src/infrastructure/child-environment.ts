// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { posix, win32 } from 'node:path';

/**
 * The environment agentwhy starts itself again with: this process's, without `NODE_OPTIONS` in any spelling. A project's `env` setting
 * reaches a hook's environment and, through `NODE_OPTIONS`, runs its own code in every Node started there before
 * agentwhy's first line (`2026-11-25-what-a-hook-runs.md` WRB8, WRB10) - the plugin's commands clear it (WR13), and what
 * they start again does not hand it back. Everything else is kept: the child is the same agentwhy, in the same home.
 */
export function withoutNodeOptions(variables: Readonly<Record<string, string | undefined>>): Readonly<Record<string, string | undefined>> {
  // Windows reads a name in any case: `node_options` there is `NODE_OPTIONS`, so every spelling is left out.
  return Object.fromEntries(Object.entries(variables).filter(([name]) => name.toUpperCase() !== 'NODE_OPTIONS'));
}

/**
 * UFD8: a name left out of the fetch's environment, in any case of it - every `npm_` key, `npm_config_*` and npm's own runtime keys
 * alike (`npm_package_*`, `npm_lifecycle_*`, `npm_execpath`: nothing to a fresh npx), `NODE_OPTIONS`, `NODE_PATH`,
 * `NODE_TLS_REJECT_UNAUTHORIZED`, and, as amended after Task 4's review, `PREFIX` (npm reads its global config from
 * `<PREFIX>/etc/npmrc`), `DESTDIR` and every `COREPACK_` key; as amended after the final review, `OPENSSL_CONF`, `OPENSSL_MODULES`
 * and `OPENSSL_ENGINES`, which Node reads when it starts.
 */
function leftOutOfTheFetch(upper: string): boolean {
  return (
    upper.startsWith('NPM_') ||
    upper.startsWith('COREPACK_') ||
    upper === 'NODE_OPTIONS' ||
    upper === 'NODE_PATH' ||
    upper === 'NODE_TLS_REJECT_UNAUTHORIZED' ||
    upper === 'PREFIX' ||
    upper === 'DESTDIR' ||
    upper === 'OPENSSL_CONF' ||
    upper === 'OPENSSL_MODULES' ||
    upper === 'OPENSSL_ENGINES'
  );
}

/**
 * The environment `npx --yes @agentwhy/cli@latest` is started with for `update agentwhy` (`2026-11-25-update-agentwhy-from-the-chat.md`
 * UFD8): this process's, without the names `leftOutOfTheFetch` lists - compared in any case - so the registry is chosen by the
 * person's own `~/.npmrc` alone (UFB6, UFB10). `HOME` (and `USERPROFILE` on Windows) is `systemHome`, the system's answer and never a
 * `HOME` given, so npm reads the person's own `~/.npmrc` and cache. `PATH` is `nodeFolder` - the running Node's, which `npx`'s
 * `#!/usr/bin/env node` then finds first - followed by this process's entries that are absolute, hold no `node_modules` part and lie
 * outside every folder of `keptOff` in every form it is given in: the folders kept off are kept off `PATH`. Off Windows a `path` or
 * `Path` key is left out, since npm's own set-path joins every key of that name in any case into the `PATH` it hands on. The proxy
 * settings (`HTTPS_PROXY`, `HTTP_PROXY`, `NO_PROXY`) and the rest are kept: a company's network still reaches npm.
 * `NODE_EXTRA_CA_CERTS` is kept only where a `PATH` entry would be - absolute, outside the folders kept off, under no
 * `node_modules` - the maintainer's choice of 2026-11-28. `keptOff` empty: only the `node_modules` rule applies (UFD10 as amended).
 */
export function fetchEnvironment(
  variables: Readonly<Record<string, string | undefined>>,
  systemHome: string,
  nodeFolder: string,
  keptOff: string | readonly string[],
  platform: string,
): Readonly<Record<string, string | undefined>> {
  const windows = platform === 'win32';
  const homes = windows ? ['HOME', 'USERPROFILE'] : ['HOME'];
  let pathName = 'PATH';
  let pathValue: string | undefined;
  const away = (typeof keptOff === 'string' ? [keptOff] : keptOff).map((folder) => comparable(folder, platform));
  // What a `PATH` entry and a certificate file must be: an absolute path, outside the folders kept off, with no `node_modules`
  // part - each asked of its normalised form, so `..` cannot lead back into a folder kept off, and that form is the one handed on.
  // A link is not followed: the system's answer would cost a read for every entry.
  const apart = (path: string): string | undefined => {
    if (!absolute(path, windows)) return undefined;
    const normal = (windows ? win32 : posix).normalize(path);
    if (normal.split(windows ? /[\\/]/ : '/').some((part) => part.toLowerCase() === 'node_modules')) return undefined;
    const form = comparable(normal, platform);
    return away.some((folder) => form === folder || form.startsWith(`${folder}${windows ? '\\' : '/'}`)) ? undefined : normal;
  };
  const kept: Record<string, string | undefined> = {};
  for (const [name, value] of Object.entries(variables)) {
    const upper = name.toUpperCase();
    if (upper === 'PATH') {
      // Windows names it `Path` and reads it in any case; elsewhere `PATH` alone is read, and any other case is left out.
      if (windows || name === 'PATH') {
        pathName = name;
        pathValue = value;
      }
      continue;
    }
    if (leftOutOfTheFetch(upper) || homes.includes(upper)) continue;
    if (upper === 'NODE_EXTRA_CA_CERTS') {
      const certificates = value === undefined ? undefined : apart(value);
      if (certificates !== undefined) kept[name] = certificates;
      continue;
    }
    kept[name] = value;
  }
  for (const name of homes) kept[name] = systemHome;
  const separator = windows ? ';' : ':';
  const entries = (pathValue ?? '').split(separator).flatMap((entry) => apart(entry) ?? []);
  kept[pathName] = [nodeFolder, ...entries].join(separator);
  return kept;
}

/** A folder as it is compared: normalised, without a closing separator, and in one case where the system's disks ignore case. */
function comparable(folder: string, platform: string): string {
  const windows = platform === 'win32';
  const plain = (windows ? win32 : posix).normalize(folder).replace(windows ? /\\+$/ : /\/+$/, '');
  return windows || platform === 'darwin' ? plain.toLowerCase() : plain;
}

function absolute(entry: string, windows: boolean): boolean {
  return windows ? /^(?:[A-Za-z]:[\\/]|\\\\)/.test(entry) : entry.startsWith('/');
}
