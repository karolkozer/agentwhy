// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { join } from 'node:path';
import { textOrUndefined } from '../../../ports/file-reader.js';
import { copyOf } from '../../../shared/agentwhy-copy.js';
import { parseJsonObject } from '../../../shared/json.js';
import { isPlainInvocation } from '../../../shared/plain-invocation.js';
import { USER_HOOKS } from '../contract/hooks.js';
import { absoluteInvocation, copilotInvocationIn, copilotRefuseIn } from './copilot-hooks.js';
/**
 * `node`: the Node a copy written now would name (`copyNode()`). Where the check runs a copy (`2026-11-25-what-a-hook-runs.md` WR4),
 * it reads `on` only with that Node too - agentwhy never vouches for a Node it did not write; `undefined` vouches for no copy.
 * CBD9's own form, two absolute paths and no copy, is not asked about it.
 */
export async function copilotCheckState(files, directories, home, node) {
    const file = parseJsonObject((await textOrUndefined(files, join(home, ...USER_HOOKS.folder, USER_HOOKS.file))) ?? '');
    const command = file === undefined ? undefined : copilotRefuseIn(file);
    if (command === undefined)
        return 'absent';
    const invoke = copilotInvocationIn(command);
    if (invoke === undefined)
        return 'stale';
    const paths = absoluteInvocation(invoke);
    if (paths === undefined)
        return isPlainInvocation(invoke) ? 'on' : 'stale';
    const copy = copyOf(invoke);
    if (copy !== undefined && (node === undefined || copy.node !== node))
        return 'stale';
    for (const path of [paths.node, paths.script]) {
        if ((await directories.kindOf(path).catch(() => undefined)) !== 'file')
            return 'stale';
    }
    return 'on';
}
