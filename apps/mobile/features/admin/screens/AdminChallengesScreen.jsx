import { useCallback, useRef, useState } from 'react';
import { Alert, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import AdminEmptyState from '../components/AdminEmptyState';
import AdminErrorState from '../components/AdminErrorState';
import AdminFloatingBackButton from '../components/AdminFloatingBackButton';
import AdminLoadingState from '../components/AdminLoadingState';
import { cancelAdminChallenge, loadAdminChallenges, updateAdminChallenge } from '../services/adminChallenges';
import { formatGoal, formatNumber, formatPeriod, formatTimeLeft } from '../../community/utils/challengeFormat';
import { getCommunityErrorMessage } from '../../community/utils/communityErrors';

const STATUS_LABELS = { upcoming: 'Geplant', running: 'Läuft', ended: 'Vorbei', cancelled: 'Abgesagt' };

function confirm(title, message, confirmLabel, onConfirm) {
  if (Platform.OS === 'web') {
    // Alert has no buttons on web; the admin dashboard is also used in the browser preview.
    if (typeof window !== 'undefined' && window.confirm(`${title}\n\n${message}`)) onConfirm();
    return;
  }
  Alert.alert(title, message, [
    { text: 'Zurück', style: 'cancel' },
    { text: confirmLabel, style: 'destructive', onPress: onConfirm },
  ]);
}

function Action({ label, icon, onPress, danger, disabled }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [styles.action, danger && styles.actionDanger, (pressed || disabled) && styles.actionPressed]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Feather name={icon} size={s(14)} color={danger ? COLORS.errorLight : COLORS.softGold} />
      <Text style={[styles.actionText, danger && styles.actionTextDanger]}>{label}</Text>
    </Pressable>
  );
}

function ChallengeItem({ challenge, busy, onSave, onCancel }) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(challenge.title);
  const [description, setDescription] = useState(challenge.description);
  const open = challenge.status === 'upcoming' || challenge.status === 'running';

  const save = async () => {
    if (await onSave(challenge, { title: title.trim(), description: description.trim() })) setEditing(false);
  };

  return (
    <View style={[styles.card, !open && styles.cardDone]}>
      <View style={styles.topRow}>
        <View style={[styles.status, styles[`status_${challenge.status}`]]}>
          <Text style={styles.statusText}>{STATUS_LABELS[challenge.status] ?? challenge.status}</Text>
        </View>
        <Text style={styles.points}>🏆 {formatNumber(challenge.rewardPoints)} Grow Points</Text>
      </View>

      {editing ? (
        <>
          <TextInput value={title} onChangeText={setTitle} maxLength={60} style={styles.input} placeholder="Titel" placeholderTextColor={COLORS.textFaint} accessibilityLabel="Titel" />
          <TextInput value={description} onChangeText={setDescription} maxLength={300} multiline style={[styles.input, styles.inputMulti]} placeholder="Beschreibung" placeholderTextColor={COLORS.textFaint} accessibilityLabel="Beschreibung" />
        </>
      ) : (
        <>
          <Text style={styles.title}>{challenge.title}</Text>
          {challenge.description ? <Text style={styles.description}>{challenge.description}</Text> : null}
        </>
      )}

      <Text style={styles.meta}>{formatGoal(challenge)} · {challenge.daysTotal} Tage{challenge.rankingEnabled ? ' · Rangliste' : ''}</Text>
      <Text style={styles.meta}>
        {formatPeriod(challenge)} · {formatTimeLeft(challenge)} · {formatNumber(challenge.participantCount)} dabei
      </Text>

      {open ? (
        <View style={styles.actions}>
          {editing ? (
            <>
              <Action label="Abbrechen" icon="x" onPress={() => { setEditing(false); setTitle(challenge.title); setDescription(challenge.description); }} disabled={busy} />
              <Action label="Speichern" icon="check" onPress={save} disabled={busy || !title.trim()} />
            </>
          ) : (
            <>
              {challenge.status === 'upcoming' ? <Action label="Bearbeiten" icon="edit-2" onPress={() => setEditing(true)} disabled={busy} /> : null}
              <Action label="Absagen" icon="slash" danger onPress={() => onCancel(challenge)} disabled={busy} />
            </>
          )}
        </View>
      ) : null}
    </View>
  );
}

