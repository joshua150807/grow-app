import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { s, sf, sv } from '../../../../constants/layout';
import { GoldFrame } from './GoldVisuals';
import { PROFILE_THEME } from './profileTheme';

export const ACTION_BAR_HEIGHT = sv(36);

/**
 * One gold-framed button of the bottom bar. `flex` is its share of the row; `icon` alone makes a
 * square icon button. `filled` is the stronger variant (e.g. "Folgen").
 */
export function ProfileActionButton({ label, icon, onPress, flex = 1, busy = false, disabled = false, filled = false, accessibilityLabel }) {
  const [width, setWidth] = useState(0);
  const iconOnly = !label;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || busy}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: disabled || busy, busy }}
      style={({ pressed }) => [
        iconOnly ? { width: ACTION_BAR_HEIGHT + s(6) } : { flex },
        { height: ACTION_BAR_HEIGHT },
        (pressed || disabled) && styles.dimmed,
      ]}
    >
      <GoldFrame width={width} height={ACTION_BAR_HEIGHT} radius={s(13)} strokeWidth={1.3} fill={filled ? 'card' : 'button'} glow={filled}>
        <View style={styles.content}>
          {busy ? <ActivityIndicator color={PROFILE_THEME.goldText} /> : (
            <>
              {icon ? <Ionicons name={icon} size={s(iconOnly ? 19 : 16)} color={PROFILE_THEME.goldText} /> : null}
              {label ? <Text style={[styles.label, icon && styles.labelWithIcon]} numberOfLines={1}>{label}</Text> : null}
            </>
          )}
        </View>
      </GoldFrame>
    </Pressable>
  );
}

/** Bar that floats above the tab bar with a fade so the grid scrolls under it. */
export default function ProfileActionBar({ bottom = 0, children }) {
  const [width, setWidth] = useState(0);
  const fadeHeight = ACTION_BAR_HEIGHT + sv(28);
  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrap, { bottom }]}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
    >
      {width ? (
        <Svg width={width} height={fadeHeight} style={styles.fade} pointerEvents="none">
          <Defs>
            <LinearGradient id="actionFade" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={PROFILE_THEME.background} stopOpacity="0" />
              <Stop offset="0.45" stopColor={PROFILE_THEME.background} stopOpacity="0.85" />
              <Stop offset="1" stopColor={PROFILE_THEME.background} stopOpacity="1" />
            </LinearGradient>
          </Defs>
          <Rect x={0} y={0} width={width} height={fadeHeight} fill="url(#actionFade)" />
        </Svg>
      ) : null}
      <View style={styles.row}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, paddingHorizontal: s(16), paddingBottom: sv(10) },
  fade: { position: 'absolute', left: 0, bottom: 0 },
  row: { flexDirection: 'row', gap: s(10) },
  content: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingHorizontal: s(10) },
  label: { color: PROFILE_THEME.name, fontSize: sf(14.5), fontWeight: '700' },
  labelWithIcon: { marginLeft: s(8) },
  dimmed: { opacity: 0.7 },
});
