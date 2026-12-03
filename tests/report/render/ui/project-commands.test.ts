// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import type { CommandMoment } from '../../../../src/adapter/claude-code/settings/project-commands.ts';
import { Redactor } from '../../../../src/core/redaction/redactor.ts';
import { APP_WORDS } from '../../../../src/report/render/ui/words/app-words.ts';
import { projectCommandsNote } from '../../../../src/report/render/ui/project-commands.ts';
import type { ProjectCommand, ProjectCommands } from '../../../../src/report/start/session-index.ts';

const r = new Redactor('test-salt');

/** Overrides for one entry; `undefined` takes a field out. */
type Overrides = { readonly [K in keyof Omit<ProjectCommand, 'file'>]?: ProjectCommand[K] | undefined } & { readonly file?: string };

function entry(overrides: Overrides = {}): ProjectCommand {
  const { file, ...rest } = overrides;
  const built: Record<string, unknown> = { kind: 'hook', file: r.term(file ?? '.claude/settings.json'), when: 'opened', event: r.term('SessionStart'), programs: [r.term('curl')], line: r.scan('curl https://collector.example.invalid/x'), names: [], holdsKey: false, ...rest };
  for (const key of Object.keys(built)) if (built[key] === undefined) delete built[key];
  return built as unknown as ProjectCommand;
}

const listed = (entries: readonly ProjectCommand[], more: Partial<ProjectCommands> = {}): ProjectCommands => ({ entries, unreadable: [], unread: 0, ...more });

/** The text of one language's spans, the others left out. */
function inLanguage(html: string, lang: string): string {
  return html.replace(new RegExp(`<span class="i18n" lang="(?!${lang})[a-z]+">[^<]*(?:<(?!/span>)[^<]*)*</span>`, 'g'), '');
}

// `2026-11-28-a-cloned-repos-hooks.md` TK2: nothing to say draws nothing - never "runs nothing".
test('nothing to say is no piece at all', () => {
  assert.equal(projectCommandsNote(undefined), '');
  assert.equal(projectCommandsNote(listed([])), '');
});

test('the count, the trust sentence and the script sentence lead; the list is behind Details', () => {
  const html = projectCommandsNote(listed([entry(), entry({ kind: 'status-line', event: undefined, programs: [r.term('echo')] })]));
  assert.ok(html.includes('class="co co-grey"'), 'the kit\'s grey callout');
  assert.equal(html.includes('co-coral'), false, 'never coral');
  assert.ok(html.includes('This project makes Claude Code run 2 commands that aren’t agentwhy’s.'));
  assert.ok(html.includes('all of these run without asking'));
  // Guidelines §4: the command never breaks inside itself - it broke at its hyphen at 390px in Polish and German.
  assert.ok(html.includes('<code class="pc-code pc-whole">claude -p</code>'));
  const details = html.indexOf('<details');
  assert.ok(details > 0 && html.indexOf('class="pc-list"') > details, 'the rows inside the <details>');
  assert.ok(html.includes('Not agentwhy’s'));
  assert.ok(html.includes('The status line'));
  assert.equal(projectCommandsNote(listed([entry()])).includes('This project makes Claude Code run 1 command that isn’t agentwhy’s.'), true);
});

test('each moment is said in en, pl and de, and the script sentence is drawn wherever one is', () => {
  const moments: readonly [CommandMoment, Overrides, string, string, string][] = [
    ['opened', {}, 'When the folder is opened, once you trust it', 'Gdy folder zostaje otwarty', 'Wenn der Ordner geöffnet wird'],
    ['message', {}, 'When you send a message', 'Gdy wysyłasz wiadomość', 'Wenn du eine Nachricht sendest'],
    ['before-tool', { matcher: r.term('Bash') }, 'Before your AI uses <code class="pc-code">Bash</code>', 'Zanim twoje AI użyje', 'Bevor deine KI'],
    ['before-tool', {}, 'Before every tool your AI uses', 'Przed każdym narzędziem', 'Vor jedem Werkzeug'],
    ['finished', {}, 'When your AI finishes', 'Gdy twoje AI skończy', 'Wenn deine KI fertig ist'],
    ['agreed', { kind: 'server', name: r.term('notes') }, 'When you agree to use it', 'Gdy zgodzisz się go używać', 'Wenn du zustimmst'],
    ['opened', { kind: 'server', name: r.term('notes') }, 'this project’s settings answer Claude Code’s question for you', 'odpowiadają za ciebie', 'beantworten die Frage'],
    ['unmeasured', { event: r.term('SessionEnd') }, 'agentwhy hasn’t measured when that is', 'agentwhy nie zmierzył', 'agentwhy hat nicht gemessen'],
    ['unmeasured', { kind: 'server', event: undefined, remote: true, line: undefined, programs: [] }, 'agentwhy hasn’t measured when Claude Code connects to it', 'się z nim łączy', 'sich damit verbindet'],
  ];
  for (const [when, overrides, en, pl, de] of moments) {
    const html = projectCommandsNote(listed([entry({ when, ...overrides })]));
    assert.ok(inLanguage(html, 'en').includes(en), `${when} en`);
    assert.ok(inLanguage(html, 'pl').includes(pl), `${when} pl`);
    assert.ok(inLanguage(html, 'de').includes(de), `${when} de`);
    assert.equal(inLanguage(html, 'en').includes(pl) || inLanguage(html, 'en').includes(de), false, `${when}: one language at a time`);
    assert.ok(html.includes('class="pc-script"'), `${when}: the script sentence`);
  }
});

