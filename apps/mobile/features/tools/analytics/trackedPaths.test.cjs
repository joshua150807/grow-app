const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { loadModule } = require('../../community/testUtils/loadModule.cjs');

const { findTrackedForPath, normalizePath } = loadModule(path.resolve(__dirname, './utils/trackedPaths.js'));

const tools = [
  { id: 'todo', title: 'To-Do', route: '/tools/todo' },
  { id: 'training-plan', title: 'Trainingsplan', route: '/tools/training-plan' },
  { id: 'habits', title: 'Gewohnheiten', route: '/tools/habits' },
  { id: 'notes', title: 'Notizen', route: '/tools/notes' },
  { id: 'coming-soon', title: 'Bald', route: '/tools/coming-soon', disabled: true },
];
const id = (pathname) => findTrackedForPath(pathname, tools)?.id ?? null;

test('tools and their sub pages', () => {
  assert.equal(id('/tools/todo'), 'todo');
  assert.equal(id('/tools/todo/'), 'todo');
  assert.equal(id('/tools/notes/new?x=1'), 'notes');
  assert.equal(id('/tools/training-v2-library'), 'training-plan');
  assert.equal(id('/tools/habits-collection-detail'), 'habits');
  assert.equal(id('/tools/habits-collections'), 'habits');
  assert.equal(id('/tools/coming-soon'), null);
  assert.equal(id('/tools'), null);
});

test('mentor, feed, community and social are tracked as areas', () => {
  assert.equal(id('/tools/mentor'), 'mentor');
  assert.equal(id('/mentor'), 'mentor');
  assert.equal(id('/'), 'feed');
  assert.equal(id('/saved-feed'), 'feed');
  assert.equal(id('/video/abc'), 'feed');
  assert.equal(id('/community'), 'community');
  assert.equal(id('/community/people'), 'community');
  assert.equal(id('/chat/123'), 'community');
  assert.equal(id('/social/create-post'), 'social');
  assert.equal(id('/user/abc'), 'social');
  assert.equal(findTrackedForPath('/social/post/1', tools).title, 'Social');
});

test('everything else is not tracked', () => {
  assert.equal(id('/profile'), null);
  assert.equal(id('/users-list'), null);
  assert.equal(id('/admin-dashboard'), null);
  assert.equal(id(''), null);
  assert.equal(id(null), null);
  assert.equal(normalizePath('/a/b/?q=1'), '/a/b');
  assert.equal(normalizePath('/'), '/');
});
