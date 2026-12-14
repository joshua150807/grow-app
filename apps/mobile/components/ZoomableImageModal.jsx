import { useEffect, useRef } from 'react';
import { Animated, Image, Modal, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../constants/colors';
import { s, sf } from '../constants/layout';

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 5;
export const DOUBLE_TAP_ZOOM = 2.5;
// The raw pinch factor felt too fast (a small finger move zoomed a lot). Raising it to this
// power keeps the direction but slows the zoom down (e.g. a 2x pinch now zooms ~1.6x).
export const PINCH_DAMPING = 0.65;

export function dampedPinchScale(startScale, pinchFactor) {
  const factor = Number(pinchFactor);
  if (!Number.isFinite(factor) || factor <= 0) return startScale;
  return startScale * Math.pow(factor, PINCH_DAMPING);
}
const DISMISS_DISTANCE = 120;

export function clampZoom(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return MIN_ZOOM;
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, number));
}

/** Keeps a zoomed image from being dragged further than its own edges. */
export function clampPan(offset, scale, contentSize, viewportSize) {
  const limit = Math.max(0, (contentSize * scale - viewportSize) / 2);
  const number = Number(offset) || 0;
  return Math.min(limit, Math.max(-limit, number));
}

/**
 * Full-screen picture viewer: pinch to zoom, drag while zoomed, double tap to zoom in/out,
 * swipe down or tap the background to close. Gestures run on the JS thread (like the story
 * editor's DraggableOverlay), so no Reanimated worklets are needed.
 */
export default function ZoomableImageModal({ visible, uri, title, onClose }) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const size = Math.min(width, height);

  const scale = useRef(new Animated.Value(1)).current;
  const translateX = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(0)).current;
  const current = useRef({ scale: 1, x: 0, y: 0 });
  const start = useRef({ scale: 1, x: 0, y: 0 });

  const apply = (next) => {
    current.current = next;
    scale.setValue(next.scale);
    translateX.setValue(next.x);
    translateY.setValue(next.y);
  };

  const animateTo = (next) => {
    current.current = next;
    Animated.parallel([
      Animated.spring(scale, { toValue: next.scale, useNativeDriver: false, speed: 14, bounciness: 2 }),
      Animated.spring(translateX, { toValue: next.x, useNativeDriver: false, speed: 14, bounciness: 2 }),
      Animated.spring(translateY, { toValue: next.y, useNativeDriver: false, speed: 14, bounciness: 2 }),
    ]).start();
  };

  // Every opening starts unzoomed.
  useEffect(() => {
    if (visible) apply({ scale: 1, x: 0, y: 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, uri]);

  const pinch = Gesture.Pinch()
    .runOnJS(true)
    .onStart(() => { start.current = { ...current.current }; })
    .onUpdate((event) => {
      const nextScale = Math.min(MAX_ZOOM, Math.max(0.8, dampedPinchScale(start.current.scale, event.scale)));
      apply({
        scale: nextScale,
        x: clampPan(current.current.x, nextScale, size, width),
        y: clampPan(current.current.y, nextScale, size, height),
      });
    })
    .onEnd(() => {
      const nextScale = clampZoom(current.current.scale);
      animateTo(nextScale === MIN_ZOOM
        ? { scale: 1, x: 0, y: 0 }
        : { scale: nextScale, x: clampPan(current.current.x, nextScale, size, width), y: clampPan(current.current.y, nextScale, size, height) });
    });

  const pan = Gesture.Pan()
    .runOnJS(true)
    .averageTouches(true)
    .onStart(() => { start.current = { ...current.current }; })
    .onUpdate((event) => {
      const zoomed = current.current.scale > MIN_ZOOM;
      apply({
        scale: current.current.scale,
        x: zoomed ? clampPan(start.current.x + event.translationX, current.current.scale, size, width) : 0,
        // Unzoomed, a vertical drag previews the swipe-to-close.
        y: zoomed ? clampPan(start.current.y + event.translationY, current.current.scale, size, height) : event.translationY,
      });
    })
    .onEnd((event) => {
      if (current.current.scale <= MIN_ZOOM) {
        if (Math.abs(event.translationY) > DISMISS_DISTANCE) onClose?.();
        else animateTo({ scale: 1, x: 0, y: 0 });
      }
    });

  const doubleTap = Gesture.Tap()
    .runOnJS(true)
    .numberOfTaps(2)
    .onEnd((_event, success) => {
      if (!success) return;
      animateTo(current.current.scale > MIN_ZOOM ? { scale: 1, x: 0, y: 0 } : { scale: DOUBLE_TAP_ZOOM, x: 0, y: 0 });
    });

  const singleTap = Gesture.Tap()
    .runOnJS(true)
    .onEnd((_event, success) => {
      if (success && current.current.scale <= MIN_ZOOM) onClose?.();
    });

  const gesture = Gesture.Simultaneous(pinch, pan, Gesture.Exclusive(doubleTap, singleTap));
  const backdropOpacity = translateY.interpolate({
    inputRange: [-DISMISS_DISTANCE * 2, 0, DISMISS_DISTANCE * 2],
    outputRange: [0.35, 1, 0.35],
    extrapolate: 'clamp',
  });

  if (!uri) return null;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <GestureHandlerRootView style={styles.root}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, { opacity: backdropOpacity }]} />
        <GestureDetector gesture={gesture}>
          <View style={styles.stage} collapsable={false}>
            <Animated.View style={{ transform: [{ translateX }, { translateY }, { scale }] }}>
              <Image
                source={{ uri }}
                style={{ width: size, height: size }}
                resizeMode="contain"
                accessibilityLabel={title ? `Profilbild von ${title}` : 'Bild'}
                accessibilityIgnoresInvertColors
              />
            </Animated.View>
          </View>
        </GestureDetector>
        {title ? (
          <Text pointerEvents="none" style={[styles.title, { top: insets.top + s(18) }]} numberOfLines={1}>{title}</Text>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Bildansicht schließen"
          onPress={onClose}
          hitSlop={s(8)}
          style={[styles.close, { top: insets.top + s(10) }]}
        >
          <Ionicons name="close" size={s(24)} color={COLORS.textPrimary} />
        </Pressable>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  backdrop: { backgroundColor: '#000' },
  stage: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  title: {
    position: 'absolute', left: s(70), right: s(70), textAlign: 'center',
    color: COLORS.textPrimary, fontSize: sf(16), fontWeight: '700',
  },
  close: {
    position: 'absolute', right: s(16), width: s(42), height: s(42), borderRadius: s(21),
    alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(40,40,40,0.85)',
  },
});
