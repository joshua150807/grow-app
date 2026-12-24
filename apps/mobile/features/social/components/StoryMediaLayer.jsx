import { forwardRef, useRef } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

import { COLORS } from '../../../constants/colors';
import { sf } from '../../../constants/layout';
import PostVideo from './PostVideo';
import StoryPhotoSticker from './StoryPhotoSticker';
import { layerAnchor } from './StoryOverlayLayer';
import { isVideoAsset } from '../services/videoUpload';
import { loadSvg } from '../utils/nativeCapabilities';
import {
  CANVAS_GRADIENTS,
  isCanvasAsset,
  mediaRect,
  panTransform,
  pinchTransform,
  snapToCover,
} from '../utils/storyMedia';

/** Gradient background of a text-only story (react-native-svg; plain colour without it). */
export function CanvasBackground({ gradient = 0, width, height }) {
  const [top, bottom] = CANVAS_GRADIENTS[gradient] ?? CANVAS_GRADIENTS[0];
  const svg = loadSvg();
  const Svg = svg?.Svg ?? svg?.default;
  if (!Svg || !svg?.LinearGradient) return <View style={{ width, height, backgroundColor: bottom }} />;
  const { Defs, LinearGradient, Rect, Stop } = svg;
  return (
    <Svg width={width} height={height}>
      <Defs>
        <LinearGradient id="grow-story-canvas" x1="0" y1="0" x2="0.35" y2="1">
          <Stop offset="0" stopColor={top} />
          <Stop offset="1" stopColor={bottom} />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width={width} height={height} fill="url(#grow-story-canvas)" />
    </Svg>
  );
}

/**
 * S22f: what lies under the layers of a story: a photo (movable/zoomable when `adjustable`, over a
 * blurred copy of itself), a video (fills the story) or a gradient for a text-only story. A tap
 * calls onTap (write text). The ref points at the media only (no layers), for rendering it.
 * S22g: `photos` (photo stickers) are drawn in here as well, invisible until `showPhotos` is set
 * while the picture is rendered; in the editor the draggable copies lie exactly on top of them.
 */
const StoryMediaLayer = forwardRef(function StoryMediaLayer({
  asset,
  transform,
  onTransform,
  adjustable = false,
  width,
  height,
  playing = true,
  silent = false,
  onTap,
  tapDisabled = false,
  placeholder = null,
  photos = null,
  showPhotos = false,
}, ref) {
  const start = useRef(transform);
  const live = useRef(transform);
  live.current = transform;
  const video = isVideoAsset(asset);

  const pan = Gesture.Pan()
    .runOnJS(true)
    .enabled(adjustable)
    .minPointers(1)
    .onStart(() => { start.current = live.current; })
    .onUpdate((event) => onTransform?.(panTransform({ ...start.current, scale: live.current.scale }, event.translationX, event.translationY, width, height, asset)));
  const pinch = Gesture.Pinch()
    .runOnJS(true)
    .enabled(adjustable)
    .onStart(() => { start.current = live.current; })
    .onUpdate((event) => onTransform?.(pinchTransform({ ...start.current, tx: live.current.tx, ty: live.current.ty }, event.scale, asset)))
    .onEnd(() => onTransform?.(snapToCover(live.current, asset)));
  const tap = Gesture.Tap().runOnJS(true).enabled(!tapDisabled).onEnd((_event, success) => { if (success) onTap?.(); });
  const gesture = Gesture.Exclusive(Gesture.Simultaneous(pan, pinch), tap);

  let content;
  if (isCanvasAsset(asset)) {
    content = <CanvasBackground gradient={asset.gradient} width={width} height={height} />;
  } else if (video) {
    content = <PostVideo media={{ url: asset.uri, thumbUrl: null }} width={width} height={height} playing={playing} silent={silent} />;
  } else {
    const rect = mediaRect(transform, asset, width, height);
    content = (
      <>
        <Image source={{ uri: asset.uri }} style={StyleSheet.absoluteFill} resizeMode="cover" blurRadius={40} />
        <View style={styles.dim} />
        <Image source={{ uri: asset.uri }} style={{ position: 'absolute', left: rect.x, top: rect.y, width: rect.width, height: rect.height }} resizeMode="stretch" />
      </>
    );
  }

  return (
    <GestureDetector gesture={gesture}>
      <View style={StyleSheet.absoluteFill}>
        <View ref={ref} collapsable={false} style={[styles.media, { width, height }]}>
          {content}
          {photos?.length ? (
            <View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: showPhotos ? 1 : 0 }]}>
              {photos.map((photo) => (
                <View key={photo.id} style={[styles.anchor, layerAnchor(photo, width, height)]}>
                  <View style={{ transform: [{ scale: photo.scale ?? 1 }, { rotate: `${photo.rotation ?? 0}deg` }] }}>
                    <StoryPhotoSticker overlay={photo} boxWidth={width} />
                  </View>
                </View>
              ))}
            </View>
          ) : null}
        </View>
        {placeholder ? (
          <View pointerEvents="none" style={styles.placeholderWrap}>
            <Text style={styles.placeholder}>{placeholder}</Text>
          </View>
        ) : null}
      </View>
    </GestureDetector>
  );
});

export default StoryMediaLayer;

const styles = StyleSheet.create({
  media: { overflow: 'hidden', backgroundColor: COLORS.nearBlack },
  // Same anchor as the editor layers (DraggableOverlay), so the drawn photo matches its position.
  anchor: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  dim: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.25)' },
  placeholderWrap: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  placeholder: {
    color: 'rgba(255,255,255,0.75)', fontSize: sf(26), fontWeight: '700',
    textShadowColor: 'rgba(0,0,0,0.35)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4,
  },
});
