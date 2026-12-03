// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { pageShell } from '../../../../src/report/render/ui/page-shell.ts';
import { POPUP_SCRIPT } from '../../../../src/report/render/ui/popup.ts';
import { goneNotice, pluginUpdateNotice, updateNotice, UPDATE_NOTICE_SCRIPT, UPDATE_NOTICE_STYLE } from '../../../../src/report/render/ui/update-notice.ts';
import { pageNotice } from '../../../../src/report/start/page-notice.ts';
import type { SessionIndex } from '../../../../src/report/start/session-index.ts';

// `nothing-updates-by-itself` U5, U6: every word it can say, in each language, with both releases.
test('the notice says the release the project runs and the one ready, in every language, and its window says the same', () => {
  const html = updateNotice({ from: '0.2.0', to: '0.3.0', shared: false, moves: 'version' });

  for (const words of [
    'A new version of agentwhy is ready', 'Nowa wersja agentwhy jest gotowa', 'Eine neue Version von agentwhy ist bereit',
    'This project still uses 0.2.0.', 'Ten projekt nadal używa wersji 0.2.0.', 'Dieses Projekt nutzt noch 0.2.0.',
    'Update to 0.3.0', 'Zaktualizuj do 0.3.0', 'Auf 0.3.0 aktualisieren',
    'Not now', 'Nie teraz', 'Nicht jetzt',
    'Update agentwhy in this project?', 'Your AI’s next reply is checked by 0.3.0. Nothing else in your settings changes.',
  ]) {
    assert.ok(html.includes(words), words);
  }
  assert.match(html, /<button type="button" class="pill pill-light pill-md"[^>]* data-popup-open="upd-confirm"/, 'Update is the light pill, and opens the window (UD2)');
  assert.match(html, /<dialog[^>]*id="upd-confirm"/);
  assert.match(html, /<span class="upd-ver">0\.2\.0<\/span>.*<span class="upd-ver upd-ver-new">0\.3\.0<\/span>/);
  assert.doesNotMatch(html, /pill-primary/, 'the page already has its one coral button');
});

test('where the hooks run from the shared file, the notice and its window say it is for everyone on the project', () => {
  const html = updateNotice({ from: '0.2.0', to: '0.3.0', shared: true, moves: 'version' });
  assert.ok(html.includes('Everyone who works on this project still uses 0.2.0.'));
  assert.ok(html.includes('for everyone on this project once they have your change'));
  assert.ok(!html.includes('This project still uses 0.2.0.'));
});

// U10: with no script, as a file, or once the server has gone, the command a terminal runs, and no dead buttons.
test('without a script the notice shows the command a terminal runs, and hides what only a script can work', () => {
  const html = updateNotice({ from: '0.2.0', to: '0.3.0', shared: false, moves: 'version' });
  assert.ok(html.includes('<code data-upd-line>npx @agentwhy/cli@0.3.0 init --update</code>'));
  assert.match(UPDATE_NOTICE_STYLE, /html:not\(\.js\) \.upd-actions,html:not\(\.js\) \.upd-card>\.close,html:not\(\.js\) \[data-upd-copy\]\{display:none\}/);
  assert.match(UPDATE_NOTICE_STYLE, /html:not\(\.js\) \.upd-command\{display:block\}/);
  assert.match(UPDATE_NOTICE_SCRIPT, /if \(!served\) asCommand\(\);/);
  assert.match(UPDATE_NOTICE_SCRIPT, /data-live-stopped/, 'a server that goes while the page is open turns the buttons into the command');
});

test('the shell brings what the notice is made of only where a page passes one, and each piece once', () => {
  const page = { title: 'conv.title', policy: '', styles: [], scripts: [POPUP_SCRIPT], main: '<p>page</p>' };
  const plain = pageShell(page);
  const noticed = pageShell({ ...page, notice: updateNotice({ from: '0.2.0', to: '0.3.0', shared: false, moves: 'version' }) });

  assert.ok(!plain.includes('data-update-notice') && !plain.includes(UPDATE_NOTICE_STYLE));
  assert.ok(noticed.includes('data-update-notice') && noticed.includes(UPDATE_NOTICE_STYLE) && noticed.includes(UPDATE_NOTICE_SCRIPT));
  assert.equal(noticed.split(POPUP_SCRIPT).length - 1, 1, 'the popup script a page already has is not added twice');
  assert.ok(noticed.indexOf('data-update-notice') < noticed.indexOf('<div class="shell">'), 'drawn over the content, not inside it');
});

