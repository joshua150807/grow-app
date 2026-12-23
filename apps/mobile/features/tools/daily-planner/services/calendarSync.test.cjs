const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { transformFileSync } = require('@babel/core');
const transformModulesCommonJs = require('@babel/plugin-transform-modules-commonjs');

function load(file, mocks = {}) {
  const filename = path.resolve(__dirname, file);
  const { code } = transformFileSync(filename, {
    babelrc: false, configFile: false, plugins: [transformModulesCommonJs],
  });
  const module = { exports: {} };
  new Function('require', 'module', 'exports', code)((request) => {
    if (request in mocks) return mocks[request];
    throw new Error(`Unexpected module: ${request}`);
  }, module, module.exports);
  return module.exports;
}

const utils = load('../utils/plannerUtils.js', {
  'react-native': { Dimensions: { get: () => ({ width: 390, height: 844 }) } },
  '../../../../constants/layout': { sv: (value) => value, s: (value) => value },
});
const mapping = load('./calendarMapping.js', { '../utils/plannerUtils': utils });
const plan = load('./calendarSyncPlan.js', { './calendarMapping': mapping });

const day = (offset) => utils.addCalendarDays(utils.toDateStr(new Date()), offset);
const fields = (patch = {}) => ({
  title: 'Zahnarzt', date: day(1), endDate: null, startTime: '10:00', endTime: '11:00', ...patch,
});

// ─── Umrechnung ──────────────────────────────────────────────────────────────

test('timed, all-day, multi-day and overnight events survive a round trip on both platforms', () => {
  const cases = [
    fields(),
    fields({ startTime: '00:00', endTime: '23:59' }),
    fields({ startTime: '00:00', endTime: '23:59', endDate: day(3) }),
    fields({ startTime: '22:00', endTime: '02:00', endDate: day(2) }),
  ];
  for (const platform of ['ios', 'android']) {
    for (const item of cases) {
      const details = mapping.fieldsToCalendarDetails(item, platform);
      assert.deepEqual(mapping.calendarEventToFields(details, platform), item);
    }
  }
});

test('an event ending at midnight stays on its day, an empty title gets a name', () => {
  const result = mapping.calendarEventToFields({
    title: ' ', startDate: new Date(2027, 0, 5, 20), endDate: new Date(2027, 0, 6, 0), allDay: false,
  }, 'ios');
  assert.deepEqual(result, {
    title: 'Ohne Titel', date: '2027-01-05', endDate: null, startTime: '20:00', endTime: '23:59',
  });
  assert.equal(mapping.calendarEventToFields({ startDate: 'kaputt' }, 'ios'), null);
});

// ─── Entscheidung ────────────────────────────────────────────────────────────

const range = { start: day(-30), end: day(365) };
const calEvent = (id, value, patch = {}) => ({
  key: `${id}:${value.date}`, id, calendarId: 'home', writable: true, recurring: false, fields: value, ...patch,
});
const link = (eventId, base) => ({ eventId, calendarId: 'home', base });
function decide({ planner = {}, calendar = [], links = {}, push = Object.keys(planner), ...rest }) {
  return plan.planCalendarSync({
    plannerEvents: new Map(Object.entries(planner)),
    calendarEvents: calendar,
    links,
    calendarIds: new Set(['home']),
    pushIds: new Set(push),
    range,
    ...rest,
  }).map(({ type, plannerId }) => `${type}:${plannerId}`);
}

test('new Grow events are created, already existing ones only linked', () => {
  assert.deepEqual(decide({ planner: { a: fields() } }), ['createCalendar:a']);
  assert.deepEqual(decide({ planner: { a: fields() }, calendar: [calEvent('x', fields())] }), ['link:a']);
  // Zwei gleiche Grow-Termine teilen sich keinen Kalendertermin.
  assert.deepEqual(
    decide({ planner: { a: fields(), b: fields() }, calendar: [calEvent('x', fields())] }),
    ['link:a', 'createCalendar:b'],
  );
});

test('changes go to the other side, unchanged pairs do nothing', () => {
  const base = fields();
  const moved = fields({ startTime: '12:00', endTime: '13:00' });
  const links = { a: link('x', base) };
  assert.deepEqual(decide({ planner: { a: base }, calendar: [calEvent('x', base)], links }), []);
  assert.deepEqual(decide({ planner: { a: moved }, calendar: [calEvent('x', base)], links }), ['updateCalendar:a']);
  assert.deepEqual(decide({ planner: { a: base }, calendar: [calEvent('x', moved)], links }), ['updatePlanner:a']);
});

