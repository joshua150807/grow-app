import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';

const BUTTON = s(80);

/**
 * B3: swipe a chat to the left to show its quick actions (Anpinnen, Archivieren).
 * Only clearly horizontal moves are taken, so the list keeps scrolling. A tap on the row
 * while it is open closes it. Same approach as SwipeToReply (no new native dependency).
 */
export default function SwipeableChatRow({ actions = [], enabled = true, openId, rowId, onOpen, onSwipe, children }) {
  const width = BUTTON * actions.length;
  const translateX = useRef(new Animated.Value(0)).current;
  const offsetRef = useRef(0);
  const [open, setOpen] = useState(false);

  const animateTo = (value) => {
    offsetRef.current = value;
    setOpen(value !== 0);
    Animated.spring(translateX, { toValue: value, useNativeDriver: true, bounciness: 4 }).start();
  };
  const animateRef = useRef(animateTo);
  animateRef.current = animateTo;
  const onOpenRef = useRef(onOpen);
  onOpenRef.current = onOpen;
  const onSwipeRef = useRef(onSwipe);
  onSwipeRef.current = onSwipe;

  // Only one row is open at a time.
  useEffect(() => {
    if (openId !== rowId && offsetRef.current !== 0) animateRef.current(0);
  }, [openId, rowId]);

  const responder = useMemo(() => {
    const horizontal = (_, gesture) => Math.abs(gesture.dx) > 12 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 2
      && (gesture.dx < 0 || offsetRef.current !== 0);
    return PanResponder.create({
      // Capture: the row's own press must not fire once the move is a swipe.
      onMoveShouldSetPanResponderCapture: horizontal,
      onMoveShouldSetPanResponder: horizontal,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => onSwipeRef.current?.(),
      onPanResponderMove: (_, gesture) => {
        const x = Math.max(-width - s(24), Math.min(0, offsetRef.current + gesture.dx));
        translateX.setValue(x);
      },
      onPanResponderRelease: (_, gesture) => {
        const x = offsetRef.current + gesture.dx;
        const shouldOpen = x < -width / 2 || gesture.vx < -0.5;
        animateRef.current(shouldOpen ? -width : 0);
        if (shouldOpen) onOpenRef.current?.(rowId);
      },
      onPanResponderTerminate: () => animateRef.current(offsetRef.current),
    });
  }, [rowId, translateX, width]);

  // The actions sit behind the row. The row card is see-through while pressed, so without this
  // they shimmered through on every tap; now they only appear as far as the row is swiped open.
  const actionsOpacity = useMemo(() => translateX.interpolate({
    inputRange: [-s(24), 0],
    outputRange: [1, 0],
    extrapolate: 'clamp',
  }), [translateX]);

  if (!enabled || actions.length === 0) return children;

  return (
    <View style={styles.wrap}>
      <Animated.View
        style={[styles.actions, { width, opacity: actionsOpacity }]}
        pointerEvents={open ? 'auto' : 'none'}
      >
        {actions.map((action) => (
          <Pressable
            key={action.key}
            onPress={() => {
              animateRef.current(0);
              action.onPress();
            }}
            style={({ pressed }) => [styles.button, action.tone === 'gold' ? styles.gold : styles.violet, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={action.label}
          >
            <Ionicons name={action.icon} size={s(22)} color={action.tone === 'gold' ? '#1A1220' : COLORS.white} />
            <Text style={[styles.label, action.tone === 'gold' && styles.labelDark]} numberOfLines={1}>{action.label}</Text>
          </Pressable>
        ))}
      </Animated.View>
      <Animated.View style={{ transform: [{ translateX }] }} {...responder.panHandlers}>
        {children}
        {open ? (
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => animateRef.current(0)}
            accessibilityRole="button"
            accessibilityLabel="Aktionen schließen"
          />
        ) : null}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'relative' },
  actions: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: sv(12),
    flexDirection: 'row',
    borderRadius: s(20),
    overflow: 'hidden',
  },
  button: {
    width: BUTTON,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: s(4),
  },
  gold: { backgroundColor: COLORS.softGold ?? '#E7C98A' },
  violet: { backgroundColor: '#4A2F63' },
  pressed: { opacity: 0.8 },
  label: { color: COLORS.white, fontSize: sf(12), fontWeight: '600', marginTop: sv(4) },
  labelDark: { color: '#1A1220' },
});