// `agentwhy-as-a-plugin.md` AP13: the plugin older than the project's hooks - where it is updated, and nothing that writes.
test('AP13: the plugin\'s notice says where the plugin is updated, in every language, and offers no command and no update', () => {
  const html = pluginUpdateNotice({ running: '0.4.2', newer: '0.5.0' });
  for (const words of [
    'A newer agentwhy is out', 'Jest nowsze agentwhy', 'Ein neueres agentwhy ist da',
    'This project uses 0.5.0, and the agentwhy plugin is still 0.4.2. Update it in Claude Code: the Plugins window in the desktop app, or /plugin in a terminal.',
    'Ten projekt używa 0.5.0, a wtyczka agentwhy to wciąż 0.4.2. Zaktualizujesz ją w Claude Code: okno Plugins w aplikacji na komputerze albo /plugin w terminalu.',
    'Dieses Projekt nutzt 0.5.0, das agentwhy-Plugin ist noch 0.4.2. In Claude Code aktualisieren: das Plugins-Fenster in der Desktop-App oder /plugin im Terminal.',
    'Not now', 'Nie teraz', 'Nicht jetzt',
  ]) {
    assert.ok(html.includes(words), words);
  }
  assert.match(html, /<aside class="upd" data-update-notice data-update-to="0\.5\.0"/, 'Not now is kept for the run, as U9\'s');
  assert.doesNotMatch(html, /npx|data-upd-update|data-upd-confirm|<dialog|data-upd-line/, 'no command, no button that writes, no window');
});

// `2026-11-25-what-a-hook-runs.md` WR9: the hooks run this release through npx, where agentwhy can keep its own copy - said in
// words of its own, in every language; no version moves, so none is drawn as moving.
test('a form to move says agentwhy can run its own copy here, in every language, and draws no version moving', () => {
  const html = updateNotice({ from: '0.11.0', to: '0.11.0', shared: false, moves: 'form' });
  for (const words of [
    'An update for agentwhy is ready', 'Aktualizacja agentwhy jest gotowa', 'Ein Update für agentwhy ist bereit',
    'agentwhy can run its own copy here, kept in your home folder.',
    'agentwhy może tu uruchamiać własną kopię, trzymaną w folderze domowym.',
    'agentwhy kann hier seine eigene Kopie ausführen, die in deinem Home-Ordner liegt.',
    'Update', 'Zaktualizuj', 'Aktualisieren',
    'Update agentwhy in this project?', 'Your AI’s next reply is checked by 0.11.0. Nothing else in your settings changes.',
  ]) {
    assert.ok(html.includes(words), words);
  }
  assert.ok(!html.includes('A new version of agentwhy is ready') && !html.includes('still uses'), 'no new version is said');
  assert.ok(!html.includes('Update to 0.11.0'));
  assert.doesNotMatch(html, /upd-arrow/, 'no version drawn as moving');
  assert.match(html, /<span class="upd-ver upd-ver-new">0\.11\.0<\/span>/);
  assert.ok(html.includes('<code data-upd-line>npx @agentwhy/cli@0.11.0 init --update</code>'), 'the command a terminal runs, as before (U10)');
  assert.match(html, /data-popup-open="upd-confirm"/);
});

// The coordinator's ruling on WR9: the window says what the Update writes - this project, the person's own Claude Code settings
// for every project, Codex's where agentwhy's check is - and "Nothing else in your settings changes" only where it is still true.
test('where the update writes outside the project, its window lists every place, in every language, and claims nothing more', () => {
  const html = updateNotice({ from: '0.10.0', to: '0.11.0', shared: false, moves: 'version', places: ['computer', 'project', 'shared', 'codex'] });
  for (const words of [
    'Update agentwhy?', 'Zaktualizować agentwhy?', 'agentwhy aktualisieren?',
    'Your AI’s next reply is checked by 0.11.0. agentwhy changes only what it wrote itself, here:',
    'Następną odpowiedź twojego AI sprawdzi wersja 0.11.0. agentwhy zmienia tylko to, co samo zapisało – tutaj:',
    'Die nächste Antwort deiner KI prüft 0.11.0. agentwhy ändert nur, was es selbst geschrieben hat – hier:',
    'your own Claude Code settings, which every project uses', 'twoje własne ustawienia Claude Code, z których korzysta każdy projekt', 'deine eigenen Claude-Code-Einstellungen, die jedes Projekt nutzt',
    'this project’s settings', 'ustawienia tego projektu', 'die Einstellungen dieses Projekts',
    'this project’s shared settings, for everyone on it once they have your change',
    'wspólne ustawienia tego projektu – u wszystkich, gdy dostaną twoją zmianę',
    'die gemeinsamen Einstellungen dieses Projekts – für alle, sobald sie deine Änderung haben',
    'your own Codex settings, where agentwhy’s check is', 'twoje własne ustawienia Codexa, gdzie jest kontrola agentwhy', 'deine eigenen Codex-Einstellungen, in denen die Kontrolle von agentwhy steht',
  ]) {
    assert.ok(html.includes(words), words);
  }
  assert.ok(!html.includes('Nothing else in your settings changes'), 'no longer true');
  assert.ok(!html.includes('Update agentwhy in this project?'));
  assert.match(html, /<div class="cf-detail">[\s\S]*<ul>[\s\S]*<\/ul>/);
  const order = ['your own Claude Code settings', 'this project’s settings', 'this project’s shared settings', 'your own Codex settings'].map((words) => html.indexOf(words));
  assert.deepEqual([...order].sort((a, b) => a - b), order, 'in the order it writes them');

  const codexOnly = updateNotice({ from: '0.11.0', to: '0.11.0', shared: false, moves: 'form', places: ['codex'] });
  assert.ok(codexOnly.includes('your own Codex settings, where agentwhy’s check is') && !codexOnly.includes('this project’s settings'));
});

