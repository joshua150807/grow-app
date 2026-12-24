import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { COLORS } from '../../../../constants/colors';
import { s, sf, sv } from '../../../../constants/layout';

/** Ganztägige Kalendertermine (Geburtstage, Feiertage) über der Zeitleiste. */
export function AllDayEventsRow({ events, onPress }) {
  if (events.length === 0) return null;

  return (
    <View style={styles.row}>
      <Text style={styles.label}>Ganztägig</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {events.map((event) => (
          <Pressable
            key={event.id}
            onPress={() => onPress(event)}
            style={({ pressed }) => [styles.chip, pressed && styles.pressed]}
            accessibilityRole="button"
          >
            <View style={[styles.dot, { backgroundColor: event.color }]} />
            <Text style={styles.title} numberOfLines={1}>{event.title}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: sv(8),
    paddingLeft: s(14),
    gap: s(10),
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.07)',
  },
  label: {
    color: COLORS.textDim,
    fontSize: sf(10),
    fontWeight: '500',
  },
  chips: {
    gap: s(8),
    paddingRight: s(14),
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(6),
    maxWidth: s(220),
    minHeight: sv(32),
    paddingHorizontal: s(10),
    borderRadius: s(8),
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  dot: {
    width: s(7),
    height: s(7),
    borderRadius: s(4),
  },
  title: {
    flexShrink: 1,
    color: COLORS.white,
    fontSize: sf(12),
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.76,
  },
});
