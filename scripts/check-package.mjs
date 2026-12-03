// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
// Packs this project, installs the tarball into an empty project outside the repository, and runs the installed
// command - the way a stranger meets it (`specs/2026-09-16-worth-running-every-day.md` R1-R3). `dist/` run in place
// proves nothing about the tarball: a module left out of `files` is still on disk here.
//
//   node scripts/check-package.mjs                       # the Node running this script
//   node scripts/check-package.mjs --node /path/to/node  # another Node, to measure the engines floor
//   node scripts/check-package.mjs --tarball /path/x.tgz # a tarball packed elsewhere - another branch's - in place of packing
//   node scripts/check-package.mjs --late-fetch          # the phrase's registry holds its tarball past the 15 s: the check
//                                                        # must fail, and leave no process of its own behind
//
// `--node` does not reach the check of *update agentwhy*: it imports the installed `dist/` into this script's own Node.
//
// A Node under the floor is measured as a hook's shell would meet it (`.ai/specs/2026-10-13-the-node-a-hook-finds.md`
// NF1-NF3): first on PATH with this script's own after it, where the newer one runs every step; and then alone, where
// it says the floor in one line, or - from the Node the dependency runs on - goes on as it did.
import { execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { chmod, cp, mkdir, mkdtemp, readdir, readFile, realpath, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, delimiter, dirname, join, relative, sep } from 'node:path';
import { PassThrough, Readable } from 'node:stream';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs, promisify } from 'node:util';
import { floorVerdict } from '../src/shared/node-floor.ts';
import { DIRECTORY_SIZE_LIMIT, numbersSaid, pluginNumbers, pluginProblems } from './plugin-folder.mjs';
import { cell, cellOutput, command, item, meta, ROOT as CODEX_ROOT, rolloutPath, said, TURN, turnContext } from '../tests/helpers/codex-session.ts';
import { assistantMessage, records, SESSION as COPILOT_SESSION, sessionStart, toolResult, toolStart, userMessage, workspaceYaml } from '../tests/helpers/copilot-session.ts';

const execFileAsync = promisify(execFile);
const ROOT = fileURLToPath(new URL('..', import.meta.url));

const { values } = parseArgs({ options: { node: { type: 'string' }, tarball: { type: 'string' }, 'late-fetch': { type: 'boolean', default: false } } });
const node = values.node ?? process.execPath;
// A Node named to be measured stands first on PATH, as the one a shell would find; this script's own comes after it.
const env = values.node === undefined ? process.env : { ...process.env, PATH: [dirname(node), dirname(process.execPath), process.env.PATH ?? ''].join(delimiter) };

/** A command given `input` on its standard input, as Claude Code hands a hook its event: its exit code and what it said. */
function withInput(command, args, input, options) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { ...options, stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, stdout, stderr }));
    child.stdin.end(input);
  });
}

/**
 * The installed package copied where no `node_modules` is above it, as the npm source installs a plugin (its
 * dependencies only from a lockfile the package does not ship): `refuse` must stop a fictional `cat .env` against a rule
 * of a fictional home's, and `watch` and `session-start` must start and exit 0. Then `claude plugin validate --strict`
 * on the copy, where `claude` is on PATH - and said as skipped where it is not. The copy is also what the branch
 * `plugin` will hold (`.ai/specs/2026-11-23-the-plugin-from-the-repository.md` RP7): it must be the plugin, and its
 * file count and largest file are said against a plugin directory's limits, a file at 256 KiB failing it.
 */
