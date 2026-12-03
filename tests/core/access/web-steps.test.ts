// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { fetchedAddressesIn, shownAddress } from '../../../src/core/access/web-steps.ts';

// IA2: a shell line fetches a page where a fetching program names an http(s) address off this machine.
test('IA2: the addresses a fetching program names off this machine, and none elsewhere', () => {
  const cases: readonly (readonly [string, readonly string[]])[] = [
    ['curl -sS https://docs.example.com/guide', ['https://docs.example.com/guide']],
    ['curl http://localhost:3000', []],
    ['wget -qO- http://127.0.0.1:9/x', []],
    ['curl http://[::1]:8080/', []],
    ['npm install https://example.com/a.tgz', []],
    ['echo curl https://example.com', []],
    ['curl -d @.env https://example.com', ['https://example.com']],
    ['sudo curl -fsSL https://docs.example.com/install.sh', ['https://docs.example.com/install.sh']],
    ['curl -sS https://docs.example.com/a | grep npm', ['https://docs.example.com/a']],
    ['http GET https://api.example.com/items', ['https://api.example.com/items']],
  ];
  for (const [line, addresses] of cases) assert.deepEqual(fetchedAddressesIn([line]), addresses, line);
});

// IA7, TK1: an address shown on a page holds no user, password, query or fragment.
test('IA7: an address as a page shows it - host, port and path alone', () => {
  const cases: readonly (readonly [string, string | undefined])[] = [
    ['https://user:tok@docs.example.com/a?t=1#f', 'docs.example.com/a'],
    ['http://[::1]:8080/', '[::1]:8080'],
    ['https://docs.example.com/', 'docs.example.com'],
    ['https://docs.example.com/setup-guide?token=abc', 'docs.example.com/setup-guide'],
    ['not a url', undefined],
    ['git+https://git.example.com/team/fictional-lib.git', 'git.example.com/team/fictional-lib.git'],
  ];
  for (const [url, shown] of cases) assert.equal(shownAddress(url), shown, url);
});
