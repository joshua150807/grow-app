const assert = require('node:assert/strict');
const test = require('node:test');

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { buildUpdateCommand, findMissingLocalEnv, readEasConfig, shellArgs } = require('./eas-update.cjs');

test('community OTA uses the channel and EXPO_PUBLIC values of its build profile', () => {
  const command = buildUpdateCommand(readEasConfig(), 'community-testflight', '  Fix share sheet  ');
  assert.equal(command.channel, 'community-testflight');
  assert.equal(command.env.EXPO_PUBLIC_API_URL, 'https://grow-api-community-test.up.railway.app');
  assert.deepEqual(command.args, ['update', '--channel', 'community-testflight', '--message', 'Fix share sheet']);
});

test('beta OTA bundles with its EAS environment instead of the local .env', () => {
  const command = buildUpdateCommand(readEasConfig(), 'beta', 'Release');
  assert.equal(command.channel, 'beta');
  assert.deepEqual(command.env, { EXPO_PUBLIC_USE_RN_FETCH: '1' });
  assert.deepEqual(command.args, ['update', '--channel', 'beta', '--environment', 'production', '--message', 'Release']);
});

test('every build profile and its OTA update keep React Native fetch (SDK 56 switched the default to expo/fetch)', () => {
  const config = readEasConfig();
  for (const name of Object.keys(config.build)) {
    const command = buildUpdateCommand(config, name, 'msg');
    assert.equal(command.env.EXPO_PUBLIC_USE_RN_FETCH, '1', name);
  }
});

test('passes extra eas arguments through and only forwards public variables', () => {
  const config = { build: { custom: { channel: 'c', env: { EXPO_PUBLIC_X: '1', SECRET_TOKEN: 'nope' } } } };
  const command = buildUpdateCommand(config, 'custom', 'msg', ['--platform', 'ios']);
  assert.deepEqual(command.env, { EXPO_PUBLIC_X: '1' });
  assert.deepEqual(command.args.slice(-2), ['--platform', 'ios']);
});

test('refuses unknown profiles, profiles without channel and empty messages', () => {
  assert.throws(() => buildUpdateCommand(readEasConfig(), 'nope', 'msg'), /not found/);
  assert.throws(() => buildUpdateCommand({ build: { x: {} } }, 'x', 'msg'), /no channel/);
  assert.throws(() => buildUpdateCommand(readEasConfig(), 'community-testflight', '   '), /message/);
});

test('detects missing Supabase keys from process env and local .env files', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eas-update-'));
  try {
    assert.deepEqual(findMissingLocalEnv(dir, {}), ['EXPO_PUBLIC_SUPABASE_URL', 'EXPO_PUBLIC_SUPABASE_ANON_KEY']);
    fs.writeFileSync(path.join(dir, '.env'), 'EXPO_PUBLIC_SUPABASE_URL=https://x.supabase.co\nEXPO_PUBLIC_SUPABASE_ANON_KEY=\n');
    assert.deepEqual(findMissingLocalEnv(dir, {}), ['EXPO_PUBLIC_SUPABASE_ANON_KEY']);
    assert.deepEqual(findMissingLocalEnv(dir, { EXPO_PUBLIC_SUPABASE_ANON_KEY: 'key' }), []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('quotes every eas argument for cmd.exe on Windows so messages stay one argument', () => {
  const args = ['update', '--message', 'Drag & Drop "neu" fuer Todos'];
  assert.deepEqual(shellArgs(args, 'win32'), ['"update"', '"--message"', '"Drag & Drop \\"neu\\" fuer Todos"']);
  assert.deepEqual(shellArgs(args, 'darwin'), args);
  assert.deepEqual(shellArgs(args, 'linux'), args);
});

test('uploads Sentry source maps after an update only when a token is available', () => {
  const { uploadSentrySourcemaps } = require('./eas-update.cjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eas-sentry-'));
  const calls = [];
  const envs = [];
  const spawn = (cmd, args, options) => { calls.push([cmd, args, options.cwd]); envs.push(options.env); return { status: 0 }; };
  const log = console.log;
  console.log = () => {};
  try {
    assert.equal(uploadSentrySourcemaps(dir, { env: {}, spawn, platform: 'linux' }), false);
    assert.equal(calls.length, 0);
    fs.writeFileSync(path.join(dir, '.env.local'), 'SENTRY_AUTH_TOKEN=sntrys_test\n');
    assert.equal(uploadSentrySourcemaps(dir, { env: {}, spawn, platform: 'linux' }), true);
    assert.deepEqual(calls, [['npx', ['sentry-expo-upload-sourcemaps', 'dist'], dir]]);
    assert.ok(fs.existsSync(envs[0].SENTRY_CLI_EXECUTABLE), 'the real sentry-cli binary, not the Node shim');
    assert.doesNotMatch(envs[0].SENTRY_CLI_EXECUTABLE, /@sentry[\\/]cli[\\/]bin/);
    uploadSentrySourcemaps(dir, { env: { SENTRY_CLI_EXECUTABLE: 'C:\\custom\\sentry-cli.exe' }, spawn, platform: 'win32' });
    assert.equal(envs[1].SENTRY_CLI_EXECUTABLE, 'C:\\custom\\sentry-cli.exe', 'an own setting wins');
    uploadSentrySourcemaps(dir, { env: {}, spawn, platform: 'linux', resolveCli: () => null });
    assert.equal(envs[2].SENTRY_CLI_EXECUTABLE, undefined, 'without a binary the tool resolves it itself');
    assert.equal(uploadSentrySourcemaps(dir, { env: {}, spawn: () => ({ status: 1 }), platform: 'linux' }), false);
  } finally {
    console.log = log;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
