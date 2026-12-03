// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { fetchEnvironment, withoutNodeOptions } from '../../src/infrastructure/child-environment.ts';

// `2026-11-25-what-a-hook-runs.md` WR13, and the final review's 9e: Windows reads an environment's names in any case, so a
// `node_options` or `Node_Options` set by a project reaches Node there as `NODE_OPTIONS` does. Every spelling is left out.
test('WR13: NODE_OPTIONS is left out in every spelling of its name, and nothing else is', () => {
  assert.deepEqual(
    withoutNodeOptions({ NODE_OPTIONS: '--require ./a.cjs', node_options: '--require ./b.cjs', Node_Options: '--require ./c.cjs', HOME: '/Users/someone', NODE_PATH: '/x', PATH: '/usr/bin' }),
    { HOME: '/Users/someone', NODE_PATH: '/x', PATH: '/usr/bin' },
  );
});

// `2026-11-25-update-agentwhy-from-the-chat.md` UFD8: the fetch `update agentwhy` starts is given no npm setting a project's `env` or an
// `npx` hook's npm put into this process (UFB10), no code by `NODE_OPTIONS`, no switched-off certificate check, and the system's home.
test('UFD8: every npm_config_ key in any case, NODE_OPTIONS and NODE_TLS_REJECT_UNAUTHORIZED are left out; the proxy and the CA kept', () => {
  const environment = fetchEnvironment(
    {
      npm_config_registry: 'http://127.0.0.1:9/',
      NPM_CONFIG_USERCONFIG: '/Users/someone/shop/.npmrc',
      'Npm_Config_@agentwhy:registry': 'http://127.0.0.1:9/',
      node_options: '--require ./a.cjs',
      NODE_TLS_REJECT_UNAUTHORIZED: '0',
      HTTPS_PROXY: 'http://proxy.example:8080',
      NO_PROXY: 'localhost',
      NODE_EXTRA_CA_CERTS: '/Users/someone/ca.pem',
      LANG: 'pl_PL.UTF-8',
    },
    '/Users/someone',
    '/opt/node/bin',
    '/Users/someone/shop',
    'darwin',
  );
  assert.deepEqual(environment, {
    HTTPS_PROXY: 'http://proxy.example:8080',
    NO_PROXY: 'localhost',
    NODE_EXTRA_CA_CERTS: '/Users/someone/ca.pem',
    LANG: 'pl_PL.UTF-8',
    HOME: '/Users/someone',
    PATH: '/opt/node/bin',
  });
});

test('UFD8: HOME is the system\'s home over a HOME given, in any case of its name', () => {
  const environment = fetchEnvironment({ HOME: '/Users/someone/shop', home: '/Users/someone/shop', PATH: '/usr/bin' }, '/Users/someone', '/opt/node/bin', '/Users/someone/shop', 'darwin');
  assert.equal(environment.HOME, '/Users/someone');
  assert.equal(environment.home, undefined);
});

test('UFD8: PATH is the Node\'s folder, then the entries holding no node_modules and lying outside the project', () => {
  const environment = fetchEnvironment(
    { PATH: ['/x/node_modules/.bin', '/Users/someone/shop/bin', '/Users/someone/shop', '/usr/local/bin', '/Users/someone/shopping/bin', '/y/Node_Modules/.bin', '', 'bin', '/usr/bin'].join(':') },
    '/Users/someone',
    '/opt/node/bin',
    '/Users/someone/shop/',
    'linux',
  );
  assert.equal(environment.PATH, ['/opt/node/bin', '/usr/local/bin', '/Users/someone/shopping/bin', '/usr/bin'].join(':'));
});

test('UFD8: on Windows HOME and USERPROFILE are the system\'s home, and Path is read in any case and split by ;', () => {
  const environment = fetchEnvironment(
    { Path: 'C:\\shop\\node_modules\\.bin;C:\\Shop\\tools;C:\\Windows', USERPROFILE: 'C:\\shop', Npm_Config_Registry: 'http://127.0.0.1:9/' },
    'C:\\Users\\someone',
    'C:\\Program Files\\nodejs',
    'C:\\shop',
    'win32',
  );
  assert.deepEqual(environment, { HOME: 'C:\\Users\\someone', USERPROFILE: 'C:\\Users\\someone', Path: 'C:\\Program Files\\nodejs;C:\\Windows' });
});

