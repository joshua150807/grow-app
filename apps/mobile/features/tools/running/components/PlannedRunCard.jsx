import { useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';

import { COLORS } from '../../../../constants/colors';
import { s } from '../../../../constants/layout';
import PressableScale from '../../../../components/ui/PressableScale';
import { logger } from '../../../../lib/logger';
import { styles } from '../styles/runningStyles';
import { assignCandidates, assignErrorMessage } from '../utils/runErrors';
import { formatDistanceKm, formatDuration, formatRunDate } from '../utils/runFormat';

/**
 * Wird gezeigt, wenn das Lauf-Tool aus einer Lauf-Einheit im Trainingsplan geöffnet wurde.
 * Der Nutzer wählt den passenden importierten Lauf; das Backend legt die Laufeinheit an.
 */
export default function PlannedRunCard({ dayId, dayName, runs, onAssign, onManualEntry, onDone }) {
  const [busyRunId, setBusyRunId] = useState(null);
  const [error, setError] = useState(null);

  const title = dayName || 'Lauf-Einheit';
  const done = runs.find((run) => run.trainingDayId && String(run.trainingDayId) === String(dayId)
    && Date.now() - Date.parse(run.startedAt) < 24 * 60 * 60 * 1000);
  const candidates = assignCandidates(runs);

  const assign = async (run) => {
    setBusyRunId(run.id);
    setError(null);
    try {
      await onAssign(run.id, dayId);
    } catch (assignError) {
      logger.warn('[Running] Assign failed', assignError);
      setError(assignErrorMessage(assignError));
    } finally {
      setBusyRunId(null);
    }
  };

  if (done) {
    return (
      <View style={[styles.card, styles.plannedCard]}>
        <View style={styles.cardHeaderRow}>
          <Ionicons name="checkmark-circle" size={s(22)} color={COLORS.gold} />
          <Text style={styles.cardTitle}>{title} erledigt</Text>
        </View>
        <Text style={styles.cardText}>
          {formatDistanceKm(done.distanceMeters)} in {formatDuration(done.durationSeconds)} ist in deinem Trainingsplan eingetragen.
        </Text>
        <PressableScale style={styles.secondaryButton} onPress={onDone} activeScale={0.975}>
          <Text style={styles.secondaryButtonText}>Zurück zum Trainingsplan</Text>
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
              disabled={busyRunId !== null}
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

      <PressableScale onPress={onManualEntry} activeScale={0.97} style={styles.linkButton}>
        <Text style={styles.linkButtonText}>Lauf manuell eintragen</Text>
      </PressableScale>
    </View>
  );
}