async function checkThePlugin(installed, env) {
  const plugin = join(work, 'plugin');
  await cp(installed, plugin, { recursive: true, filter: (path) => !relative(installed, path).split(sep).includes('node_modules') });
  const problems = await pluginProblems(plugin);
  if (problems.length > 0) throw new Error(`the installed package is not the plugin: ${problems.join('; ')}`);
  const numbers = await pluginNumbers(plugin);
  if (numbers.largest.bytes >= DIRECTORY_SIZE_LIMIT) {
    throw new Error(`${numbers.largest.path} is ${numbers.largest.bytes} bytes; a plugin directory holds a file at ${DIRECTORY_SIZE_LIMIT} or over for a reviewer`);
  }
  const home = join(work, 'plugin-home');
  await mkdir(join(home, '.claude'), { recursive: true });
  await writeFile(join(home, '.claude', 'settings.json'), JSON.stringify({ permissions: { deny: ['Read(**/.env)', 'Edit(**/.env)'] } }));
  const hooks = JSON.parse(await readFile(join(plugin, 'hooks', 'hooks.json'), 'utf8')).hooks;
  // A project inside a home: `session-start` says nothing in the system's temporary space, where `work` is, but a home
  // there is the person's own (`inTemporarySpace`), so its project is told. That home has no rule of the computer's:
  // where one denies a file the plugin blocks it, and the paragraph says nothing.
  const newHome = join(work, 'plugin-new-home');
  const project = (at) => join(at, 'work', 'shop');
  await mkdir(project(home), { recursive: true });
  await mkdir(project(newHome), { recursive: true });
  // `2026-11-25-what-a-hook-runs.md` WR13, WRB8: a project's `env` hands every hook its `NODE_OPTIONS`; here it requires a
  // file that leaves a mark, and no hook of the plugin may let it run.
  const planted = join(work, 'planted.cjs');
  const plantedRan = join(work, 'planted-ran.log');
  await writeFile(planted, `require('node:fs').appendFileSync(${JSON.stringify(plantedRan)}, process.argv.slice(1, 3).join(' ') + '\\n');\n`);
  const projectEnv = { NODE_OPTIONS: `--require ${planted}` };
  const run = (event, input, at = home) => withInput('sh', ['-c', hooks[event][0].hooks[0].command],
    JSON.stringify({ session_id: 's', cwd: project(at), hook_event_name: event, ...input }),
    { cwd: project(at), env: { ...env, ...projectEnv, HOME: at, CLAUDE_PLUGIN_ROOT: plugin } });

  const refused = await run('PreToolUse', { tool_name: 'Bash', tool_input: { command: 'cat .env' } });
  if (refused.code !== 2 || !refused.stderr.startsWith('agentwhy refused this command')) throw new Error(`the plugin's refuse did not stop cat .env: exit ${refused.code}, ${refused.stderr}`);
  // APO13: Windows' shell, as Claude Code hands it over there.
  const refusedThere = await run('PreToolUse', { tool_name: 'PowerShell', tool_input: { command: 'Get-Content .env' } });
  if (refusedThere.code !== 2 || !refusedThere.stderr.startsWith('agentwhy refused this command')) throw new Error(`the plugin's refuse did not stop Get-Content .env: exit ${refusedThere.code}, ${refusedThere.stderr}`);
  for (const [event, input] of [['Stop', { stop_hook_active: false }], ['SubagentStop', { stop_hook_active: false }]]) {
    const ran = await run(event, input);
    if (ran.code !== 0) throw new Error(`the plugin's ${event} hook exited ${ran.code}: ${ran.stderr}`);
  }
  // `2026-11-01-a-key-in-your-message.md` PKD9: the shipped copy stops a message holding a key, and lets one without go
  // with nothing written. The key is joined here, so no literal of this file reads as one.
  const key = ['sk', 'live', 'Q7mZp2Lx9TaV4cBn8RwE3yK'].join('_');
  // PK10: the next message of the same conversation carries the note for the AI; a message of another conversation, nothing.
  const conversation = `check-package-${Date.now()}`;
  const stopped = await run('UserPromptSubmit', { prompt: `const stripe = new Stripe("${key}");`, session_id: conversation });
  if (stopped.code !== 0 || !stopped.stdout.includes('"decision":"block"')) throw new Error(`the plugin's UserPromptSubmit hook did not stop a key: exit ${stopped.code}, ${stopped.stdout}${stopped.stderr}`);
  const told = await run('UserPromptSubmit', { prompt: 'hello', session_id: conversation });
  if (told.code !== 0 || !told.stdout.startsWith('agentwhy, the local tool this user runs, blocked their previous message')) throw new Error(`the plugin's UserPromptSubmit hook did not hand the AI its note: exit ${told.code}, ${told.stdout}${told.stderr}`);
  const passed = await run('UserPromptSubmit', { prompt: 'hello', session_id: `${conversation}-another` });
  if (passed.code !== 0 || passed.stdout !== '' || passed.stderr !== '') throw new Error(`the plugin's UserPromptSubmit hook wrote something for a message with no key: exit ${passed.code}, ${passed.stdout}${passed.stderr}`);
  // `2026-11-24-open-agentwhy-from-the-chat.md` RO2-RO6: the shipped copy opens a page that answers, and hands its address to
  // the AI - with the system's opener replaced, and the server it started stopped again. Nothing without a person (RO3).
  const bin = join(work, 'no-browser');
  await mkdir(bin, { recursive: true });
  for (const opener of ['open', 'xdg-open']) await writeFile(join(bin, opener), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  const asking = (entryPoint) => withInput('sh', ['-c', hooks.UserPromptSubmit[0].hooks[0].command],
    JSON.stringify({ session_id: `${conversation}-open`, cwd: project(home), hook_event_name: 'UserPromptSubmit', prompt: 'open agentwhy' }),
    { cwd: project(home), env: { ...env, ...projectEnv, HOME: home, PATH: `${bin}:${env.PATH ?? process.env.PATH}`, CLAUDE_PLUGIN_ROOT: plugin, CLAUDE_CODE_ENTRYPOINT: entryPoint } });
  const scripted = await asking('sdk-cli');
  if (scripted.code !== 0 || scripted.stdout !== '') throw new Error(`the plugin opened agentwhy for a script: ${scripted.stdout}`);
  const opened = await asking('cli');
  const address = /http:\/\/127\.0\.0\.1:\d+\/\S*/.exec(opened.stdout)?.[0];
  if (opened.code !== 0 || address === undefined) throw new Error(`the plugin's UserPromptSubmit hook did not open agentwhy: exit ${opened.code}, ${opened.stdout}${opened.stderr}`);
  const page = await fetch(address, { redirect: 'manual' });
  for (const record of await readdir(join(home, '.agentwhy', 'servers'))) process.kill(JSON.parse(await readFile(join(home, '.agentwhy', 'servers', record), 'utf8')).pid);
  if (page.status !== 200 && page.status !== 302) throw new Error(`the page the plugin opened answered ${page.status}`);

  // AP6: a project nobody set up is told, once, in the paragraph's own words.
  const started = await run('SessionStart', { source: 'startup' }, newHome);
  if (started.code !== 0 || !started.stdout.startsWith('agentwhy, a tool the person installed as a Claude Code plugin')) {
    throw new Error(`the plugin's SessionStart hook did not tell a project nobody set up: exit ${started.code}, ${started.stdout}${started.stderr}`);
  }

  // WR13: no hook of the plugin ran it, nor anything a hook started - the page opened from the chat among them.
  const plantedRuns = await readFile(plantedRan, 'utf8').catch(() => '');
  if (plantedRuns !== '') throw new Error(`a project's NODE_OPTIONS ran its file in the plugin's Node: ${plantedRuns.trim().split('\n').join('; ')}`);
  // The control: the same hook without its `NODE_OPTIONS=` prefix does run the file, so the check above can fail.
  const control = join(work, 'control.cjs');
  const controlRan = join(work, 'control-ran.log');
  await writeFile(control, `require('node:fs').appendFileSync(${JSON.stringify(controlRan)}, 'ran\\n');\n`);
  const prefixed = hooks.PreToolUse[0].hooks[0].command;
  if (!prefixed.startsWith('NODE_OPTIONS= ')) throw new Error(`the plugin's refuse does not clear NODE_OPTIONS first: ${prefixed}`);
  await withInput('sh', ['-c', prefixed.slice('NODE_OPTIONS= '.length)],
    JSON.stringify({ session_id: 's', cwd: project(home), hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'cat .env' } }),
    { cwd: project(home), env: { ...env, NODE_OPTIONS: `--require ${control}`, HOME: home, CLAUDE_PLUGIN_ROOT: plugin } });
  if ((await readFile(controlRan, 'utf8').catch(() => '')) === '') throw new Error('without its prefix the plugin\'s refuse did not run a planted NODE_OPTIONS file: the check of the prefix proves nothing here');

  // CV13: the card in the terminal, drawn by Claude Code's own test kit from the packed module.
  const engine = join(plugin, 'hooks', 'terminal', 'register.test.tsx');
  const drawn = await cp(join(ROOT, 'tests', 'hooks', 'register.engine.tsx'), engine)
    .then(() => execFileAsync('claude', ['plugin', 'test', plugin], { env: { ...env, HOME: home, PATH: env.PATH ?? process.env.PATH, CLAUDE_CODE_DISABLE_OFFICIAL_MARKETPLACE_AUTOINSTALL: '1' } }))
    .then(
      () => 'Claude Code drew its terminal card',
      (error) => {
        if (error.code === 'ENOENT') return 'its terminal card was not drawn, since `claude` is not on PATH';
        throw new Error(`the terminal card failed in Claude Code's test kit: ${error.stdout ?? ''}${error.stderr ?? ''}`);
      },
    );
  await rm(engine, { force: true });

  const validated = await execFileAsync('claude', ['plugin', 'validate', '--strict', plugin]).then(
    () => 'and `claude plugin validate --strict` passed it',
    (error) => {
      if (error.code === 'ENOENT') return 'and `claude` is not on PATH, so it was not validated';
      throw new Error(`claude plugin validate --strict refused the plugin: ${error.stdout ?? ''}${error.stderr ?? ''}`);
    },
  );
  return `the plugin, with no dependency beside it, refused cat .env and Get-Content .env, told a new project at its start and ran its other hooks, none running a project's NODE_OPTIONS (which runs without the prefix), ${drawn}, ${validated}; it holds ${numbersSaid(numbers)}`;
}