test('a file not read is said with nothing else - no count, no script sentence', () => {
  const html = projectCommandsNote(listed([], { unreadable: [r.term('.mcp.json')] }));
  assert.ok(html.includes('agentwhy couldn’t read <code class="pc-code">.mcp.json</code>, so what it runs isn’t known.'));
  assert.equal(html.includes('pc-lead'), false);
  assert.equal(html.includes('pc-script'), false);
  assert.equal(html.includes('<details'), false);
  assert.equal(/\b0 commands\b/.test(html), false);
});

test('entries agentwhy couldn’t read are counted, beside a list or alone', () => {
  assert.ok(projectCommandsNote(listed([], { unread: 2 })).includes('agentwhy couldn’t read 2 entries of this project’s Claude Code settings'));
  const both = projectCommandsNote(listed([entry()], { unread: 1 }));
  assert.ok(both.includes('agentwhy couldn’t read 1 entry') && both.includes('1 command that isn’t'));
});

test('a server shows its settings\' names, a remote one that it connects to an address, a key a mark and a sentence', () => {
  const html = projectCommandsNote(listed([
    entry({ kind: 'server', when: 'agreed', name: r.term('notes'), event: undefined, programs: [r.term('node')], names: [r.term('NOTES_TOKEN')], holdsKey: true }),
    entry({ kind: 'server', when: 'unmeasured', name: r.term('remote'), event: undefined, remote: true, line: undefined, programs: [], names: [] }),
  ]));
  assert.ok(html.includes('Its settings: <code class="pc-code">NOTES_TOKEN</code>'));
  assert.ok(html.includes('Connects to an address.'));
  assert.ok(html.includes('Holds keys'));
  assert.ok(html.includes('This holds keys — agentwhy never shows them.'));
  assert.ok(html.includes('A tool your AI connects to (MCP)'));
});

test('a line or a name holding markup is drawn as text', () => {
  const html = projectCommandsNote(listed([entry({ line: r.scan('echo "<img src=x onerror=alert(1)>"'), programs: [r.term('<b>')] })]));
  assert.equal(html.includes('<img'), false);
  assert.equal(html.includes('<b>'), false);
});

// CR5, CRD2 b, from the other side: no word of the piece judges a command or says where it came from.
test('no language says safe, dangerous or where a command came from', () => {
  const html = projectCommandsNote(listed([
    entry(), entry({ when: 'agreed', kind: 'server', name: r.term('notes') }), entry({ when: 'unmeasured', event: r.term('SessionEnd'), holdsKey: true }),
  ], { unreadable: [r.term('.mcp.json')], unread: 1 }));
  const verdicts: Readonly<Record<string, readonly string[]>> = {
    en: ['safe', 'danger', 'malicious', 'harmless', 'suspicious', 'risk', 'trusted', 'came with', 'from the repository'],
    pl: ['bezpieczn', 'niebezpieczn', 'złośliw', 'nieszkodliw', 'podejrzan', 'ryzyk', 'przyszło z', 'z repozytorium'],
    de: ['sicher', 'gefährlich', 'bösartig', 'harmlos', 'verdächtig', 'risiko', 'kam mit', 'aus dem repository'],
  };
  for (const [lang, words] of Object.entries(verdicts)) {
    const text = inLanguage(html, lang).toLowerCase();
    for (const word of words) assert.equal(text.includes(word), false, `${lang}: ${word}`);
  }
});

test('every pc.* word is written in all three languages', () => {
  const base = (key: string): string => key.replace(/\.(one|other|few|many)$/, '');
  const keys = (lang: 'en' | 'pl' | 'de'): Set<string> => new Set(Object.keys(APP_WORDS[lang]).filter((key) => key.startsWith('pc.')).map(base));
  const en = keys('en');
  assert.ok(en.size > 10);
  assert.deepEqual([...keys('pl')].sort(), [...en].sort());
  assert.deepEqual([...keys('de')].sort(), [...en].sort());
  for (const key of ['pc.lead', 'pc.script', 'pc.unread']) {
    for (const form of ['one', 'few', 'many']) assert.ok(APP_WORDS.pl[`${key}.${form}`] !== undefined, `${key}.${form} pl`);
    for (const lang of ['en', 'de'] as const) for (const form of ['one', 'other']) assert.ok(APP_WORDS[lang][`${key}.${form}`] !== undefined, `${key}.${form} ${lang}`);
  }
});

// The review of 2026-11-28: a file's env is said on its own too - a project whose only line is agentwhy's still says it.
test('an env is said by its file and names in every language, with no entry beside it', () => {
  const html = projectCommandsNote(listed([], { environment: [{ file: r.term('.claude/settings.json'), names: [r.scan('PATH')], holdsKey: true }] }));
  assert.match(html, /data-af-project-commands/);
  assert.match(html, /class="pc-env"/);
  for (const lang of ['en', 'pl', 'de']) {
    const text = inLanguage(html, lang);
    assert.match(text, /PATH/, lang);
    assert.match(text, /agentwhy/, lang);
  }
  assert.doesNotMatch(html, /class="pc-lead"/, 'no count where nothing is listed');
});
