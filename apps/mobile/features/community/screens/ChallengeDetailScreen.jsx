import { useCallback, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import ToolStateCard from '../../../components/ui/ToolStateCard';
import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import { useDelayedLoading } from '../../../hooks/useDelayedLoading';
import ChatActionSheet from '../components/ChatActionSheet';
import ErrorBanner from '../components/ErrorBanner';
import ReportSheet from '../components/ReportSheet';
import UserAvatar from '../components/UserAvatar';
import { KindBadge, PointsPill } from '../components/challenges/ChallengeCard';
import HistoryChart from '../components/challenges/HistoryChart';
import ProgressRing from '../components/challenges/ProgressRing';
import GlowCard from '../components/ui/GlowCard';
import GoldButton from '../components/ui/GoldButton';
import SectionHeader from '../components/ui/SectionHeader';
import TitleBar from '../components/ui/TitleBar';
import { useMountedRef } from '../hooks/useMountedRef';
import { cancelChallenge, declineChallenge, getChallenge, joinChallenge, leaveChallenge } from '../services/challengeApi';
import { communityStyles } from '../styles/communityStyles';
import {
  formatGoal,
  formatMetricValue,
  formatNumber,
  formatParticipantProgress,
  formatPeriod,
  formatTimeLeft,
  getChallengeResult,
  getMetric,
  getProgressState,
  MEDALS,
} from '../utils/challengeFormat';
import { getCommunityErrorMessage } from '../utils/communityErrors';

function MyProgress({ challenge }) {
  const progress = challenge.myProgress;
  const state = getProgressState(challenge);
  const upcoming = challenge.status === 'upcoming';
  const daily = challenge.goalType === 'daily';
  return (
    <GlowCard seed={`${challenge.id}-me`} style={styles.block} contentStyle={styles.progressCard}>
      <ProgressRing percent={upcoming ? 0 : progress.percent} size={s(112)} stroke={s(9)} done={progress.completed} dim={progress.missed}>
        <Text style={styles.ringPercent}>{upcoming ? '–' : `${Math.round(progress.percent * 100)}%`}</Text>
        <Text style={styles.ringCaption}>{daily ? `${progress.daysMet}/${progress.requiredDays} Tage` : 'vom Ziel'}</Text>
      </ProgressRing>
      <View style={styles.progressBody}>
        <Text style={styles.kicker}>HEUTE</Text>
        <Text style={styles.todayValue}>{upcoming ? '–' : formatMetricValue(challenge.metric, progress.today, { short: true })}</Text>
        <Text style={styles.todayGoal}>
          {daily ? `Ziel ${formatMetricValue(challenge.metric, challenge.target)}` : `${formatMetricValue(challenge.metric, progress.total)} von ${formatMetricValue(challenge.metric, challenge.target, { short: true })}`}
        </Text>
        {upcoming ? <Text style={styles.stateNeutral}>{formatTimeLeft(challenge)}</Text> : null}
        {state ? <Text style={[styles.state, state.tone === 'missed' && styles.stateMissed]}>{state.label}</Text> : null}
        {daily && progress.missed && !progress.completed ? (
          <Text style={styles.hint}>Das Ziel zählt nur, wenn jeder Tag klappt. Du kannst trotzdem weitermachen.</Text>
        ) : null}
      </View>
    </GlowCard>
  );
}

/** C4: "Geschafft 🏆" / "Diesmal nicht" with place and Grow Points once a challenge has ended. */
function ResultCard({ challenge }) {
  const result = getChallengeResult(challenge);
  if (!result) return null;
  return (
    <GlowCard seed={`${challenge.id}-result`} style={styles.block} contentStyle={styles.result}>
      <View style={[styles.resultIcon, result.completed && styles.resultIconDone]}>
        <Ionicons name={result.completed ? 'trophy' : 'flag-outline'} size={s(26)} color={result.completed ? COLORS.closeFriends : COLORS.mutedGold} />
      </View>
      <View style={styles.resultBody}>
        <Text style={styles.resultTitle}>{result.title}</Text>
        {result.place ? <Text style={styles.resultLine}>{result.place}</Text> : null}
        <Text style={styles.resultLine}>{formatParticipantProgress(challenge, challenge.myProgress)}</Text>
        {result.points > 0 ? (
          <Text style={styles.resultPoints}>
            +{formatNumber(result.points)} Grow Points{result.pending ? ' · kommen morgen früh' : ''}
          </Text>
        ) : !result.completed ? <Text style={styles.resultHint}>Beim nächsten Mal!</Text> : null}
      </View>
    </GlowCard>
  );
}

function CancelledCard({ challenge }) {
  const text = challenge.cancelReason === 'creator'
    ? 'Die Challenge wurde vor dem Start abgesagt.'
    : 'Die Challenge wurde vom Grow-Team abgesagt. Es gibt dafür keine Punkte.';
  return (
    <View style={[styles.block, styles.cancelled]}>
      <Ionicons name="close-circle-outline" size={s(20)} color={COLORS.mutedGold} />
      <Text style={styles.cancelledText}>{text}</Text>
    </View>
  );
}

function ParticipantRow({ challenge, entry, last }) {
  const upcoming = challenge.status === 'upcoming';
  const rank = challenge.rankingEnabled && !upcoming ? entry.rank : null;
  const medal = challenge.status === 'ended' && rank ? MEDALS[rank] : null;
  return (
    <Pressable
      onPress={entry.isMe ? undefined : () => router.push(`/user/${entry.user.id}`)}
      style={[styles.person, !last && styles.personDivider, entry.isMe && styles.personMe]}
      accessibilityRole={entry.isMe ? undefined : 'button'}
    >
      {challenge.rankingEnabled && !upcoming ? (
        <Text style={[styles.rank, rank && rank <= 3 && styles.rankTop, medal && styles.rankMedal]}>{medal ?? rank ?? '–'}</Text>
      ) : null}
      <UserAvatar uri={entry.user.avatarUrl} username={entry.user.username} size={s(38)} />
      <View style={styles.personBody}>
        <Text style={styles.personName} numberOfLines={1}>{entry.isMe ? 'Du' : `@${entry.user.username}`}</Text>
        {upcoming ? null : (
          <View style={styles.personTrack}>
            <View style={[styles.personFill, { width: `${Math.round(entry.progress.percent * 100)}%` }, entry.progress.completed && styles.personFillDone]} />
          </View>
        )}
      </View>
      {upcoming ? null : (
      <View style={styles.personRight}>
        <Text style={styles.personValue} numberOfLines={1}>{formatParticipantProgress(challenge, entry.progress)}</Text>
        {entry.progress.completed ? <Ionicons name="checkmark-circle" size={s(16)} color={COLORS.closeFriends} /> : null}
      </View>
      )}
    </Pressable>
  );
}

export default function ChallengeDetailScreen() {
  const { id } = useLocalSearchParams();
  const challengeId = Array.isArray(id) ? id[0] : id;
  const mountedRef = useMountedRef();
  const [challenge, setChallenge] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [reportTarget, setReportTarget] = useState(null);
  const showLoading = useDelayedLoading(loading && !challenge, 300);

  const load = useCallback(async ({ refresh = false } = {}) => {
    if (refresh) setRefreshing(true);
    try {
      const next = await getChallenge(challengeId);
      if (!mountedRef.current) return;
      setChallenge(next);
      setLoadError(null);
    } catch (err) {
      if (mountedRef.current) setLoadError(getCommunityErrorMessage(err, 'Challenge konnte nicht geladen werden.'));
    } finally {
      if (mountedRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [challengeId, mountedRef]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const act = useCallback(async (operation, fallback) => {
    setBusy(true);
    setError(null);
    try {
      const result = await operation();
      if (mountedRef.current) {
        if (result && typeof result === 'object' && result.id) setChallenge(result);
        else await load();
      }
      return true;
    } catch (err) {
      if (mountedRef.current) setError(getCommunityErrorMessage(err, fallback));
      return false;
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  }, [load, mountedRef]);

  const join = () => act(() => joinChallenge(challengeId), 'Beitreten hat nicht geklappt.');
  const decline = async () => {
    if (await act(() => declineChallenge(challengeId), 'Ablehnen hat nicht geklappt.')) router.back();
  };
  const confirmLeave = () => {
    Alert.alert('Challenge verlassen?', 'Dein Fortschritt zählt dann nicht mehr. Du kannst später wieder einsteigen, solange die Challenge läuft.', [
      { text: 'Abbrechen', style: 'cancel' },
      { text: 'Verlassen', style: 'destructive', onPress: () => { void act(() => leaveChallenge(challengeId), 'Verlassen hat nicht geklappt.'); } },
    ]);
  };

  const confirmCancel = () => {
    Alert.alert('Challenge absagen?', 'Alle Eingeladenen bekommen Bescheid. Das geht nur vor dem Start.', [
      { text: 'Zurück', style: 'cancel' },
      { text: 'Absagen', style: 'destructive', onPress: () => { void act(() => cancelChallenge(challengeId), 'Absagen hat nicht geklappt.'); } },
    ]);
  };

  const live = challenge && challenge.status !== 'ended' && challenge.status !== 'cancelled';
  const canInvite = challenge?.isCreator && challenge.kind === 'private' && challenge.myStatus === 'joined' && live;
  // C4 ⋯ menu: the creator can cancel before the start, everybody else can report a private challenge.
  const canCancel = challenge?.isCreator && challenge.kind === 'private' && challenge.status === 'upcoming';
  const canReport = challenge?.kind === 'private' && !challenge.isCreator;
  const menuActions = [
    ...(canInvite ? [{ key: 'invite', icon: 'person-add-outline', label: 'Freunde einladen', onPress: () => { setMenuOpen(false); router.push(`/community/challenge-invite/${challengeId}`); } }] : []),
  ];
  const menuFooter = canCancel
    ? { key: 'cancel', icon: 'close-circle-outline', label: 'Challenge absagen', destructive: true, onPress: confirmCancel }
    : canReport
      ? { key: 'report', icon: 'flag-outline', label: 'Challenge melden', destructive: true, onPress: () => setReportTarget({ type: 'challenge', id: challengeId }) }
      : null;
  const hasMenu = menuActions.length > 0 || Boolean(menuFooter);

  if (!challenge) {
    return (
      <SafeAreaView style={communityStyles.screen} edges={['top']}>
        <TitleBar title="Challenge" onBack={() => router.back()} />
        <View style={communityStyles.content}>
          {loadError ? (
            <ToolStateCard tone="error" icon="alert-circle-outline" title={loadError} actionLabel="Erneut versuchen" onAction={() => load()} />
          ) : showLoading ? (
            <ToolStateCard loading title="Challenge wird geladen" />
          ) : null}
        </View>
      </SafeAreaView>
    );
  }

  const metric = getMetric(challenge.metric);
  const joined = challenge.myStatus === 'joined';
  const ended = challenge.status === 'ended' || challenge.status === 'cancelled';

  return (
    <SafeAreaView style={communityStyles.screen} edges={['top']}>
      <TitleBar
        title="Challenge"
        onBack={() => router.back()}
        rightIcon={hasMenu ? 'ellipsis-horizontal' : undefined}
        onRight={hasMenu ? () => setMenuOpen(true) : undefined}
        rightLabel="Weitere Optionen"
      />
      <ScrollView
        contentContainerStyle={communityStyles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load({ refresh: true })} tintColor={COLORS.gold} />}
      >
        <GlowCard seed={challenge.id} style={styles.block} contentStyle={styles.hero}>
          <View style={styles.heroTop}>
            <KindBadge challenge={challenge} />
            <PointsPill challenge={challenge} />
            {challenge.creator ? <Text style={styles.creator} numberOfLines={1}>{challenge.isCreator ? 'von dir' : `von @${challenge.creator.username}`}</Text> : null}
          </View>
          <Text style={styles.heroTitle}>{challenge.title}</Text>
          {challenge.description ? <Text style={styles.description}>{challenge.description}</Text> : null}
          <View style={styles.facts}>
            <View style={styles.fact}>
              <Ionicons name={metric.icon} size={s(16)} color={COLORS.gold} />
              <Text style={styles.factText}>{formatGoal(challenge)}</Text>
            </View>
            <View style={styles.fact}>
              <Ionicons name="calendar-outline" size={s(16)} color={COLORS.gold} />
              <Text style={styles.factText}>{formatPeriod(challenge)} · {challenge.daysTotal} Tage · {formatTimeLeft(challenge)}</Text>
            </View>
            <View style={styles.fact}>
              <Ionicons name="people-outline" size={s(16)} color={COLORS.gold} />
              <Text style={styles.factText}>{challenge.participantCount === 1 ? '1 Person dabei' : `${formatNumber(challenge.participantCount)} Personen dabei`}</Text>
            </View>
          </View>
          <Text style={styles.source}>{metric.hint}.</Text>
        </GlowCard>

        <ErrorBanner message={error} onDismiss={() => setError(null)} />
        {challenge.status === 'cancelled' ? <CancelledCard challenge={challenge} /> : null}
        <ResultCard challenge={challenge} />
        {challenge.kind === 'official' && challenge.rewardPoints > 0 && live ? (
          <Text style={styles.reward}>
            🏆 {formatNumber(challenge.rewardPoints)} Grow Points für alle, die das Ziel schaffen.
          </Text>
        ) : null}

        {challenge.myStatus === 'invited' && !ended ? (
          <View style={styles.actions}>
            <GoldButton label="Ablehnen" variant="outline" onPress={decline} disabled={busy} style={styles.action} />
            <GoldButton label="Annehmen" onPress={join} busy={busy} style={styles.action} />
          </View>
        ) : !joined && !ended ? (
          <GoldButton
            label={challenge.myStatus === 'left' ? 'Wieder mitmachen' : 'Mitmachen'}
            icon="flag-outline"
            onPress={join}
            busy={busy}
            style={styles.block}
          />
        ) : null}

        {joined && challenge.conversationId ? (
          <GoldButton
            label="Zum Gruppenchat"
            icon="chatbubbles-outline"
            variant="outline"
            onPress={() => router.push(`/chat/${challenge.conversationId}`)}
            style={styles.block}
          />
        ) : null}

        {joined && challenge.myProgress && challenge.status !== 'cancelled' ? (
          <>
            {challenge.status === 'ended' ? null : <SectionHeader title="Dein Fortschritt" />}
            {challenge.status === 'ended' ? null : <MyProgress challenge={challenge} />}
            {challenge.history.length > 0 ? (
              <GlowCard variant="plain" glow={false} seed={`${challenge.id}-history`} style={styles.block} contentStyle={styles.historyCard}>
                <Text style={styles.kicker}>{challenge.status === 'ended' ? 'DEIN VERLAUF' : 'VERLAUF'}</Text>
                <HistoryChart history={challenge.history} target={challenge.target} goalType={challenge.goalType} daysTotal={challenge.daysTotal} endsOn={challenge.endsOn} />
              </GlowCard>
            ) : null}
          </>
        ) : null}

        <SectionHeader title={challenge.rankingEnabled ? 'Rangliste' : 'Teilnehmer'} count={challenge.participants.length} />
        {challenge.participants.length > 0 ? (
          <View style={styles.list}>
            {challenge.participants.map((entry, index) => (
              <ParticipantRow key={entry.user.id} challenge={challenge} entry={entry} last={index === challenge.participants.length - 1} />
            ))}
          </View>
        ) : (
          <Text style={styles.emptyText}>Noch niemand dabei. Sei die erste Person.</Text>
        )}
        {!challenge.rankingEnabled ? (
          <Text style={styles.note}>Ohne Rangliste: Hier zählt, dass ihr es gemeinsam schafft.</Text>
        ) : null}

        {canInvite ? (
          <GoldButton label="Freunde einladen" icon="person-add-outline" variant="outline" onPress={() => router.push(`/community/challenge-invite/${challenge.id}`)} style={styles.inviteButton} />
        ) : null}

        {joined && !ended ? (
          <GoldButton label="Challenge verlassen" variant="ghost" onPress={confirmLeave} disabled={busy} style={styles.leave} />
        ) : null}
      </ScrollView>
      {menuOpen ? (
        <ChatActionSheet
          conversation={{ id: challenge.id, type: 'group', title: challenge.title }}
          onClose={() => setMenuOpen(false)}
          leadingActions={menuActions}
          footerAction={menuFooter}
        />
      ) : null}
      <ReportSheet target={reportTarget} onClose={() => setReportTarget(null)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  block: { marginBottom: sv(12) },
  hero: { padding: s(18) },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: s(8) },
  creator: { color: COLORS.textDim, fontSize: sf(13), flexShrink: 1 },
  heroTitle: { color: COLORS.textPrimary, fontSize: sf(24), fontWeight: '900', marginTop: sv(10) },
  description: { color: COLORS.textSecondary, fontSize: sf(14), lineHeight: sf(20), marginTop: sv(6) },
  facts: { marginTop: sv(14), gap: sv(8) },
  fact: { flexDirection: 'row', alignItems: 'center', gap: s(8) },
  factText: { color: COLORS.textSecondary, fontSize: sf(13.5), flexShrink: 1 },
  source: { color: COLORS.textFaint, fontSize: sf(12), marginTop: sv(12) },
  actions: { flexDirection: 'row', gap: s(10), marginBottom: sv(12) },
  action: { flex: 1 },
  progressCard: { flexDirection: 'row', alignItems: 'center', padding: s(16), gap: s(16) },
  ringPercent: { color: COLORS.softGold, fontSize: sf(24), fontWeight: '900' },
  ringCaption: { color: COLORS.textDim, fontSize: sf(11.5), marginTop: sv(1) },
  progressBody: { flex: 1, minWidth: 0 },
  kicker: { color: COLORS.mutedGold, fontSize: sf(11.5), fontWeight: '800', letterSpacing: 1.3, marginBottom: sv(6) },
  todayValue: { color: COLORS.textPrimary, fontSize: sf(26), fontWeight: '900' },
  todayGoal: { color: COLORS.textDim, fontSize: sf(13), marginTop: sv(2) },
  state: { color: COLORS.closeFriends, fontSize: sf(13), fontWeight: '800', marginTop: sv(8) },
  stateMissed: { color: COLORS.mutedGold },
  stateNeutral: { color: COLORS.softGold, fontSize: sf(13), fontWeight: '700', marginTop: sv(8) },
  hint: { color: COLORS.textDim, fontSize: sf(12), lineHeight: sf(17), marginTop: sv(4) },
  historyCard: { padding: s(16) },
  list: {
    borderRadius: s(18), borderWidth: 1, borderColor: COLORS.toolsCardBorder,
    backgroundColor: COLORS.toolsCard, overflow: 'hidden', marginBottom: sv(8),
  },
  person: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: s(14), paddingVertical: sv(11), gap: s(11) },
  personDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: COLORS.borderSubtle },
  personMe: { backgroundColor: 'rgba(231,201,138,0.07)' },
  rank: { width: s(22), color: COLORS.textDim, fontSize: sf(15), fontWeight: '800', textAlign: 'center' },
  rankTop: { color: COLORS.gold },
  rankMedal: { fontSize: sf(18) },
  result: { flexDirection: 'row', alignItems: 'center', padding: s(16), gap: s(14) },
  resultIcon: {
    width: s(54), height: s(54), borderRadius: s(27), alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: COLORS.goldBorderLight, backgroundColor: 'rgba(231,201,138,0.08)',
  },
  resultIconDone: { borderColor: COLORS.closeFriends, backgroundColor: 'rgba(120,200,140,0.10)' },
  resultBody: { flex: 1, minWidth: 0 },
  resultTitle: { color: COLORS.textPrimary, fontSize: sf(20), fontWeight: '900' },
  resultLine: { color: COLORS.textSecondary, fontSize: sf(13.5), marginTop: sv(3) },
  resultPoints: { color: COLORS.softGold, fontSize: sf(14), fontWeight: '800', marginTop: sv(6) },
  resultHint: { color: COLORS.textDim, fontSize: sf(13), marginTop: sv(6) },
  reward: { color: COLORS.softGold, fontSize: sf(13), lineHeight: sf(19), marginBottom: sv(12) },
  cancelled: {
    flexDirection: 'row', alignItems: 'center', gap: s(10), padding: s(14), borderRadius: s(16),
    borderWidth: 1, borderColor: COLORS.goldBorder, backgroundColor: 'rgba(231,201,138,0.05)',
  },
  cancelledText: { color: COLORS.textSecondary, fontSize: sf(13.5), lineHeight: sf(19), flex: 1 },
  personBody: { flex: 1, minWidth: 0 },
  personName: { color: COLORS.textPrimary, fontSize: sf(15), fontWeight: '700' },
  personTrack: { height: s(5), borderRadius: s(3), backgroundColor: 'rgba(231,201,138,0.12)', marginTop: sv(6), overflow: 'hidden' },
  personFill: { height: '100%', borderRadius: s(3), backgroundColor: COLORS.gold },
  personFillDone: { backgroundColor: COLORS.closeFriends },
  personRight: { flexDirection: 'row', alignItems: 'center', gap: s(4), maxWidth: '40%' },
  personValue: { color: COLORS.textSecondary, fontSize: sf(13), fontWeight: '600' },
  emptyText: { color: COLORS.textDim, fontSize: sf(14), marginBottom: sv(8) },
  note: { color: COLORS.textFaint, fontSize: sf(12.5), marginTop: sv(2), marginBottom: sv(6) },
  inviteButton: { marginTop: sv(10) },
  leave: { marginTop: sv(14) },
});