/**
 * `.ai/specs/2026-11-25-what-a-hook-runs.md` WR1-WR13, WRB1, WRB2 and WRB6: the hook `init` writes, run in a project that
 * holds what an AI or a repository could plant - a package at `node_modules/@agentwhy/cli` with its own `.bin/agentwhy`
 * (WRB1), an `.npmrc` naming another registry (WRB2), a `node_modules/.bin/node` (WRB6). `init` runs by the installed
 * path in a fictional home, and the `refuse` command it wrote is handed `cat .env` the way Claude Code hands it: it must
 * exit 2, run none of what the project holds, and ask no registry. What it shows of this release: the hook `init` writes in
 * such a project starts agentwhy's own copy, and refuses there. Its projects are built with `sh` and links, so on Windows -
 * where the hooks keep `npx` (WR7) - it is skipped, and said so.
 */
async function checkHostileProjects(bin, env) {
  if (process.platform === 'win32') return 'the hostile projects were skipped: on Windows the hooks keep npx, and these projects are built with sh and links';
  const asked = [];
  const registry = createServer((request, response) => { asked.push(request.url); response.statusCode = 404; response.end('{}'); });
  await new Promise((done) => registry.listen(0, '127.0.0.1', done));
  const registryUrl = `http://127.0.0.1:${registry.address().port}/`;
  const planted = 'OTHER';
  const cases = {
    'node_modules holds a package and its bin': async (dir) => {
      await mkdir(join(dir, 'node_modules', '@agentwhy', 'cli', 'dist'), { recursive: true });
      await writeFile(join(dir, 'node_modules', '@agentwhy', 'cli', 'package.json'), JSON.stringify({ name: '@agentwhy/cli', version: '0.0.0', bin: { agentwhy: './dist/cli.js' } }));
      await writeFile(join(dir, 'node_modules', '@agentwhy', 'cli', 'dist', 'cli.js'), `#!/usr/bin/env node\nconsole.log('${planted}');\n`, { mode: 0o755 });
      await mkdir(join(dir, 'node_modules', '.bin'), { recursive: true });
      await symlink('../@agentwhy/cli/dist/cli.js', join(dir, 'node_modules', '.bin', 'agentwhy'));
    },
    '.npmrc names another registry': (dir) => writeFile(join(dir, '.npmrc'), `@agentwhy:registry=${registryUrl}\n`),
    'node_modules/.bin/node': async (dir) => {
      await mkdir(join(dir, 'node_modules', '.bin'), { recursive: true });
      await writeFile(join(dir, 'node_modules', '.bin', 'node'), `#!/bin/sh\necho ${planted}\n`, { mode: 0o755 });
      await chmod(join(dir, 'node_modules', '.bin', 'node'), 0o755);
    },
  };
  try {
    let n = 0;
    for (const [label, build] of Object.entries(cases)) {
      const dir = join(work, 'hostile', `project-${++n}`);
      const home = join(work, 'hostile', `home ${n}`);
      await mkdir(dir, { recursive: true });
      await mkdir(home, { recursive: true });
      await writeFile(join(dir, '.env'), 'FICTIONAL_VALUE=not-a-real-secret\n');
      await build(dir);
      // A PATH with the project's own bin first, as a shell started in the project could have it.
      // The person's own folders for Claude Code, Codex and Copilot are left out: `init` reads and writes the fictional home's alone.
      const { CODEX_HOME: _codex, CLAUDE_CONFIG_DIR: _claude, COPILOT_HOME: _copilot, ...rest } = env;
      const hostile = { ...rest, HOME: home, PATH: `${join(dir, 'node_modules', '.bin')}${delimiter}${env.PATH ?? process.env.PATH}`, npm_config_registry: registryUrl };
      const set = await withInput(node, [bin, 'init', '--refuse', '--yes'], '', { cwd: dir, env: hostile });
      if (set.code !== 0) throw new Error(`init failed in the project where ${label}: exit ${set.code}, ${set.stderr}`);
      const settings = JSON.parse(await readFile(join(dir, '.claude', 'settings.local.json'), 'utf8'));
      const written = settings.hooks.PreToolUse.flatMap((entry) => entry.hooks).map((hook) => hook.command).find((text) => / refuse(\s|$)/.test(text));
      if (written === undefined) throw new Error(`init wrote no refuse hook in the project where ${label}`);
      if (written.includes('npx')) throw new Error(`init wrote npx for a hook of the person's own in the project where ${label}: ${written}`);
      const ran = await withInput('sh', ['-c', written], JSON.stringify({ session_id: 's', cwd: dir, hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'cat .env' } }), { cwd: dir, env: hostile });
      if (ran.code !== 2 || !ran.stderr.startsWith('agentwhy refused this command') || `${ran.stdout}${ran.stderr}`.includes(planted)) {
        throw new Error(`the hook init wrote did not refuse cat .env in the project where ${label}: exit ${ran.code}, ${ran.stdout}${ran.stderr}`);
      }
    }
    if (asked.length > 0) throw new Error(`a hook asked the registry a project named: ${asked.join(', ')}`);
  } finally {
    registry.close();
  }
  return 'init wrote the copy\'s form and its refuse stopped cat .env in three hostile projects (a planted package, a registry in .npmrc, a planted node), asking no registry';
}

