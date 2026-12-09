import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Alert, Pressable, Text, View } from 'react-native';

import { COLORS } from '../../../../constants/colors';
import { s } from '../../../../constants/layout';
import { styles } from '../styles/trainingV2Styles';

const dateFormat = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium' });
export const historyNumber = new Intl.NumberFormat('de-DE');

export function formatTrainingDate(session) {
  return dateFormat.format(new Date(session.endedAt ?? session.createdAt));
}

export function formatTrainingDuration(seconds) {
  const wholeSeconds = Math.round(seconds);
  const minutes = Math.floor(wholeSeconds / 60);
  const rest = wholeSeconds % 60;
  if (minutes === 0) return `${rest} Sek.`;
  return rest === 0 ? `${minutes} Min.` : `${minutes} Min. ${rest} Sek.`;
}

export function TrainingHistoryHeader({ title }) {
  return (
    <View style={styles.topRow}>
      <Pressable accessibilityRole="button" accessibilityLabel="Zurück" style={styles.backButton} onPress={() => router.back()}>
        <Ionicons name="chevron-back" size={s(22)} color={COLORS.softGold} />
      </Pressable>
      <Text accessibilityRole="header" style={styles.title}>{title}</Text>
    </View>
  );
}

// Laufeinheiten (Lauf-Tool) haben keine Übungen: Dauer statt „0 Übungen“.
function runSessionMeta(session) {
  const started = Date.parse(session.startedAt);
  const ended = Date.parse(session.endedAt);
  if (!Number.isFinite(started) || !Number.isFinite(ended)) return 'Lauf';
  const minutes = Math.max(1, Math.round(((ended - started) / 1000 - (session.pausedDurationSeconds || 0)) / 60));
  return `Lauf · ${minutes} Min.`;
}

export function TrainingHistoryCard({ session }) {
  const isRun = session.unitType === 'run';
  return (
    <Pressable
      accessibilityRole="button"
      style={[styles.planCard, styles.cardRow]}
      onPress={() => router.push({ pathname: '/tools/training-v2-session-detail', params: { sessionId: session.id } })}
    >
      <Ionicons name={isRun ? 'walk-outline' : 'barbell-outline'} size={s(22)} color={COLORS.softGold} />
      <View style={styles.cardBody}>
        <Text style={styles.mtPlanCardName}>{session.unitName}</Text>
        <Text style={styles.mtPlanCardMeta}>{session.planName} · {formatTrainingDate(session)}</Text>
        <Text style={styles.mtPlanCardMeta}>
          {isRun ? runSessionMeta(session) : `${session.exerciseCount} ${session.exerciseCount === 1 ? 'Übung' : 'Übungen'}`}
          {session.status === 'incomplete' ? ' · Nicht abgeschlossen' : ''}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={s(16)} color={COLORS.softGold} />
    </Pressable>
  );
}

// Offline gespeichertes Training, das noch auf den Upload wartet (OFF-5).
export function TrainingV2PendingSessionCard({ session, onRemove }) {
  const failed = session.syncStatus === 'terminal';
  const openInfo = () => {
    if (!failed) {
      Alert.alert(
        'Wartet auf Upload',
        'Dieses Training ist auf deinem Gerät gespeichert und wird automatisch hochgeladen, sobald du online bist.',
      );
      return;
    }
    Alert.alert(
      'Upload fehlgeschlagen',
      'Dieses Training konnte nicht hochgeladen werden, z. B. weil der Trainingsplan inzwischen geändert oder gelöscht wurde. Es bleibt auf deinem Gerät, bis du es löschst.',
      [
        { text: 'Behalten', style: 'cancel' },
        { text: 'Löschen', style: 'destructive', onPress: () => { void onRemove?.(session.id); } },
      ],
    );
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${session.unitName}, ${failed ? 'Upload fehlgeschlagen' : 'wartet auf Upload'}`}
      style={[styles.planCard, styles.cardRow]}
      onPress={openInfo}
    >
      <Ionicons name={failed ? 'alert-circle-outline' : 'cloud-upload-outline'} size={s(22)} color={COLORS.softGold} />
      <View style={styles.cardBody}>
        <Text style={styles.mtPlanCardName}>{session.unitName}</Text>
        <Text style={styles.mtPlanCardMeta}>{session.planName} · {formatTrainingDate(session)}</Text>
        <Text style={styles.mtPlanCardMeta}>
          {session.exerciseCount} {session.exerciseCount === 1 ? 'Übung' : 'Übungen'}
          {session.status === 'incomplete' ? ' · Nicht abgeschlossen' : ''}
          {failed ? ' · Upload fehlgeschlagen' : ' · Wartet auf Upload'}
        </Text>
      </View>
    </Pressable>
  );
}
