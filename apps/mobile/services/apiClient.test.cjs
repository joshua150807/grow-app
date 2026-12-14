const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { transformFileSync } = require('@babel/core');
const transformModulesCommonJs = require('@babel/plugin-transform-modules-commonjs');

function loadModule(relativePath, mocks = {}) {
  const filename = path.resolve(__dirname, relativePath);
  const code = transformFileSync(filename, {
    babelrc: false,
    configFile: false,
    plugins: [transformModulesCommonJs],
  }).code;
  const module = { exports: {} };
  const localRequire = (request) => {
    if (Object.prototype.hasOwnProperty.call(mocks, request)) return mocks[request];
    return require(request);
  };

  new Function('require', 'module', 'exports', '__filename', '__dirname', code)(
    localRequire,
    module,
    module.exports,
    filename,
    path.dirname(filename),
  );

  return module.exports;
}

function createResponse({ status = 200, body = null, headers = {} } = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => headers[name.toLowerCase()] ?? null },
    text: async () => (body === null ? '' : JSON.stringify(body)),
  };
}

function loadClient({ session = { access_token: 'token-123' }, sessionError = null } = {}) {
  return loadModule('./apiClient.js', {
    './supabaseClient': {
      supabase: { auth: { getSession: async () => ({ data: { session }, error: sessionError }) } },
    },
  });
}

async function withEnv(value, fn) {
  const previous = process.env.EXPO_PUBLIC_API_URL;
  process.env.EXPO_PUBLIC_API_URL = value;
  try {
    return await fn();
  } finally {
    if (previous === undefined) delete process.env.EXPO_PUBLIC_API_URL;
    else process.env.EXPO_PUBLIC_API_URL = previous;
  }
}

async function withFetch(impl, fn) {
  const previous = global.fetch;
  global.fetch = impl;
  try {
    return await fn();
  } finally {
    global.fetch = previous;
  }
}

test('validates the API base URL', () => {
  const client = loadClient();
  assert.equal(client.getApiBaseUrl('https://api.example.com/'), 'https://api.example.com');
  assert.throws(() => client.getApiBaseUrl(''), (error) => error.code === 'API_URL_MISSING');
  assert.throws(() => client.getApiBaseUrl('ftp://x'), (error) => error.code === 'API_URL_INVALID');
  assert.throws(() => client.getApiBaseUrl('not a url'), (error) => error.code === 'API_URL_INVALID');
});

test('builds encoded query strings and rejects non-v1 paths', () => {
  const client = loadClient();
  assert.equal(client.buildApiPath('/v1/users/search', { q: 'max_1', empty: '', none: undefined }), '/v1/users/search?q=max_1');
  assert.equal(client.buildApiPath('/v1/x', { cursor: 'a+b/c' }), '/v1/x?cursor=a%2Bb%2Fc');
  assert.throws(() => client.buildApiPath('https://evil.example/v1/x'), (error) => error.code === 'API_PATH_INVALID');
});

test('sends JSON with bearer token and normalizes the payload', async () => {
  const client = loadClient();
  const calls = [];

  await withEnv('https://api.example.com', () => withFetch(async (url, init) => {
    calls.push({ url, init });
    return createResponse({ status: 201, body: { friend_request: { id: 'r1' } } });
  }, async () => {
    const result = await client.requestApiV1('/v1/friend-requests', {
      method: 'POST',
      body: { username: 'max' },
      headers: { Authorization: 'Bearer spoofed' },
    }, (payload) => payload.friend_request.id);
    assert.equal(result, 'r1');
  }));

  assert.equal(calls[0].url, 'https://api.example.com/v1/friend-requests');
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer token-123');
  assert.equal(calls[0].init.headers['Content-Type'], 'application/json');
  assert.equal(calls[0].init.body, JSON.stringify({ username: 'max' }));
});

test('omits body and content type for GET and handles 204', async () => {
  const client = loadClient();
  let init;

  await withEnv('https://api.example.com', () => withFetch(async (_url, value) => {
    init = value;
    return createResponse({ status: 204 });
  }, async () => {
    const result = await client.requestApiV1('/v1/blocks/abc', { method: 'DELETE' });
    assert.equal(result, null);
  }));

  assert.equal(init.body, undefined);
  assert.equal(init.headers['Content-Type'], undefined);
});

test('maps the backend error envelope including rate limit retry hints', async () => {
  const client = loadClient();

  await withEnv('https://api.example.com', () => withFetch(async () => createResponse({
    status: 429,
    body: { error: { code: 'RATE_LIMITED', message: 'Too many requests.', details: { retry_after_seconds: 12 } } },
    headers: { 'retry-after': '30' },
  }), async () => {
    await assert.rejects(client.requestApiV1('/v1/users/search', { query: { q: 'max' } }), (error) => {
      assert.equal(error.name, 'ApiError');
      assert.equal(error.status, 429);
      assert.equal(error.code, 'RATE_LIMITED');
      assert.equal(error.retryAfterSeconds, 12);
      return true;
    });
  }));

  await withEnv('https://api.example.com', () => withFetch(async () => createResponse({
    status: 429,
    body: { error: { code: 'RATE_LIMITED' } },
    headers: { 'retry-after': '30' },
  }), async () => {
    await assert.rejects(client.requestApiV1('/v1/x'), (error) => error.retryAfterSeconds === 30);
  }));
});

test('reports network errors, invalid JSON and missing sessions with stable codes', async () => {
  await withEnv('https://api.example.com', () => withFetch(async () => {
    throw new Error('offline');
  }, async () => {
    await assert.rejects(loadClient().requestApiV1('/v1/x'), (error) => error.code === 'API_NETWORK_ERROR');
  }));

  await withEnv('https://api.example.com', () => withFetch(async () => ({
    ok: true,
    status: 200,
    headers: { get: () => null },
    text: async () => '<html>',
  }), async () => {
    await assert.rejects(loadClient().requestApiV1('/v1/x'), (error) => error.code === 'API_INVALID_JSON');
  }));

  await withEnv('https://api.example.com', async () => {
    await assert.rejects(loadClient({ session: null }).requestApiV1('/v1/x'), (error) => error.code === 'API_SESSION_MISSING');
    await assert.rejects(loadClient({ sessionError: new Error('x') }).requestApiV1('/v1/x'), (error) => error.code === 'API_SESSION_ERROR');
  });
});

// A request whose connection died (e.g. while the app was in the background) used to hang for
// minutes; it now fails as a network error after API_V1_TIMEOUT_MS and aborts the fetch.
test('requestApiV1 times out a stalled request and aborts it', async (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const client = loadClient();
  let signal;
  await withEnv('https://api.example.com', () => withFetch((_url, init) => {
    signal = init.signal;
    return new Promise(() => {});
  }, async () => {
    const pending = client.requestApiV1('/v1/posts', { method: 'POST', body: {} });
    for (let i = 0; i < 5; i += 1) await Promise.resolve();
    context.mock.timers.tick(client.API_V1_TIMEOUT_MS);
    await assert.rejects(pending, (error) => error.code === 'API_NETWORK_ERROR');
    assert.equal(signal.aborted, true);
  }));
});
