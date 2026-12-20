// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { typedInvocation } from '../../src/shared/typed-invocation.ts';

// worth-running-every-day R15b: a hook pins the version it was written with, a person types the name alone.
test('what a person types is how this agentwhy runs, with no version in it', () => {
  assert.equal(typedInvocation('agentwhy'), 'agentwhy');
  assert.equal(typedInvocation('npx @agentwhy/cli@0.11.5'), 'npx @agentwhy/cli');
  assert.equal(typedInvocation('npx @agentwhy/cli@0.12.0-beta.1'), 'npx @agentwhy/cli');
  assert.equal(typedInvocation('npx @agentwhy/cli'), 'npx @agentwhy/cli');
});