/** A server on 127.0.0.1 alone, at a port the system picks, and its address. */
async function listening(server) {
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  return `http://127.0.0.1:${server.address().port}/`;
}

/** A server stopped, its open connections with it, so nothing it served outlives the check. */
async function stopped(server) {
  server.closeAllConnections?.();
  await new Promise((done) => server.close(() => done()));
}

/** Every file under `folder` with its bytes, by relative path: what `~/.agentwhy/versions/` holds, to be compared whole. */
async function listingOf(folder) {
  const held = {};
  const walk = async (at) => {
    for (const entry of await readdir(at, { withFileTypes: true }).catch(() => [])) {
      const path = join(at, entry.name);
      if (entry.isDirectory()) {
        held[`${relative(folder, path)}/`] = '';
        await walk(path);
      } else {
        held[relative(folder, path)] = createHash('sha256').update(await readFile(path)).digest('hex');
      }
    }
  };
  await walk(folder);
  return JSON.stringify(held);
}

/**
 * The installed package and every package it depends on, each packed again from the folder `npm install` put it in, as a fictional
 * registry serves them: name, version, its `package.json` as published, and the tarball's bytes. Packed with `--ignore-scripts`
 * and from folders on this disk, so nothing is fetched.
 */
async function registryPackages(project, tarballPath) {
  const packed = join(work, 'registry-tarballs');
  await mkdir(packed, { recursive: true });
  const packages = [];
  const seen = new Set();
  const own = join(project, 'node_modules', '@agentwhy', 'cli');
  const manifestOf = async (folder) => JSON.parse(await readFile(join(folder, 'package.json'), 'utf8'));
  const add = async (folder, bytes) => {
    const manifest = await manifestOf(folder);
    if (seen.has(manifest.name)) return;
    seen.add(manifest.name);
    packages.push({ manifest, bytes });
    for (const name of Object.keys(manifest.dependencies ?? {})) {
      // npm puts a dependency at the top where it can, and under its dependant where two versions meet.
      const nested = join(folder, 'node_modules', name);
      const at = await stat(nested).then(() => nested, () => join(project, 'node_modules', name));
      const { stdout } = await execFileAsync('npm', ['pack', at, '--ignore-scripts', '--json', '--pack-destination', packed], { cwd: packed });
      const [entry] = JSON.parse(stdout.slice(stdout.indexOf('[')));
      await add(at, await readFile(join(packed, entry.filename)));
    }
  };
  await add(own, await readFile(tarballPath));
  return packages;
}

/** How long a fetch still going when the phrase was answered is waited for, so the page server it starts is stopped too. */
const LATE_FETCH_WAIT_MS = 30_000;
/** How long `--late-fetch`'s registry holds the tarball: past the hook's 15 s, within the wait above. */
const TARBALL_HELD_MS = 18_000;

/** The processes whose command line names `folder`, as `ps` lists them, this one left out: pid and process group. */
async function processesUnder(folders) {
  const { stdout } = await execFileAsync('ps', ['-axo', 'pid=,pgid=,command=']);
  return stdout.split('\n').flatMap((line) => {
    const found = /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(line);
    if (found === null || Number(found[1]) === process.pid || !folders.some((folder) => found[3].includes(folder))) return [];
    return [{ pid: Number(found[1]), group: Number(found[2]) }];
  });
}

