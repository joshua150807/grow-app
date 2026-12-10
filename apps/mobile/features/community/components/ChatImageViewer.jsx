import { useEffect, useRef, useState } from 'react';
import { Animated, Image, Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import { DOUBLE_TAP_ZOOM, MAX_ZOOM, MIN_ZOOM, clampPan, clampZoom } from '../../../components/ZoomableImageModal';

const DISMISS_DISTANCE = 120;
const PAGE_DISTANCE = 60;

function fittedSize(image, width, height) {
  const ratio = image?.width && image?.height ? image.height / image.width : 1;
  let w = width;
  let h = width * ratio;
  if (h > height) {
    h = height;
    w = height / ratio;
  }
  return { width: w, height: h };
}

/**
 * B4: full-screen photos of an album message. Swipe sideways (or tap a thumbnail) for the next
 * photo, pinch or double tap to zoom, swipe down to close, tap to hide the bars. Unsure photos
 * ('sensitive') stay blurred until "Foto ansehen". Gestures run on the JS thread like
 * ZoomableImageModal, so no Reanimated worklets are needed.
 */
export default function ChatImageViewer({ viewer, revealedIds, onReveal, onClose, onImageError }) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const images = viewer?.images ?? [];
  const [index, setIndex] = useState(0);
  const [chrome, setChrome] = useState(true);

  const scale = useRef(new Animated.Value(1)).current;
  const translateX = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(0)).current;
  const current = useRef({ scale: 1, x: 0, y: 0 });
  const start = useRef({ scale: 1, x: 0, y: 0 });
  const stateRef = useRef({ index: 0, count: 0 });
  stateRef.current = { index, count: images.length };

  const apply = (next) => {
    current.current = next;
    scale.setValue(next.scale);
    translateX.setValue(next.x);
    translateY.setValue(next.y);
  };
  const animateTo = (next) => {
    current.current = next;
    Animated.parallel([
      Animated.spring(scale, { toValue: next.scale, useNativeDriver: false, speed: 20, bounciness: 2 }),
      Animated.spring(translateX, { toValue: next.x, useNativeDriver: false, speed: 20, bounciness: 2 }),
      Animated.spring(translateY, { toValue: next.y, useNativeDriver: false, speed: 20, bounciness: 2 }),
    ]).start();
  };

  useEffect(() => {
    if (!viewer) return;
    setIndex(Math.max(0, Math.min(viewer.index ?? 0, (viewer.images?.length ?? 1) - 1)));
    setChrome(true);
    apply({ scale: 1, x: 0, y: 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewer]);

  const goTo = (next) => {
    const target = Math.max(0, Math.min(next, stateRef.current.count - 1));
    setIndex(target);
    apply({ scale: 1, x: 0, y: 0 });
  };

  const image = images[Math.min(index, Math.max(images.length - 1, 0))];
  const size = fittedSize(image, width, height);
  const hidden = image?.state === 'sensitive' && !revealedIds?.has?.(image.id);

  const pinch = Gesture.Pinch()
    .runOnJS(true)
    .onStart(() => { start.current = { ...current.current }; })
    .onUpdate((event) => {
      const nextScale = Math.min(MAX_ZOOM, Math.max(0.8, start.current.scale * event.scale));
      apply({
        scale: nextScale,
        x: clampPan(current.current.x, nextScale, size.width, width),
        y: clampPan(current.current.y, nextScale, size.height, height),
      });
    })
    .onEnd(() => {
      const nextScale = clampZoom(current.current.scale);
      animateTo(nextScale === MIN_ZOOM
        ? { scale: 1, x: 0, y: 0 }
        : { scale: nextScale, x: clampPan(current.current.x, nextScale, size.width, width), y: clampPan(current.current.y, nextScale, size.height, height) });
    });

  const pan = Gesture.Pan()
    .runOnJS(true)
    .averageTouches(true)
    .onStart(() => { start.current = { ...current.current }; })
    .onUpdate((event) => {
      const zoomed = current.current.scale > MIN_ZOOM;
      if (zoomed) {
        apply({
          scale: current.current.scale,
          x: clampPan(start.current.x + event.translationX, current.current.scale, size.width, width),
          y: clampPan(start.current.y + event.translationY, current.current.scale, size.height, height),
        });
        return;
      }
      // Unzoomed: sideways previews the next photo, down previews closing.
      const vertical = Math.abs(event.translationY) > Math.abs(event.translationX);
      apply({ scale: 1, x: vertical ? 0 : event.translationX, y: vertical ? event.translationY : 0 });
    })
    .onEnd((event) => {
      if (current.current.scale > MIN_ZOOM) return;
      const { index: currentIndex, count } = stateRef.current;
      const vertical = Math.abs(event.translationY) > Math.abs(event.translationX);
      if (vertical && Math.abs(event.translationY) > DISMISS_DISTANCE) {
        onClose?.();
      } else if (!vertical && event.translationX < -PAGE_DISTANCE && currentIndex < count - 1) {
        goTo(currentIndex + 1);
      } else if (!vertical && event.translationX > PAGE_DISTANCE && currentIndex > 0) {
        goTo(currentIndex - 1);
      } else {
        animateTo({ scale: 1, x: 0, y: 0 });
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
      if (success) setChrome((value) => !value);
    });

  const gesture = Gesture.Simultaneous(pinch, pan, Gesture.Exclusive(doubleTap, singleTap));
  const backdropOpacity = translateY.interpolate({
    inputRange: [-DISMISS_DISTANCE * 2, 0, DISMISS_DISTANCE * 2],
    outputRange: [0.35, 1, 0.35],
    extrapolate: 'clamp',
  });

  if (!viewer || !image) return null;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <GestureHandlerRootView style={styles.root}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, { opacity: backdropOpacity }]} />
        <GestureDetector gesture={gesture}>
          <View style={styles.stage} collapsable={false}>
            <Animated.View style={{ transform: [{ translateX }, { translateY }, { scale }] }}>
              <Image
                key={image.id}
                source={{ uri: image.url }}
                style={{ width: size.width, height: size.height }}
                resizeMode="contain"
                blurRadius={hidden ? 40 : 0}
                onError={onImageError}
                accessibilityLabel={`Foto ${index + 1} von ${images.length}`}
                accessibilityIgnoresInvertColors
              />
            </Animated.View>
          </View>
        </GestureDetector>

        {hidden ? (
          <View style={styles.revealWrap} pointerEvents="box-none">
            <Pressable
              onPress={() => onReveal?.(image.id)}
              style={({ pressed }) => [styles.reveal, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel="Foto ansehen"
            >
              <Ionicons name="eye-outline" size={s(20)} color={COLORS.white} />
              <Text style={styles.revealText}>Foto ansehen</Text>
            </Pressable>
            <Text style={styles.revealHint}>Dieses Foto könnte sensible Inhalte zeigen.</Text>
          </View>
        ) : null}

        {chrome ? (
          <>
            <View style={[styles.header, { paddingTop: insets.top + sv(8) }]} pointerEvents="box-none">
              <Pressable
                onPress={onClose}
                hitSlop={s(8)}
                style={styles.close}
                accessibilityRole="button"
                accessibilityLabel="Fotoansicht schließen"
              >
                <Ionicons name="close" size={s(24)} color={COLORS.white} />
              </Pressable>
              <View style={styles.headerText} pointerEvents="none">
                {viewer.title ? <Text style={styles.title} numberOfLines={1}>{viewer.title}</Text> : null}
                {viewer.subtitle ? <Text style={styles.subtitle} numberOfLines={1}>{viewer.subtitle}</Text> : null}
              </View>
              <Text style={styles.counter}>{images.length > 1 ? `${index + 1} / ${images.length}` : ''}</Text>
            </View>
            {images.length > 1 ? (
              <View style={[styles.strip, { paddingBottom: insets.bottom + sv(12) }]}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.stripContent}>
                  {images.map((item, position) => (
                    <Pressable
                      key={item.id}
                      onPress={() => goTo(position)}
                      style={[styles.thumb, position === index && styles.thumbActive]}
                      accessibilityRole="button"
                      accessibilityLabel={`Foto ${position + 1} anzeigen`}
                    >
                      <Image
                        source={{ uri: item.thumbUrl ?? item.url }}
                        style={styles.thumbImage}
                        blurRadius={item.state === 'sensitive' && !revealedIds?.has?.(item.id) ? 20 : 0}
                      />
                    </Pressable>
                  ))}
                </ScrollView>
              </View>
            ) : null}
          </>
        ) : null}
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  backdrop: { backgroundColor: '#000' },
  stage: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  header: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: s(14),
    paddingBottom: sv(10),
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  close: {
    width: s(42),
    height: s(42),
    borderRadius: s(21),
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(40,40,40,0.85)',
  },
  headerText: { flex: 1, marginHorizontal: s(12) },
  title: { color: COLORS.white, fontSize: sf(16), fontWeight: '700' },
  subtitle: { color: '#BDB6C2', fontSize: sf(13), marginTop: sv(1) },
  counter: { color: COLORS.white, fontSize: sf(15), fontWeight: '600', minWidth: s(42), textAlign: 'right' },
  strip: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: sv(10),
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  stripContent: { paddingHorizontal: s(14) },
  thumb: {
    width: s(48),
    height: s(48),
    borderRadius: s(8),
    marginRight: s(6),
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'transparent',
    opacity: 0.7,
  },
  thumbActive: { borderColor: COLORS.gold, opacity: 1 },
  thumbImage: { width: '100%', height: '100%' },
  revealWrap: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reveal: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: s(18),
    paddingVertical: sv(10),
    borderRadius: s(22),
    backgroundColor: 'rgba(20,14,24,0.85)',
    borderWidth: 1,
    borderColor: 'rgba(231,201,138,0.5)',
  },
  revealText: { color: COLORS.white, fontSize: sf(15), fontWeight: '700', marginLeft: s(8) },
  revealHint: { color: '#D6CFDA', fontSize: sf(13), marginTop: sv(10) },
  pressed: { opacity: 0.8 },
});
