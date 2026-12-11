import { Image, StyleSheet, View } from 'react-native';

import { loadSvg } from '../utils/nativeCapabilities';
import { photoStickerSize } from '../utils/storyState';

const HEART = 'M50 90 C22 70 4 53 4 31 C4 16 15 5 29 5 C38 5 45 10 50 18 C55 10 62 5 71 5 C85 5 96 16 96 31 C96 53 78 70 50 90 Z';

/** The heart needs react-native-svg (clip path); without it there is no heart shape. */
export function canUseHeart(svg = loadSvg()) {
  return Boolean((svg?.Svg ?? svg?.default) && svg?.ClipPath && svg?.Image && svg?.Path);
}

function Heart({ overlay, width, height }) {
  const svg = loadSvg();
  const Svg = svg.Svg ?? svg.default;
  const { ClipPath, Defs, Image: SvgImage, Path } = svg;
  const clipId = `grow-heart-${`${overlay.id ?? 'x'}`.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  return (
    <Svg width={width} height={height} viewBox="0 0 100 100">
      <Defs>
        <ClipPath id={clipId}><Path d={HEART} /></ClipPath>
      </Defs>
      <SvgImage href={{ uri: overlay.uri }} x="0" y="0" width="100" height="100" preserveAspectRatio="xMidYMid slice" clipPath={`url(#${clipId})`} />
      <Path d={HEART} fill="none" stroke="#FFFFFF" strokeWidth="3" />
    </Svg>
  );
}

/**
 * S22g: a photo on the story, as a rounded card, a circle, a polaroid frame or a heart. Used by the
 * editor (draggable) and by the media layer that draws it into the shared picture.
 */
export default function StoryPhotoSticker({ overlay, boxWidth }) {
  const { width, height } = photoStickerSize(overlay, boxWidth);
  if (overlay.shape === 'heart' && canUseHeart()) {
    return <View style={styles.shadow}><Heart overlay={overlay} width={width} height={height} /></View>;
  }
  if (overlay.shape === 'frame') {
    const pad = width * 0.05;
    return (
      <View style={[styles.frame, styles.shadow, { padding: pad, paddingBottom: pad * 3.6 }]}>
        <Image source={{ uri: overlay.uri }} style={{ width: width - pad * 2, height: height - pad * 2 }} resizeMode="cover" />
      </View>
    );
  }
  const circle = overlay.shape === 'circle' || overlay.shape === 'heart';
  const radius = circle ? width / 2 : Math.min(width, height) * 0.12;
  return (
    <View style={[styles.shadow, { borderRadius: radius }]}>
      <View style={[styles.clip, { width, height, borderRadius: radius }, circle && styles.ring]}>
        <Image source={{ uri: overlay.uri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  shadow: { shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 6 },
  clip: { overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.15)' },
  ring: { borderWidth: 3, borderColor: '#FFFFFF' },
  frame: { backgroundColor: '#FFFFFF', borderRadius: 3 },
});
