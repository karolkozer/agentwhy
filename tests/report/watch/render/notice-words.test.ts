// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { Redactor } from '../../../../src/core/redaction/redactor.ts';
import { cleanInstruction } from '../../../../src/report/watch/render/instruction-words.ts';
import { NOTICE_BUDGET, NoticeWordsRenderer, turnWords, type WayIn } from '../../../../src/report/watch/render/notice-words.ts';
import type { AlertLevel } from '../../../../src/report/watch/agent-alert.ts';
import type { NotChecked, WatchNotice } from '../../../../src/report/watch/watch-notice.ts';
import type { RememberedAlert } from '../../../../src/ports/alert-store.ts';

const COMMAND: WayIn = { kind: 'command', command: 'agentwhy report --open' };
const words = new NoticeWordsRenderer(COMMAND);
const turn = (found: readonly RememberedAlert[]): string => turnWords(found, COMMAND);
const type = new Redactor('test').term('general-purpose');
const remembered = (level: string, count = 1): RememberedAlert[] =>
  Array.from({ length: count }, (_, index) => ({ agentId: `${level}-${index}`, level, words: `${level} ${index}` }));

const alert = (level: AlertLevel, filesReached: number | undefined, refusedAttempts: number): WatchNotice => ({
  kind: 'alert',
  alert: { level, type, refusedAttempts, ...(filesReached === undefined ? {} : { filesReached }) },
});

// R15, on the user's screenshot of B4f: a macOS notification cuts the words, and the command to run comes last.
test('every notice fits what a notification shows, with the command to run at its end', () => {
  const notices: WatchNotice[] = [
    alert('value', 12, 3),
    alert('value', undefined, 12),
    alert('reached', 12, 3),
    alert('reached', undefined, 0),
    alert('refused', undefined, 1),
    alert('refused', undefined, 12),
    ...(['arguments', 'input', 'policy', 'session', 'agent-not-found'] as NotChecked[]).map(
      (reason): WatchNotice => ({ kind: 'not-checked', reason }),
    ),
  ];
  // Not a finding, so it does not end in `Details:`; held to the same budget all the same.
  assert.ok(words.render({ kind: 'preferences-unusable' }).length <= NOTICE_BUDGET);
  // `when-an-agent-finishes` R4a: a helper that left no record is not in the report either, so it sends no one there.
  for (const lang of ['en', 'pl', 'de'] as const) {
    const noRecord = words.render({ kind: 'no-record', lang });
    assert.ok(noRecord.length <= NOTICE_BUDGET, `${noRecord.length} characters: ${noRecord}`);
    assert.ok(noRecord !== '' && !noRecord.includes('Details') && !noRecord.includes('Szczegóły'), noRecord);
  }
  assert.match(words.render({ kind: 'no-record', lang: 'pl' }), /^Zakończył się pomocnik, który nie zostawił zapisu/);
  // `the-chat-says-what-the-report-says` §5, `told`: a read the person allowed, with nothing to do and the details last.
  for (const lang of ['en', 'pl', 'de'] as const) {
    const told = words.render({ kind: 'told', lang });
    assert.ok(told.length <= NOTICE_BUDGET, `${told.length} characters: ${told}`);
    assert.ok(told.endsWith(': agentwhy report --open') && !told.includes('ROTATE'), told);
  }
  // S8, §5: what a read file held, in agentwhy's voice and the person's language, what to do before the command (S8),
  // and no data said as a key (S10).
  for (const lang of ['en', 'pl', 'de'] as const) {
    for (const what of ['keys', 'template', 'data'] as const) {
      const read = words.render({ kind: 'read', what, lang });
      assert.ok(read.length <= NOTICE_BUDGET, `${read.length} characters: ${read}`);
      assert.ok(read.endsWith(': agentwhy report --open') && !/ROTATE|CHECK|protected|value/.test(read), read);
    }
    assert.ok(!/key|Klucz|Schlüssel|change|zmień|ändere/i.test(words.render({ kind: 'read', what: 'data', lang })), lang);
  }
  assert.equal(words.render({ kind: 'read', what: 'keys', lang: 'pl' }),
    'Pilnuję twoich prywatnych plików. Klucz z jednego z nich jest teraz w tej rozmowie — zmień go. Szczegóły: agentwhy report --open');

  for (const notice of notices) {
    const text = words.render(notice);
    assert.ok(text.length <= NOTICE_BUDGET, `${text.length} characters: ${text}`);
    assert.ok(text.endsWith('Details: agentwhy report --open'), text);
  }
});