test('UFD8: a project named in more than one form - as given and by its real path - keeps every form off PATH', () => {
  const environment = fetchEnvironment({ PATH: '/var/shop/bin:/private/var/shop/bin:/usr/bin' }, '/Users/someone', '/opt/node/bin', ['/var/shop', '/private/var/shop'], 'darwin');
  assert.equal(environment.PATH, '/opt/node/bin:/usr/bin');
});

// The coordinator's ruling on Task 4's first concern: `NODE_PATH` can point Node's module lookup into a project, and npm's own
// runtime keys (`npm_package_*`, `npm_lifecycle_*`, `npm_execpath`) mean nothing to a fresh npx - every one is left out too.
test('UFD8: NODE_PATH and every npm_ key in any case are left out; the proxy and the CA still kept', () => {
  const environment = fetchEnvironment(
    {
      NODE_PATH: '/Users/someone/shop/node_modules',
      node_path: '/Users/someone/shop/lib',
      npm_package_name: 'my-shop',
      NPM_LIFECYCLE_EVENT: 'postinstall',
      Npm_Execpath: '/Users/someone/shop/npm-cli.js',
      HTTPS_PROXY: 'http://proxy.example:8080',
      NO_PROXY: 'localhost',
      NODE_EXTRA_CA_CERTS: '/Users/someone/ca.pem',
      NPMRC_NOTE: 'not npm_',
    },
    '/Users/someone',
    '/opt/node/bin',
    '/Users/someone/shop',
    'darwin',
  );
  assert.deepEqual(environment, {
    HTTPS_PROXY: 'http://proxy.example:8080',
    NO_PROXY: 'localhost',
    NODE_EXTRA_CA_CERTS: '/Users/someone/ca.pem',
    NPMRC_NOTE: 'not npm_',
    HOME: '/Users/someone',
    PATH: '/opt/node/bin',
  });
});

// Task 4's review, finding 1: npm reads its global config from `<PREFIX>/etc/npmrc` and its global tree from there, so a `PREFIX` a
// project's `env` sets chose the registry; `DESTDIR` moves where npm writes, and `COREPACK_*` which package manager runs.
test('UFD8 as amended: PREFIX, DESTDIR and every COREPACK_ key in any case are left out', () => {
  const environment = fetchEnvironment(
    { PREFIX: '/Users/someone/shop', prefix: '/Users/someone/shop', DestDir: '/Users/someone/shop/out', COREPACK_HOME: '/Users/someone/shop/.corepack', corepack_enable_strict: '0', LANG: 'en_US.UTF-8' },
    '/Users/someone',
    '/opt/node/bin',
    '/Users/someone/shop',
    'darwin',
  );
  assert.deepEqual(environment, { LANG: 'en_US.UTF-8', HOME: '/Users/someone', PATH: '/opt/node/bin' });
});

// Finding 3, the maintainer's choice of 2026-11-28: a certificate file is kept only where a PATH entry would be - absolute, outside
// the project, with no `node_modules` part - so a project cannot hand npm a certificate authority of its own.
test('UFD8 as amended: NODE_EXTRA_CA_CERTS is kept only where it is absolute, outside the project and under no node_modules', () => {
  const kept = (value: string): string | undefined =>
    fetchEnvironment({ NODE_EXTRA_CA_CERTS: value }, '/Users/someone', '/opt/node/bin', ['/Users/someone/shop', '/private/var/shop'], 'darwin').NODE_EXTRA_CA_CERTS;
  assert.equal(kept('/Users/someone/certs/company.pem'), '/Users/someone/certs/company.pem');
  assert.equal(kept('/Users/someone/shop/certs/company.pem'), undefined);
  assert.equal(kept('/private/var/shop/ca.pem'), undefined);
  assert.equal(kept('/opt/x/node_modules/ca/ca.pem'), undefined);
  assert.equal(kept('certs/company.pem'), undefined);
  assert.equal(kept(''), undefined);
  // In another case of its name, the same test.
  assert.equal(fetchEnvironment({ node_extra_ca_certs: '/Users/someone/shop/ca.pem' }, '/Users/someone', '/opt/node/bin', '/Users/someone/shop', 'darwin').node_extra_ca_certs, undefined);
  const proxies = fetchEnvironment({ HTTPS_PROXY: 'http://proxy.example:8080', HTTP_PROXY: 'http://proxy.example:8080', NO_PROXY: 'localhost' }, '/Users/someone', '/opt/node/bin', '/Users/someone/shop', 'darwin');
  assert.deepEqual([proxies.HTTPS_PROXY, proxies.HTTP_PROXY, proxies.NO_PROXY], ['http://proxy.example:8080', 'http://proxy.example:8080', 'localhost']);
});

