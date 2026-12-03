// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { join } from 'node:path';
import { PROJECT_SERVERS, SETTINGS_FILES } from '../../adapter/claude-code/contract/settings.js';
import { commandsInSettings, serversIn } from '../../adapter/claude-code/settings/project-commands.js';
import { programsIn } from '../../core/access/command-line.js';
import { readSettingsFile } from './settings-files.js';
/**
 * `2026-11-28-a-cloned-repos-hooks.md` CR1-CR4: what a project's own files make Claude Code run that is not agentwhy's,
 * for the index model. The three files are read the one way settings files are read (`readSettingsFile`, TK4), so a
 * file there and not read is named, never taken for absent (TK2). Every string the model holds passes the redactor; a
 * server's settings values and a remote server's address reach only the scanner.
 */
export async function projectCommandsIn(files, folder, redactor, invoke, home) {
    const places = [
        `${SETTINGS_FILES.directory}/${SETTINGS_FILES.shared}`,
        `${SETTINGS_FILES.directory}/${SETTINGS_FILES.local}`,
        PROJECT_SERVERS.file,
    ];
    const read = await Promise.all(places.map((place) => readSettingsFile(files, join(folder, place))));
    const unreadable = places.filter((_, index) => read[index] === 'unreadable').map((place) => redactor.term(place));
    const settings = read.slice(0, 2).map((value, index) => ({ place: places[index], value }))
        .filter((each) => each.value !== undefined && each.value !== 'unreadable');
    const mcp = read[2];
    const found = [
        ...settings.map(({ place, value }) => ({ place, ...commandsInSettings(value, invoke, home) })),
        ...(mcp === undefined || mcp === 'unreadable' ? [] : [{ place: PROJECT_SERVERS.file, ...serversIn(mcp, settings.map((each) => each.value)) }]),
    ];
    const environment = found.flatMap(({ place, environment: env }) => env === undefined ? [] : [{
            file: redactor.term(place),
            names: env.names.map((name) => redactor.scan(name)),
            holdsKey: env.values.some((text) => redactor.classesIn(text).length > 0),
        }]);
    return {
        entries: found.flatMap(({ place, found: commands }) => commands.map((command) => modelOf(command, redactor.term(place), redactor))),
        unreadable,
        unread: found.reduce((sum, each) => sum + each.unread, 0),
        ...(environment.length === 0 ? {} : { environment }),
    };
}
/** One command for the model: nothing of `FoundCommand` is copied as it is (CR4). */
function modelOf(command, file, redactor) {
    const scanned = [command.line, command.remote?.address, ...command.values].filter((text) => text !== undefined);
    return {
        kind: command.kind,
        file,
        when: command.when,
        ...(command.event === undefined ? {} : { event: redactor.scan(command.event) }),
        ...(command.matcher === undefined ? {} : { matcher: redactor.scan(command.matcher) }),
        ...(command.name === undefined ? {} : { name: redactor.scan(command.name) }),
        programs: command.line === undefined ? [] : [...new Set(programsIn(command.line))].map((program) => redactor.scan(program)),
        ...(command.line === undefined ? {} : { line: redactor.scan(command.line) }),
        ...(command.remote === undefined ? {} : { remote: true }),
        names: command.names.map((name) => redactor.scan(name)),
        holdsKey: scanned.some((text) => redactor.classesIn(text).length > 0),
    };
}
