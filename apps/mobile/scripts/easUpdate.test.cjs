const assert = require('node:assert/strict');
const test = require('node:test');

const { buildUpdateCommand, readEasConfig } = require('./eas-update.cjs');

test('community OTA uses the channel and EXPO_PUBLIC values of its build profile', () => {
  const command = buildUpdateCommand(readEasConfig(), 'community-testflight', '  Fix share sheet  ');
  assert.equal(command.channel, 'community-testflight');
  assert.deepEqual(command.env, {
    EXPO_PUBLIC_API_URL: 'https://grow-api-community-test.up.railway.app',
    EXPO_PUBLIC_PROFILE_API_V1_ENABLED: 'true',
    EXPO_PUBLIC_COMMUNITY_ENABLED: 'true',
  });
  assert.deepEqual(command.args, ['update', '--channel', 'community-testflight', '--message', 'Fix share sheet']);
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
