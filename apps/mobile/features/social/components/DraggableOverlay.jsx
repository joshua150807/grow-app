import { useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

import { clampScale, clampUnit, normalizeRotation } from '../utils/storyState';
import { OverlayContent } from './StoryOverlayLayer';

/**
 * One editor layer (S12): drag with one finger, pinch to scale, twist to rotate, tap to edit.
 * Gestures run on the JS thread (runOnJS) and write the layer data directly; no pixels are baked.
 */
export default function DraggableOverlay({ overlay, width, height, onChange, onTap, onDragState }) {
  // Separate start values: a pinch starting mid-drag must not reset the drag origin.
  const startPosition = useRef({ x: overlay.x, y: overlay.y });
  const startScale = useRef(overlay.scale);
  const startRotation = useRef(overlay.rotation);

  const pan = Gesture.Pan()
    .runOnJS(true)
    .onStart(() => { startPosition.current = { x: overlay.x, y: overlay.y }; onDragState?.(true); })
    .onUpdate((event) => {
      onChange({
        x: clampUnit(startPosition.current.x + event.translationX / width),
        y: clampUnit(startPosition.current.y + event.translationY / height),
      });
    })
    .onFinalize((event) => onDragState?.(false, event));

  const pinch = Gesture.Pinch()
    .runOnJS(true)
    .onStart(() => { startScale.current = overlay.scale; })
    .onUpdate((event) => onChange({ scale: clampScale(startScale.current * event.scale) }));

  const rotate = Gesture.Rotation()
    .runOnJS(true)
    .onStart(() => { startRotation.current = overlay.rotation; })
    .onUpdate((event) => onChange({ rotation: normalizeRotation(startRotation.current + (event.rotation * 180) / Math.PI) }));

  const tap = Gesture.Tap().runOnJS(true).onEnd((_event, success) => { if (success) onTap?.(); });

  const gesture = Gesture.Exclusive(Gesture.Simultaneous(pan, pinch, rotate), tap);

  return (
    <View style={[styles.anchor, { left: overlay.x * width - width * 0.45, top: overlay.y * height, width: width * 0.9 }]} pointerEvents="box-none">
      <GestureDetector gesture={gesture}>
        <View style={[styles.hit, { transform: [{ scale: overlay.scale }, { rotate: `${overlay.rotation}deg` }] }]}>
          <OverlayContent overlay={overlay} boxWidth={width} />
        </View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  anchor: { position: 'absolute', height: 0, alignItems: 'center', justifyContent: 'center', overflow: 'visible' },
  hit: { padding: 8 },
});
