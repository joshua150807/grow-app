import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../../constants/colors';
import { s, sv, sf } from '../../../../constants/layout';

/** Bold section title (e.g. "Nachrichten") with an optional gold link on the right ("Anfragen 2 ›"). */
export default function SectionHeader({ title, count, actionLabel, actionCount, onAction, style }) {
  return (
    <View style={[styles.row, style]}>
      <Text style={styles.title} accessibilityRole="header">{title}</Text>
      {count ? (
        <View style={styles.countBadge}>
          <Text style={styles.countText}>{count > 99 ? '99+' : count}</Text>
        </View>
      ) : null}
      <View style={styles.spacer} />
      {actionLabel && onAction ? (
        <Pressable
          onPress={onAction}
          hitSlop={s(8)}
          style={styles.action}
          accessibilityRole="button"
          accessibilityLabel={actionCount ? `${actionLabel}, ${actionCount}` : actionLabel}
        >
          <Text style={styles.actionText}>
            {actionLabel}
            {actionCount ? `  ${actionCount > 99 ? '99+' : actionCount}` : ''}
          </Text>
          <Ionicons name="chevron-forward" size={s(16)} color={COLORS.gold} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: sv(10),
    marginBottom: sv(12),
  },
  title: {
    color: COLORS.white,
    fontSize: sf(21),
    fontWeight: '800',
  },
  countBadge: {
    minWidth: s(24),
    height: s(24),
    borderRadius: s(12),
    paddingHorizontal: s(6),
    marginLeft: s(10),
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.gold,
  },
  countText: {
    color: COLORS.background,
    fontSize: sf(13),
    fontWeight: '800',
  },
  spacer: { flex: 1 },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  actionText: {
    color: COLORS.gold,
    fontSize: sf(16),
    fontWeight: '500',
    marginRight: s(4),
  },
});
