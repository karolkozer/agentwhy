// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import type { ProjectCommand, ProjectCommands } from '../../start/session-index.ts';
import { escapeHtml as e } from '../html-report-components.ts';
import { inLanguages, type Translate } from '../report-copy.ts';
import { callout, CALLOUT_STYLE } from './callout.ts';
import { FILE_PATH_STYLE, folderLine, pathParts } from './file-path.ts';
import { tag, TAG_STYLE } from './tag.ts';

/**
 * `2026-11-28-a-cloned-repos-hooks.md` CR2-CR5, CR7: what a project's own files make Claude Code run that is not
 * agentwhy's, said and never judged - the kit's grey callout, never coral (guidelines §9.2). The fact at a glance in the
 * body - how many, that trusting the folder lets them run, that a script runs them all unasked (CRD7 a) - and a file there
 * and not read, or an entry agentwhy could not read, said in the body too (TK2); the list behind **Details** (SL3), a
 * `<details>`, so it opens with no script. `''` where there is nothing to say - no entry and nothing not read: a page then
 * draws nothing, never "runs nothing".
 */
export function projectCommandsNote(commands: ProjectCommands | undefined): string {
  if (commands === undefined) return '';
  const { entries, unreadable, unread } = commands;
  const environment = commands.environment ?? [];
  if (entries.length === 0 && unreadable.length === 0 && unread === 0 && environment.length === 0) return '';
  const n = entries.length;
  const body = [
    ...(n === 0 ? [] : [
      '<p class="pc-lead">' + inLanguages((t) => t('pc.lead', { n })) + '</p>',
      '<p class="pc-script">' + inLanguages((t) => t('pc.script', { n, cmd: '<code class="pc-code pc-whole">claude -p</code>' })) + '</p>',
    ]),
    ...unreadable.map((file) => '<p class="pc-unreadable">' + inLanguages((t) => t('pc.unreadable', { file: '<code class="pc-code">' + e(String(file)) + '</code>' })) + '</p>'),
    ...(unread === 0 ? [] : ['<p class="pc-unread">' + inLanguages((t) => t('pc.unread', { n: unread })) + '</p>']),
    // The review of 2026-11-28: an environment a settings file sets may change what a line naming agentwhy runs.
    ...environment.map((env) => '<p class="pc-env">' + inLanguages((t) => t('pc.env', {
      file: '<code class="pc-code">' + e(String(env.file)) + '</code>',
      names: env.names.map((name) => '<code class="pc-code">' + e(String(name)) + '</code>').join(', '),
    }) + (env.holdsKey ? ' ' + t('pc.key') : '')) + '</p>'),
  ].join('');
  const more = n === 0 ? undefined : '<ul class="pc-list">' + entries.map(row).join('') + '</ul>';
  return '<div class="pc">' + callout({ tone: 'grey', body, ...(more === undefined ? {} : { more }), attributes: ' data-af-project-commands' }) + '</div>';
}

/** One command: what it is, that it is not agentwhy's, when it runs, the file that holds it, and its line last (§1.4). */
function row(command: ProjectCommand): string {
  return '<li class="pc-row">' +
    '<div class="pc-head"><span class="pc-what">' + what(command) + '</span>' +
    tag(inLanguages((t) => t('pc.not')), 'grey', 'badge') +
    (command.holdsKey ? tag(inLanguages((t) => t('pc.key.mark')), 'grey', 'badge', true) : '') + '</div>' +
    '<p class="pc-when">' + inLanguages((t) => when(command, t)) + '</p>' +
    '<div class="pc-file"><span class="pc-in">' + inLanguages((t) => t('pc.in')) + '</span> ' + fileChip(String(command.file)) + '</div>' +
    (command.names.length === 0 ? '' : '<p class="pc-names">' + inLanguages((t) => t('pc.names', { names: command.names.map((name) => '<code class="pc-code">' + e(String(name)) + '</code>').join(', ') })) + '</p>') +
    (command.remote === true ? '<p class="pc-remote">' + inLanguages((t) => t('pc.remote')) + '</p>' : '') +
    (command.holdsKey ? '<p class="pc-key">' + inLanguages((t) => t('pc.key')) + '</p>' : '') +
    (command.line === undefined ? '' : '<p class="pc-line-label">' + inLanguages((t) => t('pc.line')) + '</p><code class="pc-line">' + e(String(command.line)) + '</code>') +
    '</li>';
}

