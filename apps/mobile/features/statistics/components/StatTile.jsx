import { ImageBackground, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import PressableScale from '../../../components/ui/PressableScale';
import { COLORS } from '../../../constants/colors';
import { s, sf } from '../../../constants/layout';

/**
 * Statistics tile: the tool overview artwork (gold frame, galaxy, icon) with the tool name and one value for
 * the selected period below the icon. Tools without artwork get a drawn tile with a gold glyph.
 */
// `insetPx` shrinks artwork whose frame reaches the image edge. It is given in pixels because percentage
// padding in React Native refers to the parent's width, not the tile's.
export default function StatTile({ title, value, muted, image, icon, insetPx = 0, onPress, style }) {
  const content = (
    <View style={styles.textBox} pointerEvents="none">
      <Text style={styles.title} numberOfLines={1} adjustsFontSizeToFit>{title}</Text>
      <Text style={[styles.value, muted && styles.valueMuted]} numberOfLines={2}>{value}</Text>
    </View>
  );

  return (
    <PressableScale
      onPress={onPress}
      haptic="light"
      style={[styles.tile, insetPx > 0 && { padding: insetPx }, style]}
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${value}`}
      accessibilityHint="Öffnet die Auswertung"
    >
      {image ? (
        <ImageBackground source={image} style={styles.fill} imageStyle={styles.image} resizeMode="cover">
          {content}
        </ImageBackground>
      ) : (
        <View style={[styles.fill, styles.drawnTile]}>
          <View style={styles.glyph}>
            <Ionicons name={icon ?? 'stats-chart'} size={s(40)} color={COLORS.gold} />
          </View>
          {content}
        </View>
      )}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  tile: { aspectRatio: 1 },
  fill: { flex: 1 },
  image: { borderRadius: s(8) },
  drawnTile: {
    borderRadius: s(14),
    borderWidth: 1.5,
    borderColor: COLORS.goldBorderLight,
    backgroundColor: '#0C0712',
  },
  glyph: { position: 'absolute', left: 0, right: 0, top: '16%', alignItems: 'center' },
  textBox: {
    position: 'absolute',
    left: '9%',
    right: '9%',
    top: '51%',
    alignItems: 'center',
  },
  title: {
    color: COLORS.toolsGold,
    fontSize: sf(13),
    fontWeight: '800',
    textShadowColor: 'rgba(231,201,138,0.35)',
    textShadowRadius: 6,
  },
  value: { marginTop: 3, color: COLORS.textPrimary, fontSize: sf(11.5), lineHeight: sf(14.5), fontWeight: '600', textAlign: 'center' },
  valueMuted: { color: COLORS.textDim },
});
