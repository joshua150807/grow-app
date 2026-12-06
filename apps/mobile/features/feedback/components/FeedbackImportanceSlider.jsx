import React, { useCallback, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { HAPTIC_TYPE, triggerHaptic } from '../../../lib/haptics';

import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';

export const FEEDBACK_IMPORTANCE_MIN = 1;
export const FEEDBACK_IMPORTANCE_MAX = 10;

const THUMB_SIZE = s(30);
const STEPS = FEEDBACK_IMPORTANCE_MAX - FEEDBACK_IMPORTANCE_MIN;
const TICKS = Array.from({ length: STEPS + 1 }, (_, index) => FEEDBACK_IMPORTANCE_MIN + index);

export function importanceFromPosition(x, trackWidth) {
  if (!trackWidth || trackWidth <= 0) return FEEDBACK_IMPORTANCE_MIN;
  const ratio = Math.min(1, Math.max(0, x / trackWidth));
  return FEEDBACK_IMPORTANCE_MIN + Math.round(ratio * STEPS);
}

// Draggable 1–10 importance bar: drag the thumb left/right or tap anywhere on the track.
// Horizontal-only activation so the surrounding ScrollView still scrolls vertically.
export default function FeedbackImportanceSlider({ selectedImportance, onSelect }) {
  const [trackWidth, setTrackWidth] = useState(0);
  const lastValueRef = useRef(selectedImportance);
  lastValueRef.current = selectedImportance;

  const value = Math.min(
    FEEDBACK_IMPORTANCE_MAX,
    Math.max(FEEDBACK_IMPORTANCE_MIN, Number(selectedImportance) || FEEDBACK_IMPORTANCE_MIN),
  );
  const ratio = (value - FEEDBACK_IMPORTANCE_MIN) / STEPS;
  const usableWidth = Math.max(0, trackWidth - THUMB_SIZE);

  const selectAt = useCallback(
    (x) => {
      const next = importanceFromPosition(x - THUMB_SIZE / 2, usableWidth);
      if (next === lastValueRef.current) return;
      lastValueRef.current = next;
      triggerHaptic(HAPTIC_TYPE.selection);
      onSelect(next);
    },
    [onSelect, usableWidth],
  );

  const gesture = useMemo(() => {
    const pan = Gesture.Pan()
      .runOnJS(true)
      .activeOffsetX([-4, 4])
      .failOffsetY([-14, 14])
      .onBegin((event) => selectAt(event.x))
      .onUpdate((event) => selectAt(event.x));
    const tap = Gesture.Tap()
      .runOnJS(true)
      .onEnd((event) => selectAt(event.x));
    return Gesture.Race(pan, tap);
  }, [selectAt]);

  return (
    <View style={styles.wrap}>
      <View style={styles.valueRow}>
        <Text style={styles.valueNumber}>{value}</Text>
        <Text style={styles.valueMax}>/ {FEEDBACK_IMPORTANCE_MAX}</Text>
      </View>

      <GestureDetector gesture={gesture}>
        <View
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel="Wichtigkeit"
          accessibilityValue={{ min: FEEDBACK_IMPORTANCE_MIN, max: FEEDBACK_IMPORTANCE_MAX, now: value }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(event) => {
            if (event.nativeEvent.actionName === 'increment' && value < FEEDBACK_IMPORTANCE_MAX) onSelect(value + 1);
            if (event.nativeEvent.actionName === 'decrement' && value > FEEDBACK_IMPORTANCE_MIN) onSelect(value - 1);
          }}
          onLayout={(event) => setTrackWidth(event.nativeEvent.layout.width)}
          style={styles.touchArea}
          hitSlop={{ top: 10, bottom: 10 }}
        >
          <View style={styles.track}>
            <View style={[styles.trackFill, { width: THUMB_SIZE / 2 + ratio * usableWidth }]} />
          </View>
          <View
            pointerEvents="none"
            style={[styles.thumb, { transform: [{ translateX: ratio * usableWidth }] }]}
          />
        </View>
      </GestureDetector>

      <View style={styles.ticks}>
        {TICKS.map((tick) => (
          <Text key={tick} style={[styles.tick, tick === value && styles.tickActive]}>
            {tick}
          </Text>
        ))}
      </View>

      <View style={styles.labels}>
        <Text style={styles.label}>Nicht wichtig</Text>
        <Text style={styles.label}>Sehr wichtig</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginBottom: sv(28),
  },
  valueRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'center',
    marginBottom: sv(8),
  },
  valueNumber: {
    color: COLORS.lightGold,
    fontSize: sf(30),
    fontWeight: '600',
  },
  valueMax: {
    color: COLORS.textDim,
    fontSize: sf(14),
    fontWeight: '500',
    marginLeft: s(4),
  },
  touchArea: {
    height: THUMB_SIZE + sv(12),
    justifyContent: 'center',
  },
  track: {
    height: sv(8),
    borderRadius: sv(4),
    backgroundColor: 'rgba(255,255,255,0.10)',
    borderWidth: 1,
    borderColor: COLORS.goldBorder,
    overflow: 'hidden',
  },
  trackFill: {
    height: '100%',
    backgroundColor: COLORS.gold,
  },
  thumb: {
    position: 'absolute',
    left: 0,
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    borderRadius: THUMB_SIZE / 2,
    backgroundColor: COLORS.softGold,
    borderWidth: 2,
    borderColor: COLORS.gold,
    shadowColor: COLORS.gold,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.45,
    shadowRadius: 10,
    elevation: 6,
  },
  ticks: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: THUMB_SIZE / 2 - s(9),
    marginTop: sv(4),
  },
  tick: {
    width: s(18),
    textAlign: 'center',
    color: COLORS.textDim,
    fontSize: sf(11),
    fontWeight: '500',
  },
  tickActive: {
    color: COLORS.lightGold,
    fontWeight: '700',
  },
  labels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: sv(6),
  },
  label: {
    color: COLORS.textDim,
    fontSize: sf(11.5),
    fontWeight: '500',
  },
});
