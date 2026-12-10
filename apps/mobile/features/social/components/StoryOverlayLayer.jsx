import { StyleSheet, Text, View } from 'react-native';

import { sf } from '../../../constants/layout';
import StoryDrawingLayer from './StoryDrawingLayer';
import StorySticker from './StorySticker';

const STICKERS = new Set(['time', 'mention', 'poll', 'question']);
const INTERACTIVE = new Set(['mention', 'poll', 'question']);

export const TEXT_FONT_STYLES = {
  classic: { fontWeight: '700' },
  bold: { fontWeight: '900', textTransform: 'uppercase', letterSpacing: 0.5 },
  serif: { fontFamily: 'Georgia', fontWeight: '600', fontStyle: 'italic' },
  mono: { fontFamily: 'Courier', fontWeight: '700' },
};

/** Font size of a text layer at scale 1 (the layer's scale is applied as a transform). */
export function overlayFontSize(boxWidth) {
  return sf(Math.max(14, boxWidth * 0.06));
}

export function overlayTextStyle(overlay, boxWidth) {
  const background = overlay.background === 'solid'
    ? { backgroundColor: overlay.color === '#FFFFFF' ? '#111111' : '#FFFFFF' }
    : overlay.background === 'soft' ? { backgroundColor: 'rgba(0,0,0,0.45)' } : null;
  return [
    styles.text,
    TEXT_FONT_STYLES[overlay.font] ?? TEXT_FONT_STYLES.classic,
    { color: overlay.color, fontSize: overlayFontSize(boxWidth), textAlign: overlay.align ?? 'center' },
    background,
    background ? styles.boxed : styles.shadow,
  ];
}

/** One layer, centred on its x/y, scaled and rotated like in the editor. */
export function OverlayContent({ overlay, boxWidth, interaction = null }) {
  if (STICKERS.has(overlay.type)) return <StorySticker overlay={overlay} boxWidth={boxWidth} interaction={interaction} />;
  if (overlay.type === 'emoji') {
    return <Text style={{ fontSize: sf(Math.max(28, boxWidth * 0.12)) }}>{overlay.emoji}</Text>;
  }
  return <Text style={overlayTextStyle(overlay, boxWidth)}>{overlay.text}</Text>;
}

/**
 * Draws story layers (data from the API) over the media. The layers are positioned relative to the
 * media box, so they look the same on every screen size. With `interaction` (viewer, S17b) polls,
 * questions and @ stickers can be tapped; everything else lets taps through to the story.
 */
export default function StoryOverlayLayer({ overlays, width, height, interaction = null }) {
  if (!overlays?.length || !width || !height) return null;
  // S17b-2: the drawing lies under all other layers, so stickers stay tappable.
  const drawing = overlays.find((overlay) => overlay.type === 'drawing');
  return (
    <View pointerEvents={interaction ? 'box-none' : 'none'} style={StyleSheet.absoluteFill}>
      {drawing ? <StoryDrawingLayer strokes={drawing.strokes} width={width} height={height} /> : null}
      {overlays.filter((overlay) => overlay.type !== 'drawing').map((overlay, index) => (
        <View
          key={overlay.id ?? index}
          pointerEvents={interaction && INTERACTIVE.has(overlay.type) ? 'box-none' : 'none'}
          style={[styles.anchor, { left: overlay.x * width - width * 0.45, top: overlay.y * height, width: width * 0.9 }]}
        >
          <View
            pointerEvents={interaction && INTERACTIVE.has(overlay.type) ? 'box-none' : 'none'}
            style={{ transform: [{ scale: overlay.scale ?? 1 }, { rotate: `${overlay.rotation ?? 0}deg` }] }}
          >
            <OverlayContent overlay={overlay} boxWidth={width} interaction={interaction} />
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  // Zero-height anchor: the layer is centred on its x/y without measuring it first.
  anchor: { position: 'absolute', height: 0, alignItems: 'center', justifyContent: 'center', overflow: 'visible' },
  text: { textAlign: 'center' },
  boxed: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, overflow: 'hidden' },
  shadow: { textShadowColor: 'rgba(0,0,0,0.6)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4 },
});