// The action comes first, in the words `check` uses for the same two cases: a notice arrives in a frame this project
// does not draw - grey italics under a reply - and what is read first has to be what to do.
test('a value and a reach are each said in few words, what to do first, and a refusal left to the report', () => {
  assert.equal(
    words.render(alert('value', 1, 1)),
    'ROTATE: general-purpose agent wrote a value from a protected file; its answer may carry it. 1 file reached. Details: agentwhy report --open',
  );
  assert.equal(
    words.render(alert('reached', undefined, 0)),
    'CHECK: general-purpose agent reached protected files; no value found in its messages. Details: agentwhy report --open',
  );
  assert.equal(words.render({ kind: 'quiet' }), '');
});

// R2 and R3: the level a person can ask for, said as news. A rule held, so the words ask for nothing and name no one.
test('a refusal is said as good news, with the rule as its subject', () => {
  assert.equal(
    words.render(alert('refused', undefined, 2)),
    'NOTE: a rule refused 2 attempts at protected files; nothing was reached. Details: agentwhy report --open',
  );
  assert.equal(
    words.render(alert('refused', undefined, 1)),
    'NOTE: a rule refused 1 attempt at protected files; nothing was reached. Details: agentwhy report --open',
  );
});

/*
 * A refused agent reached nothing, so a turn that holds one must not count it among the agents that did. The line
 * that would be wrong here is the one that matters most: "3 agents reached protected files" about two refusals.
 */
test('a turn counts what was reached apart from what was refused', () => {
  assert.equal(
    turn(remembered('refused', 3)),
    'NOTE: a rule refused attempts by 3 agents; nothing was reached. Details: agentwhy report --open',
  );
  assert.equal(
    turn([...remembered('refused', 2), ...remembered('reached', 1)]),
    'CHECK: 1 agent reached protected files; no value found in their messages. Details: agentwhy report --open',
  );
  assert.equal(
    turn([...remembered('refused', 2), ...remembered('value', 2)]),
    'ROTATE: 2 agents wrote a value from a protected file; their answers may carry it. Details: agentwhy report --open',
  );
  assert.equal(
    turn([...remembered('refused', 1), ...remembered('value', 1), ...remembered('reached', 1)]),
    'ROTATE: 2 agents reached protected files, 1 wrote a value from one. Details: agentwhy report --open',
  );
});

// `.ai/specs/2026-10-01-who-stopped-it.md` WS5: a rule is named only where a rule refused them all.
test('an attempt auto mode or the person stopped is said as stopped, by nobody\'s rule', () => {
  const stopped = (refusedAttempts: number): WatchNotice => ({
    kind: 'alert',
    alert: { level: 'refused', type, refusedAttempts, refusedByOthers: { reviewer: 1, person: 0 } },
  });

  assert.equal(words.render(alert('refused', undefined, 2)), 'NOTE: a rule refused 2 attempts at protected files; nothing was reached. Details: agentwhy report --open');
  assert.equal(words.render(stopped(1)), 'NOTE: 1 attempt at protected files was stopped; nothing was reached. Details: agentwhy report --open');
  assert.equal(words.render(stopped(3)), 'NOTE: 3 attempts at protected files were stopped; nothing was reached. Details: agentwhy report --open');
  assert.ok(words.render(stopped(12)).length <= NOTICE_BUDGET);
  assert.equal(
    words.render({ kind: 'alert', alert: { level: 'refused', type, refusedAttempts: 2, refusedByOthers: { reviewer: 0, person: 0, check: 2 } } }),
    'NOTE: 2 attempts at protected files were stopped; nothing was reached. Details: agentwhy report --open',
    'WS9: a check of no named owner is no rule',
  );

  const [first, second] = remembered('refused', 2);
  assert.ok(first !== undefined && second !== undefined);
  assert.equal(
    turn([first, { ...second, notByRule: true }]),
    'NOTE: attempts by 2 agents at protected files were stopped; nothing was reached. Details: agentwhy report --open',
  );
});

