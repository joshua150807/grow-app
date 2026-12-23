const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { loadModule } = require('../../../test-utils/loadModule.cjs');

const userId = '11111111-1111-4111-8111-111111111111';

function load() {
  return loadModule(path.join(__dirname, 'adminPremium.js'), {
    '../../../services/apiClient': { requestApiV1: async () => ({}) },
  });
}

test('grant, revoke and read use the admin route with a note', async () => {
  const { grantAdminPremium, revokeAdminPremium, loadAdminPremium, ADMIN_PREMIUM_NOTE } = load();
  const calls = [];
  const request = async (...args) => { calls.push(args.slice(0, 2)); return {}; };
  await grantAdminPremium(userId, { days: 30, request });
  await grantAdminPremium(userId, { request });
  await revokeAdminPremium(userId, { request });
  await loadAdminPremium(userId, { request });
  assert.deepEqual(calls, [
    [`/v1/admin/users/${userId}/premium`, { method: 'POST', body: { note: ADMIN_PREMIUM_NOTE, days: 30 } }],
    [`/v1/admin/users/${userId}/premium`, { method: 'POST', body: { note: ADMIN_PREMIUM_NOTE } }],
    [`/v1/admin/users/${userId}/premium`, { method: 'DELETE', body: { note: 'Entzogen in der Admin-App' } }],
    [`/v1/admin/users/${userId}/premium`, {}],
  ]);
  assert.ok(ADMIN_PREMIUM_NOTE.length >= 3 && ADMIN_PREMIUM_NOTE.length <= 500);
});

test('refuses anything but a user id in the path', () => {
  const { loadAdminPremium } = load();
  assert.throws(() => loadAdminPremium('../me'), { code: 'VALIDATION_ERROR' });
});

test('normalizes and describes the status', () => {
  const { normalizeAdminPremium, describeAdminPremium } = load();
  assert.deepEqual(normalizeAdminPremium(null), { active: false, source: null, expiresAt: null, willRenew: false });
  assert.equal(describeAdminPremium({ active: false }), 'Kein Premium');
  assert.equal(describeAdminPremium({ active: true, source: 'admin_grant', expiresAt: null }), 'Premium (freigeschaltet, unbegrenzt)');
  assert.match(describeAdminPremium({ active: true, source: 'revenuecat', expiresAt: '2027-01-31T10:00:00.000Z' }), /^Premium-Abo im Store \(bis 31\.01\.2027\)$/);
});

test('store subscriptions are never touched and errors are German', () => {
  const { adminPremiumErrorMessage } = load();
  assert.match(adminPremiumErrorMessage({ code: 'ENTITLEMENT_CONFLICT' }), /Abo im Store/);
  assert.match(adminPremiumErrorMessage({ code: 'FORBIDDEN' }), /Nur Admins/);
});
