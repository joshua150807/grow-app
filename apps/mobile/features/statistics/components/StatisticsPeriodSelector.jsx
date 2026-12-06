import { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';
import { PROFILE_STATS_PERIOD_PILL } from '../../../constants/toolAssets';
import { HAPTIC_TYPE, triggerHaptic } from '../../../lib/haptics';
import { STATISTICS_PERIOD_KEYS, STATISTICS_PERIOD_LABELS } from '../statisticsLabels';

/** Heute · Woche · Monat · Jahr · Gesamt with the same sliding gold pill as the profile box. */
export default function StatisticsPeriodSelector({ period, onChange }) {
  const [trackWidth, setTrackWidth] = useState(0);
  const selectedIndex = Math.max(0, STATISTICS_PERIOD_KEYS.indexOf(period));
  const position = useRef(new Animated.Value(selectedIndex)).current;
  const segmentWidth = trackWidth / STATISTICS_PERIOD_KEYS.length;

  useEffect(() => {
    Animated.timing(position, { toValue: selectedIndex, duration: 180, useNativeDriver: true }).start();
  }, [position, selectedIndex]);

  return (
    <View style={styles.track} onLayout={(event) => setTrackWidth(event.nativeEvent.layout.width)} accessibilityRole="tablist">
      {segmentWidth > 0 ? (
        <Animated.Image
          source={PROFILE_STATS_PERIOD_PILL}
          resizeMode="stretch"
          style={[styles.pill, { width: segmentWidth, transform: [{ translateX: Animated.multiply(position, segmentWidth) }] }]}
        />
      ) : null}
      {STATISTICS_PERIOD_KEYS.map((key) => {
        const selected = key === period;
        return (
          <Pressable
            key={key}
            onPress={() => {
              if (selected) return;
              triggerHaptic(HAPTIC_TYPE.selection);
              onChange?.(key);
            }}
            style={({ pressed }) => [styles.segment, pressed && styles.pressed]}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            accessibilityLabel={STATISTICS_PERIOD_LABELS[key]}
          >
            <Text style={[styles.label, selected && styles.labelSelected]} numberOfLines={1} adjustsFontSizeToFit>
              {STATISTICS_PERIOD_LABELS[key]}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    height: sv(46),
    borderRadius: sv(23),
    borderWidth: 1,
    borderColor: COLORS.goldBorderLight,
    overflow: 'hidden',
  },
  pill: { position: 'absolute', left: 0, top: 0, bottom: 0, height: '100%' },
  segment: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: s(4), minHeight: 44 },
  label: { color: COLORS.textSecondary, fontSize: sf(15), fontWeight: '600' },
  labelSelected: { color: COLORS.paleGold, fontWeight: '800' },
  pressed: { opacity: 0.75 },
});
