const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { loadModule } = require('../testUtils/loadModule.cjs');

const nav = loadModule(path.resolve(__dirname, './groupNavigation.js'));

const state = (names) => ({ index: names.length - 1, routes: names.map((name) => ({ name })) });

test('pops settings and the left chat back to the tabs', () => {
  assert.equal(nav.leftGroupPopCount(state(['(tabs)', 'chat/[conversationId]', 'group-settings/[conversationId]'])), 2);
});

test('pops only the settings when no chat is below them', () => {
  assert.equal(nav.leftGroupPopCount(state(['(tabs)', 'group-settings/[conversationId]'])), 1);
  assert.equal(nav.leftGroupPopCount(state(['group-settings/[conversationId]'])), 0);
  assert.equal(nav.leftGroupPopCount(undefined), 0);
});

test('falls back when the stack cannot be popped', () => {
  const calls = [];
  nav.closeLeftGroupScreens({ getState: () => state(['group-settings/[conversationId]']), pop: () => calls.push('pop') }, () => calls.push('fallback'));
  nav.closeLeftGroupScreens({ getState: () => state(['(tabs)', 'chat/[conversationId]', 'group-settings/[conversationId]']), pop: (count) => calls.push(`pop:${count}`) }, () => calls.push('fallback'));
  assert.deepEqual(calls, ['fallback', 'pop:2']);
});