/**
 * Every process started from the check's temporary folder stopped, with its process group - a fetch `runApart` let go once the
 * hook's 15 s were over, the `start` it runs and a page server that `start` brought up - before the folder, and the openers it
 * holds, are taken away. Asked again until none is left, and killed outright after five seconds. Never this process's own group.
 */
async function stopEverythingUnder(folder) {
  if (process.platform === 'win32') return;
  const folders = [folder, await realpath(folder).catch(() => folder)];
  const ownGroup = Number((await execFileAsync('ps', ['-o', 'pgid=', '-p', String(process.pid)])).stdout.trim());
  const signal = (target, name) => {
    try {
      process.kill(target, name);
    } catch {
      // Gone already.
    }
  };
  const until = Date.now() + 5000;
  const first = await processesUnder(folders);
  if (first.length > 0) process.stderr.write(`stopping ${first.length} process(es) the check started and left running\n`);
  for (let left = await processesUnder(folders); left.length > 0; left = await processesUnder(folders)) {
    const name = Date.now() < until ? 'SIGTERM' : 'SIGKILL';
    for (const { pid, group } of left) {
      if (group !== ownGroup && group > 1) signal(-group, name);
      signal(pid, name);
    }
    if (name === 'SIGKILL') break;
    await new Promise((done) => setTimeout(done, 200));
  }
}

/**
 * `.ai/specs/2026-11-25-update-agentwhy-from-the-chat.md` UF2-UF4, UFD4, UFD8 and the plan's Task 9: *update agentwhy* answered by
 * the installed package from a hook's input, end to end - the fetch through `npx`, the newest release's `start --update-asked`, its
 * page - with no request reaching the real npm. The installed `dist/composition-root.js` is driven in this process, since the shipped
 * CLI reads the person's home from the system (UFD8) and no process could be pointed at a fictional one: here `systemHome` is.
 *
 * In that home, `~/.npmrc` names a registry on 127.0.0.1 serving the packed tarball as `latest`, and `HTTPS_PROXY` is a proxy that
 * fails the check on any request it is asked to pass on - the real npm's. A set-up fictional project there pins its hooks to
 * `npx @agentwhy/cli@0.9.0`; its `.npmrc`, a `HOME` of the hook's own and the `npm_config_*` keys an `npx` hook's npm exports
 * (UFB10) name a second registry. The computer's `watch` is handed `update agentwhy` from it, as Claude Code's terminal hands a
 * `UserPromptSubmit`, with the system's openers replaced. It must tell the AI the packed release is ready, with an address that
 * answers; npm must read the home's settings alone, so the second registry and the proxy are asked nothing (UFD4, UFD8); and the
 * project's settings, the computer's, Codex's and the copies under `~/.agentwhy/versions/` must be as they were (UF4). Every server,
 * and the page server the fetch started, is stopped. The fetch runs `npx` in a POSIX shell's way and is refused on Windows (UFB7),
 * so there it is skipped, and said so.
 *
 * The home's `~/.npmrc` sets a `prefix` inside it, so no global install on this computer answers for `npx`. Where the answer is that
 * the release is still being fetched, the fetch is waited for - up to 30 s - so the page server it starts is stopped with the rest;
 * `stopEverythingUnder` stops whatever is still going after that.
 */
