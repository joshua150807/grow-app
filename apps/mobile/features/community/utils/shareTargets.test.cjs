const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { loadModule } = require('../testUtils/loadModule.cjs');

const errors = loadModule(path.resolve(__dirname, './communityErrors.js'));
const share = loadModule(path.resolve(__dirname, './shareTargets.js'), { './communityErrors': errors });
const api = loadModule(path.resolve(__dirname, '../services/videoShareApi.js'), {
  '../../../services/apiClient': { requestApiV1: async () => null },
  './communityNormalizers': loadModule(path.resolve(__dirname, '../services/communityNormalizers.js')),
});

const conversations = [
  { id: 'c1', type: 'direct', canSend: true, peer: { id: 'u1', username: 'bravo', avatarUrl: null } },
  { id: 'c2', type: 'group', canSend: true, title: 'Gym Crew' },
  { id: 'c3', type: 'direct', canSend: false, peer: { id: 'u9', username: 'exfriend' } },
];
const friends = [
  { id: 'u1', username: 'bravo' },
  { id: 'u2', username: 'charlie' },
];

test('builds share options from writable chats and friends without a chat', () => {
  const options = share.buildShareOptions(conversations, friends);
  assert.deepEqual(options.map((option) => [option.key, option.label]), [
    ['c:c1', '@bravo'],
    ['c:c2', 'Gym Crew'],
    ['u:u2', '@charlie'],
  ]);
  assert.deepEqual(options[2].target, { user_id: 'u2' });
});

test('filters options by name', () => {
  const options = share.buildShareOptions(conversations, friends);
  assert.deepEqual(share.filterShareOptions(options, '@cha').map((option) => option.key), ['u:u2']);
  assert.deepEqual(share.filterShareOptions(options, 'gym').map((option) => option.key), ['c:c2']);
  assert.equal(share.filterShareOptions(options, '  ').length, 3);
});

test('limits selection to ten targets', () => {
  let selection = new Set();
  for (let index = 0; index < 12; index += 1) selection = share.toggleShareSelection(selection, `k${index}`);
  assert.equal(selection.size, 10);
  selection = share.toggleShareSelection(selection, 'k0');
  assert.equal(selection.has('k0'), false);
  const options = share.buildShareOptions(conversations, friends);
  assert.deepEqual(share.selectedTargets(options, new Set(['c:c2', 'u:u2'])), [{ conversation_id: 'c2' }, { user_id: 'u2' }]);
});

test('summarizes share results', () => {
  assert.deepEqual(share.summarizeShareResult({ sentCount: 1, results: [{ status: 'sent' }] }), { tone: 'success', message: 'Video geteilt.' });
  assert.equal(share.summarizeShareResult({ sentCount: 2, results: [{ status: 'sent' }, { status: 'sent' }, { status: 'failed' }] }).tone, 'warning');
  assert.match(share.summarizeShareResult({ sentCount: 0, results: [{ status: 'failed', errorCode: 'COMMUNITY_SUSPENDED' }] }).message, /gesperrt/);
});

test('normalizes shared videos and results', () => {
  assert.deepEqual(api.normalizeSharedVideo({ video: { id: 'v1', title: 'Clip', video_url: 'https://v', thumbnail_url: null } }), {
    id: 'v1', title: 'Clip', source: 'https://v', thumbnail: null,
  });
  assert.throws(() => api.normalizeSharedVideo({ video: { id: 'v1' } }));
  const results = api.normalizeShareResults({ results: [{ status: 'sent', conversation_id: 'c1' }, { status: 'failed', error_code: 'NOT_FRIENDS' }] });
  assert.equal(results.sentCount, 1);
  assert.equal(results.results[1].errorCode, 'NOT_FRIENDS');
});
