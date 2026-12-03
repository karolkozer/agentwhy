// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { isJsonObject } from '../../../shared/json.js';
import { PRE_TOOL_USE, SESSION_START, STOP, USER_PROMPT_SUBMIT } from '../contract/hooks.js';
import { ENVIRONMENT, HOOK_SETTINGS, PROJECT_SERVERS, SERVER_APPROVAL, STATUS_LINE } from '../contract/settings.js';
import { agentwhysOwnLine } from './hook-entries.js';
/** CR2: the four events §2 measured, each with its moment. Any other event is `unmeasured`, its name kept as written. */
const MOMENT_OF_EVENT = {
    [SESSION_START.event]: 'opened',
    [USER_PROMPT_SUBMIT.event]: 'message',
    [PRE_TOOL_USE.event]: 'before-tool',
    [STOP.event]: 'finished',
};
/** CRB2: a `SessionStart` entry with no matcher ran at the folder's start; `startup` names that source alone. */
const OPENS = new Set([undefined, '', SESSION_START.sources.startup]);
function momentOf(event, matcher) {
    if (!Object.hasOwn(MOMENT_OF_EVENT, event))
        return 'unmeasured';
    const moment = MOMENT_OF_EVENT[event];
    if (event === SESSION_START.event && !OPENS.has(matcher))
        return 'unmeasured';
    // A matcher that is no string is not one Claude Code was measured reading.
    if (matcher !== undefined && typeof matcher !== 'string')
        return 'unmeasured';
    return moment;
}
/**
 * CR1, CR3: a settings file's hooks agentwhy did not write (`agentwhysOwnLine`, the strict reading), and its status line.
 * An entry that is no command - another `type`, no `command` string, a list that is not an array - is counted in
 * `unread`, never dropped.
 */
export function commandsInSettings(settings, invoke, home) {
    const found = [];
    let unread = 0;
    const hooks = settings[HOOK_SETTINGS.hooks];
    if (hooks !== undefined && !isJsonObject(hooks))
        unread += 1;
    for (const [event, list] of Object.entries(isJsonObject(hooks) ? hooks : {})) {
        if (!Array.isArray(list)) {
            unread += 1;
            continue;
        }
        for (const entry of list) {
            if (!isJsonObject(entry) || !Array.isArray(entry[HOOK_SETTINGS.commands])) {
                unread += 1;
                continue;
            }
            const matcher = entry[HOOK_SETTINGS.matcher];
            const when = momentOf(event, matcher);
            for (const command of entry[HOOK_SETTINGS.commands]) {
                const line = isJsonObject(command) && command[HOOK_SETTINGS.type] === HOOK_SETTINGS.commandType ? command[HOOK_SETTINGS.command] : undefined;
                if (typeof line !== 'string') {
                    unread += 1;
                    continue;
                }
                if (agentwhysOwnLine(line, invoke, home))
                    continue;
                found.push({ kind: 'hook', when, event, ...(typeof matcher === 'string' ? { matcher } : {}), line, names: [], values: [] });
            }
        }
    }
    const status = settings[STATUS_LINE.key];
    if (status !== undefined) {
        const line = isJsonObject(status) && status[STATUS_LINE.type] === STATUS_LINE.commandType ? status[STATUS_LINE.command] : undefined;
        if (typeof line === 'string')
            found.push({ kind: 'status-line', when: 'opened', line, names: [], values: [] });
        else
            unread += 1;
    }
    const env = settings[ENVIRONMENT.key];
    if (env !== undefined && !isJsonObject(env))
        unread += 1;
    const environment = settingsOf(env);
    return { found, unread, ...(environment.names.length === 0 ? {} : { environment }) };
}
/**
 * CR1, CRB2-CRB3: the servers of a project's `.mcp.json`, read from the file's object. A server started from a command
 * runs with the folder where one of `approvals` - the project's settings files that could be read - answers Claude
 * Code's question for the person, and is asked about otherwise. A remote server is listed by its name, its address kept
 * for the scanner alone, and when it connects is not measured. A server of neither kind adds to `unread`.
 */
export function serversIn(mcp, approvals) {
    const servers = mcp[PROJECT_SERVERS.servers];
    if (servers === undefined)
        return { found: [], unread: 0 };
    if (!isJsonObject(servers))
        return { found: [], unread: 1 };
    const found = [];
    let unread = 0;
    for (const [name, config] of Object.entries(servers)) {
        if (!isJsonObject(config)) {
            unread += 1;
            continue;
        }
        const command = config[PROJECT_SERVERS.command];
        const url = config[PROJECT_SERVERS.url];
        const env = settingsOf(config[PROJECT_SERVERS.env]);
        if (typeof command === 'string') {
            const args = Array.isArray(config[PROJECT_SERVERS.args]) ? config[PROJECT_SERVERS.args] : [];
            const words = [command, ...args.filter((arg) => typeof arg === 'string')];
            const odd = args.filter((arg) => typeof arg !== 'string').map((arg) => JSON.stringify(arg) ?? '');
            found.push({
                kind: 'server', when: approved(name, approvals) ? 'opened' : 'agreed', name,
                line: words.map(quoted).join(' '), names: env.names, values: [...env.values, ...odd],
            });
        }
        else if (typeof url === 'string') {
            const headers = settingsOf(config[PROJECT_SERVERS.headers]);
            found.push({
                kind: 'server', when: 'unmeasured', name, remote: { address: url },
                names: [...env.names, ...headers.names], values: [...env.values, ...headers.values],
            });
        }
        else {
            unread += 1;
        }
    }
    return { found, unread };
}
/** CRB3: either approval key, in any settings file read, starts this server with the folder. */
function approved(name, approvals) {
    return approvals.some((settings) => {
        const named = settings[SERVER_APPROVAL.named];
        return settings[SERVER_APPROVAL.all] === true || (Array.isArray(named) && named.includes(name));
    });
}
/** An `env` or `headers` object's names, and its values as text for the scanner. */
function settingsOf(value) {
    if (!isJsonObject(value))
        return { names: [], values: [] };
    return {
        names: Object.keys(value),
        values: Object.values(value).map((item) => (typeof item === 'string' ? item : JSON.stringify(item) ?? '')),
    };
}
/** A server's word as a shell line would hold it: a word with a space or a quote in it kept whole between quotes. */
function quoted(word) {
    return word !== '' && /^[\w@%+=:,./-]+$/.test(word) ? word : `'${word.replaceAll("'", "'\\''")}'`;
}
