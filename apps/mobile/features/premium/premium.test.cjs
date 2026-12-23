const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { loadModule } = require('../../test-utils/loadModule.cjs');

const logger = { '../../../lib/logger': { logger: { warn() {}, info() {}, error() {} } } };

function loadPurchases({ platform = 'ios', sdk = null } = {}) {
  return loadModule(path.join(__dirname, 'services/purchases.js'), {
    'react-native': { Platform: { OS: platform } },
    'react-native-purchases': { default: sdk ?? {} },
    ...logger,
  });
}

function loadCopy(platform = 'ios') {
  return loadModule(path.join(__dirname, 'premiumCopy.js'), { 'react-native': { Platform: { OS: platform } } });
}

function fakeSdk() {
  const calls = [];
  let configured = false;
  const sdk = {
    calls,
    configure(options) { calls.push(['configure', options]); configured = true; },
    async isConfigured() { return configured; },
    async logIn(id) { calls.push(['logIn', id]); },
    async logOut() { calls.push(['logOut']); },
    async getOfferings() {
      return { current: { availablePackages: [
        { identifier: '$rc_monthly', packageType: 'MONTHLY', product: { priceString: '4,99 €' } },
        { identifier: '$rc_annual', packageType: 'ANNUAL', product: { priceString: '39,99 €', pricePerMonthString: '3,33 €', introPrice: { price: 0, periodUnit: 'WEEK', periodNumberOfUnits: 1 } } },
      ] } };
    },
    async purchasePackage() { return { customerInfo: { entitlements: { active: { premium: {} } } } }; },
    async restorePurchases() { return { entitlements: { active: {} } }; },
  };
  return sdk;
}

test('RevenueCat key: only the platform key, trimmed', () => {
  const { getRevenueCatApiKey } = loadPurchases();
  assert.equal(getRevenueCatApiKey({ platform: 'ios', iosKey: ' appl_x ', androidKey: 'goog_y' }), 'appl_x');
  assert.equal(getRevenueCatApiKey({ platform: 'android', iosKey: 'appl_x', androidKey: 'goog_y' }), 'goog_y');
  assert.equal(getRevenueCatApiKey({ platform: 'web', iosKey: 'appl_x', androidKey: 'goog_y' }), null);
  assert.equal(getRevenueCatApiKey({ platform: 'ios', iosKey: '  ' }), null);
});

test('old builds without the native module: purchasing unavailable, clear error', async () => {
  const { isPurchasingAvailable, loadPremiumPackages } = loadPurchases({ sdk: {} });
  assert.equal(isPurchasingAvailable(), false);
  await assert.rejects(loadPremiumPackages('user-1'), (error) => error.code === 'PURCHASES_UNAVAILABLE');
});

test('describePackage reads price, monthly price and a free trial', () => {
  const { describePackage } = loadPurchases();
  const pkg = describePackage({
    identifier: '$rc_annual', packageType: 'ANNUAL',
    product: { priceString: '39,99 €', pricePerMonthString: '3,33 €', introPrice: { price: 0, periodUnit: 'DAY', periodNumberOfUnits: 7 } },
  });
  assert.equal(pkg.title, 'Jährlich');
  assert.deepEqual(pkg.freeTrial, { periodUnit: 'DAY', periodCount: 7 });
  const paidIntro = describePackage({ packageType: 'MONTHLY', product: { priceString: '4,99 €', introPrice: { price: 0.99, periodUnit: 'MONTH', periodNumberOfUnits: 1 } } });
  assert.equal(paidIntro.freeTrial, null);
  assert.equal(describePackage(null).id, 'unknown');
});

test('purchase flow binds the Grow user id, sorts yearly first, maps entitlements', async () => {
  const sdk = fakeSdk();
  const original = process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY;
  process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY = 'appl_test';
  try {
    const purchases = loadPurchases({ sdk });
    const packages = await purchases.loadPremiumPackages('user-1');
    assert.deepEqual(packages.map((pkg) => pkg.type), ['ANNUAL', 'MONTHLY']);
    assert.deepEqual(sdk.calls[0], ['configure', { apiKey: 'appl_test', appUserID: 'user-1' }]);
    assert.deepEqual(await purchases.purchasePremiumPackage('user-1', packages[0]), { active: true });
    assert.deepEqual(await purchases.restorePremiumPurchases('user-1'), { active: false });

    // Account switch on the same device: logIn with the new id, never a second configure.
    await purchases.logOutPurchases();
    await purchases.loadPremiumPackages('user-2');
    assert.deepEqual(sdk.calls.slice(-2), [['logOut'], ['logIn', 'user-2']]);
    assert.equal(sdk.calls.filter(([name]) => name === 'configure').length, 1);
    await assert.rejects(purchases.loadPremiumPackages(null), (error) => error.code === 'PURCHASES_NO_USER');
  } finally {
    if (original === undefined) delete process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY;
    else process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY = original;
  }
});