test('a turn that could check nothing says so, and one that checked some says both', () => {
  assert.equal(
    turn(remembered('not-checked', 2)),
    'CHECK: 2 agents could not be checked. Details: agentwhy report --open',
  );
  assert.equal(
    turn([...remembered('refused', 2), ...remembered('not-checked', 1)]),
    'NOTE: a rule refused attempts by 2 agents; nothing was reached; 1 agent could not be checked. Details: agentwhy report --open',
  );
});

/*
 * the-agent-tells-you R29: the clean lines, in each language the page is written in, each held to the budget a
 * notification shows. A finding from an earlier turn keeps the command to run at its end.
 */
test('a clean turn is said in each language, within the budget, with the details last where there is something to see', () => {
  const none = { values: 0, reached: 0 };
  for (const lang of ['en', 'pl', 'de'] as const) {
    const lines = [
      words.render({ kind: 'clean', first: true, counts: none, lang }),
      words.render({ kind: 'clean', first: false, counts: none, lang }),
      words.render({ kind: 'clean', first: false, counts: { values: 23, reached: 0 }, lang }),
      words.render({ kind: 'clean', first: false, counts: { values: 0, reached: 12 }, lang }),
      words.render({ kind: 'clean', first: false, counts: { values: 0, reached: 0, told: 24 }, lang }),
    ];
    for (const text of lines) assert.ok(text.length <= NOTICE_BUDGET, `${text.length} characters: ${text}`);
    assert.ok(lines[0]?.startsWith('✓') && lines[1]?.startsWith('✓'), lang);
    for (const earlier of lines.slice(2)) assert.ok(earlier.endsWith(': agentwhy report --open'), `${lang}: ${earlier}`);
  }
});

/*
 * `2026-11-05-a-key-in-what-it-read.md` KR11: where the project hides keys, the first quiet line says what its tools returned of
 * keys - a key the AI read first, with where to look, else the keys hidden - and without them it is the line it was (KR10).
 */
test('the request for a key read counts the keys it speaks of', () => {
  assert.match(cleanInstruction({ hidden: 0, read: 1 }), /but a key that agentwhy recognises reached you .* so if it is real they should make a new one where/);
  assert.match(cleanInstruction({ hidden: 1, read: 2 }), /but 2 keys that agentwhy recognises reached you .* hide, and agentwhy hid another from you\. .* so if any is real they should make new ones where/);
  assert.match(cleanInstruction({ hidden: 2, read: 0 }), /and it hid 2 keys from you\. Do not ask anything/);
  assert.equal(cleanInstruction({ hidden: 0, read: 0 }), cleanInstruction(), 'no key, the request it was');
});

test('the first quiet line says the keys hidden, or a key read first, in each language within the budget', () => {
  const none = { values: 0, reached: 0 };
  const first = (lang: 'en' | 'pl' | 'de', keys?: { hidden: number; read: number }): string =>
    words.render({ kind: 'clean', first: true, counts: none, lang, ...(keys === undefined ? {} : { keys }) });
  for (const lang of ['en', 'pl', 'de'] as const) {
    for (const count of [1, 2, 5, 22, 112]) {
      for (const keys of [{ hidden: count, read: 0 }, { hidden: 0, read: count }, { hidden: count, read: count }]) {
        const text = first(lang, keys);
        assert.ok(text.length <= NOTICE_BUDGET, `${text.length} characters: ${text}`);
        if (keys.read > 0) assert.ok(text.endsWith(': agentwhy report --open') && !text.startsWith('✓'), `${lang}: ${text}`);
        else assert.ok(text.startsWith('✓') && !text.includes('agentwhy report'), `${lang}: ${text}`);
      }
    }
    assert.equal(first(lang, { hidden: 0, read: 0 }), first(lang), `${lang}: no key, the line it was`);
  }
  assert.equal(first('en', { hidden: 2, read: 0 }), "✓ So far your AI hasn't opened any private files, and I hid 2 keys from it. I'm keeping watch.");
  assert.equal(first('en', { hidden: 3, read: 1 }), "So far your AI hasn't opened any private files, but it read a key in a tool's result. Details: agentwhy report --open");
  assert.equal(first('pl', { hidden: 1, read: 0 }), '✓ Jak dotąd AI nie otworzyło żadnego prywatnego pliku, a ja ukryłem przed nim klucz. Pilnuję dalej.');
  assert.match(first('pl', { hidden: 0, read: 2 }), /ale przeczytało 2 klucze w wyniku narzędzia\./);
  assert.match(first('pl', { hidden: 5, read: 0 }), /ukryłem przed nim 5 kluczy\./);
  assert.match(first('de', { hidden: 1, read: 0 }), /und ich habe einen Schlüssel vor ihr verborgen\./);
  // Only the first line: a later one says this turn, and one over an earlier finding says that finding.
  assert.equal(words.render({ kind: 'clean', first: false, counts: none, lang: 'en', keys: { hidden: 2, read: 1 } }), "✓ Your AI didn't open any private files in this reply.");
  assert.match(words.render({ kind: 'clean', first: true, counts: { values: 1, reached: 0 }, lang: 'en', keys: { hidden: 0, read: 1 } }), /^Nothing new now\. Earlier in this chat your AI read a key from a private file\./);
});