/** C4: Grow challenges for everybody. Points are fixed by duration (7 per day) and not editable. */
export default function AdminChallengesScreen() {
  const [challenges, setChallenges] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const requestIdRef = useRef(0);

  const load = useCallback(async ({ refresh = false } = {}) => {
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;
    if (refresh) setRefreshing(true);
    try {
      const result = await loadAdminChallenges();
      if (requestId !== requestIdRef.current) return;
      setChallenges(result.challenges);
      setError(null);
    } catch (err) {
      if (requestId === requestIdRef.current) setError(getCommunityErrorMessage(err, 'Grow-Challenges konnten nicht geladen werden.'));
    } finally {
      if (requestId === requestIdRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useFocusEffect(useCallback(() => {
    void load();
    return () => {
      requestIdRef.current += 1;
    };
  }, [load]));

  const save = useCallback(async (challenge, changes) => {
    setBusyId(challenge.id);
    try {
      const updated = await updateAdminChallenge(challenge.id, changes);
      setChallenges((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      return true;
    } catch (err) {
      Alert.alert('Speichern fehlgeschlagen', getCommunityErrorMessage(err, 'Bitte später erneut versuchen.'));
      return false;
    } finally {
      setBusyId(null);
    }
  }, []);

  const cancel = useCallback((challenge) => {
    const people = challenge.participantCount;
    confirm(
      'Grow-Challenge absagen?',
      `„${challenge.title}“ wird für alle beendet. ${people > 0 ? `${people} Teilnehmende bekommen Bescheid und ` : ''}es gibt keine Punkte.`,
      'Absagen',
      async () => {
        setBusyId(challenge.id);
        try {
          await cancelAdminChallenge(challenge.id);
          await load();
        } catch (err) {
          Alert.alert('Absagen fehlgeschlagen', getCommunityErrorMessage(err, 'Bitte später erneut versuchen.'));
        } finally {
          setBusyId(null);
        }
      },
    );
  }, [load]);

  if (loading && challenges.length === 0 && !error) return <AdminLoadingState text="Grow-Challenges werden geladen..." />;

  const open = challenges.filter((item) => item.status === 'upcoming' || item.status === 'running');
  const past = challenges.filter((item) => item.status === 'ended' || item.status === 'cancelled');

  return (
    <View style={styles.screen}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load({ refresh: true })} tintColor={COLORS.softGold} />}
      >
        <View style={styles.header}>
          <View style={styles.backSpacer} />
          <View style={styles.headerTextBox}>
            <Text style={styles.topLabel}>GROW INTERNAL</Text>
            <Text style={styles.headerTitle}>Grow-Challenges</Text>
            <Text style={styles.subtitle}>Offizielle Challenges für alle. Punkte sind fest: 7 Grow Points pro Tag, nur wer das Ziel schafft.</Text>
          </View>
        </View>

        <Pressable onPress={() => router.push('/admin-challenge-create')} style={styles.create} accessibilityRole="button" accessibilityLabel="Neue Grow-Challenge">
          <Feather name="plus" size={s(18)} color="#1A1206" />
          <Text style={styles.createText}>Neue Grow-Challenge</Text>
        </Pressable>

        {error ? <AdminErrorState message={error} /> : null}

        <Text style={styles.section}>Geplant und laufend · {open.length}</Text>
        {open.length === 0 ? (
          <AdminEmptyState title="Keine offene Grow-Challenge" text="Lege eine neue an, damit im Entdecken-Bereich etwas steht." />
        ) : open.map((item) => (
          <ChallengeItem key={item.id} challenge={item} busy={busyId === item.id} onSave={save} onCancel={cancel} />
        ))}

        {past.length > 0 ? <Text style={styles.section}>Vorbei und abgesagt · {past.length}</Text> : null}
        {past.map((item) => (
          <ChallengeItem key={item.id} challenge={item} busy={false} onSave={save} onCancel={cancel} />
        ))}
      </ScrollView>
      <AdminFloatingBackButton />
    </View>
  );
}

const styles = StyleSheet.create({
  backSpacer: { width: s(42), height: s(42) },
  screen: { flex: 1, backgroundColor: COLORS.background },
  content: { paddingHorizontal: s(20), paddingTop: sv(56), paddingBottom: sv(34) },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: s(14), marginBottom: sv(18) },
  headerTextBox: { flex: 1 },
  topLabel: { color: COLORS.softGold, fontSize: sf(11), fontWeight: '800', letterSpacing: 1.3, marginBottom: sv(4) },
  headerTitle: { color: COLORS.white, fontSize: sf(28), fontWeight: '900' },
  subtitle: { color: COLORS.textSecondary, fontSize: sf(14), lineHeight: sf(20), marginTop: sv(6) },
  create: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: s(8),
    backgroundColor: COLORS.gold, borderRadius: s(16), paddingVertical: sv(13), marginBottom: sv(6),
  },
  createText: { color: '#1A1206', fontSize: sf(15), fontWeight: '900' },
  section: { color: COLORS.textSecondary, fontSize: sf(13), fontWeight: '800', letterSpacing: 0.4, marginTop: sv(20), marginBottom: sv(10) },
  card: {
    borderRadius: s(18), borderWidth: 1, borderColor: COLORS.goldBorder, backgroundColor: 'rgba(255,255,255,0.04)',
    padding: s(16), marginBottom: sv(12),
  },
  cardDone: { opacity: 0.75 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: sv(8) },
  status: { paddingHorizontal: s(8), paddingVertical: sv(3), borderRadius: s(8), backgroundColor: 'rgba(255,255,255,0.08)' },
  status_upcoming: { backgroundColor: 'rgba(231,201,138,0.16)' },
  status_running: { backgroundColor: 'rgba(92,201,139,0.18)' },
  status_cancelled: { backgroundColor: 'rgba(255,80,80,0.14)' },
  statusText: { color: COLORS.white, fontSize: sf(11.5), fontWeight: '800' },
  points: { color: COLORS.softGold, fontSize: sf(12.5), fontWeight: '800' },
  title: { color: COLORS.white, fontSize: sf(17), fontWeight: '800' },
  description: { color: COLORS.textSecondary, fontSize: sf(13.5), lineHeight: sf(19), marginTop: sv(4) },
  meta: { color: COLORS.textDim, fontSize: sf(12.5), marginTop: sv(6) },
  input: {
    color: COLORS.white, fontSize: sf(15), borderRadius: s(12), borderWidth: 1, borderColor: COLORS.goldBorder,
    paddingHorizontal: s(12), paddingVertical: sv(9), marginBottom: sv(8), backgroundColor: '#130E18',
    ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : null),
  },
  inputMulti: { minHeight: sv(60), textAlignVertical: 'top' },
  actions: { flexDirection: 'row', gap: s(8), marginTop: sv(12), flexWrap: 'wrap' },
  action: {
    flexDirection: 'row', alignItems: 'center', gap: s(6), paddingHorizontal: s(12), paddingVertical: sv(8),
    borderRadius: s(12), borderWidth: 1, borderColor: COLORS.goldBorder,
  },
  actionDanger: { borderColor: 'rgba(255,80,80,0.35)' },
  actionPressed: { opacity: 0.6 },
  actionText: { color: COLORS.softGold, fontSize: sf(13), fontWeight: '800' },
  actionTextDanger: { color: COLORS.errorLight },
});
