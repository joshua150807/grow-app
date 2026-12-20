const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { loadModule } = require('../community/testUtils/loadModule.cjs');

const tabActions = { jumpTo: (name) => ({ type: 'JUMP_TO', payload: { name } }) };
const nav = loadModule(path.resolve(__dirname, './utils/ownProfileNavigation.js'), {
  'expo-router/react-navigation': { TabActions: tabActions },
});

const rootState = (names, tabsKey = 'tabs-1') => ({
  index: names.length - 1,
  routes: names.map((name) => (name === '(tabs)' ? { name, state: { key: tabsKey } } : { name })),
});

test('the plan pops every root screen above the tabs and targets the existing tab navigator', () => {
  assert.deepEqual(nav.ownProfileExitPlan(rootState(['(tabs)', 'social/stories/[userId]'])), { popCount: 1, tabsKey: 'tabs-1' });
  assert.deepEqual(nav.ownProfileExitPlan(rootState(['(tabs)', 'user/[userId]', 'social/stories/[userId]'])), { popCount: 2, tabsKey: 'tabs-1' });
  assert.equal(nav.ownProfileExitPlan(rootState(['(tabs)'])), null);
  assert.equal(nav.ownProfileExitPlan(rootState(['social/stories/[userId]'])), null);
  assert.equal(nav.ownProfileExitPlan(null), null);
});

test('opening the own profile switches the hidden tabs first and never pushes a second tab navigator', () => {
  const calls = [];
  const navigation = {
    getState: () => rootState(['(tabs)', 'social/stories/[userId]']),
    dispatch: (action) => calls.push(['dispatch', action]),
    pop: (count) => calls.push(['pop', count]),
  };
  let fallback = 0;
  nav.openOwnProfileFromStack(navigation, () => { fallback += 1; });
  assert.deepEqual(calls, [
    ['dispatch', { type: 'JUMP_TO', payload: { name: 'profile' }, target: 'tabs-1' }],
    ['pop', 1],
  ]);
  assert.equal(fallback, 0);
});

test('without tabs below the screen the fallback is used', () => {
  let fallback = 0;
  nav.openOwnProfileFromStack({ getState: () => rootState(['social/stories/[userId]']), pop: () => assert.fail('no pop') }, () => { fallback += 1; });
  nav.openOwnProfileFromStack(null, () => { fallback += 1; });
  assert.equal(fallback, 2);
});