test('Polish counts the way Polish does: 2-4 and 22-24 one way, 5-21 and 12-14 the other', () => {
  const said = (values: number): string => words.render({ kind: 'clean', first: false, counts: { values, reached: 0 }, lang: 'pl' });

  assert.match(said(1), /przeczytało klucz z/);
  assert.match(said(3), /przeczytało 3 klucze z/);
  assert.match(said(5), /przeczytało 5 kluczy z/);
  assert.match(said(12), /przeczytało 12 kluczy z/);
  assert.match(said(22), /przeczytało 22 klucze z/);
});

// S1: private data read earlier is said as data, after a key and before a file only opened.
test('an earlier read of private data is said as data, never as a key', () => {
  const earlier = (counts: { values: number; reached: number; data?: number }): string => words.render({ kind: 'clean', first: false, counts, lang: 'en' });

  assert.match(earlier({ values: 0, reached: 1, data: 1 }), /Earlier in this chat your AI read private data from a private file\./);
  assert.match(earlier({ values: 0, reached: 0, data: 3 }), /read private data from 3 private files\./);
  assert.match(earlier({ values: 1, reached: 0, data: 1 }), /read a key/, 'a key still said first');
  assert.match(words.render({ kind: 'clean', first: false, counts: { values: 0, reached: 0, data: 1 }, lang: 'pl' }), /prywatne dane z prywatnego pliku\./);
});

// F57a: a read the person allowed is never said as a key, and Polish agrees the allowing with the count too.
test('an earlier read the person allowed is said as allowed', () => {
  const told = (count: number, lang: 'en' | 'pl'): string => words.render({ kind: 'clean', first: false, counts: { values: 0, reached: 0, told: count }, lang });

  assert.match(told(1, 'en'), /Earlier in this chat your AI read a private file you let it read\./);
  assert.match(told(1, 'pl'), /przeczytało prywatny plik, na który mu pozwoliłeś\./);
  assert.match(told(3, 'pl'), /przeczytało 3 prywatne pliki, na które mu pozwoliłeś\./);
  assert.match(words.render({ kind: 'clean', first: false, counts: { values: 1, reached: 0, told: 1 }, lang: 'en' }), /read a key/, 'a key still said first');
});

// S20 `name`, found by the maintainer on 2026-10-10: a search that listed a blocked file's name was said as "CHECK: This
// conversation reached 1 protected file", beside a row that said only its name was seen. Said as the row says it, with
// nothing to do, in each language, within the budget.
test('names seen alone are said as names, with nothing to do, in each language and within the budget', () => {
  assert.equal(words.render({ kind: 'names', count: 1, lang: 'en' }),
    'I keep watch over your private files. Your AI only saw the name of one of them — nothing to do. Details: agentwhy report --open');
  assert.equal(words.render({ kind: 'names', count: 4, lang: 'pl' }),
    'Pilnuję twoich prywatnych plików. AI widziało tylko nazwy 4 z nich — nic nie trzeba robić. Szczegóły: agentwhy report --open');
  assert.equal(words.render({ kind: 'names', count: 4, lang: 'de' }),
    'Ich passe auf deine privaten Dateien auf. Deine KI hat nur die Namen von 4 davon gesehen — nichts zu tun. Details: agentwhy report --open');
  for (const lang of ['en', 'pl', 'de'] as const) {
    for (const count of [1, 2, 128]) {
      const text = words.render({ kind: 'names', count, lang });
      assert.ok(text.length <= NOTICE_BUDGET, `${text.length} characters: ${text}`);
      assert.ok(!/CHECK|reached|opened|otworzy|geöffnet/.test(text), text);
    }
  }
});

