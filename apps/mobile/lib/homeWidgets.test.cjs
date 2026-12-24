const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const babel = require('@babel/core');

const { loadModule } = require('../test-utils/loadModule.cjs');

const silentLogger = { logger: { warn() {}, debug() {}, error() {} } };
const mobileRoot = path.resolve(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(mobileRoot, relative), 'utf8');

const data = loadModule(path.resolve(__dirname, 'homeWidgetsData.js'));

// Thursday, 17 December 2026, 09:41 local time (habit day index 3).
const NOW = new Date(2026, 11, 17, 9, 41);

// ---------------------------------------------------------------------------------------------
// Data builders
// ---------------------------------------------------------------------------------------------

test('habits: only today\'s habits, open ones first, and from midnight the next day all open', () => {
  const habits = [
    { id: 'water', name: 'Wasser trinken', days: [0, 1, 2, 3, 4, 5, 6] },
    { id: 'read', name: 'Lesen', days: [3] },
    { id: 'gym', name: '  ', days: ['3'] },
    { id: 'fri', name: 'Nur Freitag', days: [4] },
    { id: 'broken', name: 'Kaputt', days: null },
  ];
  const [today, tomorrow] = data.buildHabitsWidgetTimeline({ habits, completedIds: ['water'], now: NOW });

  assert.equal(today.date, NOW);
  assert.equal(today.props.total, 3);
  assert.equal(today.props.done, 1);
  assert.deepEqual(today.props.items.map((item) => item.id), ['read', 'gym', 'water']);
  assert.equal(today.props.items[1].name, 'Gewohnheit', 'blank names get a neutral label');
  assert.equal(today.props.items[2].done, true);

  assert.equal(tomorrow.date.getTime(), new Date(2026, 11, 18).getTime());
  assert.deepEqual(tomorrow.props.items.map((item) => item.id), ['water', 'fri']);
  assert.equal(tomorrow.props.done, 0, 'yesterday\'s ticks do not carry over');
  assert.doesNotThrow(() => JSON.stringify(today.props));
});

test('habits: a long list is cut and says how many more there are', () => {
  const habits = Array.from({ length: 9 }, (_, index) => ({ id: `h${index}`, name: `H${index}`, days: [3] }));
  const [today] = data.buildHabitsWidgetTimeline({ habits, completedIds: [], now: NOW });
  assert.equal(today.props.items.length, data.HABITS_WIDGET_MAX_ITEMS);
  assert.equal(today.props.more, 9 - data.HABITS_WIDGET_MAX_ITEMS);
  assert.equal(today.props.total, 9);
});

test('habits: Sunday counts as the last day of the week, like the habit screen', () => {
  assert.equal(data.habitDayIndex(new Date(2026, 11, 20)), 6);
  assert.equal(data.habitDayIndex(new Date(2026, 11, 14)), 0);
});

test('steps: shows when the number was taken and drops to 0 at midnight', () => {
  const [now, midnight] = data.buildStepsWidgetTimeline({ steps: 8432.7, now: NOW });
  assert.equal(now.props.stepsLabel, '8.432');
  assert.equal(now.props.note, 'Stand 09:41');
  assert.equal(midnight.date.getTime(), new Date(2026, 11, 18).getTime());
  assert.equal(midnight.props.stepsLabel, '0');

  const off = data.buildStepsWidgetTimeline({ available: false, now: NOW });
  assert.equal(off.length, 1);
  assert.equal(off[0].props.available, false);
});

test('points: balance, coins and the way to the next coin, like the wallet', () => {
  const props = data.buildPointsWidgetProps({ points: 12345, availablePoints: 640, coins: 3, pointsPerCoin: 1000, enabled: true });
  assert.equal(props.pointsLabel, '12.345');
  assert.equal(props.coinsLabel, '3');
  assert.equal(props.progress, 0.64);
  assert.equal(props.note, 'Noch 360 bis zur Coin');

  const ready = data.buildPointsWidgetProps({ points: 2500, availablePoints: 2500, coins: 0, pointsPerCoin: 1000, enabled: true });
  assert.equal(ready.progress, 1);
  assert.equal(ready.note, '2 Coins eintauschbar');

  assert.equal(data.buildPointsWidgetProps({ enabled: false }).enabled, false);
  assert.equal(data.buildPointsWidgetProps(null).enabled, false);
});

