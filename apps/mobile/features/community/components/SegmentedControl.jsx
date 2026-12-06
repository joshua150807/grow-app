import { Pressable, StyleSheet, Text, View } from 'react-native';

import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';

export default function SegmentedControl({ segments, value, onChange }) {
  return (
    <View style={styles.wrap} accessibilityRole="tablist">
      {segments.map((segment) => {
        const selected = segment.key === value;
        return (
          <Pressable
            key={segment.key}
            onPress={() => onChange(segment.key)}
            style={[styles.segment, selected && styles.segmentSelected]}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
          >
            <Text style={[styles.label, selected && styles.labelSelected]}>{segment.label}</Text>
            {segment.badge ? (
              <View style={styles.dot} />
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    borderRadius: s(14),
    borderWidth: 1,
    borderColor: COLORS.toolsCardBorder,
    backgroundColor: COLORS.toolsCard,
    padding: s(3),
    marginBottom: sv(14),
  },
  segment: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: sv(9),
    borderRadius: s(11),
  },
  segmentSelected: {
    backgroundColor: 'rgba(231,201,138,0.14)',
  },
  label: {
    color: COLORS.textDim,
    fontSize: sf(14),
    fontWeight: '700',
  },
  labelSelected: {
    color: COLORS.softGold,
  },
  dot: {
    width: s(6),
    height: s(6),
    borderRadius: s(3),
    backgroundColor: COLORS.gold,
    marginLeft: s(6),
  },
});