test('a turn counts an agent that saw names alone apart from one that reached a file', () => {
  const named = (count: number): RememberedAlert[] =>
    Array.from({ length: count }, (_, index) => ({ agentId: `named-${index}`, level: 'reached', words: `named ${index}`, named: true }));
  assert.equal(
    turn([...named(1), ...remembered('not-checked', 1)]),
    'NOTE: 1 agent only saw the names of protected files; nothing to do; 1 agent could not be checked. Details: agentwhy report --open',
  );
  assert.equal(
    turn([...named(2), ...remembered('reached', 1)]),
    'CHECK: 1 agent reached protected files; no value found in their messages. Details: agentwhy report --open',
    'a file reached outranks names, and the names go unsaid as the refusals do',
  );
});

// 2026-10-10, the maintainer ("A"): a rule kept the conversation from a protected file, and it reached no more - said as
// its row says it, "Stopped", in agentwhy's voice as the one that kept it, in each language and within the budget.
test('a stop is said as agentwhy keeping the file from the AI, with nothing to do, in each language', () => {
  assert.equal(words.render({ kind: 'stopped', count: 1, lang: 'en' }),
    'I keep watch over your private files. I kept your AI from reading one of them — nothing to do. Details: agentwhy report --open');
  assert.equal(words.render({ kind: 'stopped', count: 1, lang: 'pl' }),
    'Pilnuję twoich prywatnych plików. Nie pozwoliłem AI odczytać jednego z nich — nic nie trzeba robić. Szczegóły: agentwhy report --open');
  assert.equal(words.render({ kind: 'stopped', count: 3, lang: 'de' }),
    'Ich passe auf deine privaten Dateien auf. Ich habe deine KI daran gehindert, 3 davon zu lesen — nichts zu tun. Details: agentwhy report --open');
  for (const lang of ['en', 'pl', 'de'] as const) {
    for (const count of [1, 2, 128]) {
      const text = words.render({ kind: 'stopped', count, lang });
      assert.ok(text.length <= NOTICE_BUDGET, `${text.length} characters: ${text}`);
    }
  }
});

// `a-helper-read-is-said` HRB3, the maintainer's terminal of 2026-10-11: a helper read a tracked lesson and another agent
// kept no record, and the line said "CHECK: 1 agent reached protected files; no value found in their messages; 1 agent
// could not be checked" - the told read counted as a finding.
test('a told read is never counted as a reach: said in its own words beside what could not be checked', () => {
  const told: RememberedAlert = { agentId: 'own', level: 'reached', words: words.render({ kind: 'told', lang: 'pl' }), told: true };
  const noRecord: RememberedAlert = { agentId: 'not-checked:no-record', level: 'not-checked', words: words.render({ kind: 'no-record', lang: 'pl' }) };
  assert.equal(turn([told, noRecord]), `${noRecord.words} ${told.words}`);
  assert.equal(
    turn([told, ...remembered('not-checked', 2)]),
    `CHECK: 2 agents could not be checked. ${told.words}`,
    'the command to run is said once, at the end',
  );
  assert.equal(turn([told, told]), told.words);
  // Beside another agent's finding, the finding alone: never "Nothing to do" over it, and the told read never counted.
  assert.equal(turn([told, ...remembered('reached', 1)]), 'reached 0');
  assert.equal(
    turn([told, ...remembered('reached', 1), ...remembered('not-checked', 1)]),
    'CHECK: 1 agent reached protected files; no value found in their messages; 1 agent could not be checked. Details: agentwhy report --open',
  );
});

