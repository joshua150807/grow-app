const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { loadModule } = require('../../test-utils/loadModule.cjs');

function load() {
  return loadModule(path.join(__dirname, 'services/accountDeletion.js'), {
    '../../../services/apiClient': { requestApiV1: async () => ({ deleted: true }) },
    '../../../constants/support': { SUPPORT_EMAIL: 'support@example.com' },
  });
}

test('account deletion stays hidden unless the build flag is on', () => {
  const { isAccountDeletionEnabled } = load();
  const previous = process.env.EXPO_PUBLIC_ACCOUNT_DELETION_ENABLED;
  try {
    delete process.env.EXPO_PUBLIC_ACCOUNT_DELETION_ENABLED;
    assert.equal(isAccountDeletionEnabled(), false);
    process.env.EXPO_PUBLIC_ACCOUNT_DELETION_ENABLED = 'true';
    assert.equal(isAccountDeletionEnabled(), true);
  } finally {
    if (previous === undefined) delete process.env.EXPO_PUBLIC_ACCOUNT_DELETION_ENABLED;
    else process.env.EXPO_PUBLIC_ACCOUNT_DELETION_ENABLED = previous;
  }
});

test('the confirmation word must be typed exactly (case and spaces do not matter)', () => {
  const { isDeletionConfirmed } = load();
  assert.equal(isDeletionConfirmed('LÖSCHEN'), true);
  assert.equal(isDeletionConfirmed(' löschen '), true);
  assert.equal(isDeletionConfirmed('loeschen'), false);
  assert.equal(isDeletionConfirmed('LÖSCHE'), false);
  assert.equal(isDeletionConfirmed(undefined), false);
});

test('deleteOwnAccount sends the fixed confirmation and requires deleted: true', async () => {
  const { deleteOwnAccount } = load();
  const calls = [];
  await deleteOwnAccount({ request: async (...args) => { calls.push(args); return { deleted: true }; } });
  assert.deepEqual(calls, [['/v1/account', { method: 'DELETE', body: { confirmation: 'DELETE' } }]]);
  await assert.rejects(deleteOwnAccount({ request: async () => ({}) }), { code: 'ACCOUNT_DELETION_FAILED' });
});

test('error messages are German and say that nothing was removed on failure', () => {
  const { accountDeletionErrorMessage } = load();
  assert.match(accountDeletionErrorMessage({ code: 'API_NETWORK_ERROR' }), /Keine Verbindung/);
  assert.match(accountDeletionErrorMessage({ code: 'RATE_LIMITED' }), /Zu viele Versuche/);
  assert.match(accountDeletionErrorMessage({ code: 'NOT_FOUND' }), /support@example\.com/);
  assert.match(accountDeletionErrorMessage({ code: 'ACCOUNT_DELETION_FAILED' }), /nichts entfernt/);
});

test('screen warns about the store subscription, needs the word and ends the session locally', () => {
  const screen = fs.readFileSync(path.join(__dirname, 'screens/DeleteAccountScreen.jsx'), 'utf8');
  assert.match(screen, /beendet kein Abo/);
  assert.match(screen, /openSubscriptionManagement/);
  assert.match(screen, /disabled=\{!confirmed \|\| isDeleting\}/);
  assert.match(screen, /await deleteOwnAccount\(\);/);
  assert.match(screen, /endSessionAfterAccountDeletion/);
  assert.match(screen, /flightRef\.current/);
  const settings = fs.readFileSync(path.join(__dirname, '../profile/screens/ProfileSettingsScreen.jsx'), 'utf8');
  assert.match(settings, /isAccountDeletionEnabled\(\) \?/);
  assert.match(settings, /router\.push\('\/delete-account'\)/);
});

test('the request path passes the real API client path check', () => {
  const { buildApiPath } = loadModule(path.join(__dirname, '../../services/apiClient.js'), {
    '../lib/offline/networkErrors': { isNetworkError: () => false },
    './supabaseClient': { supabase: {} },
  });
  const source = fs.readFileSync(path.join(__dirname, 'services/accountDeletion.js'), 'utf8');
  const requestPath = source.match(/request\('([^']+)'/)[1];
  assert.equal(buildApiPath(requestPath), '/v1/account');
});
