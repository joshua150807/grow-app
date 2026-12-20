const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');

const { loadModule } = require('../features/community/testUtils/loadModule.cjs');

function load(nativeModules = {}, registry = { get: () => null }) {
  return loadModule(path.resolve(__dirname, './sentry.js'), {
    'react-native': { NativeModules: nativeModules, TurboModuleRegistry: registry },
  });
}

test('Sentry stays off in dev and in builds without the native module (TestFlight 52)', () => {
  const sentry = load();
  let loaded = false;
  const fake = () => { loaded = true; return { init() {} }; };
  assert.equal(sentry.hasNativeSentry({ get: () => null }, {}), false);
  assert.equal(sentry.initSentry({ isDev: false, nativeAvailable: false, load: fake }), false);
  assert.equal(sentry.initSentry({ isDev: true, nativeAvailable: true, load: fake }), false);
  assert.equal(loaded, false);
  // Reporting helpers are safe no-ops then.
  sentry.captureError(new Error('x'));
  sentry.setSentryUser('u1');
});

test('Sentry starts with privacy-safe options when the native module exists', () => {
  const sentry = load();
  const calls = [];
  const fake = {
    init: (options) => calls.push(['init', options]),
    setUser: (user) => calls.push(['user', user]),
    captureException: (error, hint) => calls.push(['capture', error.message, hint]),
  };
  assert.equal(sentry.hasNativeSentry({ get: () => ({}) }, {}), true);
  assert.equal(sentry.initSentry({ isDev: false, nativeAvailable: true, load: () => fake }), true);
  const options = calls[0][1];
  assert.equal(options.dsn, sentry.DEFAULT_SENTRY_DSN);
  assert.match(options.dsn, /\.ingest\.de\.sentry\.io\//);
  assert.equal(options.sendDefaultPii, false);
  assert.equal(options.attachScreenshot, false);
  assert.equal(options.attachViewHierarchy, false);
  assert.equal(options.tracesSampleRate, 0);

  sentry.setSentryUser('user-uuid');
  sentry.setSentryUser(null);
  sentry.captureError(new Error('boom'), { componentStack: 'in Screen' });
  assert.deepEqual(calls.slice(1), [
    ['user', { id: 'user-uuid' }],
    ['user', null],
    ['capture', 'boom', { contexts: { react: { componentStack: 'in Screen' } } }],
  ]);
});

test('events and breadcrumbs carry no personal data or signed URLs', () => {
  const sentry = load();
  assert.equal(sentry.stripUrlQuery('https://r2.example/put/a.jpg?X-Amz-Signature=secret#x'), 'https://r2.example/put/a.jpg');
  assert.equal(sentry.scrubBreadcrumb({ category: 'console', message: 'Hallo Anna' }), null);
  assert.equal(sentry.scrubBreadcrumb({ category: 'ui.input', message: 'typed' }), null);
  assert.deepEqual(
    sentry.scrubBreadcrumb({ category: 'fetch', data: { url: 'https://api/v1/x?token=1', method: 'PUT' } }),
    { category: 'fetch', data: { url: 'https://api/v1/x', method: 'PUT' } },
  );
  const event = sentry.scrubEvent({
    user: { id: 'u1', email: 'a@b.c', username: 'anna', ip_address: '1.2.3.4' },
    request: { method: 'POST', url: 'https://api/v1/posts?x=1', data: { caption: 'privat' }, headers: { Authorization: 'Bearer t' } },
    breadcrumbs: [{ category: 'console', message: 'x' }, { category: 'navigation', data: { to: '/feed' } }],
  });
  assert.deepEqual(event.user, { id: 'u1' });
  assert.deepEqual(event.request, { method: 'POST', url: 'https://api/v1/posts' });
  assert.deepEqual(event.breadcrumbs, [{ category: 'navigation', data: { to: '/feed' } }]);
  assert.equal(sentry.getSentryDsn({ EXPO_PUBLIC_SENTRY_DSN: ' https://other@x.ingest.de.sentry.io/1 ' }), 'https://other@x.ingest.de.sentry.io/1');
  assert.equal(sentry.getSentryDsn({}), sentry.DEFAULT_SENTRY_DSN);
});
