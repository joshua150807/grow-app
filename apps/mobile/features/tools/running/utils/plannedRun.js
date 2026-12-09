// Bezug des Lauf-Tools auf eine geplante Einheit. Zwei Quellen:
// - Training V2 („Mein Training“): planId + unitId (+ unitName)
// - alter Trainingsplan: dayId (+ dayName)

const DONE_WINDOW_MS = 24 * 60 * 60 * 1000;

function firstParam(value) {
  const single = Array.isArray(value) ? value[0] : value;
  return typeof single === 'string' && single.trim() ? single.trim() : null;
}

/** @returns {null | { kind: 'v2', planId: string, unitId: string, name: string | null } | { kind: 'legacy', dayId: string, name: string | null }} */
export function parsePlannedTarget(params = {}) {
  const planId = firstParam(params.planId);
  const unitId = firstParam(params.unitId);
  if (planId && unitId) return { kind: 'v2', planId, unitId, name: firstParam(params.unitName) };
  const dayId = firstParam(params.dayId);
  if (dayId) return { kind: 'legacy', dayId, name: firstParam(params.dayName) };
  return null;
}

/** Request-Body für POST /v1/runs/:id/assign. */
export function assignBody(target) {
  if (target?.kind === 'v2') return { plan_id: target.planId, unit_id: target.unitId };
  if (target?.kind === 'legacy') return { day_id: String(target.dayId) };
  throw new Error('Unknown planned target.');
}

/** Läuft für diese Einheit schon ein eingetragener Lauf aus den letzten 24 Stunden? */
export function findDoneRun(runs, target, now = Date.now()) {
  if (!target) return null;
  return (runs || []).find((run) => {
    const matches = target.kind === 'v2'
      ? run.trainingUnitId && String(run.trainingUnitId) === String(target.unitId)
      : run.trainingDayId && String(run.trainingDayId) === String(target.dayId);
    return matches && now - Date.parse(run.startedAt) < DONE_WINDOW_MS;
  }) ?? null;
}