test('on a conflict the calendar wins, unless the event was just saved in Grow', () => {
  const setup = {
    planner: { a: fields({ title: 'Grow' }) },
    calendar: [calEvent('x', fields({ title: 'Kalender' }))],
    links: { a: link('x', fields()) },
  };
  assert.deepEqual(decide(setup), ['updatePlanner:a']);
  assert.deepEqual(decide({ ...setup, preferPlannerId: 'a' }), ['updateCalendar:a']);
});

test('deletions are mirrored, but an edited counterpart is kept', () => {
  const base = fields();
  const edited = fields({ title: 'Neu' });
  const links = { a: link('x', base) };
  assert.deepEqual(decide({ calendar: [calEvent('x', base)], links }), ['deleteCalendar:a']);
  assert.deepEqual(decide({ calendar: [calEvent('x', edited)], links }), ['unlink:a']);
  assert.deepEqual(decide({ planner: { a: base }, links }), ['deletePlanner:a']);
  assert.deepEqual(decide({ planner: { a: edited }, links }), ['unlink:a', 'createCalendar:a']);
});

test('a removed calendar account never deletes Grow events', () => {
  assert.deepEqual(decide({
    planner: { a: fields() }, links: { a: link('x', fields()) }, calendarIds: new Set(['other']),
  }), ['unlink:a', 'createCalendar:a']);
});

test('many events missing at once are detached instead of deleted', () => {
  const planner = {};
  const links = {};
  for (let index = 0; index < 6; index += 1) {
    planner[`p${index}`] = fields({ title: `T${index}` });
    links[`p${index}`] = link(`x${index}`, planner[`p${index}`]);
  }
  assert.ok(decide({ planner, links }).every((action) => action.startsWith('detach:')));
  // Danach passiert nichts mehr mit ihnen.
  const detached = Object.fromEntries(Object.keys(links).map((id) => [id, { detached: true }]));
  assert.deepEqual(decide({ planner, links: detached }), []);
});

test('links older than the synced range rest and are not treated as deleted', () => {
  const old = fields({ date: day(-400) });
  assert.deepEqual(decide({ planner: {}, links: { a: link('x', old) } }), []);
});

test('a repeating event is never changed, deleted or matched to another occurrence', () => {
  const base = fields();
  const occurrence = (value) => calEvent('s', value, { writable: false, recurring: true });
  const links = { a: link('s', base) };
  assert.deepEqual(decide({ planner: { a: base }, calendar: [occurrence(fields({ date: day(8) }))], links }), []);
  assert.deepEqual(decide({ calendar: [occurrence(base)], links }), ['unlink:a']);
  assert.deepEqual(
    decide({ planner: { a: fields({ title: 'Neu' }) }, calendar: [occurrence(base)], links }),
    ['unlink:a', 'createCalendar:a'],
  );
});

// ─── Ablauf mit nachgestelltem Kalender und Datenbank ────────────────────────

function createWorld() {
  const world = {
    storage: new Map(), rows: new Map(), events: new Map(), permission: true, sessionUser: 'u1',
    offline: false, calendars: [{ id: 'home', title: 'Privat', writable: true }], nextId: 1, failCreate: false,
  };
  const row = (id, value) => ({
    id, title: value.title, date: value.date, end_date: value.endDate,
    start_time: `${value.startTime}:00`, end_time: `${value.endTime}:00`, color: '#fff',
  });
  world.addRow = (id, value) => world.rows.set(id, row(id, value));
  world.addEvent = (id, value) => world.events.set(id, value);
  world.service = load('./calendarSync.js', {
    '@react-native-async-storage/async-storage': {
      getItem: async (key) => world.storage.get(key) ?? null,
      setItem: async (key, value) => { world.storage.set(key, value); },
    },
    '../../../../lib/logger': { logger: { debug() {} } },
    '../../../../lib/offline/offlineGuard': { isOfflineNow: () => world.offline },
    '../../../../services/supabaseClient': {
      supabase: { auth: { getSession: async () => ({ data: { session: { user: { id: world.sessionUser } } } }) } },
    },
    '../cache/plannerCache': { invalidatePlannerEventCaches() {} },
    '../utils/plannerUtils': utils,
    './calendarMapping': mapping,
    './calendarSyncPlan': plan,
    './planner': {
      getEventsForRange: async (start, end) => [...world.rows.values()]
        .filter((item) => item.date <= end && (item.end_date ?? item.date) >= start),
      getEventsByIds: async (ids) => ids.map((id) => world.rows.get(id)).filter(Boolean),
      updateEvent: async (value) => { world.addRow(value.id, value); return world.rows.get(value.id); },
      deleteEvent: async (id) => { world.rows.delete(id); },
    },
    './deviceCalendar': {
      isDeviceCalendarAvailable: () => true,
      hasCalendarPermission: async () => world.permission,
      requestCalendarPermission: async () => world.permission,
      getDeviceCalendars: async () => world.calendars,
      pickDefaultCalendar: (calendars) => calendars.find((item) => item.writable) ?? null,
      listDeviceEvents: async (calendars, start, end) => [...world.events]
        .filter(([, value]) => calendars.length > 0
          && value.date < utils.toDateStr(end) && (value.endDate ?? value.date) >= utils.toDateStr(start))
        .map(([id, value]) => calEvent(id, value)),
      createDeviceEvent: async (calendar, value) => {
        if (world.failCreate) throw new Error('nope');
        const id = `e${world.nextId++}`;
        world.events.set(id, value);
        return { id, calendarId: calendar.id };
      },
      updateDeviceEvent: async (event, value) => { world.events.set(event.id, value); },
      deleteDeviceEvent: async (event) => { world.events.delete(event.id); },
    },
  });
  return world;
}

