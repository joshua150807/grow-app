const assert = require('node:assert/strict');
const test = require('node:test');
const { loadJsxModule } = require('../testing/loadJsxModule.cjs');
const { createHookHarness } = require('../testing/createHookHarness.cjs');
function editor({ saving = false, clear = async () => {} } = {}) {
  let guard;
  const alerts = [];
  const events = [];
  const harness = createHookHarness((react) => {
    const screen = loadJsxModule(__dirname, './TrainingV2PlanEditorScreen.jsx', {
      react,
      'react-native': { Alert: { alert: (...args) => alerts.push(args) } },
      'expo-router': { useLocalSearchParams: () => ({ planId: 'plan' }), router: { replace: () => events.push('replace'), back() {} } },
      'expo-router/react-navigation': { usePreventRemove: (enabled, callback) => { guard = { enabled, callback }; } },
      '../../../../constants/colors': { COLORS: {} },
      '../components/TrainingV2StateView': {}, '../components/TrainingV2UnitEditorCard': {}, '../components/TrainingV2CategoryTabs': {},
      '../models/trainingV2ViewModel': { TRAINING_V2_PLAN_CATEGORIES: [{ key: 'gym' }] },
      '../styles/trainingV2Styles': { styles: {} },
      '../hooks/useTrainingV2PlanEditor': { useTrainingV2PlanEditor: () => ({
        mode: 'edit', state: { name: 'Edited', weeklyGoal: '3', units: [] },
        initialState: { name: 'Original', weeklyGoal: '3', units: [] }, dirty: true, saving,
        dispatch: () => events.push('reset'), save: async () => ({ ok: true, plan: { id: 'plan' } }),
      }) },
      '../hooks/useTrainingV2PlanDraft': { useTrainingV2PlanDraft: () => ({ clearDraft: async () => { events.push('clear'); await clear(); } }) },
    }).default;
    return () => screen();
  });
  harness.render();
  return { harness, alerts, events, get guard() { return guard; } };
}

test('B06: confirmed editor discard clears persisted draft before navigation', async () => {
  const screen = editor();
  screen.guard.callback({ data: { action: {} }, repeat: () => screen.events.push('navigate') });
  const discard = screen.alerts[0][2].find((button) => button.text === 'Verwerfen');
  await discard.onPress();
  assert.ok(screen.events.indexOf('clear') >= 0);
  assert.ok(screen.events.indexOf('clear') < screen.events.indexOf('navigate'));
});

test('B06/B09: cleanup failure keeps editor and reports a recoverable error', async () => {
  const screen = editor({ clear: async () => { throw new Error('disk error'); } });
  screen.guard.callback({ data: { action: {} }, repeat: () => screen.events.push('navigate') });
  await screen.alerts[0][2].find((button) => button.text === 'Verwerfen').onPress();
  assert.equal(screen.events.includes('navigate'), false);
  assert.equal(screen.alerts.length, 2);
});

test('B12: editor removal guard remains armed during save and blocks another navigation silently', () => {
  const screen = editor({ saving: true });
  assert.equal(screen.guard.enabled, true);
  screen.guard.callback({ data: { action: {} }, repeat: () => screen.events.push('navigate') });
  assert.equal(screen.alerts.length, 0);
  assert.equal(screen.events.length, 0);
});

function nodes(node) {
  if (Array.isArray(node)) return node.flatMap(nodes);
  return node && typeof node === 'object' ? [node, ...nodes(node.props?.children)] : [];
}
function dashboard({ plan = null, summary = null, resumable = null, error = null } = {}) {
  const pushes = [];
  let refreshed = 0;
  const harness = createHookHarness((react) => {
    const screen = loadJsxModule(__dirname, './TrainingV2MyTrainingScreen.jsx', {
      react, 'react-native': {},
      'expo-router': { router: { push: (route) => pushes.push(route), back() {} }, useFocusEffect: (effect) => react.useEffect(effect, [effect]) },
      '@expo/vector-icons': {}, '../../../../constants/colors': { COLORS: {} }, '../../../../constants/layout': { s: (v) => v },
      '../../../../constants/toolAssets': { TRAINING_V2_MY_TRAINING_ASSETS: {} },
      '../../../../services/authUser': { requireCurrentUserId: async () => 'owner' },
      '../components/TrainingV2HistoryViews': {}, '../components/TrainingV2StateView': {}, '../styles/trainingV2Styles': { styles: {} },
      '../hooks/useTrainingV2History': { useTrainingV2RecentSessions: () => ({ data: [], refresh() {} }) },
      '../hooks/useTrainingV2ContentStyle': { useTrainingV2ContentStyle: () => [] },
      '../hooks/useTrainingV2Plans': { useTrainingV2Plans: () => ({ plans: summary ? [summary] : [], initialLoading: false, error,
        refresh: async () => { refreshed += 1; }, retry() {} }) },
      '../hooks/useTrainingV2PlanDetail': { useTrainingV2PlanDetail: () => ({ plan, loading: false, refresh: async () => {}, retry() {} }) },
      '../models/trainingV2ViewModel': { findActiveTrainingV2Plan: (plans) => plans[0] ?? null, findActiveTrainingV2Plans: () => [], trainingV2PlanCategory: () => 'gym', trainingV2PlanCategoryLabel: () => 'Gym', estimateTrainingV2UnitDurationMinutes: () => 1 },
      '../services/trainingV2SessionDraftStorage': { requireTrainingV2SessionOwner: async () => 'owner', findTrainingV2SessionDraftForPlan: async () => resumable },
    }).default;
    return () => screen();
  });
  harness.render();
  return { harness, pushes, get refreshed() { return refreshed; } };
}

