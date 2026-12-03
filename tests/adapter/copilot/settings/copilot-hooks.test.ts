// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { absoluteInvocation, copilotInvocationIn, copilotRefuseCommand } from '../../../../src/adapter/copilot/settings/copilot-hooks.ts';
import { copyCommand } from '../../../../src/shared/agentwhy-copy.ts';
import { COPY, NODE, SCRIPT } from '../../../helpers/agentwhy-copy.ts';

// CBD9: agentwhy's Copilot check by its two absolute paths, as written before the copy.
test("an invocation of two quoted absolute paths is read as Node and agentwhy's script", () => {
  assert.deepEqual(absoluteInvocation(`'/usr/local/bin/node' '/Users/someone/.npm-global/lib/node_modules/@agentwhy/cli/dist/cli.js'`), {
    node: '/usr/local/bin/node',
    script: '/Users/someone/.npm-global/lib/node_modules/@agentwhy/cli/dist/cli.js',
  });
  assert.equal(absoluteInvocation('agentwhy'), undefined);
  assert.equal(absoluteInvocation(`'node' '/Users/someone/cli.js'`), undefined);
});

// `2026-11-25-what-a-hook-runs.md` WR4: Copilot's keeps its whole paths of Node and script, the script being the copy's.
test("the copy's command is read as its Node and its script, through the check's whole command", () => {
  assert.deepEqual(absoluteInvocation(COPY), { node: NODE, script: SCRIPT });
  assert.equal(copilotInvocationIn(copilotRefuseCommand(COPY)), COPY);
  assert.equal(absoluteInvocation(`NODE_OPTIONS=x ${COPY.slice('NODE_OPTIONS= '.length)}`), undefined);
});

// WR7a: a home whose name holds ` refuse --copilot` is read as the copy's path.
test("the invocation of agentwhy's Copilot check is read up to a copy's quoted script, whatever the home's name holds", () => {
  const copy = copyCommand(NODE, '/Users/someone/x refuse --copilot/.agentwhy/versions/@agentwhy/cli/0.11.0-3f9a1c2e/dist/cli.js');
  assert.equal(copilotInvocationIn(copilotRefuseCommand(copy)), copy);
  assert.equal(copilotInvocationIn(`${copy} watch refuse --copilot`), undefined);
  assert.equal(copilotInvocationIn("'/usr/local/bin/node' '/Users/someone/cli.js' refuse --copilot || true"), "'/usr/local/bin/node' '/Users/someone/cli.js'");
});
