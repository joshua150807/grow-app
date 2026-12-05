import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';

import {
  getTrainingV2Outbox,
  removeTrainingV2OutboxEntry,
  subscribeTrainingV2Outbox,
} from '../services/trainingV2Offline';
import { requireTrainingV2SessionOwner } from '../services/trainingV2SessionDraftStorage';
import { triggerTrainingV2SessionSyncForCurrentUser } from '../services/trainingV2SessionSync';

// Outbox-Eintrag → Karte im Verlauf (Felder wie eine Server-Session).
export function mapTrainingV2OutboxEntry(entry) {
  const display = entry.display ?? {};
  return {
    id: entry.clientSessionId,
    planName: display.planName ?? 'Training',
    unitName: display.unitName ?? 'Einheit',
    endedAt: display.endedAt ?? entry.performedAt,
    createdAt: entry.createdAt,
    exerciseCount: Number(display.exerciseCount) || 0,
    setCount: Number(display.setCount) || 0,
    status: display.status ?? entry.payload?.status ?? 'completed',
    pendingSync: true,
    syncStatus: entry.status,
  };
}

// Offline gespeicherte, noch nicht hochgeladene Trainings des angemeldeten
// Nutzers. `onUploaded` wird aufgerufen, sobald ein Eintrag die Outbox verlassen
// hat (hochgeladen oder gelöscht), damit der Verlauf neu laden kann.
export function useTrainingV2PendingSessions({ onUploaded } = {}) {
  const [sessions, setSessions] = useState([]);
  const ownerRef = useRef(null);
  const idsRef = useRef(new Set());
  const onUploadedRef = useRef(onUploaded);
  onUploadedRef.current = onUploaded;

  const load = useCallback(async () => {
    let owner = null;
    try {
      owner = await requireTrainingV2SessionOwner();
    } catch {
      owner = null;
    }
    ownerRef.current = owner;
    const entries = owner ? await getTrainingV2Outbox(owner) : [];
    const nextIds = new Set(entries.map((entry) => entry.clientSessionId));
    const someLeft = [...idsRef.current].some((id) => !nextIds.has(id));
    idsRef.current = nextIds;
    setSessions(entries
      .map(mapTrainingV2OutboxEntry)
      .sort((a, b) => String(b.endedAt).localeCompare(String(a.endedAt))));
    if (someLeft) onUploadedRef.current?.();
  }, []);

  useEffect(() => subscribeTrainingV2Outbox(() => { void load(); }), [load]);

  useFocusEffect(useCallback(() => {
    void load();
    // Bei jeder Gelegenheit hochladen; der Sync prüft selbst, ob online.
    triggerTrainingV2SessionSyncForCurrentUser().catch(() => {});
  }, [load]));

  const removeSession = useCallback(async (id) => {
    const owner = ownerRef.current ?? await requireTrainingV2SessionOwner();
    await removeTrainingV2OutboxEntry(owner, id);
  }, []);

  return { sessions, removeSession };
}
