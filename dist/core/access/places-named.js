// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { isAbsolute } from 'node:path';
import { commandPathCandidates, filesByPlaceIn, filesFromRootIn, simpleCommandsIn } from './command-line.js';
import { hasGlob } from './search-reach.js';
import { located, placesIn, UNKNOWN_VARIABLE, withFoldersAbove } from './shell-place.js';
/**
 * `2026-10-11-the-rules-where-the-file-is.md` RW3: the whole paths a line's words name - each word the hook reads for a
 * path (`commandPathCandidates`, a printing program's operands), a glob's word up to its first wildcard - read where the
 * line starts and wherever its `cd`s move it (IP3). What the project each lies in is found from (RW2). A word holding a
 * variable nobody here knows names no place, and neither does `~` where the home is not known. A path of git's history is
 * read from every folder above as well (`2026-12-16-a-file-from-gits-history.md` PV4), those places last.
 */
export function placesNamedIn(command, place) {
    const parsed = simpleCommandsIn(command);
    const places = placesIn(command, place, parsed);
    const named = new Set();
    const add = (words, from) => {
        for (const word of new Set(words)) {
            if (word === '' || word.startsWith('-') || UNKNOWN_VARIABLE.test(word))
                continue;
            const fixed = fixedPart(word);
            for (const at of from) {
                const whole = located(fixed, at);
                if (isAbsolute(whole))
                    named.add(whole);
            }
        }
    };
    add([...commandPathCandidates(command), ...filesByPlaceIn([command])], places);
    add(filesFromRootIn(parsed), withFoldersAbove(places));
    return [...named];
}
/** A glob's word up to the part holding its first wildcard - where the shell starts expanding it - or the word itself. */
function fixedPart(word) {
    if (!hasGlob(word))
        return word;
    const parts = word.split('/');
    const fixed = parts.slice(0, parts.findIndex((part) => hasGlob(part))).join('/');
    return fixed === '' ? (word.startsWith('/') ? '/' : '.') : fixed;
}
