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

function createFactory({ startThrows = false } = {}) {
  const factory = {
    started: [],
    ended: [],
    updates: [],
    live: [],
    start(props, url, staleDate) {
      if (startThrows) throw new Error('Live Activities are disabled');
      const instance = {
        props,
        async update(next, stale) { factory.updates.push({ instance, props: next, stale }); instance.props = next; },
        async end(policy) {
          factory.ended.push({ instance, policy });
          factory.live = factory.live.filter((entry) => entry !== instance);
        },
      };
      factory.started.push({ instance, props, url, staleDate });
      factory.live.push(instance);
      return instance;
    },
    getInstances() { return [...factory.live]; },
  };
  return factory;
}

function load(factories) {
  const mod = loadModule(path.resolve(__dirname, 'timerLiveActivity.js'), { './logger': silentLogger });
  mod.setTimerLiveActivityLoaderForTests(() => factories);
  return mod;
}

const activity = {
  title: 'Satzpause',
  subtitle: 'Weiter mit Bankdrücken',
  doneTitle: 'Satzpause vorbei',
  doneSubtitle: 'Weiter mit Bankdrücken',
  symbol: 'dumbbell.fill',
};

test('starts one Live Activity with the end time as stale date and updates it in place', async () => {
  const rest = createFactory();
  const mod = load({ 'training-rest': rest });
  const endsAt = Date.now() + 90_000;

  await mod.syncTimerLiveActivity('training-rest', endsAt, { ...activity, startedAt: endsAt - 90_000 });
  assert.equal(rest.started.length, 1);
  assert.equal(rest.started[0].url, undefined, 'tapping it just opens Grow where it was');
  assert.equal(rest.started[0].staleDate.getTime(), endsAt);
  assert.deepEqual(rest.started[0].props, {
    title: 'Satzpause',
    subtitle: 'Weiter mit Bankdrücken',
    doneTitle: 'Satzpause vorbei',
    doneSubtitle: 'Weiter mit Bankdrücken',
    symbol: 'dumbbell.fill',
    startedAt: endsAt - 90_000,
    endsAt,
  });
  assert.equal(mod.isTimerLiveActivityActive('training-rest'), true);

  // Same content again: nothing to do.
  await mod.syncTimerLiveActivity('training-rest', endsAt, { ...activity, startedAt: endsAt - 90_000 });
  assert.equal(rest.updates.length, 0);

  // +30 s: the same activity gets the new end, no second one appears.
  await mod.syncTimerLiveActivity('training-rest', endsAt + 30_000, { ...activity, startedAt: endsAt - 90_000 });
  assert.equal(rest.started.length, 1);
  assert.equal(rest.updates.length, 1);
  assert.equal(rest.updates[0].props.endsAt, endsAt + 30_000);
  assert.equal(rest.updates[0].stale.getTime(), endsAt + 30_000);
});

test('ending the timer removes the Live Activity immediately', async () => {
  const rest = createFactory();
  const mod = load({ 'training-rest': rest });
  await mod.syncTimerLiveActivity('training-rest', Date.now() + 60_000, activity);
  await mod.syncTimerLiveActivity('training-rest', null, null);
  assert.equal(rest.ended.length, 1);
  assert.equal(rest.ended[0].policy, 'immediate');
  assert.equal(rest.live.length, 0);
  assert.equal(mod.isTimerLiveActivityActive('training-rest'), false);
});

test('a timer that is already over shows nothing', async () => {
  const rest = createFactory();
  const mod = load({ 'training-rest': rest });
  await mod.syncTimerLiveActivity('training-rest', Date.now() - 1, activity);
  assert.equal(rest.started.length, 0);
});

test('after an app restart the activity still on screen is taken over, extra copies end', async () => {
  const deepWork = createFactory();
  const leftover = deepWork.start({ title: 'alt' });
  const duplicate = deepWork.start({ title: 'alt 2' });
  deepWork.started.length = 0;
  const mod = load({ 'deep-work': deepWork });

  await mod.syncTimerLiveActivity('deep-work', Date.now() + 600_000, { ...activity, title: 'Lernen' });
  assert.equal(deepWork.started.length, 0, 'no second activity');
  assert.equal(deepWork.updates[0].instance, leftover);
  assert.equal(deepWork.updates[0].props.title, 'Lernen');
  assert.deepEqual(deepWork.ended.map((entry) => entry.instance), [duplicate]);
});

