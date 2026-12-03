// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
/**
 * A shell line that fetches a page, and an address as a page may show it (`.ai/specs/2026-11-28-an-install-after-a-page.md`
 * IA2, IA7). Whether a call is a web step at all is the adapter's word (`ToolEvent.web`, plan B8): a profile says its shell
 * fetches are read here, so a format whose profile says nothing has no web step.
 */
import { basename, commandsRead } from './command-line.js';
import { programAt } from './lines-it-runs.js';
/** Programs that fetch an address they are given: curl, wget, HTTPie's `http` and `https`, xh. */
const FETCHES = new Set(['curl', 'wget', 'http', 'https', 'xh', 'xhs']);
/** An address on this machine (IA2: off this machine only): `localhost`, `127.0.0.0/8`, `[::1]`, `0.0.0.0`. */
const LOCAL_HOST = /^https?:\/\/(?:[^@/]*@)?(?:localhost|127\.\d+\.\d+\.\d+|\[::1\]|0\.0\.0\.0)(?:[:/?#]|$)/i;
/** The http(s) addresses a fetching program on these lines names - curl, wget, http/https (HTTPie), xh - off this machine. */
export function fetchedAddressesIn(commands) {
    const found = [];
    for (const command of commands) {
        // Nearly every line names no address: it is answered without being read.
        if (!/https?:\/\//i.test(command))
            continue;
        for (const simple of commandsRead(command)) {
            if (simple.program === undefined)
                continue;
            const words = simple.words.slice(simple.words.indexOf(simple.program));
            const at = programAt(words);
            if (at === undefined || !FETCHES.has(basename(words[at] ?? '')))
                continue;
            for (const word of words.slice(at + 1)) {
                if (/^https?:\/\//i.test(word) && !LOCAL_HOST.test(word) && !found.includes(word))
                    found.push(word);
            }
        }
    }
    return found;
}
/**
 * IA7: an address as a page may show it - its host, port and path; never its user, password, query or fragment. Undefined where
 * it is no URL with a host. A closing `/` is dropped, so the root of a site is its host.
 */
export function shownAddress(url) {
    if (!URL.canParse(url))
        return undefined;
    const parsed = new URL(url);
    if (parsed.host === '')
        return undefined;
    return (parsed.host + parsed.pathname).replace(/\/+$/, '');
}