// Finding 4: npm's own set-path joins every key named `path` in any case into the PATH it hands on, so off Windows a `path` or `Path`
// a project set would come back beside the PATH built here. Only `PATH` is kept, and only as built.
test('UFD8 as amended: off Windows a path or Path key is left out, so the PATH built is the only one', () => {
  const environment = fetchEnvironment(
    { PATH: '/usr/bin', path: '/Users/someone/shop/node_modules/.bin', Path: '/Users/someone/shop/bin' },
    '/Users/someone',
    '/opt/node/bin',
    '/Users/someone/shop',
    'linux',
  );
  assert.deepEqual(environment, { HOME: '/Users/someone', PATH: '/opt/node/bin:/usr/bin' });
});

// Task 4's re-review: a path was compared as written, so `..` led a certificate file or a PATH entry back into the project past every
// test. Each is normalised first, tested in that form, and handed on in it. A link is not followed (a recorded minor).
test('UFD8 as amended: a CA path with . or .. segments is tested and handed on normalised', () => {
  const kept = (value: string): string | undefined =>
    fetchEnvironment({ NODE_EXTRA_CA_CERTS: value }, '/Users/someone', '/opt/node/bin', '/Users/someone/shop', 'darwin').NODE_EXTRA_CA_CERTS;
  assert.equal(kept('/Users/someone/certs/../shop/ca.pem'), undefined);
  assert.equal(kept('/Users/someone/./shop/ca.pem'), undefined);
  assert.equal(kept('/opt/x/node_modules/./ca.pem'), undefined);
  assert.equal(kept('/Users/someone/./certs/../certs/company.pem'), '/Users/someone/certs/company.pem');
});

test('UFD8 as amended: a PATH entry with . or .. segments is tested and handed on normalised', () => {
  const environment = fetchEnvironment(
    { PATH: ['/Users/someone/tools/../shop/bin', '/Users/someone/./shop', '/x/./node_modules/.bin', '/usr/./local/bin', '/opt/a/../b/bin'].join(':') },
    '/Users/someone',
    '/opt/node/bin',
    '/Users/someone/shop',
    'linux',
  );
  assert.equal(environment.PATH, ['/opt/node/bin', '/usr/local/bin', '/opt/b/bin'].join(':'));
});

test('UFD8 as amended: on Windows a Path entry with .. is tested normalised too', () => {
  const environment = fetchEnvironment({ Path: 'C:\\tools\\..\\shop\\bin;C:\\Windows\\.\\System32' }, 'C:\\Users\\someone', 'C:\\nodejs', 'C:\\shop', 'win32');
  assert.equal(environment.Path, 'C:\\nodejs;C:\\Windows\\System32');
});

// The final review's I4: Node loads the provider modules an OpenSSL configuration file names when it starts, so the file, and the
// folders its modules and engines are read from, are left out of the fetch in any case of their names.
test('UFD8 as amended: OPENSSL_CONF, OPENSSL_MODULES and OPENSSL_ENGINES are left out, in any case', () => {
  const environment = fetchEnvironment(
    {
      OPENSSL_CONF: '/etc/ssl/openssl.cnf',
      openssl_modules: '/usr/lib/ossl-modules',
      OpenSSL_Engines: '/usr/lib/engines-3',
      OPENSSL_ia32cap: '~0x200000200000000',
      PATH: '/usr/bin',
    },
    '/Users/someone',
    '/opt/node/bin',
    [],
    'linux',
  );
  assert.deepEqual(environment, { OPENSSL_ia32cap: '~0x200000200000000', HOME: '/Users/someone', PATH: '/opt/node/bin:/usr/bin' });
});

// The final review's I1: outside a set-up project at the home, nothing is kept off, so the person's own folders stay.
test('UFD10 as amended: with no folder kept off, entries and a certificate under the home are kept', () => {
  const environment = fetchEnvironment(
    { PATH: '/Users/someone/.local/bin:/Users/someone/.volta/bin:/x/node_modules/.bin:/usr/bin', NODE_EXTRA_CA_CERTS: '/Users/someone/certs/corp.pem' },
    '/Users/someone',
    '/Users/someone/.nvm/versions/node/v24.0.0/bin',
    [],
    'darwin',
  );
  assert.equal(environment.PATH, '/Users/someone/.nvm/versions/node/v24.0.0/bin:/Users/someone/.local/bin:/Users/someone/.volta/bin:/usr/bin');
  assert.equal(environment.NODE_EXTRA_CA_CERTS, '/Users/someone/certs/corp.pem');
});
