// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { test, type TestContext } from 'node:test';
import { strict as assert } from 'node:assert';
import { chmod, mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { NodeAgentwhyInvocation } from '../../src/infrastructure/node-agentwhy-invocation.ts';
import type { AgentwhyCopier, CopyPlaced } from '../../src/ports/agentwhy-copier.ts';
import { copyCommand } from '../../src/shared/agentwhy-copy.ts';

/** The published way: pinned to a release (`nothing-updates-by-itself` U1), unpinned where there is none to pin to. */
const NPX = 'npx @agentwhy/cli';
const pinned = (version: string): string => `${NPX}@${version}`;

/**
 * The layouts of `a-hook-runs-what-you-ran` J2, on disk: a global install with its bin, a checkout with a link to it,
 * an `npx` cache laid out as JB2 measured it, a broken link, and an empty directory.
 */
async function layouts(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'agentwhy-invocation-'));
  t.after(() => rm(root, { recursive: true, force: true }));

  const bin = async (link: string, target: string): Promise<void> => {
    await mkdir(dirname(link), { recursive: true });
    await symlink(target, link);
  };
  const cli = async (packageRoot: string, version: string): Promise<string> => {
    await mkdir(join(packageRoot, 'dist'), { recursive: true });
    await mkdir(join(packageRoot, 'src'), { recursive: true });
    await writeFile(join(packageRoot, 'package.json'), JSON.stringify({ name: '@agentwhy/cli', version }) + '\n');
    await writeFile(join(packageRoot, 'src', 'cli.ts'), '');
    const file = join(packageRoot, 'dist', 'cli.js');
    await writeFile(file, '#!/usr/bin/env node\n');
    await chmod(file, 0o755);
    return file;
  };

  const global = join(root, 'global');
  await bin(join(global, 'bin', 'agentwhy'), await cli(join(global, 'lib', 'node_modules', '@agentwhy', 'cli'), '0.2.0'));
  const checkout = join(root, 'checkout');
  await bin(join(root, 'linked', 'agentwhy'), await cli(checkout, '0.0.0-dev'));
  const npxBin = join(root, 'npm', '_npx', 'aa592f986900a9c4', 'node_modules', '.bin');
  await bin(join(npxBin, 'agentwhy'), await cli(join(root, 'npm', '_npx', 'aa592f986900a9c4', 'node_modules', '@agentwhy', 'cli'), '0.3.0'));
  await bin(join(root, 'broken', 'agentwhy'), join(root, 'nowhere', 'cli.js'));
  await mkdir(join(root, 'code', 'agentwhy'), { recursive: true });
  await mkdir(join(root, 'plain'));
  const unreadable = join(root, 'unreadable');
  await mkdir(join(unreadable, 'dist'), { recursive: true });
  await writeFile(join(unreadable, 'package.json'), 'not json');
  await writeFile(join(unreadable, 'dist', 'cli.js'), '');

  return {
    globalBin: join(global, 'bin'),
    globalScript: join(global, 'bin', 'agentwhy'),
    linked: join(root, 'linked'),
    checkoutSource: join(checkout, 'src', 'cli.ts'),
    npxBin,
    npxScript: join(npxBin, 'agentwhy'),
    broken: join(root, 'broken'),
    /** A directory holding a folder named agentwhy, the way a folder of checkouts does. */
    code: join(root, 'code'),
    plain: join(root, 'plain'),
    checkoutScript: join(checkout, 'dist', 'cli.js'),
    unreadableScript: join(unreadable, 'dist', 'cli.js'),
  };
}

/** A copier that is never to be asked: `find()` runs on every turn of `watch`, and must not hash or copy (WR4). */
const untouched = (): AgentwhyCopier => {
  throw new Error('find() asked for a copy of agentwhy');
};

const find = (script: string | undefined, path: readonly string[] | undefined, platform = 'darwin'): Promise<string> =>
  new NodeAgentwhyInvocation({ script, path: path?.join(delimiter), platform, copier: untouched }).find();

