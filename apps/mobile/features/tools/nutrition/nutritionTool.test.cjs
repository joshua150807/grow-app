const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const test = require('node:test');
const { transformFileSync } = require('@babel/core');
const transformModulesCommonJs = require('@babel/plugin-transform-modules-commonjs');

function loadModule(relativePath, mocks = {}) {
  const filename = path.resolve(__dirname, relativePath);
  const code = transformFileSync(filename, {
    babelrc: false,
    configFile: false,
    plugins: [transformModulesCommonJs],
  }).code;
  const module = { exports: {} };
  const localRequire = (request) => {
    if (Object.prototype.hasOwnProperty.call(mocks, request)) return mocks[request];
    if (request.startsWith('.')) return loadModule(path.join(path.dirname(relativePath), request.endsWith('.js') ? request : `${request}.js`), mocks);
    return require(request);
  };
  new Function('require', 'module', 'exports', '__filename', '__dirname', code)(
    localRequire, module, module.exports, filename, path.dirname(filename)
  );
  return module.exports;
}

const format = loadModule('./utils/nutritionFormat.js');
const meals = loadModule('./utils/nutritionMeals.js');
const goals = loadModule('./utils/nutritionGoals.js');
const photo = loadModule('./utils/nutritionPhoto.js');
const protein = loadModule('./utils/nutritionProtein.js');
const analytics = loadModule('./utils/nutritionAnalytics.js');

test('formats numbers the German way', () => {
  assert.equal(format.formatInt(1850), '1.850');
  assert.equal(format.formatInt(-320), '−320');
  assert.equal(format.formatDecimal(12.25), '12,3');
  assert.equal(format.formatDecimal(12, { keepZero: false }), '12');
  assert.equal(format.formatLiters(2250), '2,3');
  assert.equal(format.formatSignedKg(0.24), '+0,2 kg');
  assert.equal(format.formatSignedKg(null), null);
});

test('day keys: shift, week start (Monday) and validation', () => {
  assert.equal(format.shiftDay('2026-12-31', 1), '2027-01-01');
  assert.equal(format.shiftDay('2026-03-01', -1), '2026-02-28');
  assert.equal(format.weekStart('2026-12-20'), '2026-12-14'); // Sonntag → Montag davor
  assert.equal(format.weekStart('2026-12-14'), '2026-12-14');
  assert.equal(format.isDayKey('2026-12-20'), true);
  assert.equal(format.isDayKey('2026-13-01'), false);
  assert.equal(format.isDayKey(undefined), false);
});

test('parses user input with comma or dot', () => {
  assert.equal(format.parseNumber('12,5'), 12.5);
  assert.equal(format.parseNumber(' 80 '), 80);
  assert.equal(format.parseNumber(''), null);
  assert.equal(format.parseNumber('abc'), null);
});

test('progress is clamped and safe for missing goals', () => {
  assert.equal(format.progress(50, 100), 0.5);
  assert.equal(format.progress(150, 100), 1);
  assert.equal(format.progress(50, 0), 0);
});

test('macros from kcal keep protein and split the rest', () => {
  const result = format.macrosFromKcal(2500, 150);
  assert.equal(result.protein_g, 150);
  assert.equal(result.fat_g, 69);
  assert.equal(result.carbs_g, Math.round((2500 - 600 - 69 * 9) / 4));
});

test('fillDays and bucketDays prepare chart data', () => {
  const days = format.fillDays('2026-12-01', '2026-12-14', [{ day: '2026-12-02', kcal: 2000, protein_g: 100, carbs_g: 200, fat_g: 70, entry_count: 3 }]);
  assert.equal(days.length, 14);
  assert.equal(days[1].kcal, 2000);
  assert.equal(days[0].entry_count, 0);
  const weeks = format.bucketDays(days, 7);
  assert.equal(weeks.length, 2);
  assert.equal(weeks[0].kcal, 2000); // Mittel nur über erfasste Tage
  assert.equal(weeks[1].entry_count, 0);
});

test('default meal follows the time of day', () => {
  const at = (h, m = 0) => new Date(2026, 11, 20, h, m);
  assert.equal(meals.defaultMealForNow(true, at(8)), 'breakfast');
  assert.equal(meals.defaultMealForNow(true, at(12)), 'lunch');
  assert.equal(meals.defaultMealForNow(true, at(16)), 'snack');
  assert.equal(meals.defaultMealForNow(true, at(19)), 'dinner');
  assert.equal(meals.defaultMealForNow(false, at(19)), 'breakfast');
  assert.equal(meals.isMeal('lunch'), true);
  assert.equal(meals.isMeal('brunch'), false);
});