test('sync does nothing until the user connects', async () => {
  const world = createWorld();
  world.addRow('a', fields());
  await world.service.syncPlannerCalendar('u1');
  assert.equal(world.events.size, 0);
  world.permission = false;
  assert.equal(await world.service.connectPlannerCalendar('u1'), false);
  assert.equal(world.storage.size, 0);
});

test('create, change and delete travel both ways without duplicates', async () => {
  const world = createWorld();
  world.addRow('a', fields());
  world.addEvent('doctor', fields({ title: 'Arzt' }));
  await world.service.connectPlannerCalendar('u1');
  await world.service.syncPlannerCalendar('u1');
  assert.equal(world.events.size, 2);

  // Fremder Termin: nur angezeigt, nie in der Datenbank. Der gespiegelte erscheint nicht doppelt.
  const external = await world.service.getExternalCalendarEvents('u1', day(1), day(1));
  assert.deepEqual(external.map((event) => event.title), ['Arzt']);
  assert.deepEqual([...world.rows.keys()], ['a']);

  world.addEvent('e1', fields({ startTime: '15:00', endTime: '16:00' }));
  await world.service.syncPlannerCalendar('u1');
  assert.equal(world.rows.get('a').start_time, '15:00:00');

  world.addRow('a', fields({ title: 'Kontrolle' }));
  await world.service.syncPlannerCalendar('u1');
  assert.equal(world.events.get('e1').title, 'Kontrolle');

  // Weit verschoben ist nicht gelöscht.
  world.addEvent('e1', fields({ title: 'Kontrolle', date: day(500) }));
  await world.service.syncPlannerCalendar('u1');
  assert.equal(world.rows.get('a').date, day(500));

  world.addRow('b', fields({ title: 'B' }));
  await world.service.syncPlannerCalendar('u1');
  world.events.delete('e2');
  await world.service.syncPlannerCalendar('u1');
  assert.equal(world.rows.has('b'), false);

  world.addRow('c', fields({ title: 'C' }));
  await world.service.syncPlannerCalendar('u1');
  world.rows.delete('c');
  await world.service.syncPlannerCalendar('u1');
  assert.equal(world.events.has('e3'), false);
  assert.ok(world.events.has('doctor'));
});

test('lost session, lost permission, offline or no calendars never delete anything', async () => {
  const world = createWorld();
  world.addRow('a', fields());
  await world.service.connectPlannerCalendar('u1');
  const backup = new Map(world.rows);

  world.rows.clear();
  world.sessionUser = null;
  await world.service.syncPlannerCalendar('u1');
  world.sessionUser = 'u1';
  world.offline = true;
  await world.service.syncPlannerCalendar('u1');
  assert.equal(world.events.size, 1);

  world.offline = false;
  backup.forEach((value, key) => world.rows.set(key, value));
  world.events.clear();
  world.permission = false;
  await world.service.syncPlannerCalendar('u1');
  world.permission = true;
  world.calendars = [];
  await world.service.syncPlannerCalendar('u1');
  assert.equal(world.rows.size, 1);
});

test('a failed write is retried on the next sync', async () => {
  const world = createWorld();
  world.addRow('a', fields());
  world.failCreate = true;
  await world.service.connectPlannerCalendar('u1');
  assert.equal(world.events.size, 0);
  world.failCreate = false;
  await world.service.syncPlannerCalendar('u1');
  assert.equal(world.events.size, 1);
});

test('disconnecting keeps both sides and reconnecting creates no duplicates', async () => {
  const world = createWorld();
  world.addRow('a', fields());
  await world.service.connectPlannerCalendar('u1');
  await world.service.disconnectPlannerCalendar('u1');
  world.events.clear();
  await world.service.syncPlannerCalendar('u1');
  assert.equal(world.rows.size, 1);
  await world.service.connectPlannerCalendar('u1');
  await world.service.disconnectPlannerCalendar('u1');
  await world.service.connectPlannerCalendar('u1');
  assert.equal(world.events.size, 1);
});
