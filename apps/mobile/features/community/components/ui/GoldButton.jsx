import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../../constants/colors';
import { s, sv, sf } from '../../../../constants/layout';

/**
 * Buttons of the redesign. `variant`: "solid" (gold, dark text), "outline" (dark with gold frame)
 * or "ghost" (gold text only). `size="sm"` for buttons inside list rows.
 */
export default function GoldButton({ label, onPress, icon, variant = 'solid', size = 'md', busy = false, disabled = false, style, accessibilityLabel }) {
  const solid = variant === 'solid';
  const color = solid ? '#1A1206' : COLORS.softGold;
  const small = size === 'sm';
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || busy}
      hitSlop={s(4)}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: disabled || busy, busy }}
      style={({ pressed }) => [
        styles.base,
        small && styles.small,
        solid ? styles.solid : variant === 'outline' ? styles.outline : styles.ghost,
        (disabled || busy) && styles.disabled,
        pressed && styles.pressed,
        style,
      ]}
    >
      {solid ? <View style={styles.shine} pointerEvents="none" /> : null}
      {busy ? (
        <ActivityIndicator size="small" color={color} />
      ) : icon ? (
        <Ionicons name={icon} size={small ? s(16) : s(19)} color={color} style={styles.icon} />
      ) : null}
      <Text style={[styles.label, small && styles.labelSmall, { color }]} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: sv(46),
    paddingHorizontal: s(18),
    borderRadius: s(14),
    overflow: 'hidden',
  },
  small: {
    minHeight: sv(34),
    paddingHorizontal: s(14),
    borderRadius: s(11),
  },
  solid: {
    backgroundColor: '#D9B46C',
    borderWidth: 1,
    borderColor: '#F3D99A',
    ...Platform.select({
      ios: { shadowColor: COLORS.gold, shadowOpacity: 0.3, shadowRadius: 8, shadowOffset: { width: 0, height: 2 } },
      android: {},
      default: { boxShadow: '0 2px 10px rgba(231,201,138,0.25)' },
    }),
  },
  // Lighter upper half, so the gold reads as a soft gradient like in the design.
  shine: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '50%',
    backgroundColor: 'rgba(255,240,205,0.28)',
  },
  outline: {
    backgroundColor: '#0B080D',
    borderWidth: 1.2,
    borderColor: 'rgba(231,201,138,0.7)',
  },
  ghost: {
    backgroundColor: 'transparent',
  },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.85, transform: [{ scale: 0.98 }] },
  icon: { marginRight: s(8) },
  label: {
    fontSize: sf(17),
    fontWeight: '700',
  },
  labelSmall: {
    fontSize: sf(15),
  },
});