test('a stopped timer also ends leftovers from an earlier app run', async () => {
  const deepWork = createFactory();
  deepWork.start({ title: 'alt' });
  const mod = load({ 'deep-work': deepWork });
  await mod.syncTimerLiveActivity('deep-work', null, null);
  assert.equal(deepWork.live.length, 0);
});

test('the timers do not touch each other', async () => {
  const rest = createFactory();
  const deepWork = createFactory();
  const mod = load({ 'training-rest': rest, 'deep-work': deepWork });
  await mod.syncTimerLiveActivity('training-rest', Date.now() + 60_000, activity);
  await mod.syncTimerLiveActivity('deep-work', Date.now() + 60_000, activity);
  await mod.syncTimerLiveActivity('deep-work', null, null);
  assert.equal(rest.live.length, 1);
  assert.equal(deepWork.live.length, 0);
});

test('without the native module (Android, old build via OTA) or with Live Activities off nothing breaks', async () => {
  const missing = load(null);
  await missing.syncTimerLiveActivity('training-rest', Date.now() + 60_000, activity);
  assert.equal(missing.isTimerLiveActivityActive('training-rest'), false);

  const throwing = loadModule(path.resolve(__dirname, 'timerLiveActivity.js'), { './logger': silentLogger });
  throwing.setTimerLiveActivityLoaderForTests(() => { throw new Error("Cannot find native module 'ExpoWidgets'"); });
  await throwing.syncTimerLiveActivity('training-rest', Date.now() + 60_000, activity);
  assert.equal(throwing.isTimerLiveActivityActive('training-rest'), false);

  const disabled = load({ 'training-rest': createFactory({ startThrows: true }) });
  await disabled.syncTimerLiveActivity('training-rest', Date.now() + 60_000, activity);
  assert.equal(disabled.isTimerLiveActivityActive('training-rest'), false, 'the "läuft" notification stays');
});

test('the controller loads the layout module lazily, so importing it needs no native module', () => {
  const source = read('lib/timerLiveActivity.js');
  assert.doesNotMatch(source, /^import .*timerLiveActivityLayout/m);
  assert.doesNotMatch(source, /^import .*expo-widgets/m);
  assert.match(source, /require\('\.\/timerLiveActivityLayout'\)/);
  assert.match(read('lib/timerLiveActivityLayout.js'), /timerLiveActivityFactories = null/);
});

// The layout runs inside the widget extension: babel-preset-expo turns the 'widget' function
// into a string, and the extension evaluates it with the Expo UI components as globals. Any
// reference to something outside the function (imports, module constants) would throw there.
function compileLayoutString() {
  const filename = path.join(mobileRoot, 'lib/timerLiveActivityLayout.ios.js');
  const { code } = babel.transformFileSync(filename, {
    babelrc: false,
    configFile: false,
    presets: [['babel-preset-expo', {}]],
    caller: { name: 'metro', bundler: 'metro', platform: 'ios', isDev: false },
    filename,
  });
  const match = code.match(/var TimerActivity\s*=\s*`([\s\S]*?)`;/);
  assert.ok(match, 'the widget directive turned the layout into a string');
  // Undo the template-literal escaping, like the app does when it evaluates the literal.
  return vm.runInNewContext(`\`${match[1]}\``);
}

const widgetGlobals = {
  _jsx: (type, props) => ({ type, props }),
  _jsxs: (type, props) => ({ type, props }),
  Text: 'Text', HStack: 'HStack', VStack: 'VStack', Image: 'Image', ProgressView: 'ProgressView', Spacer: 'Spacer',
  font: (value) => ({ font: value }),
  foregroundStyle: (value) => ({ foregroundStyle: value }),
  frame: (value) => ({ frame: value }),
  lineLimit: (value) => ({ lineLimit: value }),
  monospacedDigit: () => ({ monospacedDigit: true }),
  padding: (value) => ({ padding: value }),
  tint: (value) => ({ tint: value }),
  activityBackgroundTint: (value) => ({ activityBackgroundTint: value }),
};

function renderLayout(props, environment) {
  const layout = vm.runInNewContext(`(${compileLayoutString()})`, { ...widgetGlobals });
  return layout(props, environment);
}

function findAll(node, predicate, found = []) {
  if (!node || typeof node !== 'object') return found;
  if (Array.isArray(node)) { node.forEach((child) => findAll(child, predicate, found)); return found; }
  if (predicate(node)) found.push(node);
  findAll(node.props?.children, predicate, found);
  return found;
}

