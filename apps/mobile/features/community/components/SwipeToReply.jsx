import { useMemo, useRef } from 'react';
import { Animated, PanResponder, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s } from '../../../constants/layout';

const TRIGGER = s(64);
const MAX = s(84);

/**
 * B2a: swipe a message to the right to answer it. Only clearly horizontal moves are
 * taken, so the list keeps scrolling vertically. No new native dependency (OTA-safe).
 */
export default function SwipeToReply({ enabled = true, onReply, children }) {
  const translateX = useRef(new Animated.Value(0)).current;
  const triggeredRef = useRef(false);
  const onReplyRef = useRef(onReply);
  onReplyRef.current = onReply;

  const responder = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, gesture) => gesture.dx > 12 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 2,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => {
      triggeredRef.current = false;
    },
    onPanResponderMove: (_, gesture) => {
      const x = Math.max(0, Math.min(MAX, gesture.dx));
      translateX.setValue(x);
      triggeredRef.current = x >= TRIGGER;
    },
    onPanResponderRelease: () => {
      if (triggeredRef.current) onReplyRef.current?.();
      triggeredRef.current = false;
      Animated.spring(translateX, { toValue: 0, useNativeDriver: true, bounciness: 6 }).start();
    },
    onPanResponderTerminate: () => {
      triggeredRef.current = false;
      Animated.spring(translateX, { toValue: 0, useNativeDriver: true }).start();
    },
  }), [translateX]);

  if (!enabled) return children;

  const iconOpacity = translateX.interpolate({ inputRange: [0, TRIGGER * 0.4, TRIGGER], outputRange: [0, 0.4, 1], extrapolate: 'clamp' });
  const iconScale = translateX.interpolate({ inputRange: [0, TRIGGER], outputRange: [0.6, 1], extrapolate: 'clamp' });

  return (
    <View>
      <Animated.View style={[styles.icon, { opacity: iconOpacity, transform: [{ scale: iconScale }] }]} pointerEvents="none">
        <Ionicons name="arrow-undo" size={s(18)} color={COLORS.gold} />
      </Animated.View>
      <Animated.View style={{ transform: [{ translateX }] }} {...responder.panHandlers}>
        {children}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  icon: {
    position: 'absolute',
    left: s(16),
    top: 0,
    bottom: 0,
    justifyContent: 'center',
  },
});
