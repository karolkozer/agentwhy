// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { join } from 'node:path';
import { SETTINGS_FILES } from '../adapter/claude-code/contract/settings.js';
import { STOP, USER_PROMPT_SUBMIT } from '../adapter/claude-code/contract/hooks.js';
import { pinnedOlderThan, watchInvocationsOn } from '../adapter/claude-code/settings/hook-entries.js';
import { USER_HOOKS } from '../adapter/codex/contract/hooks.js';
import { codexCheckState } from '../adapter/codex/settings/codex-check.js';
import { approvedCodexEntries } from '../adapter/codex/settings/codex-hooks.js';
import { refuseProjectAbove } from '../adapter/claude-code/settings/refuse-project.js';
import { textOrUndefined } from '../ports/file-reader.js';
import { copyHead } from '../shared/agentwhy-copy.js';
import { parseJsonObject } from '../shared/json.js';
import { ownInvocations } from '../report/own-checks.js';
import { runsAgentwhy } from '../report/start/settings-files.js';
import { OPEN_FROM_CHAT_SINCE } from './open-from-chat.js';
import { PLUGIN_UPDATES_ITSELF, UPDATE_FROM_CHAT_SINCE } from './update-from-chat.js';
/** The release that first answers each phrase: a copy pinned before it steps aside, and no page names the phrase for it. */
const SINCE = { open: OPEN_FROM_CHAT_SINCE, update: UPDATE_FROM_CHAT_SINCE };
/**
 * Where the phrase is answered (`2026-11-24-open-agentwhy-from-the-chat.md` RO7): the AI's `UserPromptSubmit` entry is
 * written - for Codex, approved too - and the agentwhy it runs is not pinned to a release before the phrase. Read, never
 * assumed: a file that cannot be read answers nothing, since every line and page that names the phrase rests on this.
 *
 * `phrase` `update` (`2026-11-25-update-agentwhy-from-the-chat.md` UF9): the same entries, each read against the release that
 * first answers *update agentwhy* (UF2); the plugin's own run counts only where the plugin updates itself (UF8). And only where the
 * phrase reaches a new version: in a project the hook answers for as its own - for Claude Code, one whose settings run agentwhy
 * (`runsAgentwhy`, as `watch` asks it); for Codex, the one its `refuse` makes the project (`refuseProjectAbove`, as Codex's turn
 * asks it). Anywhere else, the computer's page included, the phrase is answered with UFD10's directions and no new version. On
 * Windows nowhere: the fetch is not started there (UFB7).
 */
export async function openFromChatIn(dependencies, project, phrase = 'open') {
    if (phrase === 'update') {
        if (project === undefined || dependencies.platform === 'win32')
            return { claudeCode: false, codex: false };
        const [claudeCode, codex] = await Promise.all([
            claudeCodeAnswersFor(dependencies, project).then((own) => own && inClaudeCode(dependencies, project, phrase)),
            codexAnswersFor(dependencies, project).then((own) => own && inCodex(dependencies, phrase)),
        ]);
        return { claudeCode, codex };
    }
    return { claudeCode: await inClaudeCode(dependencies, project, phrase), codex: await inCodex(dependencies, phrase) };
}
/** Whether Claude Code's hook answers a message in `project` for that project: its own settings run agentwhy (`watch`'s `setUpIn`). */
async function claudeCodeAnswersFor({ files }, project) {
    const own = [SETTINGS_FILES.local, SETTINGS_FILES.shared].map((name) => jsonIn(files, join(project, SETTINGS_FILES.directory, name)));
    return runsAgentwhy(await Promise.all(own));
}
/** Whether Codex's hook answers a message in `project` for that project: the project its `refuse` names is this one (AO5). */
async function codexAnswersFor({ files, home }, project) {
    return (await refuseProjectAbove(files, project, home, { invocations: await ownInvocations(files, home) }))?.project === project;
}
/**
 * RO11: for which AI the entry is missing while agentwhy's alerts run without it - set up before agentwhy checked a message -
 * so one write adds it. `project` undefined: the computer's own alerts. Hooks pinned to a release before the phrase are the
 * update notice's, with the entry or without it; a Codex check that is not `on` is the Codex line's.
 */
