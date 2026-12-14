import { useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';

import { COLORS } from '../../../../constants/colors';
import { s } from '../../../../constants/layout';
import PressableScale from '../../../../components/ui/PressableScale';
import { logger } from '../../../../lib/logger';
import { styles } from '../styles/runningStyles';
import { findDoneRun } from '../utils/plannedRun';
import { assignCandidates, assignErrorMessage } from '../utils/runErrors';
import { formatDistanceKm, formatDuration, formatRunDate } from '../utils/runFormat';

/**
 * Wird gezeigt, wenn das Lauf-Tool aus einer Lauf-Einheit geöffnet wurde (Training V2 oder
 * alter Trainingsplan). Der Nutzer wählt den passenden importierten Lauf; das Backend legt
 * die Laufeinheit an. Ohne Lauf-Daten: alter Plan → Formular, Training V2 → einfach abhaken.
 */
export default function PlannedRunCard({
  target, runs, onAssign, onManualEntry, onCompleteWithoutRun, completedWithoutRun = false, onDone,
}) {
  const [busyRunId, setBusyRunId] = useState(null);
  const [error, setError] = useState(null);

  const isV2 = target.kind === 'v2';
  const title = target.name || 'Lauf-Einheit';
  const done = findDoneRun(runs, target);
  const candidates = assignCandidates(runs);
  const busy = busyRunId !== null;

  const assign = async (run) => {
    setBusyRunId(run.id);
    setError(null);
    try {
      await onAssign(run.id, target);
    } catch (assignError) {
      logger.warn('[Running] Assign failed', assignError);
      setError(assignErrorMessage(assignError));
    } finally {
      setBusyRunId(null);
    }
  };

  const completeWithoutRun = async () => {
    setBusyRunId('manual');
    setError(null);
    try {
      await onCompleteWithoutRun();
    } catch (completeError) {
      logger.warn('[Running] Completing without run failed', completeError);
      setError(assignErrorMessage(completeError));
    } finally {
      setBusyRunId(null);
    }
  };

  if (done || completedWithoutRun) {
    return (
      <View style={[styles.card, styles.plannedCard]}>
        <View style={styles.cardHeaderRow}>
          <Ionicons name="checkmark-circle" size={s(22)} color={COLORS.gold} />
          <Text style={styles.cardTitle}>{title} erledigt</Text>
        </View>
        <Text style={styles.cardText}>
          {done
            ? `${formatDistanceKm(done.distanceMeters)} in ${formatDuration(done.durationSeconds)} ist in deinem Trainingsplan eingetragen.`
            : 'Die Einheit ist in deinem Trainingsplan abgehakt.'}
        </Text>
        <PressableScale style={styles.secondaryButton} onPress={onDone} activeScale={0.975}>
          <Text style={styles.secondaryButtonText}>{isV2 ? 'Zurück zu Mein Training' : 'Zurück zum Trainingsplan'}</Text>
        </PressableScale>
      </View>
    );
  }

  return (
    <View style={[styles.card, styles.plannedCard]}>
      <Text style={styles.plannedLabel}>GEPLANTE EINHEIT</Text>
      <View style={styles.cardHeaderRow}>
        <MaterialCommunityIcons name="calendar-check" size={s(20)} color={COLORS.gold} />
        <Text style={styles.cardTitle}>{title}</Text>
      </View>

      {candidates.length === 0 ? (
        <Text style={styles.cardText}>
          Starte deinen Lauf unten. Sobald er in Grow ankommt, kannst du ihn hier für diese Einheit eintragen.
        </Text>
      ) : (
        <>
          <Text style={styles.cardText}>Welcher Lauf gehört zu dieser Einheit?</Text>
          {candidates.map((run) => (
            <PressableScale
              key={run.id}
              style={styles.candidateRow}
              onPress={() => assign(run)}
              disabled={busy}
              activeScale={0.98}
              haptic="light"
            >
              <View style={styles.candidateBody}>
                <Text style={styles.candidateTitle}>{formatRunDate(run.startedAt)}</Text>
                <Text style={styles.candidateMeta}>
                  {formatDistanceKm(run.distanceMeters)} · {formatDuration(run.durationSeconds)}
                </Text>
              </View>
              {busyRunId === run.id ? (
                <ActivityIndicator size="small" color={COLORS.gold} />
              ) : (
                <Text style={styles.candidateAction}>Eintragen</Text>
              )}
            </PressableScale>
          ))}
        </>
      )}

      {error ? <Text style={styles.inlineError}>{error}</Text> : null}

      {isV2 ? (
        <PressableScale onPress={completeWithoutRun} disabled={busy} activeScale={0.97} style={styles.linkButton}>
          {busyRunId === 'manual'
            ? <ActivityIndicator size="small" color={COLORS.gold} />
            : <Text style={styles.linkButtonText}>Ohne Lauf-Daten abhaken</Text>}
        </PressableScale>
      ) : (
        <PressableScale onPress={onManualEntry} activeScale={0.97} style={styles.linkButton}>
          <Text style={styles.linkButtonText}>Lauf manuell eintragen</Text>
        </PressableScale>
      )}
    </View>
  );
}
