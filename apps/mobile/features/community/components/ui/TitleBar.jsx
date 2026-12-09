import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../../constants/colors';
import { s, sv, sf } from '../../../../constants/layout';

/** Top bar with a gold back chevron, a centered title and an optional icon on the right. */
export default function TitleBar({ title, onBack, rightIcon, onRight, rightLabel }) {
  return (
    <View style={styles.row}>
      <View style={styles.side}>
        {onBack ? (
          <Pressable onPress={onBack} hitSlop={s(10)} accessibilityRole="button" accessibilityLabel="Zurück">
            <Ionicons name="chevron-back" size={s(30)} color={COLORS.gold} />
          </Pressable>
        ) : null}
      </View>
      <Text style={styles.title} numberOfLines={1} accessibilityRole="header">{title}</Text>
      <View style={[styles.side, styles.right]}>
        {rightIcon && onRight ? (
          <Pressable onPress={onRight} hitSlop={s(10)} accessibilityRole="button" accessibilityLabel={rightLabel}>
            <Ionicons name={rightIcon} size={s(28)} color={COLORS.gold} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: s(16),
    paddingTop: sv(6),
    paddingBottom: sv(14),
  },
  side: { width: s(44) },
  right: { alignItems: 'flex-end' },
  title: {
    flex: 1,
    textAlign: 'center',
    color: '#F7F1E8',
    fontSize: sf(26),
    fontWeight: '700',
    letterSpacing: 0.5,
  },
});