test('goal form validation mirrors the backend limits', () => {
  const ok = goals.validateGoalsForm({ kcal: '2.500'.replace('.', ''), protein_g: '150', carbs_g: '280', fat_g: '80', fiber_g: '30', water_ml: '3000' });
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.goals, { kcal: 2500, protein_g: 150, carbs_g: 280, fat_g: 80, fiber_g: 30, water_ml: 3000 });
  const low = goals.validateGoalsForm({ kcal: '500', protein_g: '150', carbs_g: '280', fat_g: '80', fiber_g: '30', water_ml: '3000' });
  assert.equal(low.ok, false);
  assert.match(low.message, /Kalorien/);
  const missing = goals.validateGoalsForm({ kcal: '2000', protein_g: '', carbs_g: '280', fat_g: '80', fiber_g: '30', water_ml: '3000' });
  assert.equal(missing.ok, false);
});

test('photo items scale proportionally and sum up', () => {
  const item = { name: 'Reis', amount_g: 200, kcal: 260, protein_g: 5.4, carbs_g: 56, fat_g: 0.6 };
  const scaled = photo.scalePhotoItem(item, 100);
  assert.equal(scaled.amount_g, 100);
  assert.equal(scaled.kcal, 130);
  assert.equal(scaled.protein_g, 2.7);
  assert.equal(photo.scalePhotoItem(item, 0), item);
  assert.deepEqual(photo.sumPhotoItems([item, scaled]), { kcal: 390, protein_g: 8.1, carbs_g: 84, fat_g: 0.9 });
});

test('protein tip depends on remaining protein and time', () => {
  assert.match(protein.proteinTip(160, 150, 12), /geschafft/);
  assert.match(protein.proteinTip(50, 150, 12), /50 g Protein für jede der nächsten 2 Mahlzeiten/);
  assert.match(protein.proteinTip(120, 150, 21), /Skyr/);
  assert.match(protein.proteinTip(0, 0, 10), /Proteinziel/);
});

test('analytics: chart bars, change and insight from real data', () => {
  const data = {
    range: 'week',
    from: '2026-12-14',
    to: '2026-12-20',
    days: [{ day: '2026-12-15', kcal: 2000, protein_g: 100, carbs_g: 250, fat_g: 60, fiber_g: 20, entry_count: 4 }],
    goals: { kcal: 2500, protein_g: 150 },
    average: { logged_days: 4, kcal: 2400, protein_g: 110, carbs_g: 250, fat_g: 70, fiber_g: 30 },
  };
  const bars = analytics.chartBars(data);
  assert.equal(bars.length, 7);
  assert.equal(bars[1].protein, 400);
  assert.equal(bars[1].fat, 540);
  assert.equal(bars[0].logged, false);
  assert.equal(analytics.changePercent(110, 100), 10);
  assert.equal(analytics.changePercent(110, 0), null);
  assert.equal(analytics.analyticsInsight(data).title, 'Mehr Protein');
  assert.equal(analytics.analyticsInsight({ ...data, average: { ...data.average, logged_days: 2 } }).title, 'Mehr Daten sammeln');
  assert.equal(analytics.analyticsInsight({ ...data, average: { ...data.average, protein_g: 150 } }).title, 'Weiter so');
  assert.equal(analytics.chartBars({ ...data, range: 'quarter', from: '2026-09-21' }).length, 13);
});

test('every nutrition route file points at an existing screen', () => {
  const routeDir = path.resolve(__dirname, '../../../app/(tabs)/tools/nutrition');
  const routes = fs.readdirSync(routeDir);
  for (const name of ['index', 'diary', 'recipes', 'recipe', 'planner', 'analytics', 'foods', 'barcode', 'photo', 'goals', 'protein', 'adjustment', 'meal', 'manual']) {
    assert.ok(routes.includes(`${name}.jsx`), `route ${name} missing`);
    const source = fs.readFileSync(path.join(routeDir, `${name}.jsx`), 'utf8');
    const target = source.match(/from '(.+)'/)[1];
    assert.ok(fs.existsSync(path.resolve(routeDir, `${target}.jsx`)), `${name} → ${target}`);
  }
});

test('the client never talks to Supabase or Open Food Facts directly', () => {
  const files = [];
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (/\.(js|jsx)$/.test(entry.name)) files.push(full);
  });
  walk(__dirname);
  for (const file of files) {
    const source = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(source, /from '[^']*supabase[^']*'|supabase\.(from|storage|rpc)|openfoodfacts\.(org|net)\/(api|cgi)|@anthropic-ai/i, path.basename(file));
  }
});
