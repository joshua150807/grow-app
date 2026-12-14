import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../../constants/colors';
import { s, sv, sf } from '../../../../constants/layout';
import { formatProgressLine, formatTimeLeft } from '../../utils/challengeFormat';
import ProgressRing from './ProgressRing';

/** C3: slim bar under the chat header of a challenge chat; opens the challenge. */
export default function ChallengeChatBar({ challenge, onPress }) {
  if (!challenge) return null;
  const progress = challenge.myProgress;
  const showRing = progress && challenge.status !== 'upcoming';
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.bar, pressed && styles.pressed]} accessibilityRole="button" accessibilityLabel={`Challenge ${challenge.title} öffnen`}>
      {showRing ? (
        <ProgressRing percent={progress.percent} size={s(30)} stroke={s(3.5)} done={progress.completed} dim={progress.missed}>
          <Ionicons name="trophy" size={s(12)} color={progress.completed ? COLORS.closeFriends : COLORS.gold} />
        </ProgressRing>
      ) : (
        <View style={styles.icon}>
          <Ionicons name="trophy" size={s(14)} color={COLORS.gold} />
        </View>
      )}
      <View style={styles.text}>
        <Text style={styles.title} numberOfLines={1}>{challenge.title}</Text>
        <Text style={styles.line} numberOfLines={1}>
          {challenge.status === 'ended' ? 'Beendet · Ergebnis ansehen' : `${formatProgressLine(challenge)} · ${formatTimeLeft(challenge)}`}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={s(16)} color={COLORS.mutedGold} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row', alignItems: 'center', gap: s(10),
    marginHorizontal: s(12), marginBottom: sv(6), paddingHorizontal: s(12), paddingVertical: sv(7),
    borderRadius: s(14), borderWidth: 1, borderColor: COLORS.goldBorder, backgroundColor: 'rgba(231,201,138,0.06)',
  },
  pressed: { opacity: 0.75 },
  icon: {
    width: s(30), height: s(30), borderRadius: s(15), alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: COLORS.goldBorderLight,
  },
  text: { flex: 1, minWidth: 0 },
  title: { color: COLORS.textPrimary, fontSize: sf(14), fontWeight: '800' },
  line: { color: COLORS.textDim, fontSize: sf(12), marginTop: sv(1) },
});
