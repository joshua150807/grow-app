import { logger } from '../../../../lib/logger';
import { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  ActivityIndicator,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../../constants/colors';
import { s } from '../../../../constants/layout';
import { styles } from '../styles/trainingStyles';
import { fetchTrainingSessionDetail } from '../services/trainingSessionService';
import { formatTrainingSessionDate } from '../utils/trainingDateUtils';
import { useDelayedLoading } from '../../../../hooks/useDelayedLoading';
import { getPreloadedToolData, setPreloadedToolData } from '../../../../lib/preloadedTools';
import {
  offlineAwareLoadMessage,
  shouldKeepCachedDataOnError,
} from '../../../../lib/offline/offlineGuard';

export default function TrainingSessionDetailScreen() {
  const { sessionId } = useLocalSearchParams();

  const cacheKey = sessionId ? `trainingSessionDetail:${sessionId}` : null;
  const [session, setSession] = useState(() => getPreloadedToolData(cacheKey));
  const [loading, setLoading] = useState(() => getPreloadedToolData(cacheKey) == null);
  const [error, setError] = useState(null);

  const loadSession = useCallback(async () => {
    if (!sessionId) return;

    const cached = getPreloadedToolData(cacheKey);
    if (cached == null) setLoading(true);
    setError(null);

    try {
      const data = await fetchTrainingSessionDetail(sessionId);
      setSession(data);
      setPreloadedToolData(cacheKey, data);
    } catch (e) {
      logger.error('[Training Session Detail] Load failed:', e);
      // Offline mit gespeichertem Stand: Einheit aus dem Cache anzeigen.
      if (shouldKeepCachedDataOnError(e, cached != null)) {
        setSession(cached);
      } else {
        setError(offlineAwareLoadMessage(e, 'Trainingseinheit konnte nicht geladen werden.'));
      }
    } finally {
      setLoading(false);
    }
  }, [sessionId, cacheKey]);

  const showLoading = useDelayedLoading(loading);

  useEffect(() => {
    loadSession();
  }, [loadSession]);

  if (showLoading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={COLORS.softGold} size="large" />
        <Text style={styles.loadingText}>Training wird geladen...</Text>
      </View>
    );
  }

  if (loading) {
    return <View style={styles.screen} />;
  }

  if (error) {
    return (
      <View style={styles.centered}>
        <Text style={styles.errorText}>{error}</Text>
        <Pressable onPress={loadSession} style={styles.retryBtn}>
          <Text style={styles.retryText}>Erneut versuchen</Text>
        </Pressable>
      </View>
    );
  }

  if (!session) {
    return (
      <View style={styles.centered}>
        <Text style={styles.emptyText}>Trainingseinheit nicht gefunden.</Text>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <View style={styles.topBar}>
        <Pressable onPress={() => router.back()} style={styles.backButton}>
          <Ionicons name="chevron-back" size={s(24)} color={COLORS.softGold} />
          <Text style={styles.backText}>Zurück</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <Text style={styles.title}>{session.dayName}</Text>
          <Text style={styles.subtitle}>
            {formatTrainingSessionDate(session.performedAt)}
          </Text>
        </View>

        {session.note ? (
          <View style={styles.trainingSessionDetailNoteBox}>
            <Text style={styles.trainingSessionDetailNoteTitle}>Notiz zur Einheit</Text>
            <Text style={styles.trainingSessionDetailNoteText}>{session.note}</Text>
          </View>
        ) : null}

        {session.sessionType === 'run' ? (
          <View style={styles.trainingSessionDetailNoteBox}>
            <Text style={styles.trainingSessionDetailNoteTitle}>Laufdaten</Text>
            <Text style={styles.trainingSessionDetailNoteText}>
              {session.runMetaText || 'Keine Laufdaten eingetragen.'}
            </Text>
          </View>
        ) : null}

        {session.sessionType !== 'run' ? (
          <Text style={styles.sectionLabel}>ÜBUNGEN</Text>
        ) : null}

        {session.sessionType !== 'run' && session.exercises.map((exercise, index) => (
          <View key={exercise.id} style={styles.trainingSessionExerciseCard}>
            <View style={styles.sessionExerciseHeader}>
              <Text style={styles.sessionExerciseIndex}>{index + 1}</Text>

              <View style={styles.sessionExerciseTitleWrap}>
                <Text style={styles.sessionExerciseName}>
                  {exercise.exercise_name}
                </Text>

                <Text style={styles.sessionExerciseHint}>
                  {exercise.weight ?? '-'} kg · {exercise.sets ?? '-'} Sätze · {exercise.reps ?? '-'} Wdh.
                </Text>
              </View>
            </View>

            {exercise.note ? (
              <Text style={styles.trainingSessionExerciseNote}>
                {exercise.note}
              </Text>
            ) : null}
          </View>
        ))}
      </ScrollView>
    </View>
  );
}