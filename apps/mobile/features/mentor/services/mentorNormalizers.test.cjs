const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { transformFileSync } = require('@babel/core');
const transformModulesCommonJs = require('@babel/plugin-transform-modules-commonjs');

function loadNormalizers() {
  const filename = path.resolve(__dirname, 'mentorNormalizers.js');
  const code = transformFileSync(filename, {
    babelrc: false,
    configFile: false,
    plugins: [transformModulesCommonJs],
  }).code;
  const module = { exports: {} };
  new Function('module', 'exports', 'require', code)(module, module.exports, require);
  return module.exports;
}

const n = loadNormalizers();

test('settings default to no consent and safe toggles', () => {
  assert.deepEqual(n.normalizeMentorSettings({ settings: {} }), {
    tier: 'premium',
    available: true,
    dailyLimit: 0,
    hasConsent: false,
    consentRequiredVersion: 'v1',
    consentedAt: null,
    memoryEnabled: true,
    journalAccessEnabled: false,
    notesAccessEnabled: false,
    weeklyReviewEnabled: true,
    persona: 'balanced',
  });
  assert.equal(n.normalizeMentorSettings({ settings: { weekly_review_enabled: false } }).weeklyReviewEnabled, false);
  assert.equal(n.normalizeMentorSettings({ settings: { has_consent: true } }).hasConsent, true);
  assert.equal(n.normalizeMentorSettings({ settings: { has_consent: 'true' } }).hasConsent, false);
});

test('settings carry the Grow Premium paywall state', () => {
  const free = n.normalizeMentorSettings({ settings: { tier: 'free', available: false, daily_limit: 0 } });
  assert.equal(free.tier, 'free');
  assert.equal(free.available, false);
  const premium = n.normalizeMentorSettings({ settings: { tier: 'premium', available: true, daily_limit: 20 } });
  assert.deepEqual([premium.tier, premium.available, premium.dailyLimit], ['premium', true, 20]);
  assert.equal(n.normalizeMentorSettings({ settings: { tier: 'gold' } }).tier, 'premium');
});

test('conversation list drops invalid rows and falls back to a title', () => {
  const result = n.normalizeMentorConversationList({
    conversations: [{ id: 'a', title: '  ' }, null, { title: 'no id' }],
    page: 0,
    has_more: true,
  });
  assert.equal(result.conversations.length, 1);
  assert.equal(result.conversations[0].title, 'Neuer Chat');
  assert.equal(result.hasMore, true);
});

test('messages only accept user and assistant roles', () => {
  const page = n.normalizeMentorMessagePage({
    conversation: { id: 'c', title: 'T' },
    messages: [
      { id: '1', role: 'user', content: 'hi' },
      { id: '2', role: 'system', content: 'secret' },
      { id: '3', role: 'assistant', content: 'hallo' },
    ],
  });
  assert.deepEqual(page.messages.map((m) => m.id), ['1', '3']);
});

test('send result requires conversation and both messages', () => {
  const ok = n.normalizeMentorSendResult({
    conversation: { id: 'c', title: 'T' },
    user_message: { id: '1', role: 'user', content: 'a' },
    assistant_message: { id: '2', role: 'assistant', content: 'b' },
    safety: { crisis_resources_shown: true },
    usage: { used: 2, limit: 30, remaining: 28, resets_at: '2026-11-27T23:00:00.000Z' },
  });
  assert.equal(ok.crisisResourcesShown, true);
  assert.equal(ok.usage.remaining, 28);
  assert.throws(() => n.normalizeMentorSendResult({ conversation: { id: 'c' } }), (error) => (
    error.code === 'MENTOR_API_INVALID_RESPONSE'
  ));
});

test('usage clamps negative values', () => {
  assert.deepEqual(n.normalizeMentorUsage({ usage: { used: -1, limit: 30, remaining: -5 } }), {
    tier: 'premium',
    used: 0,
    limit: 30,
    remaining: 0,
    resetsAt: null,
    upgradeAvailable: false,
  });
  assert.equal(n.normalizeMentorUsage({ usage: { tier: 'free', upgrade_available: true } }).upgradeAvailable, true);
});

test('error messages are German and cover limit reset time', () => {
  assert.match(n.getMentorErrorMessage('MENTOR_DAILY_LIMIT_REACHED'), /Tageslimit/);
  assert.match(
    n.getMentorErrorMessage('MENTOR_DAILY_LIMIT_REACHED', { resetsAt: new Date(2026, 10, 28, 0, 0).toISOString() }),
    /Ab 00:00 Uhr/,
  );
  assert.match(n.getMentorErrorMessage('MENTOR_PROVIDER_TIMEOUT'), /zu lange/);
  assert.match(n.getMentorErrorMessage('MENTOR_PREMIUM_REQUIRED'), /Grow Premium/);
  assert.match(n.getMentorErrorMessage('MENTOR_DAILY_LIMIT_REACHED', { upgradeAvailable: true }), /Grow Premium/);
  assert.match(n.getMentorErrorMessage('SOMETHING_NEW'), /schiefgelaufen/);
});

