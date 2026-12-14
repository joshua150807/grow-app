const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const Module = require('node:module');
const { transformFileSync } = require('@babel/core');
const transformModulesCommonJs = require('@babel/plugin-transform-modules-commonjs');

function load(relative, baseDir = __dirname) {
  let filename = path.resolve(baseDir, relative);
  if (!filename.endsWith('.js')) filename += '.js';
  const { code } = transformFileSync(filename, { babelrc: false, configFile: false, plugins: [transformModulesCommonJs] });
  const mod = new Module(filename, module);
  mod.filename = filename;
  mod.require = (request) => (request.startsWith('.') ? load(request, path.dirname(filename)) : require(request));
  mod._compile(code, filename);
  return mod.exports;
}

const { findNewRecordsForExercise, loadNewTrainingRecords } = load('./trainingV2NewRecords');
const record = (metric, value, weightKg, sessionId, ties = 0) => ({ metric, value, weightKg, sessionId, ties, date: '2026-12-12T10:00:00.000Z', sessionName: 'Push' });

test('records of this session are listed as new PRs with weight and reps', () => {
  const [entry] = findNewRecordsForExercise('s-new', {
    exerciseId: 'bench', name: 'Bankdrücken', loadType: 'total_weight', sessionCount: 5,
    records: [record('load', 150, 150, 's-new'), record('set_volume', 1500, 150, 's-new'), record('reps', 12, 100, 's-old')],
  });
  assert.equal(entry.name, 'Bankdrücken');
  assert.deepEqual(entry.lines, ['Maximalgewicht 150 kg', 'Bester Satz 150 kg × 10']);
});

test('first training of an exercise, ties and older records are no new PR', () => {
  const exercise = { exerciseId: 'squat', name: 'Kniebeuge', loadType: 'total_weight', records: [record('load', 100, 100, 's-new')] };
  assert.deepEqual(findNewRecordsForExercise('s-new', { ...exercise, sessionCount: 1 }), []);
  assert.deepEqual(findNewRecordsForExercise('s-new', { ...exercise, sessionCount: 3, records: [record('load', 100, 100, 's-new', 1)] }), []);
  assert.deepEqual(findNewRecordsForExercise('s-new', { ...exercise, sessionCount: 3, records: [record('load', 100, 100, 's-old')] }), []);
});

test('loading checks each exercise once and ignores failing requests', async () => {
  const calls = [];
  const result = await loadNewTrainingRecords('s-new', ['a', 'a', 'b'], async (id) => {
    calls.push(id);
    if (id === 'b') throw new Error('offline');
    return { exercise: { exerciseId: 'a', name: 'Rudern', loadType: 'total_weight', sessionCount: 2, records: [record('load', 80, 80, 's-new')] } };
  });
  assert.deepEqual(calls, ['a', 'b']);
  assert.equal(result.length, 1);
});
