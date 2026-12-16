import { useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';

import { s } from '../../../../constants/layout';
import StarField from './StarField';

/**
 * The gold-framed card of the community redesign: starry violet background, thin gold frame
 * and a soft gold glow. With `onPress` the whole card is a button.
 * `variant="plain"` uses fewer stars and a weaker nebula for dense lists.
 */
export default function GlowCard({
  children,
  onPress,
  onLongPress,
  style,
  contentStyle,
  seed,
  radius = s(20),
  variant = 'stars',
  glow = true,
  accessibilityLabel,
  accessibilityRole,
  accessibilityHint,
}) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const handleLayout = (event) => {
    const { width, height } = event.nativeEvent.layout;
    if (Math.abs(width - size.width) > 1 || Math.abs(height - size.height) > 1) setSize({ width, height });
  };

  const inner = (
    <View style={[styles.inner, { borderRadius: radius }]} onLayout={handleLayout}>
      <StarField
        width={size.width}
        height={size.height}
        seed={seed ?? 'card'}
        density={variant === 'plain' ? 0.6 : 1}
        nebula={variant === 'plain' ? 0.6 : 1}
      />
      <View style={[styles.highlight, { borderTopLeftRadius: radius, borderTopRightRadius: radius }]} pointerEvents="none" />
      <View style={contentStyle}>{children}</View>
    </View>
  );

  const outerStyle = [styles.outer, glow && styles.glow, { borderRadius: radius }, style];

  if (!onPress && !onLongPress) return <View style={outerStyle}>{inner}</View>;

  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [outerStyle, pressed && styles.pressed]}
      accessibilityRole={accessibilityRole ?? 'button'}
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
    >
      {inner}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  outer: {
    borderWidth: 1.2,
    borderColor: 'rgba(231,201,138,0.42)',
    backgroundColor: '#0E0912',
  },
  glow: Platform.select({
    ios: {
      shadowColor: '#E7C98A',
      shadowOffset: { width: 0, height: 0 },
      shadowOpacity: 0.18,
      shadowRadius: 10,
    },
    android: { elevation: 0 },
    default: { boxShadow: '0 0 14px rgba(231,201,138,0.16)' },
  }),
  inner: {
    overflow: 'hidden',
  },
  // A lighter line right under the top edge, like light catching the gold frame.
  highlight: {
    position: 'absolute',
    top: 0,
    left: s(18),
    right: s(18),
    height: 1,
    backgroundColor: 'rgba(255,232,180,0.35)',
  },
  pressed: {
    opacity: 0.86,
    transform: [{ scale: 0.99 }],
  },
});