test('memories normalize category, status and drop empty entries', () => {
  const list = n.normalizeMentorMemoryList({
    memories: [
      { id: '1', category: 'health', content: ' Knie ', status: 'resolved' },
      { id: '2', category: 'hacker', content: 'x', status: 'weird' },
      { id: '3', category: 'goals', content: '   ' },
      null,
    ],
  });
  assert.deepEqual(list.map((m) => [m.id, m.category, m.content, m.status]), [
    ['1', 'health', 'Knie', 'resolved'],
    ['2', 'other', 'x', 'active'],
  ]);
});

test('memories group by category in fixed order with active first', () => {
  const groups = n.groupMentorMemories([
    { id: 'a', category: 'other', status: 'active' },
    { id: 'b', category: 'goals', status: 'resolved' },
    { id: 'c', category: 'goals', status: 'active' },
  ]);
  assert.deepEqual(groups.map((g) => g.title), ['Ziele', 'Sonstiges']);
  assert.deepEqual(groups[0].data.map((m) => m.id), ['c', 'b']);
});

test('messages carry valid actions only', () => {
  const message = n.normalizeMentorMessage({
    id: 'm', role: 'assistant', content: 'x',
    actions: [
      { id: 'a1', type: 'habit.create', summary: 'Gewohnheit anlegen', status: 'proposed' },
      { id: 'a2', summary: '  ', status: 'proposed' },
      { id: 'a3', summary: 'Komisch', status: 'hacked' },
    ],
  });
  assert.deepEqual(message.actions.map((a) => [a.id, a.status]), [['a1', 'proposed'], ['a3', 'failed']]);
  assert.deepEqual(n.normalizeMentorMessage({ id: 'u', role: 'user', content: 'y' }).actions, []);
});

test('replaceMentorAction updates only the matching action', () => {
  const messages = [
    { id: 'm1', actions: [{ id: 'a1', status: 'proposed' }] },
    { id: 'm2', actions: [] },
  ];
  const next = n.replaceMentorAction(messages, { id: 'a1', status: 'executed' });
  assert.equal(next[0].actions[0].status, 'executed');
  assert.equal(next[1], messages[1]);
  assert.equal(messages[0].actions[0].status, 'proposed');
});

test('SSE parser emits complete events across chunk boundaries', () => {
  const events = [];
  const parser = n.createMentorSseParser((event) => events.push(event));
  parser.push('event: delta\ndata: {"text":"Hal');
  assert.equal(events.length, 0);
  parser.push('lo"}\n\nevent: delta\r\ndata: {"text":" du"}\r\n\r\n: comment\n\nevent: done\n');
  parser.push('data: {"ok":true}\n\n');
  parser.end();
  assert.deepEqual(events, [
    { event: 'delta', data: { text: 'Hallo' } },
    { event: 'delta', data: { text: ' du' } },
    { event: 'done', data: { ok: true } },
  ]);
});

test('SSE parser skips invalid JSON and flushes a trailing event on end', () => {
  const events = [];
  const parser = n.createMentorSseParser((event) => events.push(event));
  parser.push('event: delta\ndata: {broken\n\nevent: error\ndata: {"error":{"code":"X"}}');
  assert.equal(events.length, 0);
  parser.end();
  assert.deepEqual(events, [{ event: 'error', data: { error: { code: 'X' } } }]);
});

test('messages carry normalized reply feedback (P4c)', () => {
  const base = { id: 'm1', role: 'assistant', content: 'x' };
  assert.equal(n.normalizeMentorMessage(base).feedback, null);
  assert.deepEqual(n.normalizeMentorMessage({ ...base, feedback: { rating: 'up', reason: 'wrong' } }).feedback, { rating: 'up', reason: null });
  assert.deepEqual(n.normalizeMentorMessage({ ...base, feedback: { rating: 'down', reason: 'too_long' } }).feedback, { rating: 'down', reason: 'too_long' });
  assert.deepEqual(n.normalizeMentorFeedback({ rating: 'down', reason: 'bogus' }), { rating: 'down', reason: null });
  assert.equal(n.normalizeMentorFeedback({ rating: 'meh' }), null);
  assert.deepEqual(n.MENTOR_FEEDBACK_REASONS.map((r) => r.value), ['wrong', 'unhelpful', 'tone', 'too_long', 'other']);
  assert.equal(n.getMentorErrorMessage('MENTOR_MESSAGE_NOT_FOUND'), 'Diese Nachricht gibt es nicht mehr.');
});

test('replaceMentorFeedback updates only the matching message', () => {
  const messages = [{ id: 'a', feedback: null }, { id: 'b', feedback: null }];
  const next = n.replaceMentorFeedback(messages, 'b', { rating: 'up', reason: null });
  assert.deepEqual(next[1].feedback, { rating: 'up', reason: null });
  assert.equal(next[0], messages[0]);
  assert.equal(messages[1].feedback, null);
});

test('settings carry the mentor persona with balanced as fallback (P4e)', () => {
  assert.equal(n.normalizeMentorSettings({ settings: { persona: 'direct' } }).persona, 'direct');
  assert.equal(n.normalizeMentorSettings({ settings: { persona: 'rude' } }).persona, 'balanced');
  assert.equal(n.normalizeMentorSettings({ settings: {} }).persona, 'balanced');
  assert.deepEqual(n.MENTOR_PERSONAS.map((p) => p.value), ['balanced', 'direct', 'supportive']);
});