test('training: the unit the server suggests next, else the first strength unit', () => {
  const plan = {
    name: 'Push Pull Legs',
    nextUnit: { id: 'pull' },
    units: [
      { id: 'run', name: 'Lauf', unitType: 'run', exercises: [] },
      { id: 'push', name: 'Push', unitType: 'strength', exercises: [] },
      { id: 'pull', name: 'Pull', unitType: 'strength', exercises: [{ targetSets: [{ plannedRestSeconds: 120 }, { plannedRestSeconds: 120 }] }, { targetSets: [{}] }] },
    ],
  };
  const props = data.buildTrainingWidgetProps(plan);
  assert.equal(props.planName, 'Push Pull Legs');
  assert.equal(props.unitName, 'Pull');
  // 3 sets × 40 s + 120 + 120 + 180 s rest = 540 s = 9 min (trainingV2ViewModel estimate).
  assert.equal(props.detail, '2 Übungen · ca. 9 Min');

  const fallback = data.buildTrainingWidgetProps({ ...plan, nextUnit: { id: 'run' } });
  assert.equal(fallback.unitName, 'Push', 'a run unit is never shown as the next strength workout');
  assert.match(fallback.detail, /^0 Übungen/);

  assert.equal(data.buildTrainingWidgetProps(null).hasPlan, false);
  assert.equal(data.buildTrainingWidgetProps({ name: 'Nur Laufen', units: [{ id: 'r', unitType: 'run' }] }).unitName, 'Keine Krafteinheit');
});

// ---------------------------------------------------------------------------------------------
// Controller
// ---------------------------------------------------------------------------------------------

function createFakeWidget() {
  const widget = { snapshots: [], timelines: [] };
  widget.updateSnapshot = (props) => widget.snapshots.push(props);
  widget.updateTimeline = (entries) => widget.timelines.push(entries);
  return widget;
}

function loadController(widgets) {
  const mod = loadModule(path.resolve(__dirname, 'homeWidgets.js'), { './logger': silentLogger });
  mod.setHomeWidgetsLoaderForTests(() => widgets);
  return mod;
}

test('controller: sends data once and skips unchanged data, so WidgetKit is not woken for nothing', () => {
  const widgets = { habits: createFakeWidget(), steps: createFakeWidget(), points: createFakeWidget(), training: createFakeWidget() };
  const mod = loadController(widgets);

  assert.equal(mod.setHomeWidgetSnapshot('points', { signedIn: true, pointsLabel: '1' }), true);
  assert.equal(mod.setHomeWidgetSnapshot('points', { signedIn: true, pointsLabel: '1' }), true);
  assert.equal(widgets.points.snapshots.length, 1);
  mod.setHomeWidgetSnapshot('points', { signedIn: true, pointsLabel: '2' });
  assert.equal(widgets.points.snapshots.length, 2);

  const timeline = data.buildHabitsWidgetTimeline({ habits: [], completedIds: [], now: NOW });
  mod.setHomeWidgetTimeline('habits', timeline);
  // Same data a minute later: the first entry's "now" moved, nothing else.
  const later = data.buildHabitsWidgetTimeline({ habits: [], completedIds: [], now: new Date(NOW.getTime() + 60_000) });
  mod.setHomeWidgetTimeline('habits', later);
  assert.equal(widgets.habits.timelines.length, 1);
  assert.equal(mod.setHomeWidgetTimeline('habits', []), false);
});

test('controller: signing out puts every widget back to the neutral state', () => {
  const widgets = { habits: createFakeWidget(), steps: createFakeWidget(), points: createFakeWidget(), training: createFakeWidget() };
  const mod = loadController(widgets);
  mod.clearHomeWidgets();
  for (const key of mod.HOME_WIDGET_KEYS) {
    assert.deepEqual(widgets[key].snapshots, [{ signedIn: false }], key);
  }
});

test('controller: without the native module (Android, older build via OTA) nothing breaks', () => {
  const missing = loadController(null);
  assert.equal(missing.areHomeWidgetsAvailable(), false);
  assert.equal(missing.setHomeWidgetSnapshot('points', { signedIn: true }), false);
  assert.doesNotThrow(() => missing.clearHomeWidgets());

  const throwing = loadModule(path.resolve(__dirname, 'homeWidgets.js'), { './logger': silentLogger });
  throwing.setHomeWidgetsLoaderForTests(() => { throw new Error('Cannot find native module ExpoWidgets'); });
  assert.equal(throwing.areHomeWidgetsAvailable(), false);

  const failing = loadController({ points: { updateSnapshot() { throw new Error('boom'); } } });
  assert.equal(failing.setHomeWidgetSnapshot('points', { signedIn: true }), false);
});

