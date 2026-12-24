import { Platform, StyleSheet, Text, View } from 'react-native';

import { sf } from '../../../constants/layout';
import StoryAnimatedText from './StoryAnimatedText';
import StoryDrawingLayer from './StoryDrawingLayer';
import StoryMusicSticker from './StoryMusicSticker';
import StoryPhotoSticker from './StoryPhotoSticker';
import StoryShape from './StoryShape';
import StorySticker from './StorySticker';

// S22g: white neon text glows pink (white on white would not glow).
const NEON_WHITE_GLOW = '#FF6FB5';
const STICKERS = new Set(['time', 'mention', 'poll', 'question', 'hashtag', 'location', 'link', 'countdown', 'quiz', 'slider']);
const INTERACTIVE = new Set(['mention', 'poll', 'question', 'location', 'link', 'quiz', 'slider']);
/** Not positioned like the other layers: the drawing covers the story, the caption sits at the bottom. */
const UNPOSITIONED = new Set(['drawing', 'caption']);

/** S22b: the caption at the bottom of the story (also used by the editor). */
export function StoryCaption({ text, boxWidth }) {
  if (!text) return null;
  return (
    <View pointerEvents="none" style={[styles.caption, { paddingHorizontal: boxWidth * 0.05, paddingBottom: boxWidth * 0.05 }]}>
      <Text style={[styles.captionText, { fontSize: sf(Math.max(13, boxWidth * 0.038)) }]} numberOfLines={4}>{text}</Text>
    </View>
  );
}

const IOS = Platform.OS === 'ios';

/**
 * Story fonts. S22g: the new ones are system fonts of the device (no font files to ship, so they
 * work in every build); iOS and Android each use their closest match.
 */
export const TEXT_FONT_STYLES = {
  classic: { fontWeight: '700' },
  bold: { fontWeight: '900', textTransform: 'uppercase', letterSpacing: 0.5 },
  serif: { fontFamily: 'Georgia', fontWeight: '600', fontStyle: 'italic' },
  mono: { fontFamily: 'Courier', fontWeight: '700' },
  script: IOS ? { fontFamily: 'SnellRoundhand-Bold' } : { fontFamily: 'cursive', fontWeight: '700' },
  marker: IOS ? { fontFamily: 'MarkerFelt-Wide' } : { fontFamily: 'casual', fontWeight: '700' },
  typewriter: IOS ? { fontFamily: 'AmericanTypewriter-Bold' } : { fontFamily: 'serif-monospace', fontWeight: '700' },
  condensed: IOS
    ? { fontFamily: 'AvenirNextCondensed-Heavy', textTransform: 'uppercase' }
    : { fontFamily: 'sans-serif-condensed', fontWeight: '700', textTransform: 'uppercase' },
  elegant: IOS ? { fontFamily: 'Didot-Bold' } : { fontFamily: 'serif', fontWeight: '300', letterSpacing: 1 },
  neon: IOS ? { fontFamily: 'AvenirNext-DemiBold' } : { fontFamily: 'sans-serif-medium' },
};

/**
 * S22h: where a layer sits. A box as high as the story, centred on the layer's y, with the layer
 * centred in it. Before, the box was 0 high and the layer hung out of it; Android (new architecture)
 * then often drew the sticker card without its text and ignored taps on it.
 */
export function layerAnchor(overlay, width, height) {
  return { left: overlay.x * width - width * 0.45, top: overlay.y * height - height / 2, width: width * 0.9, height };
}

/** Font size of a text layer at scale 1 (the layer's scale is applied as a transform). */
export function overlayFontSize(boxWidth) {
  return sf(Math.max(14, boxWidth * 0.06));
}

export function overlayTextStyle(overlay, boxWidth) {
  const background = overlay.background === 'solid'
    ? { backgroundColor: overlay.color === '#FFFFFF' ? '#111111' : '#FFFFFF' }
    : overlay.background === 'soft' ? { backgroundColor: 'rgba(0,0,0,0.45)' } : null;
  // S22g: neon glows in the chosen colour around light text.
  const neon = overlay.font === 'neon';
  return [
    styles.text,
    TEXT_FONT_STYLES[overlay.font] ?? TEXT_FONT_STYLES.classic,
    { color: neon ? '#FFFFFF' : overlay.color, fontSize: overlayFontSize(boxWidth), textAlign: overlay.align ?? 'center' },
    background,
    background ? styles.boxed : styles.shadow,
    neon ? { textShadowColor: overlay.color === '#FFFFFF' ? NEON_WHITE_GLOW : overlay.color, textShadowOffset: { width: 0, height: 0 }, textShadowRadius: 12 } : null,
  ];
}

