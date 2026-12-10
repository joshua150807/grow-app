import { useEffect, useMemo, useRef, useState } from 'react';
import { Image, PanResponder, StyleSheet, View } from 'react-native';

import { COLORS } from '../../../constants/colors';
import { canFilter, loadSkia } from '../utils/nativeCapabilities';
import { displayRect, panEdit, zoomEdit } from '../utils/photoEdit';

/**
 * S22d: one photo in the post editor. The crop is shown live (the whole image is drawn so that the
 * crop window fills the frame); with Skia the colour look is drawn on top in real time. Drag moves
 * the crop, two fingers zoom. Changes are kept locally while the finger is down and handed to
 * onChange on release, so the rest of the editor does not re-render on every move.
 */

const SKIA = canFilter() ? loadSkia() : null;

/** Loads a Skia image once per uri (null without Skia), so the preview and all filter tiles share it. */
export const useSkiaImage = SKIA ? (uri) => SKIA.useImage(uri ?? null) : () => null;

/** Draws `image` (SkImage) into a width × height canvas at `rect`, with a colour matrix. */
export function LookImage({ uri, skImage, rect, matrix, width, height }) {
  return (
    <View style={{ width, height, overflow: 'hidden' }}>
      <Image
        source={{ uri }}
        style={{ position: 'absolute', left: rect.x, top: rect.y, width: rect.width, height: rect.height }}
        resizeMode="stretch"
      />
      {SKIA && skImage ? (
        <SKIA.Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
          <SKIA.Image image={skImage} x={rect.x} y={rect.y} width={rect.width} height={rect.height} fit="fill">
            <SKIA.ColorMatrix matrix={matrix} />
          </SKIA.Image>
        </SKIA.Canvas>
      ) : null}
    </View>
  );
}

function distance(touches) {
  if (!touches || touches.length < 2) return 0;
  const [a, b] = touches;
  return Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY);
}

export default function PhotoEditCanvas({ photo, skImage, aspect, edit, matrix, width, interactive = true, onChange, onGestureStart }) {
  const height = Math.round(width / aspect);
  const [draft, setDraft] = useState(edit);
  const [moving, setMoving] = useState(false);
  const live = useRef({ edit, start: edit, pinch: 0, lastX: 0, lastY: 0, touches: 0 });
  const props = useRef({});
  props.current = { photo, aspect, width, onChange, onGestureStart };

  useEffect(() => {
    live.current.edit = edit;
    setDraft(edit);
  }, [edit]);

  const responder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => interactive,
    onMoveShouldSetPanResponder: () => interactive,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (event) => {
      const touches = event.nativeEvent.touches ?? [];
      live.current = {
        ...live.current,
        start: live.current.edit,
        pinch: distance(touches),
        lastX: event.nativeEvent.pageX,
        lastY: event.nativeEvent.pageY,
        touches: touches.length,
      };
      setMoving(true);
      props.current.onGestureStart?.();
    },
    onPanResponderMove: (event) => {
      const { photo: image, aspect: ratio, width: frameWidth } = props.current;
      const touches = event.nativeEvent.touches ?? [];
      const state = live.current;
      // A second finger joining or leaving restarts the reference points to avoid jumps.
      if (touches.length !== state.touches) {
        state.touches = touches.length;
        state.pinch = distance(touches);
        state.start = state.edit;
        state.lastX = event.nativeEvent.pageX;
        state.lastY = event.nativeEvent.pageY;
        return;
      }
      let next = state.edit;
      if (touches.length >= 2 && state.pinch > 0) {
        next = zoomEdit(next, state.start.zoom * (distance(touches) / state.pinch), image, ratio);
      }
      const dx = event.nativeEvent.pageX - state.lastX;
      const dy = event.nativeEvent.pageY - state.lastY;
      state.lastX = event.nativeEvent.pageX;
      state.lastY = event.nativeEvent.pageY;
      next = panEdit(next, dx, dy, frameWidth, image, ratio);
      state.edit = next;
      setDraft(next);
    },
    onPanResponderRelease: () => {
      setMoving(false);
      props.current.onChange?.(live.current.edit);
    },
    onPanResponderTerminate: () => {
      setMoving(false);
      props.current.onChange?.(live.current.edit);
    },
  }), [interactive]);

  const rect = displayRect(width, height, photo, aspect, draft);

  return (
    <View style={[styles.frame, { width, height }]} {...responder.panHandlers}>
      <LookImage uri={photo.uri} skImage={skImage} rect={rect} matrix={matrix} width={width} height={height} />
      {moving ? (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <View style={[styles.lineV, { left: width / 3 }]} />
          <View style={[styles.lineV, { left: (width * 2) / 3 }]} />
          <View style={[styles.lineH, { top: height / 3 }]} />
          <View style={[styles.lineH, { top: (height * 2) / 3 }]} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { backgroundColor: COLORS.darkCard, overflow: 'hidden' },
  lineV: { position: 'absolute', top: 0, bottom: 0, width: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255,255,255,0.55)' },
  lineH: { position: 'absolute', left: 0, right: 0, height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255,255,255,0.55)' },
});