/** A copier answering `answer`, recording the package it was made for and each project `place` was asked with. */
function fakeCopier(answer: CopyPlaced) {
  const made: (string | undefined)[] = [];
  const asked: (string | undefined)[] = [];
  const takenBack: (readonly [string, string | undefined])[] = [];
  const copier = (packageRoot: string | undefined): AgentwhyCopier => {
    made.push(packageRoot);
    return {
      place: async (project?: string): Promise<CopyPlaced> => {
        asked.push(project);
        return answer;
      },
      remove: async () => ({ removed: [], kept: [] }),
      takeBack: async (script, project) => {
        takenBack.push([script, project]);
      },
      node: async () => NODE,
      wouldPlace: async (project?: string) => {
        asked.push(project);
        return answer.kind !== 'refused';
      },
    };
  };
  return { copier, made, asked, takenBack };
}

const NODE = '/opt/homebrew/bin/node';
const COPY = '/Users/someone/.agentwhy/versions/@agentwhy/cli/0.3.0-0a1b2c3d/dist/cli.js';

// J2, one row of its table each.
test('run from a global install, the hooks run agentwhy', async (t) => {
  const at = await layouts(t);
  assert.equal(await find(at.globalScript, [at.plain, at.globalBin]), 'agentwhy');
});

test('run from a checkout, through its link or as its source, the hooks run agentwhy', async (t) => {
  const at = await layouts(t);
  assert.equal(await find(join(at.linked, 'agentwhy'), [at.linked]), 'agentwhy');
  assert.equal(await find(at.checkoutSource, [at.linked]), 'agentwhy');
});

test('run through npx with nothing installed, the agentwhy npx put on PATH is not taken for an installed one', async (t) => {
  const at = await layouts(t);
  // JB2: npx puts its own bin first; it is gone once npx exits, and so is every hook written from it.
  assert.equal(await find(at.npxScript, [at.npxBin, at.plain]), pinned('0.3.0'));
});

test('run through npx with another copy installed, the hooks run what was run', async (t) => {
  const at = await layouts(t);
  assert.equal(await find(at.npxScript, [at.npxBin, at.globalBin]), pinned('0.3.0'));
});

test('the first agentwhy on PATH decides, and a broken link or a folder is passed over', async (t) => {
  const at = await layouts(t);
  // A hook's shell runs the checkout's copy here, not the global one this process is.
  assert.equal(await find(at.globalScript, [at.linked, at.globalBin]), pinned('0.2.0'));
  assert.equal(await find(at.globalScript, [at.broken, at.globalBin]), 'agentwhy');
  // Found by a review: a directory passes X_OK, and a shell looking a command up skips it.
  assert.equal(await find(at.globalScript, [at.code, at.globalBin]), 'agentwhy');
});

// J3: what nothing here has measured, or cannot look at, is the form that works wherever npx does.
test('Windows, no PATH, and a script that is not there give the npx form', async (t) => {
  const at = await layouts(t);
  assert.equal(await find(at.globalScript, [at.globalBin], 'win32'), pinned('0.2.0'));
  assert.equal(await find(at.globalScript, undefined), pinned('0.2.0'));
  assert.equal(await find(undefined, [at.globalBin]), NPX);
  assert.equal(await find(join(at.plain, 'missing.js'), [at.globalBin]), NPX);
});

// J3 as amended 2026-10-14 (JB6): npm's global bin on Windows is three shims beside the package - measured with
// `npm link` on Windows 11 - and the hooks Claude Code runs there in Git Bash find the one named `agentwhy`. Before, every
// hook the onboarding wrote there ran the published release, whatever the person had linked or installed.
test('Windows: the npm shim first on PATH that starts this package gives agentwhy, any other the npx form', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'agentwhy-invocation-win-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const shimFolder = async (name: string, version: string): Promise<{ readonly folder: string; readonly script: string }> => {
    const folder = join(root, name);
    const packageRoot = join(folder, 'node_modules', '@agentwhy', 'cli');
    await mkdir(join(packageRoot, 'dist'), { recursive: true });
    await writeFile(join(packageRoot, 'package.json'), JSON.stringify({ name: '@agentwhy/cli', version }) + '\n');
    await writeFile(join(packageRoot, 'dist', 'cli.js'), '');
    // npm's own shim, as `npm link` wrote it (JB6).
    await writeFile(join(folder, 'agentwhy'), '#!/bin/sh\nbasedir=$(dirname "$(echo "$0" | sed -e \'s,\\\\,/,g\')")\nexec node  "$basedir/node_modules/@agentwhy/cli/dist/cli.js" "$@"\n');
    await writeFile(join(folder, 'agentwhy.cmd'), '@ECHO off\n');
    return { folder, script: join(packageRoot, 'dist', 'cli.js') };
  };
  const npm = await shimFolder('npm', '0.4.0');
  const other = await shimFolder('other-npm', '0.3.5');
  const own = join(root, 'own');
  await mkdir(own);
  await writeFile(join(own, 'agentwhy'), '#!/bin/sh\necho mine\n');

  assert.equal(await find(npm.script, [npm.folder], 'win32'), 'agentwhy');
  assert.equal(await find(npm.script, [root, npm.folder], 'win32'), 'agentwhy', 'a folder with no agentwhy is passed over');
  assert.equal(await find(npm.script, [other.folder, npm.folder], 'win32'), pinned('0.4.0'), 'another copy found first is what a hook would run');
  assert.equal(await find(npm.script, [own, npm.folder], 'win32'), pinned('0.4.0'), 'and so is an agentwhy that is no npm shim');
  assert.equal(await find(npm.script, [], 'win32'), pinned('0.4.0'));
});