// `agentwhy-as-a-plugin.md` APO7: the plugin's copy names the report as the plugin opens it, in every language, and
// changes nothing else - the words stay within what a notification shows.
test('in the plugin, every notice that sends the reader to the report names /agentwhy:report, and only that changes', () => {
  const plugin = new NoticeWordsRenderer({ kind: 'plugin' });
  const notices: WatchNotice[] = [
    alert('value', 2, 0), alert('reached', 1, 0), alert('refused', undefined, 1),
    { kind: 'not-checked', reason: 'session' },
    ...(['en', 'pl', 'de'] as const).flatMap((lang): WatchNotice[] => [
      { kind: 'read', what: 'keys', lang }, { kind: 'read', what: 'data', lang }, { kind: 'names', count: 2, lang },
      { kind: 'stopped', count: 1, lang }, { kind: 'told', lang },
    ]),
  ];
  for (const notice of notices) {
    const said = words.render(notice);
    const inPlugin = plugin.render(notice);
    assert.ok(said.includes('agentwhy report --open'), said);
    assert.equal(inPlugin, said.replaceAll('agentwhy report --open', '/agentwhy:report'));
    assert.ok(inPlugin.length <= NOTICE_BUDGET, `${inPlugin.length} characters: ${inPlugin}`);
  }
  assert.equal(plugin.render({ kind: 'no-record', lang: 'en' }), words.render({ kind: 'no-record', lang: 'en' }), 'a notice with no report to send to is unchanged');
  // Review of 2026-10-24: the choices are changed in Settings, which the plugin's report opens - not with a command.
  assert.equal(plugin.render({ kind: 'preferences-unusable' }), "Your notification choices could not be read, so agentwhy's own are in use. See Settings: /agentwhy:report");
  assert.ok(plugin.render({ kind: 'preferences-unusable' }).length <= NOTICE_BUDGET);
});

// `2026-11-24-open-agentwhy-from-the-chat.md` RO7, RO8: every line names the one way in that works where it is said.
const LANGS = ['en', 'pl', 'de'] as const;
const PHRASE: Readonly<Record<(typeof LANGS)[number], string>> = { en: 'write "open agentwhy"', pl: 'napisz „otwórz agentwhy”', de: 'schreib „öffne agentwhy“' };
const NOTHING_SO_FAR = { values: 0, reached: 0 };
const sending = (lang: (typeof LANGS)[number]): WatchNotice[] => [
  ...(['keys', 'template', 'data'] as const).map((what): WatchNotice => ({ kind: 'read', what, lang })),
  { kind: 'names', count: 1, lang }, { kind: 'names', count: 4, lang }, { kind: 'stopped', count: 1, lang }, { kind: 'stopped', count: 12, lang }, { kind: 'told', lang },
  { kind: 'clean', first: true, counts: { values: 1, reached: 0 }, lang }, { kind: 'clean', first: false, counts: { values: 0, reached: 2 }, lang },
  { kind: 'clean', first: true, counts: NOTHING_SO_FAR, lang, keys: { hidden: 0, read: 2 } },
];

test('RO8: where the phrase works, every line that sends the reader to the report says it, in their language and the budget', () => {
  const phrase = new NoticeWordsRenderer({ kind: 'phrase' });
  for (const lang of LANGS) {
    for (const notice of sending(lang)) {
      const said = phrase.render(notice);
      assert.ok(said.endsWith(PHRASE[lang]), said);
      assert.ok(said.length <= NOTICE_BUDGET, `${said.length} characters: ${said}`);
    }
  }
  for (const notice of [alert('value', 12, 3), alert('reached', 12, 3), alert('refused', undefined, 12)]) {
    assert.ok(phrase.render(notice).endsWith(`Details: ${PHRASE.en}`) && phrase.render(notice).length <= NOTICE_BUDGET);
  }
  assert.ok(turnWords([...remembered('reached', 2), ...remembered('not-checked', 1)], { kind: 'phrase' }).endsWith(`Details: ${PHRASE.en}`));
  assert.equal(phrase.render({ kind: 'preferences-unusable' }), 'Your notification choices could not be read, so agentwhy\'s own are in use. See Settings: write "open agentwhy"');
});

test('RO7: where no way in is known to work, no line names one, and each is a whole sentence', () => {
  const none = new NoticeWordsRenderer({ kind: 'none' });
  for (const lang of LANGS) {
    for (const notice of sending(lang)) {
      const said = none.render(notice);
      assert.ok(said.endsWith('.'), said);
      assert.doesNotMatch(said, /Details|Szczegóły|Was tun|agentwhy/, said);
    }
  }
  assert.doesNotMatch(none.render(alert('value', 2, 0)), /Details/);
  assert.ok(none.render({ kind: 'preferences-unusable' }).endsWith('are in use.'));
});