export async function entryMissingIn(dependencies, project) {
    const { files, home, invoke, copies } = dependencies;
    const settings = (await Promise.all(placesOf(home, project).filter(([, scope]) => (scope === 'everywhere') === (project === undefined))
        .map(async ([path, scope]) => ({ scope, held: await jsonIn(files, path) }))))
        .flatMap(({ scope, held }) => (held === undefined ? [] : [{ scope, held }]));
    const running = (event) => settings.flatMap(({ scope, held }) => watchInvocationsOn(held, event, scope, invoke));
    // A write repeats how the hooks already run agentwhy, so beside an older pin the entry would answer nothing: the update
    // notice comes first there (found by review).
    const claudeCode = running(STOP.event).some((one) => knowsThePhrase(one, home)) && running(USER_PROMPT_SUBMIT.event).length === 0 && !(await inClaudeCode(dependencies, project));
    const codex = (await codexCheckState(files, home, copies)) === 'on' && (await codexEntry(files, home, USER_PROMPT_SUBMIT.event)) === undefined &&
        codexKnowsThePhrase(await codexEntry(files, home, STOP.event), home);
    return { claudeCode, codex };
}
/** The settings files an entry of Claude Code's can be in, and whose: a project's own two, then the computer's. */
function placesOf(home, project) {
    return [
        ...(project === undefined ? [] : [SETTINGS_FILES.local, SETTINGS_FILES.shared].map((name) => [join(project, SETTINGS_FILES.directory, name), 'own'])),
        [join(home, SETTINGS_FILES.directory, SETTINGS_FILES.shared), 'everywhere'],
    ];
}
async function inClaudeCode({ files, home, invoke, plugin }, project, phrase = 'open') {
    // UF8: until the plugin updates itself its copy answers *update agentwhy* with where the plugin is updated, which is no way to
    // a new version from the chat; the person's own entries, which it steps aside for (AP5), are read as on any other run.
    if (plugin && (phrase === 'open' || PLUGIN_UPDATES_ITSELF))
        return true;
    for (const [path, scope] of placesOf(home, project)) {
        const settings = await jsonIn(files, path);
        if (settings !== undefined && watchInvocationsOn(settings, USER_PROMPT_SUBMIT.event, scope, invoke).some((one) => knowsThePhrase(one, home, phrase)))
            return true;
    }
    return false;
}
async function inCodex({ files, home, copies }, phrase) {
    if ((await codexCheckState(files, home, copies)) !== 'on')
        return false;
    return codexKnowsThePhrase(await codexEntry(files, home, USER_PROMPT_SUBMIT.event), home, phrase);
}
function codexKnowsThePhrase(placed, home, phrase = 'open') {
    const command = placed?.entry.command;
    if (typeof command !== 'string')
        return false;
    // `2026-11-25-what-a-hook-runs.md` WR7a: a copy's command up to its quoted script, never cut at ` codex-stop` inside its path.
    return knowsThePhrase(copyHead(command)?.invocation ?? /^\s*(.*?)\s+codex-stop(?:\s|$)/.exec(command)?.[1] ?? command, home, phrase);
}
async function codexEntry(files, home, event) {
    const hooks = await jsonIn(files, join(home, USER_HOOKS.directory, USER_HOOKS.file));
    return hooks === undefined ? undefined : approvedCodexEntries(hooks).find((placed) => placed.event === event);
}
/** A copy kept in the home folder is read by its release there (`2026-11-25-what-a-hook-runs.md` WR8). */
const knowsThePhrase = (invocation, home, phrase = 'open') => !pinnedOlderThan(invocation, SINCE[phrase], home);
async function jsonIn(files, path) {
    return parseJsonObject((await textOrUndefined(files, path)) ?? '');
}
