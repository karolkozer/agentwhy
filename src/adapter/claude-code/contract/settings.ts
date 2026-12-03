// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
/**
 * Where a project keeps Claude Code settings, and how hooks are written in them (`specs/2026-09-16-worth-running-every-day.md`
 * R4-R8). **Documented, not measured** against this project's oracle: read from the settings and hooks references.
 */
export const SETTINGS_FILES = {
  directory: '.claude',
  /** Shared with everyone who clones the project. `init` reads deny rules here and never writes. */
  shared: 'settings.json',
  /** One person's, kept out of the repository by Claude Code. The only file `init` writes. */
  local: 'settings.local.json',
} as const;

export const HOOK_SETTINGS = {
  hooks: 'hooks',
  /** One entry of an event's list: an optional matcher, and the commands it runs. */
  matcher: 'matcher',
  commands: 'hooks',
  type: 'type',
  commandType: 'command',
  command: 'command',
  /** The variable a hook command is expanded with, naming the project it runs for. */
  projectDirectory: '$CLAUDE_PROJECT_DIR',
} as const;

/** Where a settings file keeps the rules that refuse a tool call (`specs/2026-09-13-agentwhy-spec.md` §6.1). */
export const PERMISSIONS = {
  permissions: 'permissions',
  deny: 'deny',
} as const;

/**
 * `2026-11-28-a-cloned-repos-hooks.md` CR1: a settings file's status line - one command, run with the folder once it is
 * trusted (CRB2). Documented, and measured with `type: "command"` alone on Claude Code 2.1.308.
 */
export const STATUS_LINE = { key: 'statusLine', type: 'type', commandType: 'command', command: 'command' } as const;

/**
 * CR1: a project's MCP servers, in `.mcp.json` at its root - a server started from a command and its arguments, with its
 * environment's names, or one reached at an address with its headers. A local server measured on 2.1.308 (CRB2-CRB5); a
 * remote one (`url`, `headers`) documented only.
 */
export const PROJECT_SERVERS = {
  file: '.mcp.json', servers: 'mcpServers',
  command: 'command', args: 'args', env: 'env', url: 'url', headers: 'headers',
} as const;

/**
 * CRB3: a project's settings answering Claude Code's question about a project's MCP servers for the person - every server,
 * or the ones named - so the server starts with the folder, no second question asked. Measured in either settings file on
 * 2.1.308. `disabledMcpjsonServers` is documented and not read.
 */
export const SERVER_APPROVAL = { all: 'enableAllProjectMcpServers', named: 'enabledMcpjsonServers' } as const;

/**
 * The review of 2026-11-28: a settings file's environment for the commands Claude Code runs. Documented, not measured for
 * hooks (CRB14) - but where it reaches them, a `PATH` or `NODE_OPTIONS` there makes a line that names agentwhy run
 * something else, so the list says a file sets it, by its names alone.
 */
export const ENVIRONMENT = { key: 'env' } as const;
