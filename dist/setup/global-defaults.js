// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { join } from 'node:path';
import { FileAccessError } from '../ports/file-access-error.js';
/*
 * `2026-10-05-protected-everywhere.md` GD14: only what lives in the home directory and almost never inside a project.
 * A computer-wide rule cannot be lifted by a project (G15), and `**\/name` matches that name everywhere, so a default
 * that also names files projects keep would take every project's own choice away. That is why `.env*`, `*.pem`,
 * `secrets/` are not here, and neither is `.npmrc` matched by its name anywhere: they stay `DEFAULT_POLICY`'s, per project, where a
 * project can say otherwise. The home's own `~/.npmrc` is a row, as a place alone (HF1).
 * The Windows column is documented, not measured (GB13). HF1: the rows after `netrc` are places alone - a place matches
 * the home's file alone, so a token file that lives there takes no project's choice.
 */
const ROWS = [
    { id: 'ssh', kind: 'folder', unix: '.ssh' },
    { id: 'aws', kind: 'folder', unix: '.aws' },
    { id: 'azure', kind: 'folder', unix: '.azure' },
    { id: 'gcloud', kind: 'folder', unix: '.config/gcloud', windows: 'AppData/Roaming/gcloud' },
    { id: 'github', kind: 'folder', unix: '.config/gh', windows: 'AppData/Roaming/GitHub CLI' },
    { id: 'git-credentials', kind: 'file', unix: '.git-credentials' },
    { id: 'gnupg', kind: 'folder', unix: '.gnupg', windows: 'AppData/Roaming/gnupg' },
    { id: 'kube', kind: 'folder', unix: '.kube' },
    { id: 'docker', kind: 'file', unix: '.docker/config.json' },
    { id: 'netrc', kind: 'file', unix: '.netrc', windows: '_netrc' },
    { id: 'npm', kind: 'file', unix: '.npmrc', placeOnly: true },
    { id: 'pypi', kind: 'file', unix: '.pypirc', placeOnly: true },
    { id: 'cargo', kind: 'file', unix: '.cargo/credentials.toml', placeOnly: true },
    { id: 'cargo-old', kind: 'file', unix: '.cargo/credentials', placeOnly: true },
    { id: 'rubygems', kind: 'file', unix: '.gem/credentials', placeOnly: true },
    { id: 'vault', kind: 'file', unix: '.vault-token', placeOnly: true },
    { id: 'codex-login', kind: 'file', unix: '.codex/auth.json', placeOnly: true },
    { id: 'claude-login', kind: 'file', unix: '.claude/.credentials.json', placeOnly: true },
    { id: 'opencode', kind: 'folder', unix: '.local/share/opencode', placeOnly: true },
    { id: 'zsh-history', kind: 'file', unix: '.zsh_history', placeOnly: true, starts: 'tell' },
    { id: 'bash-history', kind: 'file', unix: '.bash_history', placeOnly: true, starts: 'tell' },
    { id: 'zsh-sessions', kind: 'folder', unix: '.zsh_sessions', placeOnly: true, starts: 'tell' },
];
/** GD14's rows as the system the computer runs keeps them: Windows its own column, every other system the first. */
export function globalDefaults(platform) {
    return ROWS.filter((row) => !(row.placeOnly && platform === 'win32')).map(({ id, kind, unix, windows, placeOnly, starts }) => {
        const path = platform === 'win32' ? windows ?? unix : unix;
        const anchored = kind === 'folder' ? `**/${path}/**` : `**/${path}`;
        const start = starts === undefined ? {} : { starts };
        if (placeOnly)
            return { id, kind, path, pattern: kind === 'folder' ? `~/${path}/**` : `~/${path}`, ...start };
        return platform === 'win32'
            ? { id, kind, path, pattern: anchored, ...start }
            : { id, kind, path, pattern: kind === 'folder' ? `~/${path}/**` : `~/${path}`, legacy: anchored, ...start };
    });
}
/**
 * Which of GD14's rows are on this computer. Asked of the directory tree alone - whether something is at the path -
 * so nothing in a credentials file is ever read to answer it. Anything there counts, whatever its kind, and so does a
 * path that could not be looked at: a row ticked that did not need to be blocks a path nothing uses, and one left
 * folded that was needed protects nothing. Only "not there" folds a row.
 */
export async function defaultsOnThisComputer(directories, home, platform) {
    return Promise.all(globalDefaults(platform).map(async (row) => ({ ...row, present: await isThere(directories, join(home, ...row.path.split('/'))) })));
}
async function isThere(directories, path) {
    try {
        await directories.kindOf(path);
        return true;
    }
    catch (error) {
        if (!(error instanceof FileAccessError))
            throw error;
        return error.failure !== 'not-found';
    }
}
