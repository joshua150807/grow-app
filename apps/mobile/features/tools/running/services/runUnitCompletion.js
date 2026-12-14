import { createTrainingV2Session } from '../../training-v2/services/trainingV2Api';
import { requireTrainingV2SessionOwner } from '../../training-v2/services/trainingV2SessionDraftStorage';
import { createTrainingV2LogicalKey } from '../../training-v2/services/trainingV2LogicalId';

export function createCompletionKey() {
  return createTrainingV2LogicalKey();
}

/**
 * Hakt eine Lauf-Einheit aus Training V2 ohne importierten Lauf ab (z. B. ohne Health-Zugriff).
 * Speichert über den normalen V2-Weg; ohne Zeiten, weil keine Laufdaten vorliegen.
 * Derselbe `idempotencyKey` bei Wiederholung verhindert doppelte Einheiten.
 */
export async function completeRunUnitWithoutRun(target, idempotencyKey, {
  createSession = createTrainingV2Session,
  requireOwner = requireTrainingV2SessionOwner,
} = {}) {
  if (target?.kind !== 'v2') throw new Error('Only Training V2 units can be completed here.');
  const ownerId = await requireOwner();
  return createSession({
    planId: target.planId,
    unitId: target.unitId,
    status: 'completed',
    idempotencyKey,
    startedAt: null,
    endedAt: null,
    pausedDurationSeconds: 0,
    exercises: [],
  }, { ownerId });
}
