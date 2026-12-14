import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';

/**
 * Pill tabs of the community redesign: the selected tab is a gold-framed pill, the others are
 * separated by thin lines. `size="sm"` is the smaller variant for sub tabs (e.g. Gefolgt/Entdecken).
 * A segment may carry `badge` (gold dot) or `count` (number after the label).
 */
export default function SegmentedControl({ segments, value, onChange, size = 'md', style }) {
  const small = size === 'sm';
  return (
    <View style={[styles.wrap, small && styles.wrapSmall, style]} accessibilityRole="tablist">
      {segments.map((segment, index) => {
        const selected = segment.key === value;
        const next = segments[index + 1];
        const showDivider = next && !selected && next.key !== value;
        return (
          <View key={segment.key} style={styles.cell}>
            <Pressable
              onPress={() => onChange(segment.key)}
              style={[styles.segment, small && styles.segmentSmall, selected && styles.segmentSelected]}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              accessibilityLabel={segment.accessibilityLabel}
            >
              <Text
                style={[styles.label, small && styles.labelSmall, selected && styles.labelSelected]}
                numberOfLines={1}
              >
                {segment.label}
                {segment.count ? ` ${segment.count > 99 ? '99+' : segment.count}` : ''}
              </Text>
              {segment.badge ? <View style={styles.dot} /> : null}
            </Pressable>
            {showDivider ? <View style={styles.divider} /> : null}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    borderRadius: s(26),
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    backgroundColor: '#0F0B13',
    padding: s(3),
    marginBottom: sv(14),
  },
  wrapSmall: {
    borderRadius: s(22),
  },
  cell: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  segment: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: sv(10),
    borderRadius: s(23),
    borderWidth: 1,
    borderColor: 'transparent',
  },
  segmentSmall: {
    paddingVertical: sv(7),
    borderRadius: s(19),
  },
  segmentSelected: {
    backgroundColor: '#2A2015',
    borderColor: 'rgba(231,201,138,0.62)',
    ...Platform.select({
      ios: { shadowColor: COLORS.gold, shadowOpacity: 0.25, shadowRadius: 8, shadowOffset: { width: 0, height: 0 } },
      android: {},
      default: { boxShadow: '0 0 10px rgba(231,201,138,0.22)' },
    }),
  },
  label: {
    color: '#A39CA8',
    fontSize: sf(16),
    fontWeight: '600',
  },
  labelSmall: {
    fontSize: sf(15),
  },
  labelSelected: {
    color: COLORS.softGold,
    fontWeight: '700',
  },
  divider: {
    width: 1,
    height: sv(20),
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  dot: {
    width: s(6),
    height: s(6),
    borderRadius: s(3),
    backgroundColor: COLORS.gold,
    marginLeft: s(6),
  },
});