test('B07: a draft from a previous revision has an independent resume route with its original IDs', async () => {
  const summary = { id: 'plan', status: 'active' };
  const screen = dashboard({ summary, plan: { ...summary, weeklyGoal: 3, nextUnit: { id: 'new' }, units: [{ id: 'new', unitType: 'strength', exercises: [] }] },
    resumable: { planId: 'plan', unitId: 'old', session: { unitName: 'Old A', planName: 'Plan' } } });
  await screen.harness.settle();
  const resume = nodes(screen.harness.result).find((node) => node.props?.accessibilityLabel === 'Gespeicherten Trainingsentwurf fortsetzen');
  assert.ok(resume);
  resume.props.onPress();
  assert.deepEqual(screen.pushes[0].params, { planId: 'plan', unitId: 'old' });
});

test('B08: saved session remains reachable even when no plan data can be loaded', async () => {
  const screen = dashboard({ error: new Error('offline'), resumable: { planId: 'plan', unitId: 'old', session: { unitName: 'A', planName: 'Plan' } } });
  await screen.harness.settle();
  assert.ok(nodes(screen.harness.result).some((node) => node.props?.accessibilityLabel === 'Gespeicherten Trainingsentwurf fortsetzen'));
});

test('B17: dashboard refresh also reloads the plan list that determines the active plan', async () => {
  const screen = dashboard();
  // The back control sits in a fixed header; the scroll view is the wrapper's last child.
  [screen.harness.result.props.children].flat().at(-1).props.refreshControl.props.onRefresh();
  assert.equal(screen.refreshed, 1);
});

test('B05: dashboard opens a Grow instance by template identity', async () => {
  const summary = { id: 'plan', status: 'active' };
  const screen = dashboard({ summary, plan: { ...summary, sourceTemplateId: 'template', weeklyGoal: 3, nextUnit: { id: 'new' }, units: [{ id: 'new', unitType: 'strength', exercises: [] }] } });
  await screen.harness.settle();
  const card = nodes(screen.harness.result).find((node) => node.props?.accessibilityLabel === 'Aktiven Trainingsplan ansehen');
  assert.ok(card);
  card.props.onPress();
  assert.deepEqual(screen.pushes[0].params, { templateId: 'template', planId: 'plan' });
});

test('Grow copies can be edited like own plans, but only own plans can be deleted', () => {
  for (const sourceTemplateId of ['template', null]) {
    const harness = createHookHarness((react) => {
      const screen = loadJsxModule(__dirname, './TrainingV2OwnPlanDetail.jsx', {
        react, 'react-native': {}, 'expo-router': { router: {} },
        '../../../../constants/colors': { COLORS: {} }, '../styles/trainingV2Styles': { styles: {} },
        '../hooks/useTrainingV2PlanDetail': { useTrainingV2PlanDetail: () => ({ plan: { id: 'plan', sourceTemplateId, status: 'active', revision: { revisionNumber: 1 }, units: [] } }) },
        '../hooks/useTrainingV2PlanActions': { useTrainingV2PlanActions: () => ({ pending: null }) },
        '../hooks/useTrainingV2ContentStyle': { useTrainingV2ContentStyle: () => [] },
        '../hooks/useTrainingV2Plans': { useTrainingV2Plans: () => ({ plans: [] }) },
        '../models/trainingV2ViewModel': {}, '../components/TrainingV2StateView': {},
        '../services/trainingV2DraftStorage': {}, '../services/trainingV2PlansCache': {},
      }).default;
      return () => screen({ planId: 'plan' });
    });
    harness.render();
    const text = nodes(harness.result).map((node) => node.props?.children).filter((value) => typeof value === 'string');
    assert.equal(text.includes('Bearbeiten'), true);
    assert.equal(text.includes('Plan löschen'), sourceTemplateId === null);
  }
});

test('B05: withdrawn template falls back only to its owner-scoped instance detail', () => {
  const ownDetail = () => null;
  const harness = createHookHarness((react) => {
    const screen = loadJsxModule(__dirname, './TrainingV2GrowPlanDetail.jsx', {
      react, 'react-native': {}, 'expo-router': { router: {} },
      '../../../../constants/colors': { COLORS: {} }, '../styles/trainingV2Styles': { styles: {} },
      '../hooks/useTrainingV2TemplateDetail': { useTrainingV2TemplateDetail: () => ({ loading: false, error: { status: 404 } }) },
      '../hooks/useTrainingV2PlanDetail': { useTrainingV2PlanDetail: () => ({ plan: null }) },
      '../hooks/useTrainingV2TemplateActions': { useTrainingV2TemplateActions: () => ({}) },
      '../hooks/useTrainingV2ContentStyle': { useTrainingV2ContentStyle: () => [] },
      '../hooks/useTrainingV2Plans': { useTrainingV2Plans: () => ({ plans: [] }) },
      '../models/trainingV2ViewModel': {}, '../components/TrainingV2StateView': {},
      './TrainingV2OwnPlanDetail': ownDetail,
    }).default;
    return () => screen({ templateId: 'template', planId: 'owned-plan' });
  });
  harness.render();
  assert.equal(harness.result.type, ownDetail);
  assert.equal(harness.result.props.planId, 'owned-plan');
});