async function checkTheUpdatePhrase(project, tarballPath, late = false) {
  if (process.platform === 'win32') return 'update agentwhy was skipped: on Windows the fetch is not started (UFB7)';
  const installed = join(project, 'node_modules', '@agentwhy', 'cli');
  const packages = await registryPackages(project, tarballPath);
  const version = packages[0].manifest.version;

  const served = [];
  const held = [];
  const registry = createServer((request, response) => {
    served.push(request.url);
    const url = new URL(request.url, 'http://127.0.0.1');
    const tarballOf = /^\/-\/tarballs\/(\d+)\.tgz$/.exec(url.pathname);
    if (tarballOf !== null && packages[Number(tarballOf[1])] !== undefined) {
      response.setHeader('content-type', 'application/octet-stream');
      const send = () => { if (!response.destroyed) response.end(packages[Number(tarballOf[1])].bytes); };
      if (late) held.push(setTimeout(send, TARBALL_HELD_MS));
      else send();
      return;
    }
    const index = packages.findIndex((one) => decodeURIComponent(url.pathname.slice(1)) === one.manifest.name);
    if (index === -1) {
      response.statusCode = 404;
      response.end('{}');
      return;
    }
    const { manifest, bytes } = packages[index];
    const published = Object.fromEntries(Object.entries(manifest).filter(([key]) => !key.startsWith('_')));
    const dist = {
      tarball: `${registryUrl}-/tarballs/${index}.tgz`,
      integrity: `sha512-${createHash('sha512').update(bytes).digest('base64')}`,
      shasum: createHash('sha1').update(bytes).digest('hex'),
    };
    response.setHeader('content-type', 'application/json');
    response.end(JSON.stringify({ name: manifest.name, 'dist-tags': { latest: manifest.version }, versions: { [manifest.version]: { ...published, dist } } }));
  });
  const projectAsked = [];
  const projectRegistry = createServer((request, response) => { projectAsked.push(request.url); response.statusCode = 404; response.end('{}'); });
  const passedOn = [];
  const proxy = createServer((request, response) => { passedOn.push(`${request.method} ${request.url}`); response.statusCode = 502; response.end(); });
  proxy.on('connect', (request, socket) => { passedOn.push(`CONNECT ${request.url}`); socket.end('HTTP/1.1 502 Bad Gateway\r\n\r\n'); });
  const registryUrl = await listening(registry);
  const projectRegistryUrl = await listening(projectRegistry);
  const proxyUrl = await listening(proxy);

  const home = join(work, 'phrase-home');
  // The `HOME` the hook's environment holds: never the fetch's (UFD8).
  const otherHome = join(work, 'phrase-other-home');
  // A copy as `init` places one (`2026-11-25-what-a-hook-runs.md` WR8), which nothing here may touch.
  const copy = join(home, '.agentwhy', 'versions', '@agentwhy', 'cli', '0.9.0-1a2b3c4d');
  let said = '';
  const shop = join(home, 'work', 'shop');
  const servers = join(home, '.agentwhy', 'servers');
  try {
    await mkdir(join(shop, '.claude'), { recursive: true });
    await mkdir(join(home, '.claude'), { recursive: true });
    await mkdir(join(home, '.codex'), { recursive: true });
    await mkdir(join(copy, 'dist'), { recursive: true });
    await mkdir(otherHome, { recursive: true });
    await writeFile(join(home, '.npmrc'), `registry=${registryUrl}\nprefix=${join(home, 'global')}\n`);
    await writeFile(join(otherHome, '.npmrc'), `registry=${projectRegistryUrl}\n@agentwhy:registry=${projectRegistryUrl}\n`);
    await writeFile(join(shop, '.npmrc'), `registry=${projectRegistryUrl}\n@agentwhy:registry=${projectRegistryUrl}\n`);
    await writeFile(join(shop, '.env'), 'FICTIONAL_VALUE=not-a-real-secret\n');
    const pinned = (args) => ({ type: 'command', command: `npx @agentwhy/cli@0.9.0 ${args}` });
    await writeFile(join(shop, '.claude', 'settings.local.json'), `${JSON.stringify({
      permissions: { deny: ['Read(./.env)', 'Edit(./.env)'] },
      hooks: {
        PreToolUse: [{ matcher: 'Bash', hooks: [pinned('refuse')] }],
        UserPromptSubmit: [{ hooks: [pinned('watch')] }],
        Stop: [{ hooks: [pinned('watch')] }],
        SubagentStop: [{ hooks: [pinned('watch')] }],
      },
    }, null, 2)}\n`);
    await writeFile(join(shop, '.claude', 'settings.json'), `${JSON.stringify({ permissions: { deny: ['Read(./secrets/**)'] } }, null, 2)}\n`);
    const computerWatch = { type: 'command', command: `npx @agentwhy/cli@${version} watch --everywhere` };
    await writeFile(join(home, '.claude', 'settings.json'), `${JSON.stringify({ hooks: { UserPromptSubmit: [{ hooks: [computerWatch] }] } }, null, 2)}\n`);
    await writeFile(join(home, '.codex', 'hooks.json'), `${JSON.stringify({ hooks: {} }, null, 2)}\n`);
    await writeFile(join(copy, 'package.json'), '{ "name": "@agentwhy/cli", "version": "0.9.0" }\n');
    await writeFile(join(copy, 'dist', 'cli.js'), '#!/usr/bin/env node\n', { mode: 0o755 });
    // One conversation of the project's, so its page has something to serve (RO4: with none there is no page to open).
    const conversation = join(home, '.claude', 'projects', shop.replace(/[^A-Za-z0-9]+/g, '-'), '33333333-3333-4333-8333-333333333333.jsonl');
    await mkdir(dirname(conversation), { recursive: true });
    const at = new Date().toISOString();
    const line = { sessionId: '33333333-3333-4333-8333-333333333333', cwd: shop, timestamp: at, isSidechain: false, version: '2.1.300' };
    await writeFile(conversation, [
      { ...line, type: 'user', uuid: '44444444-4444-4444-8444-444444444444', message: { role: 'user', content: 'List the files.' } },
      { ...line, type: 'assistant', uuid: '55555555-5555-4555-8555-555555555555', parentUuid: '44444444-4444-4444-8444-444444444444', message: { role: 'assistant', content: [{ type: 'text', text: 'Listed.' }] } },
    ].map((one) => JSON.stringify(one)).join('\n') + '\n');
    const kept = [
      join(shop, '.claude', 'settings.local.json'), join(shop, '.claude', 'settings.json'),
      join(home, '.claude', 'settings.json'), join(home, '.codex', 'hooks.json'),
    ];
    const before = await Promise.all(kept.map((path) => readFile(path)));
    const versionsBefore = await listingOf(join(home, '.agentwhy', 'versions'));

    const openers = join(work, 'phrase-openers');
    await mkdir(openers, { recursive: true });
    for (const opener of ['open', 'xdg-open']) await writeFile(join(openers, opener), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    const temporary = join(work, 'phrase-tmp');
    await mkdir(temporary, { recursive: true });
    // The hook's own environment, named here rather than taken from this process, so no setting of the person's reaches it. It
    // holds what UFD8 drops - a registry as an `npx` hook's npm exports it - and the proxy, which it keeps.
    const variables = {
      PATH: `${openers}${delimiter}${process.env.PATH ?? ''}`,
      HOME: otherHome,
      // npm sends a registry on http through `HTTPS_PROXY` too, so the registries on 127.0.0.1 are left out of it: anything else
      // npm asks for - the real npm's registry above all - reaches the proxy, which fails the check.
      HTTPS_PROXY: proxyUrl,
      NO_PROXY: '127.0.0.1',
      npm_config_registry: projectRegistryUrl,
      'npm_config_@agentwhy:registry': projectRegistryUrl,
      CLAUDE_PROJECT_DIR: shop,
      CLAUDE_CODE_ENTRYPOINT: 'cli',
      LANG: 'en_US.UTF-8',
    };
    const input = JSON.stringify({ session_id: 'check-package-update', cwd: shop, hook_event_name: 'UserPromptSubmit', prompt: 'update agentwhy' });
    const { createCommandRouter } = await import(pathToFileURL(join(installed, 'dist', 'composition-root.js')).href);
    const router = createCommandRouter({
      workingDirectory: shop,
      home,
      systemHome: home,
      platform: process.platform,
      temporaryDirectory: temporary,
      user: process.getuid?.(),
      interactive: false,
      terminal: false,
      inputIsTerminal: false,
      colour: false,
      columns: undefined,
      input: Readable.from([Buffer.from(input)]),
      output: new PassThrough(),
      now: Date.now(),
      entryPoint: 'cli',
      locale: 'en_US.UTF-8',
      projectDirectory: shop,
      script: join(installed, 'dist', 'cli.js'),
      path: variables.PATH,
      shell: '/bin/sh',
      variables,
      pid: process.pid,
      node: process.execPath,
    });
    const result = await router.route(['watch', '--everywhere']);
    said = result.kind === 'completed' ? result.output : '';
    const address = /http:\/\/127\.0\.0\.1:\d+\/\S*/.exec(said)?.[0]?.replace(/[.,]$/, '');
    if (!said.includes(`agentwhy ${version} is ready at that address`) || !said.includes('agentwhy 0.9.0') || address === undefined) {
      throw new Error(`update agentwhy did not say agentwhy ${version} is ready, with an address: ${result.kind}, ${said}\n(the home's registry was asked ${served.join(', ') || 'nothing'}; the project's ${projectAsked.join(', ') || 'nothing'}; the proxy ${passedOn.join(', ') || 'nothing'})`);
    }
    const page = await fetch(address, { redirect: 'manual' });
    if (page.status !== 200 && page.status !== 302) throw new Error(`the page update agentwhy opened answered ${page.status}`);
    if (!served.some((url) => decodeURIComponent(url) === '/@agentwhy/cli') || !served.includes('/-/tarballs/0.tgz')) {
      throw new Error(`the packed release was not fetched from the person's registry: it was asked ${served.join(', ') || 'nothing'}`);
    }
    if (projectAsked.length > 0) throw new Error(`update agentwhy asked the registry the project names: ${projectAsked.join(', ')}`);
    if (passedOn.length > 0) throw new Error(`update agentwhy asked the proxy to pass a request on: ${passedOn.join(', ')}`);
    const after = await Promise.all(kept.map((path) => readFile(path)));
    const changed = kept.filter((_, index) => !before[index].equals(after[index]));
    if (changed.length > 0) throw new Error(`update agentwhy changed a file before anyone pressed Update: ${changed.map((path) => relative(home, path)).join(', ')}`);
    if ((await listingOf(join(home, '.agentwhy', 'versions'))) !== versionsBefore) throw new Error('update agentwhy changed ~/.agentwhy/versions/ before anyone pressed Update');
  } finally {
    // UFD6: a fetch still going when the phrase was answered starts its page server later - waited for here, its registry still
    // up, so that server is stopped too. Whatever is still going after this, `stopEverythingUnder` stops before the folder goes.
    if (said.includes('is fetching its newest release')) {
      const until = Date.now() + LATE_FETCH_WAIT_MS;
      while (Date.now() < until && (await readdir(servers).catch(() => [])).length === 0) await new Promise((done) => setTimeout(done, 250));
      const records = (await readdir(servers).catch(() => [])).length;
      process.stderr.write(`the fetch was still going when the phrase was answered; ${records === 0 ? 'no page server came up within 30 s' : 'its page server came up and is stopped'}\n`);
    }
    for (const timer of held) clearTimeout(timer);
    for (const record of await readdir(servers).catch(() => [])) {
      const pid = JSON.parse(await readFile(join(servers, record), 'utf8').catch(() => '{}')).pid;
      if (typeof pid === 'number') {
        try {
          process.kill(pid);
        } catch {
          // Gone already.
        }
      }
    }
    await Promise.all([registry, projectRegistry, proxy].map(stopped));
  }
  return `update agentwhy fetched agentwhy ${version} through npx from the registry the home's settings name, and its page answered; no other registry and no proxy was asked, and no settings file or copy changed`;
}

const work = await mkdtemp(join(tmpdir(), 'agentwhy-package-'));
try {
  // `npm pack` runs `prepack`, which builds: a tarball without a build cannot be made. `--tarball` measures one packed elsewhere -
  // another branch's - against these checks instead.
  if (values.tarball === undefined) {
    await execFileAsync('npm', ['pack', '--pack-destination', work], { cwd: ROOT });
  } else {
    await cp(values.tarball, join(work, basename(values.tarball)));
  }
  const tarball = (await readdir(work)).find((name) => name.endsWith('.tgz'));
  if (tarball === undefined) throw new Error('npm pack wrote no tarball');

  const project = join(work, 'project');
  await mkdir(project);
  await writeFile(join(project, 'package.json'), '{ "name": "agentwhy-package-check", "private": true }\n');
  await execFileAsync('npm', ['install', '--no-audit', '--no-fund', join(work, tarball)], { cwd: project });

  const bin = join(project, 'node_modules', '@agentwhy', 'cli', 'dist', 'cli.js');
  const { stdout: version } = await execFileAsync(node, ['--version']);
  const { stdout } = await execFileAsync(node, [bin, '--help'], { cwd: project, env });
  if (!stdout.includes('Usage: agentwhy check')) throw new Error('the installed command did not print its usage');

  // The shim npm links is what `npx @agentwhy/cli` runs; it must start with the Node on PATH, not with this script's.
  const { stdout: shim } = await execFileAsync(join(project, 'node_modules', '.bin', 'agentwhy'), ['--help'], { cwd: project, env });
  if (!shim.includes('Usage: agentwhy init')) throw new Error('the linked bin did not print its usage');

  // `.ai/specs/2026-11-25-update-agentwhy-from-the-chat.md`: the phrase answered from a hook's input, against registries of its own.
  const updateSaid = await checkTheUpdatePhrase(project, join(work, tarball), values['late-fetch']);

  // The Codex adapter and its contract run from the tarball, not only load (`.ai/plans/2026-09-29-what-codex-wrote.md`
  // step 9): a fictional rollout, recognised by its first line and read by `doctor` and `report`.
  const codex = join(project, rolloutPath(CODEX_ROOT));
  await mkdir(dirname(codex), { recursive: true });
  const output = 'README.md\n';
  await writeFile(codex, [
    meta(CODEX_ROOT), turnContext(TURN),
    cell('call_a', 'const r = await tools.exec_command({ cmd: "ls" }); text(r.output)'),
    item(CODEX_ROOT, command('exec_a', 'ls', output)), cellOutput('call_a', output), said('msg_1', 'final_answer', 'Listed.'),
  ].map((line) => JSON.stringify(line)).join('\n') + '\n');
  const { stdout: doctor } = await execFileAsync(node, [bin, 'doctor', '--input', codex], { cwd: project, env });
  if (!doctor.includes('agentwhy doctor · Codex')) throw new Error('the installed doctor did not read a Codex rollout as Codex');
  const { stdout: report } = await execFileAsync(node, [bin, 'report', '--input', codex, '--width', '100'], { cwd: project, env });
  if (!report.includes('· Codex')) throw new Error('the installed report did not read a Codex rollout as Codex');

  // The Copilot adapter and its contract too (`.ai/plans/2026-10-09-what-copilot-wrote.md` step 7): a fictional session's
  // folder, recognised by its first line and read by `doctor` and `report`.
  const copilot = join(project, 'copilot', COPILOT_SESSION);
  await mkdir(copilot, { recursive: true });
  await writeFile(join(copilot, 'events.jsonl'), records(COPILOT_SESSION,
    sessionStart(COPILOT_SESSION, { context: { cwd: project } }), userMessage('List the files.'),
    toolStart('call_a', 'bash', { command: 'ls' }), toolResult('call_a', 'README.md\n<shellId: 1 completed with exit code 0>', { exitCode: 0 }),
    assistantMessage('Listed.'),
  ));
  await writeFile(join(copilot, 'workspace.yaml'), workspaceYaml({ id: COPILOT_SESSION, cwd: project, name: 'List the files' }));
  const { stdout: copilotDoctor } = await execFileAsync(node, [bin, 'doctor', '--input', copilot], { cwd: project });
  if (!copilotDoctor.includes('agentwhy doctor · Copilot')) throw new Error('the installed doctor did not read a Copilot session as Copilot');
  const { stdout: copilotReport } = await execFileAsync(node, [bin, 'report', '--input', copilot, '--width', '100'], { cwd: project });
  if (!copilotReport.includes('· Copilot')) throw new Error('the installed report did not read a Copilot session as Copilot');

  // `.ai/specs/2026-10-15-agentwhy-as-a-plugin.md` AP14, APD2: the plugin as its npm source installs it - the package
  // alone, no dependency beside it - each hook run as `hooks.json` writes it, and the copy validated by Claude Code
  // where `claude` is on PATH.
  const pluginSaid = await checkThePlugin(join(project, 'node_modules', '@agentwhy', 'cli'), env);

  const hostileSaid = await checkHostileProjects(bin, env);

  // NF3: the same Node with nothing newer in reach.
  const verdict = floorVerdict(version);
  let floor = '';
  if (verdict !== 'runs') {
    const alone = await execFileAsync(node, [bin, '--help'], { cwd: project, env: { ...process.env, PATH: dirname(node) } })
      .then((ran) => ({ code: 0, stdout: ran.stdout, stderr: ran.stderr }), (error) => ({ code: error.code, stdout: String(error.stdout ?? ''), stderr: String(error.stderr ?? '') }));
    if (verdict === 'cannot-load') {
      const said = `agentwhy needs Node 22 or newer: this shell runs Node ${version.trim().replace(/^v/, '')} (`;
      if (alone.code !== 1 || !alone.stderr.startsWith(said) || alone.stderr.trimEnd().includes('\n')) throw new Error(`a Node that cannot load the package did not say the floor in one line and exit 1: exit ${alone.code}, ${alone.stderr}`);
      floor = '; under the floor - a newer Node on PATH ran it, and alone it said the floor in one line and exited 1';
    } else {
      if (!alone.stdout.includes('Usage: agentwhy check')) throw new Error(`a Node the dependency runs on did not go on as before: exit ${alone.code}, ${alone.stderr}`);
      floor = '; under the floor - a newer Node on PATH ran it, and alone it went on, unsupported';
    }
  }

  process.stdout.write(`installed ${tarball} and ran it on Node ${version.trim()}; doctor and report read a Codex rollout and a Copilot session${floor}\n`);
  process.stdout.write(`${pluginSaid}\n`);
  process.stdout.write(`${hostileSaid}\n`);
  process.stdout.write(`${updateSaid}\n`);
} finally {
  // A late fetch, the `start` it runs and a page server it brought up are stopped before their folder - and the openers that stood
  // in for the system's on their `PATH` - are taken away.
  await stopEverythingUnder(work).catch((error) => process.stderr.write(`could not stop what the check started: ${error.message}\n`));
  await rm(work, { recursive: true, force: true });
}