test('controller: loads the layout lazily, so importing it needs no native module', () => {
  const source = read('lib/homeWidgets.js');
  assert.doesNotMatch(source, /^import .*homeWidgetsLayout/m);
  assert.match(source, /require\('\.\/homeWidgetsLayout'\)/);
  assert.match(read('lib/homeWidgetsLayout.js'), /homeWidgets = null/);
});

// ---------------------------------------------------------------------------------------------
// Sync
// ---------------------------------------------------------------------------------------------

function loadSync(overrides = {}) {
  const sent = [];
  const calls = { requestPermissions: 0 };
  const mocks = {
    './logger': silentLogger,
    './homeWidgets': {
      areHomeWidgetsAvailable: () => true,
      setHomeWidgetSnapshot: (key, props) => { sent.push({ key, props }); return true; },
      setHomeWidgetTimeline: (key, entries) => { sent.push({ key, entries }); return true; },
    },
    'expo-sensors': {
      Pedometer: {
        isAvailableAsync: async () => true,
        getPermissionsAsync: async () => ({ granted: true }),
        requestPermissionsAsync: async () => { calls.requestPermissions += 1; return { granted: true }; },
        getStepCountAsync: async () => ({ steps: 4321 }),
        ...overrides.Pedometer,
      },
    },
    '../features/tools/habits/services/habits': {
      // Every day: this test runs with the real date.
      getHabits: async () => [{ id: 'water', name: 'Wasser', days: [0, 1, 2, 3, 4, 5, 6] }],
      getCompletionsForDate: async (date) => { calls.completionsDate = date; return ['water']; },
      ...overrides.habits,
    },
    '../features/tools/habits/services/habitCache': {
      getHabitsCacheKey: (userId) => `habits:${userId}`,
      getHabitCompletionsCacheKey: (userId, date) => `habitCompletions:${userId}:${date}`,
      getOwnerCache: (key) => overrides.cache?.[key] ?? null,
    },
    '../features/gamification/services/growPoints': {
      getGrowWallet: async () => ({ points: 100, availablePoints: 100, coins: 0, pointsPerCoin: 1000, enabled: true }),
      ...overrides.points,
    },
    '../features/tools/training-v2/services/trainingV2Api': {
      listTrainingV2Plans: async () => [{ id: 'old', status: 'archived' }, { id: 'p1', status: 'active' }],
      getTrainingV2Plan: async (id) => { calls.planId = id; return { id, name: 'Plan', nextUnit: { id: 'u' }, units: [{ id: 'u', name: 'Oberkörper', unitType: 'strength', exercises: [] }] }; },
      ...overrides.training,
    },
  };
  const mod = loadModule(path.resolve(__dirname, 'homeWidgetsSync.js'), mocks);
  return { mod, sent, calls };
}