/** One layer, centred on its x/y, scaled and rotated like in the editor. */
/** `still`: no text animation (saving a picture). `editing`: in the editor (S17c: "Nur Ton" stays visible). */
export function OverlayContent({ overlay, boxWidth, interaction = null, still = false, editing = false }) {
  if (STICKERS.has(overlay.type)) return <StorySticker overlay={overlay} boxWidth={boxWidth} interaction={interaction} />;
  // S17c
  if (overlay.type === 'music') return <StoryMusicSticker overlay={overlay} boxWidth={boxWidth} editing={editing && !still} />;
  if (overlay.type === 'emoji') {
    return <Text style={{ fontSize: sf(Math.max(28, boxWidth * 0.12)) }}>{overlay.emoji}</Text>;
  }
  // S22g: only the editor has photo stickers; shared stories carry them in the picture.
  if (overlay.type === 'photo') return <StoryPhotoSticker overlay={overlay} boxWidth={boxWidth} />;
  // S22h
  if (overlay.type === 'shape') return <StoryShape overlay={overlay} boxWidth={boxWidth} />;
  return <StoryAnimatedText text={overlay.text} style={overlayTextStyle(overlay, boxWidth)} animation={overlay.animation} still={still} />;
}

/**
 * Draws story layers (data from the API) over the media. The layers are positioned relative to the
 * media box, so they look the same on every screen size. With `interaction` (viewer, S17b) polls,
 * questions and @ stickers can be tapped; everything else lets taps through to the story.
 */
export default function StoryOverlayLayer({ overlays, width, height, interaction = null, still = false }) {
  if (!overlays?.length || !width || !height) return null;
  // S17b-2: the drawing lies under all other layers, so stickers stay tappable.
  const drawing = overlays.find((overlay) => overlay.type === 'drawing');
  const caption = overlays.find((overlay) => overlay.type === 'caption');
  const positioned = overlays.filter((overlay) => !UNPOSITIONED.has(overlay.type));
  const renderLayer = (overlay, index) => (
    <View
      key={overlay.id ?? `${overlay.type}-${index}`}
      pointerEvents={interaction && INTERACTIVE.has(overlay.type) ? 'box-none' : 'none'}
      style={[styles.anchor, layerAnchor(overlay, width, height)]}
    >
      <View
        pointerEvents={interaction && INTERACTIVE.has(overlay.type) ? 'box-none' : 'none'}
        style={{ transform: [{ scale: overlay.scale ?? 1 }, { rotate: `${overlay.rotation ?? 0}deg` }] }}
      >
        <OverlayContent overlay={overlay} boxWidth={width} interaction={interaction} still={still} />
      </View>
    </View>
  );
  return (
    <View pointerEvents={interaction ? 'box-none' : 'none'} style={StyleSheet.absoluteFill}>
      {/* S22g: photo stickers (video stories) lie under the drawing and every other layer, as in the editor. */}
      {positioned.filter((overlay) => overlay.type === 'photo').map(renderLayer)}
      {drawing ? <StoryDrawingLayer strokes={drawing.strokes} width={width} height={height} /> : null}
      {caption ? <StoryCaption text={caption.text} boxWidth={width} /> : null}
      {positioned.filter((overlay) => overlay.type !== 'photo').map(renderLayer)}
    </View>
  );
}

const styles = StyleSheet.create({
  // The layer is centred on its x/y without measuring it first (see layerAnchor).
  anchor: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  text: { textAlign: 'center' },
  boxed: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, overflow: 'hidden' },
  caption: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: 24, backgroundColor: 'rgba(0,0,0,0.28)' },
  captionText: { color: '#FFFFFF', fontWeight: '600', textShadowColor: 'rgba(0,0,0,0.6)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 3 },
  shadow: { textShadowColor: 'rgba(0,0,0,0.6)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4 },
});