// The coordinator's ruling on WR9: an update that moved nothing says so and why - never "Updated."
test('an update that moved nothing says so with the reason, and is never drawn as done', () => {
  const html = updateNotice({ from: '0.11.0', to: '0.11.0', shared: false, moves: 'form' });
  for (const words of ['Nothing was changed.', 'Nic nie zostało zmienione.', 'Nichts wurde geändert.']) assert.ok(html.includes(words), words);
  assert.match(html, /<p class="upd-say upd-say-bad" data-upd-say="unchanged" hidden>[^]*<span data-upd-reason><\/span><\/p>/);
  assert.match(UPDATE_NOTICE_SCRIPT, /if \(answer\.unchanged\) \{[^}]*say\('unchanged'\)/, 'an unchanged answer is said, not drawn as done');
  assert.ok(UPDATE_NOTICE_SCRIPT.indexOf('answer.unchanged') < UPDATE_NOTICE_SCRIPT.indexOf("notice.dataset.state = 'done'"));
});

// `2026-11-25-what-a-hook-runs.md` WR10: a hook of the person's own runs a copy that is gone - said as a check that does not run,
// with Put it back behind one window that names every place it writes, in every language; the update's own write and script.
test('a copy that is gone: the check is said not to run, and Put it back opens a window naming what it writes, in every language', () => {
  const html = goneNotice({ places: ['computer', 'project', 'codex'], to: '0.11.0' });

  for (const words of [
    'agentwhy’s check isn’t running', 'Kontrola agentwhy nie działa', 'Die Kontrolle von agentwhy läuft nicht',
    'Put it back', 'Przywróć ją', 'Wiederherstellen',
    'Put agentwhy’s check back?', 'Przywrócić kontrolę agentwhy?', 'Kontrolle von agentwhy wiederherstellen?',
    'your own Claude Code settings, which every project uses', 'this project’s settings', 'your own Codex settings, where agentwhy’s check is',
    'Not now', 'Nie teraz', 'Nicht jetzt',
  ]) {
    assert.ok(html.includes(words), words);
  }
  assert.ok(!html.includes('this project’s shared settings'), 'a place it does not write is not named');
  assert.match(html, /data-update-notice/, 'drawn and worked as the update notice is');
  assert.match(html, /data-popup-open="upd-confirm"/);
  assert.match(html, /<dialog[^>]*id="upd-confirm"/);
  assert.match(html, /data-upd-confirm/);
  assert.ok(html.includes('<code data-upd-line>npx @agentwhy/cli@0.11.0 init --update</code>'), 'without a script, the command that puts it back');
  assert.doesNotMatch(html, /pill-primary/, 'the page already has its one coral button');
  assert.match(html, /upd-mark upd-mark-bad/, 'a problem, drawn in coral');
});

test('pageNotice: a copy that is gone comes before an update, and the computer\'s page draws neither', () => {
  const hooks = { gone: { places: ['project'], to: '0.11.0' }, behind: { from: '0.10.0', to: '0.11.0', shared: false, moves: 'version' } };
  const index = (scope?: 'computer') => ({ settings: { hooks }, ...(scope === undefined ? {} : { scope }) }) as unknown as SessionIndex;
  assert.match(pageNotice(index()).notice ?? '', /agentwhy’s check isn’t running/);
  assert.deepEqual(pageNotice(index('computer')), {});
});
