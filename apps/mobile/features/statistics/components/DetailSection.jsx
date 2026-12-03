import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';

/** Section with a title, optional hint and rows. Renders nothing without children unless `empty` is given. */
export function DetailSection({ title, hint, empty, children }) {
  const hasChildren = Array.isArray(children) ? children.some(Boolean) : Boolean(children);
  if (!hasChildren && !empty) return null;
  return (
    <View style={styles.section}>
      <Text style={styles.title} accessibilityRole="header">{title}</Text>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
      {hasChildren ? children : <Text style={styles.empty}>{empty}</Text>}
    </View>
  );
}

/** List row: title, optional subtitle, value on the right; tappable when `onPress` is given. */
export function DetailListRow({ title, subtitle, value, badge, highlighted, onPress }) {
  const interactive = typeof onPress === 'function';
  return (
    <Pressable
      onPress={onPress}
      disabled={!interactive}
      style={({ pressed }) => [styles.row, highlighted && styles.rowHighlighted, pressed && interactive && styles.pressed]}
      accessibilityRole={interactive ? 'button' : 'text'}
      accessibilityLabel={[title, subtitle, value, badge].filter(Boolean).join(', ')}
    >
      <View style={styles.rowText}>
        <View style={styles.titleLine}>
          <Text style={styles.rowTitle} numberOfLines={2}>{title}</Text>
          {badge ? <Text style={styles.badge}>{badge}</Text> : null}
        </View>
        {subtitle ? <Text style={styles.rowSubtitle} numberOfLines={2}>{subtitle}</Text> : null}
      </View>
      {value ? <Text style={styles.rowValue} numberOfLines={1}>{value}</Text> : null}
      {interactive ? <Ionicons name="chevron-forward" size={s(16)} color={COLORS.softGold} /> : null}
    </Pressable>
  );
}

/** Full-width button that opens the tool itself. */
export function OpenToolButton({ label, onPress }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.toolButton, pressed && styles.pressed]} accessibilityRole="button">
      <Text style={styles.toolButtonText}>{label}</Text>
    </Pressable>
  );
}

/** Small notice box, e.g. for unavailable data or a note about how a value is measured. */
export function DetailNotice({ text }) {
  return <Text style={styles.notice}>{text}</Text>;
}

const styles = StyleSheet.create({
  section: { marginTop: sv(26) },
  title: { color: COLORS.textPrimary, fontSize: sf(17), fontWeight: '800', marginBottom: sv(6) },
  hint: { color: COLORS.textMuted, fontSize: sf(12.5), marginBottom: sv(6) },
  empty: { color: COLORS.textDim, fontSize: sf(14), paddingVertical: sv(10) },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    paddingVertical: sv(10),
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.goldBorderLight,
    gap: s(8),
  },
  rowHighlighted: { backgroundColor: 'rgba(231,201,138,0.07)', borderRadius: s(8), paddingHorizontal: s(8) },
  rowText: { flex: 1 },
  titleLine: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: s(6) },
  rowTitle: { color: COLORS.textPrimary, fontSize: sf(15), fontWeight: '600', flexShrink: 1 },
  rowSubtitle: { marginTop: sv(2), color: COLORS.textSecondary, fontSize: sf(13) },
  rowValue: { color: COLORS.paleGold, fontSize: sf(14), fontWeight: '700', maxWidth: '42%' },
  badge: {
    color: COLORS.black,
    backgroundColor: COLORS.gold,
    fontSize: sf(10.5),
    fontWeight: '800',
    paddingHorizontal: s(6),
    paddingVertical: 1,
    borderRadius: s(6),
    overflow: 'hidden',
  },
  toolButton: {
    marginTop: sv(28),
    minHeight: 48,
    borderRadius: s(14),
    borderWidth: 1,
    borderColor: COLORS.goldBorderLight,
    backgroundColor: 'rgba(231,201,138,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  toolButtonText: { color: COLORS.paleGold, fontSize: sf(16), fontWeight: '700' },
  notice: {
    marginTop: sv(14),
    padding: s(12),
    borderRadius: s(12),
    backgroundColor: 'rgba(231,201,138,0.07)',
    color: COLORS.textSecondary,
    fontSize: sf(13),
  },
  pressed: { opacity: 0.72 },
});
