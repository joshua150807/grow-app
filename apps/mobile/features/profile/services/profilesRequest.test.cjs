const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { transformFileSync } = require('@babel/core');
const transformModulesCommonJs = require('@babel/plugin-transform-modules-commonjs');

function loadProfiles({ sessions, sessionErrors = [], fetchImpl }) {
  const filename = path.resolve(__dirname, './profiles.js');
  const code = transformFileSync(filename, {
    babelrc: false,
    configFile: false,
    plugins: [transformModulesCommonJs],
  }).code;
  const module = { exports: {} };
  let sessionIndex = 0;
  const getSession = async () => {
    const index = sessionIndex++;
    return {
      data: { session: sessions[Math.min(index, sessions.length - 1)] ?? null },
      error: sessionErrors[index] ?? null,
    };
  };
  const localRequire = (request) => {
    if (request === '../../../services/supabaseClient') {
      return { supabase: { auth: { getSession } } };
    }
    return require(request);
  };
  const previousApiUrl = process.env.EXPO_PUBLIC_API_URL;
  const previousFetch = global.fetch;
  process.env.EXPO_PUBLIC_API_URL = 'https://api.example.test';
  global.fetch = fetchImpl;
  new Function('require', 'module', 'exports', '__filename', '__dirname', code)(
    localRequire, module, module.exports, filename, path.dirname(filename),
  );
  return {
    service: module.exports,
    restore() {
      global.fetch = previousFetch;
      if (previousApiUrl === undefined) delete process.env.EXPO_PUBLIC_API_URL;
      else process.env.EXPO_PUBLIC_API_URL = previousApiUrl;
    },
  };
}

const userA = { id: '11111111-1111-4111-8111-111111111111' };
const userB = { id: '22222222-2222-4222-8222-222222222222' };
const sessionA = { user: userA, access_token: 'token-a' };
const sessionB = { user: userB, access_token: 'token-b' };
const emptyResponse = { ok: true, status: 204, text: async () => '' };

test('authenticated V1 request uses the current token and accepts the unchanged owner', async () => {
  const requests = [];
  const harness = loadProfiles({
    sessions: [sessionA, sessionA],
    fetchImpl: async (...args) => { requests.push(args); return emptyResponse; },
  });
  try {
    const result = await harness.service.requestProfileV1(
      '/v1/tool-order/todos', { method: 'PUT' }, () => null, { expectedUserId: userA.id },
    );
    assert.equal(result, null);
    assert.equal(requests[0][0], 'https://api.example.test/v1/tool-order/todos');
    assert.equal(requests[0][1].headers.Authorization, 'Bearer token-a');
  } finally {
    harness.restore();
  }
});

test('does not send when the active owner already differs from the caller snapshot', async () => {
  let fetchCalls = 0;
  const harness = loadProfiles({
    sessions: [sessionB],
    fetchImpl: async () => { fetchCalls += 1; return emptyResponse; },
  });
  try {
    await assert.rejects(
      harness.service.requestProfileV1(
        '/v1/tool-order/todos', { method: 'PUT' }, () => null, { expectedUserId: userA.id },
      ),
      error => error.code === 'PROFILE_API_SESSION_CHANGED',
    );
    assert.equal(fetchCalls, 0);
  } finally {
    harness.restore();
  }
});

test('A response is rejected as stale when the active session switches to B', async () => {
  const harness = loadProfiles({ sessions: [sessionA, sessionB], fetchImpl: async () => emptyResponse });
  try {
    await assert.rejects(
      harness.service.requestProfileV1(
        '/v1/tool-order/todos', { method: 'PUT' }, () => null, { expectedUserId: userA.id },
      ),
      error => error.code === 'PROFILE_API_SESSION_CHANGED',
    );
  } finally {
    harness.restore();
  }
});

test('A response is rejected as stale after logout', async () => {
  const harness = loadProfiles({ sessions: [sessionA, null], fetchImpl: async () => emptyResponse });
  try {
    await assert.rejects(
      harness.service.requestProfileV1(
        '/v1/tool-order/todos', { method: 'PUT' }, () => null, { expectedUserId: userA.id },
      ),
      error => error.code === 'PROFILE_API_SESSION_CHANGED',
    );
  } finally {
    harness.restore();
  }
});

test('post-response session read errors remain session errors instead of account changes', async () => {
  let fetchCalls = 0;
  const harness = loadProfiles({
    sessions: [sessionA, sessionA],
    sessionErrors: [null, new Error('planned session read failure')],
    fetchImpl: async () => { fetchCalls += 1; return emptyResponse; },
  });
  try {
    await assert.rejects(
      harness.service.requestProfileV1(
        '/v1/tool-order/todos', { method: 'PUT' }, () => null, { expectedUserId: userA.id },
      ),
      error => {
        assert.equal(error.code, 'PROFILE_API_SESSION_ERROR');
        assert.notEqual(error.code, 'PROFILE_API_SESSION_CHANGED');
        return true;
      },
    );
    assert.equal(fetchCalls, 1);
  } finally {
    harness.restore();
  }
});
