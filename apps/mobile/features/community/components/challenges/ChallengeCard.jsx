import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../../constants/colors';
import { s, sv, sf } from '../../../../constants/layout';
import UserAvatar from '../UserAvatar';
import GlowCard from '../ui/GlowCard';
import GoldButton from '../ui/GoldButton';
import ProgressRing from './ProgressRing';
import {
  formatDoneLine,
  formatGoal,
  formatNumber,
  formatPeriod,
  formatProgressLine,
  formatTimeLeft,
  getMetric,
  getProgressState,
} from '../../utils/challengeFormat';

export function KindBadge({ challenge }) {
  const official = challenge.kind === 'official';
  return (
    <View style={[styles.badge, official && styles.badgeOfficial]}>
      <Ionicons name={official ? 'sparkles' : 'lock-closed'} size={s(10)} color={official ? '#1A1206' : COLORS.softGold} />
      <Text style={[styles.badgeText, official && styles.badgeTextOfficial]}>{official ? 'GROW' : 'PRIVAT'}</Text>
    </View>
  );
}

/** C4: fixed Grow Points of a Grow challenge. */
export function PointsPill({ challenge, style }) {
  if (challenge.kind !== 'official' || !(challenge.rewardPoints > 0)) return null;
  return (
    <View style={[styles.points, style]} accessibilityLabel={`${challenge.rewardPoints} Grow Points`}>
      <Ionicons name="trophy" size={s(11)} color={COLORS.gold} />
      <Text style={styles.pointsText}>{formatNumber(challenge.rewardPoints)} Grow Points</Text>
    </View>
  );
}

function MetaLine({ challenge }) {
  const people = `${formatNumber(challenge.participantCount)} dabei`;
  return (
    <Text style={styles.meta} numberOfLines={1}>
      {formatTimeLeft(challenge)} · {people}
    </Text>
  );
}

/** Own running or upcoming challenge with the progress ring. */
function ProgressCard({ challenge, onPress }) {
  const metric = getMetric(challenge.metric);
  const progress = challenge.myProgress;
  const state = getProgressState(challenge);
  const upcoming = challenge.status === 'upcoming';
  return (
    <GlowCard onPress={onPress} variant="plain" seed={challenge.id} style={styles.card} contentStyle={styles.row} accessibilityRole="button" accessibilityLabel={`Challenge ${challenge.title}`}>
      <ProgressRing percent={upcoming ? 0 : progress?.percent ?? 0} done={progress?.completed} dim={progress?.missed}>
        {upcoming ? (
          <Ionicons name={metric.icon} size={s(22)} color={COLORS.gold} />
        ) : (
          <Text style={styles.ringText}>{Math.round((progress?.percent ?? 0) * 100)}%</Text>
        )}
      </ProgressRing>
      <View style={styles.body}>
        <View style={styles.titleRow}>
          <KindBadge challenge={challenge} />
          <Text style={styles.title} numberOfLines={1}>{challenge.title}</Text>
        </View>
        <Text style={styles.line} numberOfLines={1}>{formatProgressLine(challenge)}</Text>
        <View style={styles.metaRow}>
          {state ? (
            <Text style={[styles.state, state.tone === 'missed' && styles.stateMissed]} numberOfLines={1}>{state.label} · </Text>
          ) : null}
          <MetaLine challenge={challenge} />
        </View>
      </View>
      <Ionicons name="chevron-forward" size={s(18)} color={COLORS.mutedGold} />
    </GlowCard>
  );
}

/** Invitation from a friend with accept/decline. */
function InviteCard({ challenge, onPress, onAccept, onDecline, busy }) {
  const metric = getMetric(challenge.metric);
  return (
    <GlowCard onPress={onPress} seed={challenge.id} style={styles.card} contentStyle={styles.column} accessibilityRole="button" accessibilityLabel={`Einladung zu ${challenge.title}`}>
      <View style={styles.inviteHead}>
        <UserAvatar uri={challenge.creator?.avatarUrl} username={challenge.creator?.username} size={s(28)} />
        <Text style={styles.inviteFrom} numberOfLines={1}>
          <Text style={styles.inviteName}>@{challenge.creator?.username ?? 'jemand'}</Text> lädt dich ein
        </Text>
      </View>
      <View style={styles.inviteMain}>
        <View style={styles.metricIcon}>
          <Ionicons name={metric.icon} size={s(20)} color={COLORS.gold} />
        </View>
        <View style={styles.body}>
          <Text style={styles.title} numberOfLines={1}>{challenge.title}</Text>
          <Text style={styles.line} numberOfLines={1}>{formatGoal(challenge)}</Text>
          <Text style={styles.meta} numberOfLines={1}>{formatPeriod(challenge)} · {challenge.daysTotal} Tage</Text>
        </View>
      </View>
      <View style={styles.actions}>
        <GoldButton label="Ablehnen" variant="outline" size="sm" onPress={onDecline} disabled={busy} style={styles.action} />
        <GoldButton label="Annehmen" size="sm" onPress={onAccept} busy={busy} style={styles.action} />
      </View>
    </GlowCard>
  );
}

