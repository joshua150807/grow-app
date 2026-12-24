const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { loadModule } = require('../../test-utils/loadModule.cjs');

const logger = { '../../../lib/logger': { logger: { debug() {}, warn() {} } } };

function loadApi() {
  return loadModule(path.join(__dirname, 'services/ageApi.js'), {
    '../../../services/apiClient': { requestApiV1: async () => ({}) },
  });
}

function withFlag(value, fn) {
  const previous = process.env.EXPO_PUBLIC_AGE_DECLARATION_ENABLED;
  if (value === undefined) delete process.env.EXPO_PUBLIC_AGE_DECLARATION_ENABLED;
  else process.env.EXPO_PUBLIC_AGE_DECLARATION_ENABLED = value;
  return Promise.resolve(fn()).finally(() => {
    if (previous === undefined) delete process.env.EXPO_PUBLIC_AGE_DECLARATION_ENABLED;
    else process.env.EXPO_PUBLIC_AGE_DECLARATION_ENABLED = previous;
  });
}

test('formats input while typing and parses only real dates', () => {
  const { formatBirthDateInput, parseBirthDateInput } = loadApi();
  assert.equal(formatBirthDateInput('2'), '2');
  assert.equal(formatBirthDateInput('2405'), '24.05');
  assert.equal(formatBirthDateInput('24.05.2009x9'), '24.05.2009');
  assert.equal(parseBirthDateInput('24.05.2009'), '2009-05-24');
  assert.equal(parseBirthDateInput('31.02.2009'), null);
  assert.equal(parseBirthDateInput('2009-05-24'), null);
});

test('minimum age 13, counted from the birthday itself', () => {
  const { validateBirthDateInput, ageFromBirthDate } = loadApi();
  const today = new Date(2026, 11, 24);
  assert.equal(ageFromBirthDate('2013-12-24', today), 13);
  assert.equal(ageFromBirthDate('2010-12-25', today), 15);
  assert.equal(validateBirthDateInput('24.12.2010', today), null);
  assert.match(validateBirthDateInput('25.12.2013', today), /ab 13 Jahren/);
  assert.equal(validateBirthDateInput('24.12.2013', today), null);
  assert.match(validateBirthDateInput('', today), /Geburtsdatum ein/);
  assert.match(validateBirthDateInput('31.02.2000', today), /TT\.MM\.JJJJ/);
  assert.match(validateBirthDateInput('01.01.2030', today), /prüfe/);
});

test('API calls use /v1/me/age and the real client accepts the path', async () => {
  const { declareBirthDate, loadAgeStatus } = loadApi();
  const calls = [];
  const request = async (...args) => { calls.push(args.slice(0, 2)); return {}; };
  await declareBirthDate('2000-01-02', { source: 'registration', request });
  await loadAgeStatus({ request });
  assert.deepEqual(calls, [
    ['/v1/me/age', { method: 'PUT', body: { birthDate: '2000-01-02', source: 'registration' } }],
    ['/v1/me/age', {}],
  ]);
  const { buildApiPath } = loadModule(path.join(__dirname, '../../services/apiClient.js'), {
    '../lib/offline/networkErrors': { isNetworkError: () => false },
    './supabaseClient': { supabase: {} },
  });
  assert.equal(buildApiPath('/v1/me/age'), '/v1/me/age');
});

test('gate opens the age check once per user, only with the flag and without a saved date', async () => {
  const load = () => loadModule(path.join(__dirname, 'hooks/useAgeGate.js'), {
    ...logger,
    'expo-router': { router: { push() {} } },
    react: { useEffect() {} },
    '../../../services/apiClient': { requestApiV1: async () => ({}) },
  });
  await withFlag(undefined, async () => {
    const { checkAgeGate } = load();
    const opened = [];
    assert.equal(await checkAgeGate('u1', { load: async () => ({ declared: false }), open: (p) => opened.push(p) }), false);
    assert.deepEqual(opened, []);
  });
  await withFlag('true', async () => {
    const { checkAgeGate } = load();
    const opened = [];
    const open = (p) => opened.push(p);
    assert.equal(await checkAgeGate('u1', { load: async () => ({ declared: false }), open }), true);
    assert.equal(await checkAgeGate('u1', { load: async () => ({ declared: false }), open }), false);
    assert.equal(await checkAgeGate('u2', { load: async () => ({ declared: true }), open }), false);
    assert.equal(await checkAgeGate('u3', { load: async () => { throw new Error('offline'); }, open }), false);
    assert.equal(await checkAgeGate('u3', { load: async () => ({ declared: false }), open }), true);
    assert.deepEqual(opened, ['/age-check', '/age-check']);
  });
});

test('registration checks the age before the account is created and saves it afterwards', () => {
  const source = fs.readFileSync(path.join(__dirname, '../../app/(auth)/register.jsx'), 'utf8');
  const ageCheck = source.indexOf('validateBirthDateInput(birthDate)');
  const signUp = source.indexOf('supabase.auth.signUp');
  const declare = source.indexOf("declareBirthDate(parseBirthDateInput(birthDate), { source: 'registration' })");
  assert.ok(ageCheck > 0 && signUp > ageCheck && declare > signUp);
  assert.match(source, /AGE_DECLARATION_ENABLED \?/);
  const screen = fs.readFileSync(path.join(__dirname, 'screens/AgeCheckScreen.jsx'), 'utf8');
  assert.match(screen, /gestureEnabled: false/);
  assert.match(screen, /nicht gespeichert/);
});
