import { useRef } from 'react';
import { Animated, Pressable, StyleSheet } from 'react-native';

import { triggerHaptic } from '../../../../lib/haptics';
import { FrameBackground } from './NutritionFrame';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/**
 * Wie components/ui/PressableScale, aber mit nur einer View: Dort liegt der Style auf einer inneren
 * View, deshalb wirken `flex` und Breiten in Zeilen nicht (Kacheln laufen aus dem Bild). Außerdem
 * bleibt hier eine `opacity` aus dem Style erhalten, z. B. bei deaktivierten Buttons. `frame` zeichnet den goldenen Rahmen (siehe NutritionFrame).
 */
export default function NutritionPressable({
  children,
  style,
  frame = null,
  frameRadius = 18,
  galaxy = false,
  disabled = false,
  activeScale = 0.985,
  activeOpacity = 0.92,
  animationSpeed = 130,
  haptic = null,
  onPress,
  onPressIn,
  onPressOut,
  ...props
}) {
  const scale = useRef(new Animated.Value(1)).current;
  const pressOpacity = useRef(new Animated.Value(1)).current;
  const baseOpacity = StyleSheet.flatten(style)?.opacity ?? 1;

  const animateTo = (nextScale, nextOpacity) => {
    Animated.parallel([
      Animated.spring(scale, { toValue: nextScale, speed: 38, bounciness: 0, useNativeDriver: true }),
      Animated.timing(pressOpacity, { toValue: nextOpacity, duration: animationSpeed, useNativeDriver: true }),
    ]).start();
  };

  return (
    <AnimatedPressable
      {...props}
      disabled={disabled}
      onPress={(event) => {
        if (haptic) void triggerHaptic(haptic);
        onPress?.(event);
      }}
      onPressIn={(event) => {
        animateTo(activeScale, activeOpacity);
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        animateTo(1, 1);
        onPressOut?.(event);
      }}
      style={[style, { opacity: Animated.multiply(pressOpacity, baseOpacity), transform: [{ scale }] }]}
    >
      {frame ? <FrameBackground variant={frame} radius={frameRadius} galaxy={galaxy} /> : null}
      {children}
    </AnimatedPressable>
  );
}