function growDetail({ template, copy }) {
  const pushes = [];
  const harness = createHookHarness((react) => {
    const screen = loadJsxModule(__dirname, './TrainingV2GrowPlanDetail.jsx', {
      react, 'react-native': { Alert: { alert() {} } }, 'expo-router': { router: { push: (route) => pushes.push(route), back() {} } },
      '../../../../constants/colors': { COLORS: {} }, '../styles/trainingV2Styles': { styles: {} },
      '../hooks/useTrainingV2TemplateDetail': { useTrainingV2TemplateDetail: () => ({ template, loading: false, refreshing: false, error: null, retry() {}, refresh() {} }) },
      '../hooks/useTrainingV2PlanDetail': { useTrainingV2PlanDetail: () => ({ plan: copy }) },
      '../hooks/useTrainingV2TemplateActions': { useTrainingV2TemplateActions: () => ({ pending: null, error: null, clearError() {} }) },
      '../hooks/useTrainingV2Plans': { useTrainingV2Plans: () => ({ plans: [] }) },
      '../hooks/useTrainingV2ContentStyle': { useTrainingV2ContentStyle: () => [] },
      '../models/trainingV2ViewModel': { targetSetLabel: () => '' }, '../components/TrainingV2StateView': {},
      './TrainingV2OwnPlanDetail': () => null,
    }).default;
    return () => screen({ templateId: 'template', planId: 'plan' });
  });
  harness.render();
  const texts = () => nodes(harness.result).map((node) => node.props?.children).flat().filter((value) => typeof value === 'string');
  return { harness, pushes, texts };
}

const baseTemplate = {
  id: 'template', name: 'Grow Push', description: null, isSaved: true, isActive: false, userPlanId: 'copy',
  revision: { revisionNumber: 3 }, units: [{ id: 'u1', name: 'Original Day', unitTypeLabel: 'Kraft', exercises: [] }],
};

test('a saved Grow plan offers editing its own copy and shows the edited copy with a switch to the original', () => {
  const copy = { id: 'copy', name: 'Meine Version', revision: { revisionNumber: 2 }, units: [{ id: 'c1', name: 'Edited Day', unitTypeLabel: 'Kraft', exercises: [] }] };
  const screen = growDetail({ template: baseTemplate, copy });
  assert.ok(screen.texts().includes('Meine Version'));
  assert.ok(screen.texts().includes('Deine angepasste Version'));
  assert.ok(screen.texts().includes('Edited Day'));

  const edit = nodes(screen.harness.result).find((node) => node.props?.children === 'Bearbeiten');
  edit.props.onPress();
  assert.deepEqual(screen.pushes[0], { pathname: '/tools/training-v2-plan-editor', params: { planId: 'copy' } });

  const toggle = nodes(screen.harness.result).find((node) => node.props?.children === 'Original anzeigen');
  toggle.props.onPress();
  screen.harness.render();
  assert.ok(screen.texts().includes('Grow Push'));
  assert.ok(screen.texts().includes('Original Day'));
  assert.ok(screen.texts().includes('Deine Version anzeigen'));
});

test('an unedited copy shows the template; without a copy there is no edit button', () => {
  const unedited = growDetail({ template: baseTemplate, copy: { id: 'copy', name: 'Grow Push', revision: { revisionNumber: 1 }, units: [] } });
  assert.ok(unedited.texts().includes('Original Day'));
  assert.ok(!unedited.texts().includes('Original anzeigen'));
  assert.ok(unedited.texts().includes('Bearbeiten'));

  const notSaved = growDetail({ template: { ...baseTemplate, isSaved: false, userPlanId: null }, copy: null });
  assert.ok(!notSaved.texts().includes('Bearbeiten'));
  assert.ok(notSaved.texts().includes('Speichere den Plan, um ihn für dich anzupassen.'));
});

test('the editor no longer refuses Grow copies and points out that the original stays unchanged', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const hook = fs.readFileSync(path.resolve(__dirname, '../hooks/useTrainingV2PlanEditor.js'), 'utf8');
  const screen = fs.readFileSync(path.resolve(__dirname, './TrainingV2PlanEditorScreen.jsx'), 'utf8');
  assert.doesNotMatch(hook, /Grow-Pläne können nicht bearbeitet werden/);
  assert.match(screen, /Der Grow-Plan bleibt für alle anderen unverändert/);
  assert.match(screen, /templateId: growTemplateId, planId: outcome\.plan\.id/);
});