// `nothing-updates-by-itself` U1: a release is pinned; a version on no registry is not written, and neither is a guess.
test('the npx form is pinned to a release, and left unpinned where the version is not one or cannot be read', async (t) => {
  const at = await layouts(t);
  assert.equal(await find(at.checkoutScript, [at.plain]), NPX);
  assert.equal(await find(at.unreadableScript, [at.plain]), NPX);
});

test('the version is the running package\'s own, as its package.json says', async (t) => {
  const at = await layouts(t);
  const version = (script: string | undefined): Promise<string | undefined> =>
    new NodeAgentwhyInvocation({ script, path: undefined, platform: 'darwin' }).version();
  assert.equal(await version(at.globalScript), '0.2.0');
  assert.equal(await version(at.npxScript), '0.3.0');
  assert.equal(await version(at.checkoutSource), '0.0.0-dev');
  assert.equal(await version(at.unreadableScript), undefined);
  assert.equal(await version(undefined), undefined);
});

// `2026-11-25-what-a-hook-runs.md` WR4: where J2 says the npx form, a writer is handed the copy's command instead.
test('for writing, the npx form becomes the copy of agentwhy, placed or already there', async (t) => {
  const at = await layouts(t);
  for (const kind of ['placed', 'there'] as const) {
    const fake = fakeCopier({ kind, node: NODE, script: COPY });
    const invocation = new NodeAgentwhyInvocation({ script: at.npxScript, path: [at.npxBin, at.plain].join(delimiter), platform: 'darwin', copier: fake.copier });
    const written = await invocation.forWriting('/Users/someone/shop');
    assert.equal(written.invoke, copyCommand(NODE, COPY), kind);
    assert.equal(written.said, undefined, kind);
    // The copier is made for the package this process runs from, and told the project being set up (WRB1).
    assert.deepEqual(fake.made, [await realpath(join(dirname(at.npxBin), '@agentwhy', 'cli'))], kind);
    assert.deepEqual(fake.asked, ['/Users/someone/shop'], kind);
  }
});

test('for writing, a copy refused gives the npx form and a line that says why, in words', async (t) => {
  const at = await layouts(t);
  const reasons = ['not-a-release', 'not-served', 'unsafe-home', 'mismatch', 'unwritable', 'unquotable'] as const;
  const lines = new Set<string>();
  for (const reason of reasons) {
    const fake = fakeCopier({ kind: 'refused', reason });
    const invocation = new NodeAgentwhyInvocation({ script: at.npxScript, path: [at.npxBin, at.plain].join(delimiter), platform: 'darwin', copier: fake.copier });
    const written = await invocation.forWriting();
    assert.equal(written.invoke, pinned('0.3.0'), reason);
    assert.match(written.said ?? '', /^agentwhy could not keep its own copy in your home folder \(.+\), so this hook runs it through npx as before\.$/, reason);
    assert.doesNotMatch(written.said ?? '', new RegExp(reason), `${reason} is said in words, not as its code`);
    lines.add(written.said ?? '');
    assert.deepEqual(fake.asked, [undefined], reason);
  }
  assert.equal(lines.size, reasons.length, 'each refusal says its own reason');
});