test('sync: loads every widget for the signed-in user', async () => {
  const { mod, sent, calls } = loadSync();
  await mod.refreshAllHomeWidgets('user-1', () => true);
  const byKey = Object.fromEntries(sent.map((entry) => [entry.key, entry]));
  assert.deepEqual(Object.keys(byKey).sort(), ['habits', 'points', 'steps', 'training']);
  assert.equal(byKey.habits.entries[0].props.done, 1);
  assert.match(calls.completionsDate, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(byKey.steps.entries[0].props.stepsLabel, '4.321');
  assert.equal(byKey.points.props.pointsLabel, '100');
  assert.equal(calls.planId, 'p1', 'the active plan is loaded, not an archived one');
  assert.equal(byKey.training.props.unitName, 'Oberkörper');
});

test('sync: an answer that arrives after sign-out or an account switch is dropped', async () => {
  const { mod, sent } = loadSync();
  await mod.refreshAllHomeWidgets('user-1', () => false);
  assert.deepEqual(sent, []);
});

test('sync: a failed load keeps what the widget shows', async () => {
  const failing = async () => { throw new Error('offline'); };
  const { mod, sent } = loadSync({
    habits: { getHabits: failing },
    points: { getGrowWallet: failing },
    training: { listTrainingV2Plans: failing },
    Pedometer: { getStepCountAsync: failing },
  });
  await mod.refreshAllHomeWidgets('user-1', () => true);
  assert.deepEqual(sent, []);
});

test('sync: never asks for the motion permission; without it the steps widget says so', async () => {
  const { mod, sent, calls } = loadSync({ Pedometer: { getPermissionsAsync: async () => ({ granted: false, status: 'undetermined' }) } });
  await mod.refreshStepsWidget(() => true);
  assert.equal(calls.requestPermissions, 0);
  assert.equal(sent[0].entries[0].props.available, false);
});

test('sync: a ticked habit updates the widget from the habit screen\'s cache without network', () => {
  const day = '2026-12-17';
  const { mod, sent } = loadSync({
    cache: {
      'habits:user-1': [{ id: 'water', name: 'Wasser', days: [3] }],
      [`habitCompletions:user-1:${day}`]: ['water'],
    },
  });
  assert.equal(mod.pushHabitsWidgetFromCache('user-1', { now: NOW }), true);
  assert.equal(sent[0].entries[0].props.done, 1);
  assert.equal(mod.pushHabitsWidgetFromCache('user-2', { now: NOW }), false, 'nothing cached for this user');
});

test('the root layout keeps the widgets in step with the session and clears them on sign-out', () => {
  const root = read('app/_layout.jsx');
  assert.match(root, /import \{ useHomeWidgetsSync \} from '\.\.\/hooks\/useHomeWidgetsSync';/);
  assert.match(root, /useHomeWidgetsSync\(session === undefined \? undefined : session\?\.user\?\.id \?\? null\);/);

  const hook = read('hooks/useHomeWidgetsSync.js');
  assert.match(hook, /if \(!userId \|\| \(widgetOwnerId && widgetOwnerId !== userId\)\) clearHomeWidgets\(\);/);
  assert.match(hook, /subscribeToHabitCompletionChanges/);
  assert.match(hook, /subscribeGrowPointsEvents/);
  assert.match(hook, /current = false;/, 'late answers of a previous user are dropped');
});

// ---------------------------------------------------------------------------------------------
// Taps on a widget
// ---------------------------------------------------------------------------------------------

test('widget links: only growapp://widget/<name> is taken over, every other URL passes through', () => {
  const links = loadModule(path.resolve(__dirname, 'widgetLinks.js'));
  const intent = loadModule(path.join(mobileRoot, 'app/+native-intent.js'), { '../lib/widgetLinks': links });

  assert.equal(intent.redirectSystemPath({ path: 'growapp://widget/habits', initial: true }), '/');
  assert.equal(links.takePendingWidgetRoute(), '/tools/habits');
  assert.equal(links.takePendingWidgetRoute(), null, 'a link opens once');

  assert.equal(intent.redirectSystemPath({ path: 'growapp://widget/points', initial: false }), null, 'no router navigation while running');
  assert.equal(links.takePendingWidgetRoute(), '/tools/grow-coin');

  const authLink = 'growapp://reset-password#access_token=abc&refresh_token=def&type=recovery';
  assert.equal(intent.redirectSystemPath({ path: authLink, initial: true }), authLink);
  assert.equal(intent.redirectSystemPath({ path: '/social/user/1', initial: false }), '/social/user/1');
  assert.equal(intent.redirectSystemPath({ path: 'growapp://widget/unknown', initial: false }), null);
  assert.equal(links.takePendingWidgetRoute(), null, 'unknown widget names open nothing');

  assert.deepEqual(links.WIDGET_LINK_ROUTES.steps, { pathname: '/profile/statistics/[tool]', params: { tool: 'steps', period: 'day' } });
  assert.equal(links.WIDGET_LINK_ROUTES.training, '/tools/training-v2-my-training');
  for (const route of ['tools/habits', 'tools/training-v2-my-training', 'tools/grow-coin', 'profile/statistics/[tool]']) {
    assert.ok(fs.existsSync(path.join(mobileRoot, 'app/(tabs)', `${route}.jsx`)), `${route} exists`);
  }
});

test('widget links: the tab layout (signed in only) opens the parked screen', () => {
  const tabs = read('app/(tabs)/_layout.jsx');
  assert.match(tabs, /useWidgetLinkRouting\(\{ userId: currentUserId \}\);/);
  const hook = read('hooks/useWidgetLinkRouting.js');
  assert.match(hook, /if \(!userId\) return undefined;/);
  assert.match(hook, /takePendingWidgetRoute\(\)/);
  assert.match(hook, /router\.push\(route\)/);
});

// ---------------------------------------------------------------------------------------------
// Layout (runs inside the widget extension)
// ---------------------------------------------------------------------------------------------

const WIDGETS = {
  HabitsWidget: { name: 'GrowHabits', url: 'growapp://widget/habits' },
  StepsWidget: { name: 'GrowSteps', url: 'growapp://widget/steps' },
  PointsWidget: { name: 'GrowPoints', url: 'growapp://widget/points' },
  TrainingWidget: { name: 'GrowTraining', url: 'growapp://widget/training' },
};

let compiled;
function compileLayouts() {
  if (compiled) return compiled;
  const filename = path.join(mobileRoot, 'lib/homeWidgetsLayout.ios.js');
  const { code } = babel.transformFileSync(filename, {
    babelrc: false,
    configFile: false,
    presets: [['babel-preset-expo', {}]],
    caller: { name: 'metro', bundler: 'metro', platform: 'ios', isDev: false },
    filename,
  });
  compiled = { code };
  for (const variable of Object.keys(WIDGETS)) {
    const match = code.match(new RegExp(`var ${variable}\\s*=\\s*\`([\\s\\S]*?)\`;`));
    assert.ok(match, `the widget directive turned ${variable} into a string`);
    compiled[variable] = vm.runInNewContext(`\`${match[1]}\``);
  }
  return compiled;
}

const modifier = (name) => (...args) => ({ modifier: name, args });
const widgetGlobals = {
  _jsx: (type, props) => ({ type, props }),
  _jsxs: (type, props) => ({ type, props }),
  Text: 'Text', HStack: 'HStack', VStack: 'VStack', Image: 'Image', ProgressView: 'ProgressView', Spacer: 'Spacer',
  ...Object.fromEntries(['background', 'containerBackground', 'font', 'foregroundStyle', 'frame', 'lineLimit', 'monospacedDigit', 'padding', 'tint', 'widgetURL']
    .map((name) => [name, modifier(name)])),
};

// The widget environment as iOS 17+ passes it: with content margins.
const IOS17_MARGINS = { top: 16, bottom: 16, leading: 16, trailing: 16 };

function render(variable, props, family, environment = {}) {
  const layout = vm.runInNewContext(`(${compileLayouts()[variable]})`, { ...widgetGlobals, Date });
  return layout(JSON.parse(JSON.stringify(props)), { widgetFamily: family, colorScheme: 'dark', ...environment });
}

function collect(node, found = { texts: [], modifiers: [], types: [] }) {
  if (node == null || typeof node !== 'object') {
    if (typeof node === 'string') found.texts.push(node);
    return found;
  }
  if (Array.isArray(node)) { node.forEach((child) => collect(child, found)); return found; }
  found.types.push(node.type);
  (node.props?.modifiers ?? []).forEach((entry) => found.modifiers.push(entry));
  collect(node.props?.children, found);
  return found;
}

test('layout: every widget renders signed out, links to its screen and fills its background', () => {
  for (const [variable, { url }] of Object.entries(WIDGETS)) {
    for (const family of ['systemSmall', 'systemMedium']) {
      const tree = render(variable, { signedIn: false }, family);
      const { texts, modifiers } = collect(tree);
      assert.ok(texts.some((text) => text.startsWith('Öffne Grow')), `${variable} asks to open Grow`);
      const urls = modifiers.filter((entry) => entry.modifier === 'widgetURL');
      assert.deepEqual(urls.map((entry) => entry.args[0]), [url], `${variable} has exactly one widget URL`);
      assert.ok(modifiers.some((entry) => entry.modifier === 'containerBackground' && entry.args[1] === 'widget'));
      assert.ok(modifiers.some((entry) => entry.modifier === 'background'), 'iOS 16 has no container background');
    }
  }
});

test('layout: on iOS 17+ only the container background, so tinted and clear Home Screens stay readable', () => {
  // In the tinted/clear Home Screen modes iOS removes the container background and draws every
  // remaining opaque area in one tint: an own background fill became a white block over the text.
  for (const variable of Object.keys(WIDGETS)) {
    for (const family of ['systemSmall', 'systemMedium']) {
      for (const props of [{ signedIn: false }, { signedIn: true }]) {
        const tree = render(variable, props, family, { widgetContentMargins: IOS17_MARGINS, widgetRenderingMode: 'accented' });
        const { modifiers } = collect(tree);
        assert.equal(modifiers.filter((entry) => entry.modifier === 'background').length, 0, `${variable} ${family} paints no own background`);
        assert.ok(modifiers.some((entry) => entry.modifier === 'containerBackground' && entry.args[1] === 'widget'));
      }
    }
  }
});

test('layout: renders the data of every widget, the habit list only in the medium size', () => {
  const habits = data.buildHabitsWidgetTimeline({
    habits: [{ id: 'a', name: 'Wasser', days: [3] }, { id: 'b', name: 'Lesen', days: [3] }],
    completedIds: ['a'],
    now: NOW,
  })[0].props;
  const small = collect(render('HabitsWidget', habits, 'systemSmall')).texts;
  assert.ok(small.includes('1/2'));
  assert.ok(!small.includes('Lesen'));
  const medium = collect(render('HabitsWidget', habits, 'systemMedium')).texts;
  assert.ok(medium.includes('Lesen') && medium.includes('Wasser'));

  const empty = data.buildHabitsWidgetTimeline({ habits: [], completedIds: [], now: NOW })[0].props;
  assert.ok(collect(render('HabitsWidget', empty, 'systemSmall')).texts.includes('Heute nichts geplant'));

  const steps = collect(render('StepsWidget', data.buildStepsWidgetTimeline({ steps: 8432, now: NOW })[0].props, 'systemSmall')).texts;
  assert.ok(steps.includes('8.432') && steps.includes('Stand 09:41'));

  const points = collect(render('PointsWidget', data.buildPointsWidgetProps({ points: 12345, availablePoints: 640, coins: 3, pointsPerCoin: 1000, enabled: true }), 'systemSmall'));
  assert.ok(points.texts.includes('12.345') && points.texts.includes('3 Coins'));
  assert.ok(points.types.includes('ProgressView'));
  const pointsOff = collect(render('PointsWidget', data.buildPointsWidgetProps({ enabled: false }), 'systemSmall')).texts;
  assert.ok(pointsOff.includes('Grow Points sind gerade aus'));

  const training = collect(render('TrainingWidget', data.buildTrainingWidgetProps({
    name: 'PPL', nextUnit: { id: 'u' }, units: [{ id: 'u', name: 'Pull', unitType: 'strength', exercises: [] }],
  }), 'systemMedium')).texts;
  assert.ok(training.includes('PPL') && training.includes('Pull'));
});

test('layout: only Expo UI pieces that exist in the installed version', () => {
  const uiRoot = path.dirname(require.resolve('@expo/ui/package.json', { paths: [mobileRoot] }));
  const components = fs.readFileSync(path.join(uiRoot, 'build/swift-ui/index.d.ts'), 'utf8');
  const modifierDir = path.join(uiRoot, 'build/swift-ui/modifiers');
  const modifiers = fs.readdirSync(modifierDir)
    .filter((file) => file.endsWith('.d.ts'))
    .map((file) => fs.readFileSync(path.join(modifierDir, file), 'utf8'))
    .join('\n');
  for (const name of ['Text', 'HStack', 'VStack', 'Image', 'ProgressView', 'Spacer']) {
    assert.match(components, new RegExp(`\\./${name}'|\\b${name}\\b`), `${name} is exported`);
  }
  for (const name of ['background', 'containerBackground', 'font', 'foregroundStyle', 'frame', 'lineLimit', 'monospacedDigit', 'padding', 'tint', 'widgetURL']) {
    assert.match(modifiers, new RegExp(`export declare (const|function) ${name}\\b`), `${name} modifier exists`);
  }
});

test('app config registers the four widgets under the names the layout creates', () => {
  const config = JSON.parse(read('app.json')).expo;
  const plugin = config.plugins.find((entry) => Array.isArray(entry) && entry[0] === 'expo-widgets');
  const source = read('lib/homeWidgetsLayout.ios.js');
  const created = [...source.matchAll(/createWidget\('(\w+)'/g)].map((match) => match[1]);
  assert.deepEqual(plugin[1].widgets.map((widget) => widget.name), created);
  assert.deepEqual(created, Object.values(WIDGETS).map((widget) => widget.name));
  for (const widget of plugin[1].widgets) {
    assert.ok(widget.displayName && widget.description, widget.name);
    assert.ok(widget.ios.supportedFamilies.includes('systemSmall'), widget.name);
    assert.equal(widget.ios.initialLayout, 'lib/homeWidgetsLayout.ios.js', 'shown before the first app start');
  }
  // The initial-layout bundle refuses registrations it does not expect, so the Live Activities
  // must not live in this file.
  assert.doesNotMatch(source, /createLiveActivity/);
});
