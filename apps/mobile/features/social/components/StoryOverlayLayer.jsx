import { StyleSheet, Text, View } from 'react-native';

import { sf } from '../../../constants/layout';

const FONTS = {
  classic: { fontWeight: '700' },
  bold: { fontWeight: '900', textTransform: 'uppercase', letterSpacing: 0.5 },
  serif: { fontFamily: 'Georgia', fontWeight: '600', fontStyle: 'italic' },
  mono: { fontFamily: 'Courier', fontWeight: '700' },
};

export function overlayTextStyle(overlay, boxWidth) {
  const base = Math.max(14, boxWidth * 0.06);
  const background = overlay.background === 'solid'
    ? { backgroundColor: overlay.color === '#FFFFFF' ? '#111111' : '#FFFFFF' }
    : overlay.background === 'soft' ? { backgroundColor: 'rgba(0,0,0,0.45)' } : null;
  return [
    styles.text,
    FONTS[overlay.font] ?? FONTS.classic,
    { color: overlay.color, fontSize: sf(base) },
    background,
    background ? styles.boxed : styles.shadow,
  ];
}

/** One layer, centred on its x/y, scaled and rotated like in the editor. */
export function OverlayContent({ overlay, boxWidth }) {
  if (overlay.type === 'emoji') {
    return <Text style={{ fontSize: sf(Math.max(28, boxWidth * 0.12)) }}>{overlay.emoji}</Text>;
  }
  return <Text style={overlayTextStyle(overlay, boxWidth)}>{overlay.text}</Text>;
}

/**
 * Draws story text and emoji layers (data from the API) over the media. The layers are positioned
 * relative to the media box, so they look the same on every screen size.
 */
export default function StoryOverlayLayer({ overlays, width, height }) {
  if (!overlays?.length || !width || !height) return null;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {overlays.map((overlay, index) => (
        <View
          key={overlay.id ?? index}
          style={[styles.anchor, { left: overlay.x * width - width * 0.45, top: overlay.y * height, width: width * 0.9 }]}
        >
          <View style={{ transform: [{ scale: overlay.scale ?? 1 }, { rotate: `${overlay.rotation ?? 0}deg` }] }}>
            <OverlayContent overlay={overlay} boxWidth={width} />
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
