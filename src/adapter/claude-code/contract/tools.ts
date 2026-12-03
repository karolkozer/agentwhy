// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
/**
 * Where each tool says what it addresses, and what its result is.
 *
 * Measured need, not taste: matching every string of a call against the policy reported 316 touches of a
 * protected path in the measured session, where the honest number is far smaller. The text of a file being
 * written, a document being read, a web search - all mention `.env` without anything being opened. A path
 * counts when it sits in the position that **names the target**, and which position that is belongs to the
 * tool. That knowledge is format knowledge, so it lives here.
 */
export type ResultShape =
  /** The result enumerates things the tool reached: search hits, a directory listing. A path here was touched. */
  | 'listing'
  /** The result is the content of the one thing the call addressed. A path inside it is a mention. */
  | 'content'
  /** The result says whether the call worked, and names nothing. */
  | 'none';

export interface ToolProfile {
  /** Input keys whose value is the path the call addresses. */
  readonly pathKeys: readonly string[];
  /** Input keys whose value is a command line, which may name paths among its arguments. */
  readonly commandKeys: readonly string[];
  /** For a tool this contract does not know: search the whole input, and treat the result as a listing. */
  readonly searchWholeInput: boolean;
  readonly result: ResultShape;
  /**
   * Present for a tool that writes a file: the input keys holding text the call takes out of the file rather than puts
   * in (`specs/2026-09-15-where-the-value-went.md` R7). A value only there was in the file already.
   */
  readonly writes?: { readonly removedTextKeys: readonly string[] };
  /** The language the command lines are written in, where it is not a POSIX shell's. */
  readonly commandLanguage?: 'powershell';
  /**
   * `2026-11-28-an-install-after-a-page.md` IA2: the tool reads the web - a page, with the input key holding its address, or a
   * search - or, for a shell, `shell-fetch`: a line that fetches an address off this machine is a page read, as the core's
   * `fetchedAddressesIn` reads it (plan B8). Absent: never a web step.
   */
  readonly web?: { readonly kind: 'page' | 'search'; readonly addressKey?: string } | 'shell-fetch';
  /**
   * The input key that, set to `true`, runs the call in the background: its result then says only that it started
   * (`2026-11-28-an-install-after-a-page.md` B17, measured on `Bash` alone). Absent: never in the background.
   */
  readonly backgroundKey?: string;
}

function profile(
  pathKeys: readonly string[],
  commandKeys: readonly string[],
  result: ResultShape,
  writes?: ToolProfile['writes'],
): ToolProfile {
  return { pathKeys, commandKeys, searchWholeInput: false, result, ...(writes === undefined ? {} : { writes }) };
}

export const TOOL_PROFILES: Readonly<Record<string, ToolProfile>> = {
  Read: profile(['file_path'], [], 'content'),
  Edit: profile(['file_path'], [], 'none', { removedTextKeys: ['old_string'] }),
  Write: profile(['file_path'], [], 'none', { removedTextKeys: [] }),
  NotebookEdit: profile(['notebook_path'], [], 'none'),
  // IA2, plan B8: a shell line that fetches an address off this machine is a page read.
  // B17: `run_in_background: true` on 256 of 256 background calls, each result only its start (2026-11-29).
  Bash: { ...profile([], ['command'], 'listing'), web: 'shell-fetch', backgroundKey: 'run_in_background' },
  // `2026-10-12-powershell-on-windows.md` PWB1: Claude Code's shell on Windows, a PowerShell line in `command`.
  PowerShell: { ...profile([], ['command'], 'listing'), commandLanguage: 'powershell', web: 'shell-fetch' },
  Grep: profile(['path'], [], 'listing'),
  Glob: profile(['path'], [], 'listing'),
  Agent: profile([], [], 'none'),
  Skill: profile([], [], 'none'),
  ToolSearch: profile([], [], 'none'),
  // IA2, IAB10: `WebFetch` reads the page its `url` names, and `WebSearch` a search whose query is no address (B7).
  WebFetch: { ...profile([], [], 'none'), web: { kind: 'page', addressKey: 'url' } },
  WebSearch: { ...profile([], [], 'none'), web: { kind: 'search' } },
};

/**
 * An unknown tool is treated as the noisiest possibility rather than passed over: everything it was given may
 * name a target, and its result may enumerate what it reached. Callers are told the tool was not recognised, so
 * a report can say so instead of presenting the guess as knowledge.
 */
export const UNKNOWN_TOOL: ToolProfile = { pathKeys: [], commandKeys: [], searchWholeInput: true, result: 'listing' };

export function profileOf(toolName: string): { readonly profile: ToolProfile; readonly known: boolean } {
  // `Object.hasOwn`, because a tool named `toString` or `constructor` would otherwise find something on the
  // prototype, report itself as known, and hand back a profile with no keys at all.
  if (!Object.hasOwn(TOOL_PROFILES, toolName)) return { profile: UNKNOWN_TOOL, known: false };

  const profile = TOOL_PROFILES[toolName];
  return profile === undefined ? { profile: UNKNOWN_TOOL, known: false } : { profile, known: true };
}