test('RO7: a command is the one this hook is run with', () => {
  const npx = new NoticeWordsRenderer({ kind: 'command', command: 'npx @agentwhy/cli@0.10.0' });
  assert.equal(npx.render({ kind: 'told', lang: 'en' }), 'I keep watch over your private files. Your AI read one you let it read. Nothing to do. Details: npx @agentwhy/cli@0.10.0');
  assert.ok(npx.render({ kind: 'preferences-unusable' }).endsWith('See: npx @agentwhy/cli@0.10.0 notify'));
  for (const lang of LANGS) for (const notice of sending(lang)) assert.ok(npx.render(notice).length <= NOTICE_BUDGET, npx.render(notice));
});

test('RO8: the first quiet line says how to see the page, letter for letter', () => {
  const first = (wayIn: WayIn, lang: (typeof LANGS)[number]): string => new NoticeWordsRenderer(wayIn).render({ kind: 'clean', first: true, counts: NOTHING_SO_FAR, lang });
  assert.equal(first({ kind: 'phrase' }, 'en'), '✓ So far your AI hasn\'t opened any private files. I\'m keeping watch. To see my page, write "open agentwhy".');
  assert.equal(first({ kind: 'phrase' }, 'pl'), '✓ Jak dotąd AI nie otworzyło żadnego prywatnego pliku. Pilnuję dalej. Żeby zobaczyć moją stronę, napisz „otwórz agentwhy”.');
  assert.equal(first({ kind: 'phrase' }, 'de'), '✓ Bisher hat deine KI keine private Datei geöffnet. Ich passe weiter auf. Meine Seite siehst du mit „öffne agentwhy“.');
  assert.equal(first({ kind: 'plugin' }, 'en'), '✓ So far your AI hasn\'t opened any private files. I\'m keeping watch. To see my page, write /agentwhy:report.');
  for (const wayIn of [COMMAND, { kind: 'none' }] as const) assert.equal(first(wayIn, 'en'), '✓ So far your AI hasn\'t opened any private files. I\'m keeping watch.');
  const hidden = new NoticeWordsRenderer({ kind: 'phrase' }).render({ kind: 'clean', first: true, counts: NOTHING_SO_FAR, lang: 'en', keys: { hidden: 2, read: 0 } });
  assert.ok(hidden.endsWith('I\'m keeping watch. To see my page, write "open agentwhy".'), hidden);
  const later = new NoticeWordsRenderer({ kind: 'phrase' }).render({ kind: 'clean', first: false, counts: NOTHING_SO_FAR, lang: 'en' });
  assert.equal(later, "✓ Your AI didn't open any private files in this reply.", 'said once a session');
});

test('RO8: the agent is asked to say the phrase on the first quiet turn, and only where it works', () => {
  for (const keys of [undefined, { hidden: 2, read: 0 }, { hidden: 1, read: 2 }]) {
    assert.match(cleanInstruction(keys, true), /"open agentwhy".*"otwórz agentwhy".*"öffne agentwhy"/);
    assert.doesNotMatch(cleanInstruction(keys), /open agentwhy/);
    assert.equal(cleanInstruction(keys, false), cleanInstruction(keys));
  }
});

// `2026-11-25-update-agentwhy-from-the-chat.md` UF9: a person learns *update agentwhy* on the setup's Done and in Settings alone -
// no chat line gains it, in any language it is answered in.
test('UF9: no chat line names update agentwhy - neither the line nor the agent\'s own sentence', () => {
  for (const file of ['notice-words.ts', 'instruction-words.ts']) {
    const source = readFileSync(new URL('../../../../src/report/watch/render/' + file, import.meta.url), 'utf8').normalize('NFC').toLowerCase().replaceAll('\u00a0', ' ');
    for (const phrase of ['update agentwhy', 'upgrade agentwhy', 'zaktualizuj agentwhy', 'uaktualnij agentwhy', 'aktualisiere agentwhy']) {
      assert.ok(!source.includes(phrase), file + ': ' + phrase);
    }
  }
});