test('for writing, a copier that throws gives the npx form and a line, never an exception', async (t) => {
  const at = await layouts(t);
  const throwing = (): AgentwhyCopier => ({
    place: async () => {
      throw new Error('EACCES');
    },
    remove: async () => ({ removed: [], kept: [] }),
    takeBack: async () => assert.fail('nothing was placed'),
    node: async () => NODE,
    wouldPlace: async () => {
      throw new Error('EACCES');
    },
  });
  const written = await new NodeAgentwhyInvocation({ script: at.npxScript, path: at.plain, platform: 'darwin', copier: throwing }).forWriting();
  await written.undo();
  assert.equal(written.invoke, pinned('0.3.0'));
  assert.ok(written.said !== undefined);
});

test('J2\'s agentwhy is written as it is, and no copy is asked for', async (t) => {
  const at = await layouts(t);
  const fake = fakeCopier({ kind: 'placed', node: NODE, script: COPY });
  const invocation = new NodeAgentwhyInvocation({ script: at.globalScript, path: [at.plain, at.globalBin].join(delimiter), platform: 'darwin', copier: fake.copier });
  const written = await invocation.forWriting('/Users/someone/shop');
  assert.equal(written.invoke, 'agentwhy');
  assert.equal(written.said, undefined);
  await written.undo();
  assert.deepEqual(fake.made, []);
  assert.deepEqual(fake.asked, []);
});

test('find() and published() say what J2 says and never ask for a copy', async (t) => {
  const at = await layouts(t);
  for (const [script, path, expected] of [
    [at.npxScript, [at.npxBin, at.plain], pinned('0.3.0')],
    [at.globalScript, [at.plain, at.globalBin], 'agentwhy'],
    [at.checkoutScript, [at.plain], NPX],
  ] as const) {
    const invocation = new NodeAgentwhyInvocation({ script, path: path.join(delimiter), platform: 'darwin', copier: untouched });
    assert.equal(await invocation.find(), expected);
    assert.equal(await invocation.published(), expected);
  }
});

test('with no copier, writing is the published form, said nothing of', async (t) => {
  const at = await layouts(t);
  const invocation = new NodeAgentwhyInvocation({ script: at.npxScript, path: at.plain, platform: 'darwin' });
  const written = await invocation.forWriting();
  assert.equal(written.invoke, pinned('0.3.0'));
  assert.equal(written.said, undefined);
  assert.equal(await invocation.copyNode(), undefined, 'no copier, no copy\'s Node');
});

// Fix round 1, WR3 as amended: `undo` takes back a copy this call placed - for that project - once; never one already there.
test('undo takes back a copy this call placed, once, and never one that was there', async (t) => {
  const at = await layouts(t);
  for (const kind of ['placed', 'there'] as const) {
    const fake = fakeCopier({ kind, node: NODE, script: COPY });
    const invocation = new NodeAgentwhyInvocation({ script: at.npxScript, path: [at.npxBin, at.plain].join(delimiter), platform: 'darwin', copier: fake.copier });
    const written = await invocation.forWriting('/Users/someone/shop');
    await written.undo();
    await written.undo();
    assert.deepEqual(fake.takenBack, kind === 'placed' ? [[COPY, '/Users/someone/shop']] : [], kind);
    assert.equal(await invocation.copyNode(), NODE, kind);
  }
  const refused = fakeCopier({ kind: 'refused', reason: 'not-served' });
  const written = await new NodeAgentwhyInvocation({ script: at.npxScript, path: at.plain, platform: 'darwin', copier: refused.copier }).forWriting();
  await written.undo();
  assert.deepEqual(refused.takenBack, []);
});

// `2026-11-25-what-a-hook-runs.md` WR9: whether writing would give a copy, asked without placing one - for the page's offer.
test('wouldCopy says whether forWriting would give a copy, placing none; J2\'s agentwhy and no copier never would', async (t) => {
  const at = await layouts(t);
  for (const [answer, expected] of [[{ kind: 'placed', node: NODE, script: COPY }, true], [{ kind: 'refused', reason: 'not-served' }, false]] as const) {
    const fake = fakeCopier(answer);
    const invocation = new NodeAgentwhyInvocation({ script: at.npxScript, path: [at.npxBin, at.plain].join(delimiter), platform: 'darwin', copier: fake.copier });
    assert.equal(await invocation.wouldCopy('/Users/someone/shop'), expected);
    assert.deepEqual(fake.asked, ['/Users/someone/shop']);
    assert.deepEqual(fake.takenBack, []);
  }
  const global = fakeCopier({ kind: 'placed', node: NODE, script: COPY });
  assert.equal(await new NodeAgentwhyInvocation({ script: at.globalScript, path: [at.plain, at.globalBin].join(delimiter), platform: 'darwin', copier: global.copier }).wouldCopy(), false);
  assert.deepEqual(global.made, []);
  assert.equal(await new NodeAgentwhyInvocation({ script: at.npxScript, path: at.plain, platform: 'darwin' }).wouldCopy(), false);
  const throwing = (): AgentwhyCopier => ({
    place: async () => assert.fail('placed'), remove: async () => ({ removed: [], kept: [] }), takeBack: async () => {}, node: async () => NODE,
    wouldPlace: async () => { throw new Error('EACCES'); },
  });
  assert.equal(await new NodeAgentwhyInvocation({ script: at.npxScript, path: at.plain, platform: 'darwin', copier: throwing }).wouldCopy(), false);
});