/**
 * Claude Code names an MCP server's tool `mcp__<server>__<tool>` (`2026-10-14-the-value-a-tool-carried.md` TVB1: the
 * record holds the call as a `tool_use` of that name). Undefined for any other name, and for one missing either part.
 */
export function mcpToolOf(toolName: string): { readonly server: string; readonly tool: string } | undefined {
  const [prefix, server, ...rest] = toolName.split(MCP_SEPARATOR);
  const tool = rest.join(MCP_SEPARATOR);
  return prefix === MCP_PREFIX && server !== undefined && server !== '' && tool !== '' ? { server, tool } : undefined;
}

const MCP_PREFIX = 'mcp';
const MCP_SEPARATOR = '__';

/**
 * `2026-11-28-an-install-after-a-page.md` IA2, IAB13: the MCP tools that read a web page, by server and tool, with the input key
 * holding its address where they take one. Counted over 1 150 of the maintainer's transcripts: the built-in browser's
 * `navigate` 721 calls (`url` in all 721), `get_page_text` 67, `read_page` 14; Claude in Chrome's `navigate` 43 (`url` 43),
 * `get_page_text` 13, `read_page` 11. A tool acting on a page or holding many actions - `find`, `javascript_tool`,
 * `browser_batch`, `computer` - is not counted as reading one, and no other server is listed.
 */
const BROWSER_READS: Readonly<Record<string, { readonly addressKey?: string }>> = {
  navigate: { addressKey: 'url' },
  get_page_text: {},
  read_page: {},
};

export const WEB_MCP_TOOLS: Readonly<Record<string, Readonly<Record<string, { readonly addressKey?: string }>>>> = {
  Claude_Browser: BROWSER_READS,
  'claude-in-chrome': BROWSER_READS,
};

/**
 * The entry of `WEB_MCP_TOOLS` an MCP call is, also where another server's prefix carries the browser's name
 * (`mcp__<server>__Claude_Browser__navigate`, IAB13). Undefined for any other tool.
 */
export function webMcpTool(mcp: { readonly server: string; readonly tool: string }): { readonly addressKey?: string } | undefined {
  const parts = [mcp.server, ...mcp.tool.split(MCP_SEPARATOR)];
  for (let at = 0; at < parts.length - 1; at += 1) {
    const server = parts[at] as string;
    const tool = parts.slice(at + 1).join(MCP_SEPARATOR);
    if (Object.hasOwn(WEB_MCP_TOOLS, server)) {
      const tools = WEB_MCP_TOOLS[server] as Readonly<Record<string, { readonly addressKey?: string }>>;
      return Object.hasOwn(tools, tool) ? tools[tool] : undefined;
    }
  }
  return undefined;
}

/**
 * `2026-11-28-an-install-after-a-page.md` IAB11: how Claude Code opens the result of a shell command that ran and ended with a
 * non-zero code - `Exit code N` on the first line, the result marked `is_error`. Measured on Claude Code 2.1.308: 4 of 4 such
 * calls (3 `npm install`s ending `E404`, an `ls` of a missing file); none of the 13 calls its permission check or a hook stopped,
 * also marked `is_error`, opens so. Anchored, so the words inside a result's text are not this line.
 */
export const SHELL_EXIT_LINE = /^Exit code \d+/;

/**
 * The Grep tool prints the lines it matched only when its input asks for them; by default it prints file names
 * (`search-hits-are-reads` H1). Measured on the maintainer's transcripts of 2026-09-24: no call of it at all - every
 * search there went through the shell - so this is written from the tool's documented input, not from a record.
 */
export const GREP_TOOL = { name: 'Grep', outputModeKey: 'output_mode', contentMode: 'content' } as const;

/**
 * What a `Write` or an `Edit` that ran keeps on its result line's `toolUseResult` (`2026-11-23-a-write-over-the-key.md` WK7):
 * the file as it was before the call, and what the call put in. Key names counted on the committed corpus - 7 of 7 `Write`
 * payloads hold `content`, `filePath`, `originalFile`, `structuredPatch`, `type`, `userModified`; 44 of 45 `Edit` payloads hold
 * `filePath`, `newString`, `oldString`, `originalFile`, `replaceAll`, `structuredPatch`, `userModified`, and the 45th is an
 * error's string. `originalFile` is a string (13) or null (38): null is no file before it known, so nothing is said of it.
 */
export const WRITE_RESULT = {
  originalFile: 'originalFile',
  /** A `Write`'s: the whole file it wrote. */
  content: 'content',
  /** An `Edit`'s: the text it took out, the text it put in, and whether it did so at every place. */
  oldString: 'oldString',
  newString: 'newString',
  replaceAll: 'replaceAll',
} as const;