/** A hook by the programs its line runs, in the mono face; a server by what it is and its name; the status line by name. */
function what(command: ProjectCommand): string {
  const programs = command.programs.map((program) => '<code class="pc-code">' + e(String(program)) + '</code>').join('<span class="pc-sep" aria-hidden="true"> · </span>');
  if (command.kind === 'server') {
    return inLanguages((t) => t('pc.server')) + (command.name === undefined ? '' : ' <code class="pc-code">' + e(String(command.name)) + '</code>');
  }
  if (command.kind === 'status-line') return inLanguages((t) => t('pc.status')) + (programs === '' ? '' : ' · ' + programs);
  return programs === '' ? inLanguages((t) => t('pc.command')) : programs;
}

/** CR2: the moment in words, from §2 alone; what §2 did not measure says so. */
function when(command: ProjectCommand, t: Translate): string {
  const code = (value: unknown): string => '<code class="pc-code">' + e(String(value)) + '</code>';
  switch (command.when) {
    case 'opened': return t(command.kind === 'server' ? 'pc.when.opened-server' : 'pc.when.opened');
    case 'message': return t('pc.when.message');
    case 'finished': return t('pc.when.finished');
    case 'agreed': return t('pc.when.agreed');
    case 'before-tool': {
      const matcher = command.matcher === undefined ? '' : String(command.matcher);
      return matcher === '' || matcher === '*' ? t('pc.when.before-any') : t('pc.when.before-tool', { tool: code(matcher) });
    }
    case 'unmeasured':
      if (command.kind === 'server' || command.event === undefined) return t('pc.when.unmeasured-server');
      return command.matcher === undefined
        ? t('pc.when.unmeasured', { event: code(command.event) })
        : t('pc.when.unmeasured-matcher', { event: code(command.event), matcher: code(command.matcher) });
  }
}

/** The file by its name in a chip and its folder under it (PG1). */
function fileChip(path: string): string {
  return '<span class="pc-chip">' + e(pathParts(path).name) + '</span>' + folderLine(path);
}

export const PROJECT_COMMANDS_STYLE = String.raw`
.pc{margin:0}
.pc p{margin:0}
.pc-lead+.pc-script,.pc-script+.pc-unreadable,.pc-unreadable+.pc-unreadable,.pc-unreadable+.pc-unread,.pc-script+.pc-unread,.pc-lead+.pc-unreadable,.pc p+.pc-env{margin-top:6px}
.pc-code{font-family:var(--mono);font-size:.92em;color:var(--text-2);overflow-wrap:anywhere}
.pc-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:10px}
.pc-row{padding:12px 14px;border-radius:10px;background:var(--white-04);border:1px solid var(--white-08);min-width:0}
.pc-head{display:flex;flex-wrap:wrap;align-items:center;gap:8px;color:var(--text);font-weight:600}
.pc-what{min-width:0;overflow-wrap:anywhere}
.pc-sep{color:var(--text-4);font-weight:400}
/* Guidelines §4: a command's name never breaks inside itself. */
.pc-whole{white-space:nowrap;overflow-wrap:normal}
.pc-when{margin-top:6px;color:var(--text-2)}
.pc-file{margin-top:6px;font-size:13.5px;color:var(--text-3)}
.pc-file .fp-where{margin-top:4px}
.pc-chip{display:inline-block;font-family:var(--mono);font-size:12.5px;padding:1px 8px;border-radius:6px;background:var(--white-06);color:var(--text-2)}
.pc-names,.pc-remote,.pc-key{margin-top:6px;font-size:13.5px;color:var(--text-3)}
.pc-line-label{margin-top:8px;font-size:12.5px;color:var(--text-4)}
.pc-line{display:block;margin-top:4px;padding:8px 10px;border-radius:8px;background:var(--white-04);font-family:var(--mono);font-size:12.5px;line-height:1.5;color:var(--text-2);white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-word}
`;

/** Every style the piece draws with: the kit's callout, tag and path beside its own. A page's styles are a set, so a repeat costs nothing. */
export const PROJECT_COMMANDS_STYLES: readonly string[] = [CALLOUT_STYLE, TAG_STYLE, FILE_PATH_STYLE, PROJECT_COMMANDS_STYLE];