test('the widget layout only uses Expo UI globals and renders every Dynamic Island region', () => {
  const endsAt = Date.now() + 90_000;
  const sections = renderLayout(
    { ...activity, startedAt: endsAt - 90_000, endsAt },
    { colorScheme: 'dark', isStale: false },
  );
  for (const region of ['banner', 'compactLeading', 'compactTrailing', 'minimal', 'expandedLeading', 'expandedTrailing', 'expandedBottom']) {
    assert.ok(sections[region], `${region} is set`);
  }
  const timers = findAll(sections.banner, (node) => node.type === 'Text' && node.props?.timerInterval);
  assert.equal(timers.length, 1, 'the banner shows a native countdown');
  assert.equal(timers[0].props.countsDown, true);
  assert.equal(timers[0].props.timerInterval.upper.getTime(), endsAt);
  assert.equal(timers[0].props.timerInterval.lower.getTime(), endsAt - 90_000);
  assert.ok(findAll(sections.banner, (node) => node.type === 'ProgressView').length === 1);
  const texts = findAll(sections.banner, (node) => node.type === 'Text').map((node) => node.props.children);
  assert.ok(texts.includes('Satzpause'));
  assert.ok(texts.includes('Weiter mit Bankdrücken'));
  assert.equal(sections.compactTrailing.props.timerInterval.upper.getTime(), endsAt);
});

test('once the timer is over (stale) the layout shows the end texts without a countdown', () => {
  const endsAt = Date.now() + 90_000;
  const sections = renderLayout(
    { ...activity, doneSubtitle: 'Schließe dein Training ab', startedAt: endsAt - 90_000, endsAt },
    { colorScheme: 'dark', isStale: true },
  );
  const texts = findAll(sections.banner, (node) => node.type === 'Text').map((node) => node.props.children);
  assert.ok(texts.includes('Satzpause vorbei'));
  assert.ok(texts.includes('Schließe dein Training ab'));
  assert.ok(texts.includes('0:00'));
  assert.equal(findAll(sections.banner, (node) => node.props?.timerInterval).length, 0);
});

test('every component and modifier the layout uses exists in the installed Expo UI', () => {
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
  for (const name of ['font', 'foregroundStyle', 'frame', 'lineLimit', 'monospacedDigit', 'padding', 'tint', 'activityBackgroundTint']) {
    assert.match(modifiers, new RegExp(`export declare (const|function) ${name}\\b`), `${name} modifier exists`);
  }
});

test('both timers pass Live Activity texts, Deep Work with the real session start', () => {
  const training = read('features/tools/training-v2/screens/TrainingV2SessionActiveScreen.jsx');
  assert.match(training, /liveActivity: \{\s*title: 'Satzpause',/);
  assert.match(training, /symbol: 'dumbbell\.fill'/);
  const deepWork = read('features/tools/deep-work/hooks/useDeepWorkSession.js');
  assert.match(deepWork, /buildDeepWorkNotificationTexts\(taskName, endsAt, totalMinutes\)/);
  assert.match(deepWork, /startedAt: endsAt - totalMs/);
});

test('the timer hook syncs the Live Activity and drops the redundant "läuft" notification', () => {
  const hook = read('hooks/useBackgroundTimerNotifications.js');
  assert.match(hook, /syncTimerLiveActivity\(key, endsAt,/);
  assert.match(hook, /syncTimerLiveActivity\(key, null, null\)/, 'unmount ends it');
  assert.match(hook, /isTimerLiveActivityActive\(key\) \? null : texts\.running/);
  assert.match(hook, /end: texts\.end/, 'the end notification still comes');
});

test('app config registers the widget extension with its own bundle id and app group', () => {
  const config = JSON.parse(read('app.json')).expo;
  const plugin = config.plugins.find((entry) => Array.isArray(entry) && entry[0] === 'expo-widgets');
  assert.ok(plugin, 'expo-widgets plugin is configured');
  assert.equal(plugin[1].bundleIdentifier, `${config.ios.bundleIdentifier}.widgets`);
  assert.equal(plugin[1].groupIdentifier, `group.${config.ios.bundleIdentifier}`);
  // Live Activities are registered at runtime; widgets[] holds only the Home Screen widgets.
  assert.ok(plugin[1].widgets.every((widget) => !/Rest|DeepWork/.test(widget.name)));
});