test('store errors become friendly, cancellations stay silent', async () => {
  const sdk = fakeSdk();
  process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY = 'appl_test';
  try {
    const purchases = loadPurchases({ sdk });
    sdk.purchasePackage = async () => { const error = new Error('x'); error.userCancelled = true; throw error; };
    await assert.rejects(purchases.purchasePremiumPackage('u', {}), (error) => error.cancelled === true);
    sdk.purchasePackage = async () => { const error = new Error('x'); error.code = '6'; throw error; };
    await assert.rejects(purchases.purchasePremiumPackage('u', {}), (error) => error.code === 'PURCHASE_ALREADY_OWNED');
    sdk.purchasePackage = async () => { throw new Error('boom'); };
    await assert.rejects(purchases.purchasePremiumPackage('u', {}), (error) => error.code === 'PURCHASE_FAILED' && /nichts abgebucht/.test(error.message));
  } finally {
    delete process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY;
  }
});

test('paywall copy: mentor is only promised once it ships', () => {
  const { premiumBenefits } = loadCopy();
  assert.equal(premiumBenefits({ mentorAvailable: false }).some((benefit) => benefit.id === 'mentor'), false);
  assert.equal(premiumBenefits({ mentorAvailable: true }).some((benefit) => benefit.id === 'mentor'), true);
  assert.equal(premiumBenefits()[0].id, 'no-ads');
});

test('paywall copy: trial, price and renewal texts', () => {
  const { trialLabel, priceLine, renewalNote, termsUrlFor } = loadCopy('ios');
  assert.equal(trialLabel({ periodUnit: 'DAY', periodCount: 7 }), '7 Tage gratis testen');
  assert.equal(trialLabel({ periodUnit: 'WEEK', periodCount: 1 }), '1 Woche gratis testen');
  assert.equal(trialLabel(null), null);
  assert.equal(priceLine({ type: 'ANNUAL', priceString: '39,99 €', pricePerMonthString: '3,33 €' }), '39,99 € / Jahr (3,33 € / Monat)');
  assert.equal(priceLine({ type: 'MONTHLY', priceString: '4,99 €' }), '4,99 € / Monat');
  assert.match(renewalNote({ freeTrial: { periodUnit: 'DAY', periodCount: 7 } }, 'ios'), /Testphase.*Apple-Account.*24 Stunden/s);
  assert.match(renewalNote(null, 'android'), /Google-Play-Konto/);
  assert.match(termsUrlFor('ios'), /apple\.com\/legal/);
  assert.match(termsUrlFor('android'), /play\.google\.com/);
});

test('paywall copy: status line for active subscriptions', () => {
  const { activeStatusLine } = loadCopy();
  const now = new Date('2026-12-17T12:00:00Z');
  assert.equal(activeStatusLine({ active: false }), null);
  assert.equal(activeStatusLine({ active: true, source: 'admin_grant', expiresAt: null }, now), 'Premium ist für dich freigeschaltet.');
  assert.match(activeStatusLine({ active: true, periodType: 'trial', expiresAt: '2026-12-24T12:00:00Z' }, now), /Testphase aktiv bis 24\.12\.2026/);
  assert.match(activeStatusLine({ active: true, willRenew: true, expiresAt: '2027-01-17T12:00:00Z' }, now), /verlängert sich/);
  assert.match(activeStatusLine({ active: true, willRenew: false, expiresAt: '2027-01-17T12:00:00Z' }, now), /gekündigt/);
  assert.match(activeStatusLine({ active: true, billingIssue: true, expiresAt: '2027-01-17T12:00:00Z' }, now), /Zahlung/);
});

test('own terms link only appears with a valid https URL', () => {
  const { growTermsUrl } = loadCopy();
  assert.equal(growTermsUrl(undefined), null);
  assert.equal(growTermsUrl(''), null);
  assert.equal(growTermsUrl('http://joingrow.app/agb.html'), null);
  assert.equal(growTermsUrl('javascript:alert(1)'), null);
  assert.equal(growTermsUrl(' https://joingrow.app/agb.html '), 'https://joingrow.app/agb.html');
});
