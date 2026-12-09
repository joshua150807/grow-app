import { Children, Fragment, isValidElement } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../../constants/colors';
import { s, sv, sf } from '../../../../constants/layout';
import GlowCard from './GlowCard';

/** Gold-framed group of rows with thin dividers (e.g. "Mitglieder · Einladen · Regeln"). */
export function ListGroup({ children, style, seed }) {
  const rows = Children.toArray(children).filter(isValidElement);
  return (
    <GlowCard seed={seed ?? 'list'} variant="plain" style={[styles.group, style]}>
      {rows.map((row, index) => (
        <Fragment key={row.key ?? index}>
          {index > 0 ? <View style={styles.divider} /> : null}
          {row}
        </Fragment>
      ))}
    </GlowCard>
  );
}

/**
 * One row: icon, label (and optional subtitle), something on the right (badge, button) and a
 * chevron when tappable. `destructive` paints icon and label red.
 */
export function ListRow({ icon, left, label, subtitle, right, onPress, destructive = false, chevron = Boolean(onPress), busy = false, accessibilityLabel }) {
  const color = destructive ? COLORS.errorLight : '#EDE7F0';
  const content = (
    <>
      {left ?? (icon ? <Ionicons name={icon} size={s(23)} color={destructive ? COLORS.errorLight : '#D9D2DE'} style={styles.icon} /> : null)}
      <View style={styles.text}>
        <Text style={[styles.label, { color }]} numberOfLines={1}>{label}</Text>
        {subtitle ? <Text style={styles.subtitle} numberOfLines={1}>{subtitle}</Text> : null}
      </View>
      {busy ? <ActivityIndicator size="small" color={COLORS.gold} /> : right}
      {chevron ? <Ionicons name="chevron-forward" size={s(20)} color={destructive ? COLORS.errorLight : '#D9D2DE'} style={styles.chevron} /> : null}
    </>
  );
  if (!onPress) return <View style={styles.row}>{content}</View>;
  return (
    <Pressable
      onPress={onPress}
      disabled={busy}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
    >
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  group: { marginBottom: sv(16) },
  divider: { height: 1, backgroundColor: 'rgba(255,255,255,0.08)', marginLeft: s(16) },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: s(16),
    paddingVertical: sv(13),
    minHeight: sv(54),
  },
  pressed: { backgroundColor: 'rgba(231,201,138,0.07)' },
  icon: { marginRight: s(14) },
  text: { flex: 1 },
  label: { fontSize: sf(17) },
  subtitle: { color: '#A39CA8', fontSize: sf(13), marginTop: sv(2) },
  chevron: { marginLeft: s(8) },
});
