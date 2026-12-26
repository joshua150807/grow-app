const assert = require('node:assert/strict');
const test = require('node:test');
const { loadModule } = require('../features/tools/training-v2/testing/loadModule.cjs');

const INPUT = { username: 'grower', email: 'grower@example.invalid', password: ' exact ' };
const OK = { ok: true, status: 200 };
const failure = (code) => ({ ok: false, status: 409, json: async () => ({ error: { code } }) });

function setup(context, { responses, signUp }) {
  const previous = { url: process.env.EXPO_PUBLIC_API_URL, fetch: global.fetch };
  process.env.EXPO_PUBLIC_API_URL = 'https://api.example.invalid/';
  const session = { access_token: 'access', user: { id: 'user-1' } };
  const calls = [];
  const auth = {
    signUp: async (input) => {
      calls.push(['signUp', input]);
      return signUp ?? { data: { user: session.user, session }, error: null };
    },
    getSession: async () => ({ data: { session } }),
  };
  global.fetch = async (url, options) => {
    calls.push([url.split('/').pop(), JSON.parse(options.body), options.headers.Authorization]);
    const response = responses.shift();
    if (response instanceof Error) throw response;
    return response;
  };
  context.after(() => {
    if (previous.url === undefined) delete process.env.EXPO_PUBLIC_API_URL;
    else process.env.EXPO_PUBLIC_API_URL = previous.url;
    global.fetch = previous.fetch;
  });
  const { registerAccount } = loadModule(__dirname, './registration.js', { './supabaseClient': { supabase: { auth } } });
  return { calls, registerAccount, steps: () => calls.map(([name]) => name) };
}

test('checks, signs up and completes the profile without any code', async (c) => {
  const { calls, registerAccount } = setup(c, { responses: [OK, OK] });
  await registerAccount(INPUT);
  assert.deepEqual(calls, [
    ['check', { username: INPUT.username, email: INPUT.email }, undefined],
    ['signUp', { email: INPUT.email, password: INPUT.password, options: { data: { username: INPUT.username } } }],
    ['complete', { username: INPUT.username }, 'Bearer access'],
  ]);
});

test('creates no account when the username is taken', async (c) => {
  const { registerAccount, steps } = setup(c, { responses: [failure('USERNAME_TAKEN')] });
  await assert.rejects(registerAccount(INPUT), { code: 'USERNAME_TAKEN' });
  assert.deepEqual(steps(), ['check']);
});

test('a retry after a failed last step continues with the existing account', async (c) => {
  const { registerAccount, steps } = setup(c, { responses: [OK, new Error('offline'), OK] });
  await assert.rejects(registerAccount(INPUT), /offline/);
  await registerAccount(INPUT);
  assert.deepEqual(steps(), ['check', 'signUp', 'complete', 'complete']);
});

for (const [message, code] of [
  ['User already registered', 'EMAIL_TAKEN'],
  ['Password should be at least 6 characters', 'WEAK_PASSWORD'],
  ['Email rate limit exceeded', 'RATE_LIMITED'],
]) {
  test(`maps sign-up error to ${code}`, async (c) => {
    const { registerAccount } = setup(c, { responses: [OK], signUp: { data: {}, error: { message } } });
    await assert.rejects(registerAccount(INPUT), { code });
  });
}

test('refuses cleartext transport', async (c) => {
  const { calls, registerAccount } = setup(c, { responses: [] });
  process.env.EXPO_PUBLIC_API_URL = 'http://example.invalid';
  await assert.rejects(registerAccount(INPUT), { code: 'API_NOT_CONFIGURED' });
  assert.equal(calls.length, 0);
});