/** Grow challenge anyone can join. */
function DiscoverCard({ challenge, onPress, onJoin, busy }) {
  const metric = getMetric(challenge.metric);
  return (
    <GlowCard onPress={onPress} variant="plain" seed={challenge.id} style={styles.card} contentStyle={styles.column} accessibilityRole="button" accessibilityLabel={`Grow-Challenge ${challenge.title}`}>
      <View style={styles.inviteMain}>
        <View style={styles.metricIconLarge}>
          <Ionicons name={metric.icon} size={s(24)} color={COLORS.gold} />
        </View>
        <View style={styles.body}>
          <View style={styles.titleRow}>
            <KindBadge challenge={challenge} />
            <PointsPill challenge={challenge} />
          </View>
          <Text style={[styles.title, styles.titleSpaced]} numberOfLines={1}>{challenge.title}</Text>
          <Text style={styles.line} numberOfLines={1}>{formatGoal(challenge)}</Text>
        </View>
      </View>
      <View style={styles.discoverFoot}>
        <MetaLine challenge={challenge} />
        <GoldButton label={challenge.myStatus === 'left' ? 'Wieder mitmachen' : 'Mitmachen'} size="sm" onPress={onJoin} busy={busy} />
      </View>
    </GlowCard>
  );
}

/** Finished challenge in the "Abgeschlossen" list. */
function DoneCard({ challenge, onPress }) {
  const progress = challenge.myProgress;
  const cancelled = challenge.status === 'cancelled';
  const done = !cancelled && progress?.completed === true;
  return (
    <GlowCard onPress={onPress} variant="plain" glow={false} seed={challenge.id} style={styles.card} contentStyle={styles.row} accessibilityRole="button" accessibilityLabel={`Challenge ${challenge.title}`}>
      <ProgressRing percent={progress?.percent ?? 0} done={done} dim={!done} size={s(52)} stroke={s(5)}>
        <Ionicons name={done ? 'trophy' : cancelled ? 'close' : 'flag-outline'} size={s(18)} color={done ? COLORS.closeFriends : COLORS.mutedGold} />
      </ProgressRing>
      <View style={styles.body}>
        <View style={styles.titleRow}>
          <KindBadge challenge={challenge} />
          <Text style={styles.title} numberOfLines={1}>{challenge.title}</Text>
        </View>
        <Text style={styles.line} numberOfLines={1}>{formatGoal(challenge)} · {formatPeriod(challenge)}</Text>
        <Text style={[styles.meta, done && styles.state]} numberOfLines={1}>{formatDoneLine(challenge)}</Text>
      </View>
      <Ionicons name="chevron-forward" size={s(18)} color={COLORS.mutedGold} />
    </GlowCard>
  );
}

export default function ChallengeCard({ variant = 'progress', ...props }) {
  if (variant === 'invite') return <InviteCard {...props} />;
  if (variant === 'discover') return <DiscoverCard {...props} />;
  if (variant === 'done') return <DoneCard {...props} />;
  return <ProgressCard {...props} />;
}

const styles = StyleSheet.create({
  card: { marginBottom: sv(10) },
  row: { flexDirection: 'row', alignItems: 'center', padding: s(14), gap: s(12) },
  column: { padding: s(14), gap: sv(12) },
  body: { flex: 1, minWidth: 0 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: s(6) },
  title: { color: COLORS.textPrimary, fontSize: sf(16), fontWeight: '800', flexShrink: 1 },
  titleSpaced: { marginTop: sv(5) },
  discoverFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: s(10) },
  line: { color: COLORS.textSecondary, fontSize: sf(13.5), marginTop: sv(3) },
  metaRow: { flexDirection: 'row', alignItems: 'center', marginTop: sv(3) },
  meta: { color: COLORS.textDim, fontSize: sf(12.5), marginTop: sv(3), flexShrink: 1 },
  state: { color: COLORS.closeFriends, fontSize: sf(12.5), fontWeight: '700', marginTop: sv(3) },
  stateMissed: { color: COLORS.mutedGold },
  ringText: { color: COLORS.softGold, fontSize: sf(14), fontWeight: '800' },
  badge: {
    alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: s(3),
    paddingHorizontal: s(6), paddingVertical: sv(2), borderRadius: s(6),
    borderWidth: 1, borderColor: COLORS.goldBorder, backgroundColor: 'rgba(231,201,138,0.06)',
  },
  points: {
    flexDirection: 'row', alignItems: 'center', gap: s(4), paddingHorizontal: s(7), paddingVertical: sv(2),
    borderRadius: s(6), backgroundColor: 'rgba(231,201,138,0.10)',
  },
  pointsText: { color: COLORS.softGold, fontSize: sf(11), fontWeight: '800' },
  badgeOfficial: { backgroundColor: COLORS.gold, borderColor: COLORS.gold },
  badgeText: { color: COLORS.softGold, fontSize: sf(9.5), fontWeight: '900', letterSpacing: 0.8 },
  badgeTextOfficial: { color: '#1A1206' },
  inviteHead: { flexDirection: 'row', alignItems: 'center', gap: s(8) },
  inviteFrom: { color: COLORS.textSecondary, fontSize: sf(13.5), flexShrink: 1 },
  inviteName: { color: COLORS.softGold, fontWeight: '800' },
  inviteMain: { flexDirection: 'row', alignItems: 'center', gap: s(12) },
  metricIcon: {
    width: s(44), height: s(44), borderRadius: s(22), alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: COLORS.goldBorderLight, backgroundColor: 'rgba(231,201,138,0.08)',
  },
  metricIconLarge: {
    width: s(56), height: s(56), borderRadius: s(28), alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: COLORS.goldBorderLight, backgroundColor: 'rgba(231,201,138,0.08)',
  },
  actions: { flexDirection: 'row', gap: s(10) },
  action: { flex: 1 },
});
