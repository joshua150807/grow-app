import { Image, ImageBackground, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import { s, sf, sv } from '../../../../constants/layout';
import { getShowcaseCards } from '../../utils/profileDisplay';
import { PROFILE_ASSETS, SHOWCASE_ARTWORK } from './profileAssets';
import { PROFILE_THEME } from './profileTheme';

const GAP = s(8);
const SIDE_INSET = s(14);

/** Card artwork, fitted into a `size` high box (the book is wider than tall). */
export function CardArt({ cardKey, size }) {
  const art = SHOWCASE_ARTWORK[cardKey];
  if (!art) return null;
  const width = Math.min(size * art.ratio, size * 1.45);
  return <Image source={art.source} style={{ width, height: width / art.ratio }} resizeMode="contain" />;
}

function Card({ card, width, height, onPress }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${card.title}: ${card.subtitle}${card.extra > 0 ? ` und ${card.extra} weitere` : ''}`}
      style={({ pressed }) => pressed && styles.pressed}
    >
      <ImageBackground
        source={PROFILE_ASSETS.cardBackground}
        style={{ width, height }}
        imageStyle={styles.cardImage}
        resizeMode="stretch"
      >
        <View style={styles.cardContent}>
          <CardArt cardKey={card.key} size={Math.round(height * 0.36)} />
          <Text style={styles.cardTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{card.title}</Text>
          <View style={styles.subtitleRow}>
            <Text style={styles.cardSubtitle} numberOfLines={1}>{card.subtitle}</Text>
            {card.extra > 0 ? (
              <View style={styles.extra}>
                <Text style={styles.extraText}>+{card.extra}</Text>
              </View>
            ) : null}
          </View>
        </View>
      </ImageBackground>
    </Pressable>
  );
}

/** Up to three cards; with fewer they keep their size and sit centred. */
export default function ShowcaseCards({ showcase, onOpen }) {
  const { width } = useWindowDimensions();
  const cards = getShowcaseCards(showcase);
  if (cards.length === 0) return null;
  const cardWidth = Math.floor((width - 2 * SIDE_INSET - 2 * GAP) / 3);
  const cardHeight = Math.round(cardWidth * 0.9);
  return (
    <View style={styles.row}>
      {cards.map((card) => (
        <Card key={card.key} card={card} width={cardWidth} height={cardHeight} onPress={() => onOpen?.(card.key)} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'center', gap: GAP, marginTop: sv(20) },
  cardImage: { borderRadius: s(16) },
  cardContent: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: s(7), paddingBottom: sv(9) },
  cardTitle: { color: PROFILE_THEME.name, fontSize: sf(13), fontWeight: '800', marginTop: sv(6) },
  subtitleRow: { flexDirection: 'row', alignItems: 'center', marginTop: sv(4), maxWidth: '100%' },
  cardSubtitle: { flexShrink: 1, color: PROFILE_THEME.textSoft, fontSize: sf(11.5) },
  extra: {
    marginLeft: s(5),
    paddingHorizontal: s(6),
    borderRadius: s(9),
    borderWidth: 1,
    borderColor: PROFILE_THEME.goldMid,
  },
  extraText: { color: PROFILE_THEME.goldText, fontSize: sf(11), fontWeight: '800' },
  pressed: { opacity: 0.8, transform: [{ scale: 0.98 }] },
});
