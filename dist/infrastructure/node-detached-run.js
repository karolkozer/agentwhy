// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { tmpdir } from 'node:os';
import { withoutNodeOptions } from './child-environment.js';
import { runApart } from './run-apart.js';
/**
 * agentwhy run again as a process of its own, whose output is read while it lasts
 * (`2026-11-24-open-agentwhy-from-the-chat.md` RO6), by `runApart`: its output in a file only its owner can read, taken away
 * when the waiting is over.
 */
export class NodeDetachedRun {
    #node;
    #script;
    #environment;
    #temporary;
    /**
     * `variables`: this process's environment, handed on without `NODE_OPTIONS` (`2026-11-25-what-a-hook-runs.md` WR13); `undefined`
     * where none was given, and then nothing is started, as the Codex trial starts nothing - never a child with an empty environment.
     */
    constructor(node, script, variables, temporary = tmpdir()) {
        this.#node = node;
        this.#script = script;
        this.#environment = variables === undefined ? undefined : withoutNodeOptions(variables);
        this.#temporary = temporary;
    }
    async run(args, folder, waitMs) {
        const environment = this.#environment;
        if (this.#script === undefined || environment === undefined)
            return undefined;
        return runApart(this.#node, [this.#script, ...args], folder, environment, waitMs, this.#temporary);
    }
}