// The final review's I2: after a write that names the copy, `kept` places it again for the same project - there already, or made
// again under its name where another run took it back - and `undo` then takes nothing back.
test('kept places the copy again for the same project, and undo after it takes nothing back', async (t) => {
  const at = await layouts(t);
  for (const kind of ['placed', 'there'] as const) {
    const fake = fakeCopier({ kind, node: NODE, script: COPY });
    const written = await new NodeAgentwhyInvocation({ script: at.npxScript, path: [at.npxBin, at.plain].join(delimiter), platform: 'darwin', copier: fake.copier }).forWriting('/Users/someone/shop');
    await written.kept();
    await written.undo();
    assert.deepEqual(fake.asked, ['/Users/someone/shop', '/Users/someone/shop'], kind);
    assert.deepEqual(fake.takenBack, [], kind);
  }
  const refused = fakeCopier({ kind: 'refused', reason: 'not-served' });
  await (await new NodeAgentwhyInvocation({ script: at.npxScript, path: at.plain, platform: 'darwin', copier: refused.copier }).forWriting()).kept();
  assert.deepEqual(refused.asked, [undefined], 'no copy: nothing placed again');
});

// `2026-11-25-what-a-hook-runs.md` WRD4: the folder this run works in is the project a copy's Node is checked against.
test('copyNode asks the copier about the working directory, and is undefined for a Node inside it', async (t) => {
  const at = await layouts(t);
  const folder = '/Users/someone/shop';
  const copier = (nodePath: string): AgentwhyCopier => ({
    ...fakeCopier({ kind: 'refused', reason: 'not-served' }).copier(undefined),
    node: async (project?: string) => (project !== undefined && (nodePath === project || nodePath.startsWith(`${project}/`)) ? undefined : nodePath),
  });
  const make = (nodePath: string): NodeAgentwhyInvocation =>
    new NodeAgentwhyInvocation({ script: at.npxScript, path: at.plain, platform: 'darwin', workingDirectory: folder, copier: () => copier(nodePath) });
  assert.equal(await make(`${folder}/bin/node`).copyNode(), undefined, 'inside the working directory');
  assert.equal(await make('/opt/node/bin/node').copyNode(), '/opt/node/bin/node', 'outside it');
});

// The run's project is the working directory, left out where it is the home folder or a disk's root; writers that are
// given none ask about it, as `copyNode()` does.
test('a writer given no project asks the copier about the working directory; none where the run has none', async (t) => {
  const at = await layouts(t);
  const asked: (string | undefined)[] = [];
  const spy = (): AgentwhyCopier => ({
    ...fakeCopier({ kind: 'refused', reason: 'not-served' }).copier(undefined),
    place: async (project?: string) => { asked.push(project); return { kind: 'refused', reason: 'not-served' }; },
    wouldPlace: async (project?: string) => { asked.push(project); return false; },
  });
  const inside = new NodeAgentwhyInvocation({ script: at.npxScript, path: at.plain, platform: 'darwin', workingDirectory: '/Users/someone/shop', copier: spy });
  await inside.forWriting();
  await inside.wouldCopy();
  await inside.forWriting('/Users/someone/other');
  assert.deepEqual(asked, ['/Users/someone/shop', '/Users/someone/shop', '/Users/someone/other']);
  asked.length = 0;
  const home = new NodeAgentwhyInvocation({ script: at.npxScript, path: at.plain, platform: 'darwin', copier: spy });
  await home.forWriting();
  assert.deepEqual(asked, [undefined], 'home or / reaches the copier as no project');
});
