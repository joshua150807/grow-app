import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../../constants/colors';
import { s, sf, sv } from '../../../../constants/layout';
import { triggerHaptic } from '../../../../lib/haptics';
import { formatRestTimer, remainingRestSeconds } from '../models/trainingV2SessionTimer';
import { getActiveTraining, subscribeActiveTraining } from '../services/activeTrainingStore';

/**
 * Small bar above the tab bar while a training is open in the background (e.g. watching the
 * feed during a Satzpause). Shows the remaining rest; a tap goes back into the same training.
 */
export default function ActiveTrainingPill({ hidden, bottom }) {
  const [active, setActive] = useState(getActiveTraining);
  const [nowMs, setNowMs] = useState(Date.now());
  const restEndedRef = useRef(false);

  useEffect(() => subscribeActiveTraining(setActive), []);

  const restEndsAt = active?.restEndsAt ?? null;
  useEffect(() => {
    restEndedRef.current = false;
    if (!restEndsAt) return undefined;
    setNowMs(Date.now());
    const interval = setInterval(() => setNowMs(Date.now()), 500);
    return () => clearInterval(interval);
  }, [restEndsAt]);

  const remaining = restEndsAt ? remainingRestSeconds(restEndsAt, nowMs) : null;
  const restOver = restEndsAt !== null && remaining <= 0;

  // A noticeable tap when the rest is over while the user is in another tab.
  useEffect(() => {
    if (!restOver || hidden || restEndedRef.current) return;
    restEndedRef.current = true;
    void triggerHaptic('success');
  }, [restOver, hidden]);

  if (!active || hidden) return null;

  const label = restEndsAt
    ? (restOver ? 'Satzpause vorbei · weiter geht’s' : `Satzpause ${formatRestTimer(remaining)}`)
    : 'Training läuft';

  return (
    <View pointerEvents="box-none" style={[styles.wrap, { bottom }]}>
      <Pressable
        onPress={() => active.returnToTraining?.()}
        style={({ pressed }) => [styles.pill, restOver && styles.pillDone, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={`${label}, zurück zum Training`}
      >
        <Ionicons name={restEndsAt && !restOver ? 'timer-outline' : 'barbell-outline'} size={s(18)} color={COLORS.nearBlack} />
        <Text style={styles.text} numberOfLines={1}>{label}</Text>
        <Text style={styles.action}>Zum Training</Text>
        <Ionicons name="chevron-forward" size={s(16)} color={COLORS.nearBlack} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: s(24),
    right: s(24),
    alignItems: 'center',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(8),
    paddingHorizontal: s(16),
    paddingVertical: sv(10),
    borderRadius: s(999),
    backgroundColor: COLORS.gold,
    shadowColor: COLORS.black,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 14,
  },
  pillDone: {
    backgroundColor: COLORS.softGold,
  },
  pressed: { opacity: 0.85 },
  text: {
    color: COLORS.nearBlack,
    fontSize: sf(14),
    fontWeight: '900',
    flexShrink: 1,
  },
  action: {
    color: COLORS.nearBlack,
    fontSize: sf(12),
    fontWeight: '700',
    opacity: 0.75,
  },
});
