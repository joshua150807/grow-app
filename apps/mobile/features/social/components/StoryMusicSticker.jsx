import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { sf } from '../../../constants/layout';
import { GOLD_INK } from './StorySticker';

/**
 * S17c: the music sticker of a story in its looks (card, pill, icon). "hidden" plays without a
 * sticker: the viewer shows nothing, the editor (`editing`) a faint chip so it can still be moved,
 * tapped and removed. Sizes follow the story box like every other sticker.
 */
export default function StoryMusicSticker({ overlay, boxWidth, editing = false }) {
  const unit = Math.max(1, boxWidth / 100);
  const title = overlay.title ?? 'Musik';
  const artist = overlay.artist ?? '';

  if (overlay.style === 'hidden') {
    if (!editing) return null;
    return (
      <View style={[styles.hidden, { paddingHorizontal: unit * 3, paddingVertical: unit * 1.4, borderRadius: unit * 5 }]}>
        <Ionicons name="musical-notes" size={sf(unit * 4.5)} color={COLORS.white} />
        <Text style={[styles.hiddenText, { fontSize: sf(unit * 4.2) }]}>Nur Ton</Text>
      </View>
    );
  }

  if (overlay.style === 'icon') {
    return (
      <View style={[styles.icon, { width: unit * 15, height: unit * 15, borderRadius: unit * 7.5 }]} accessibilityLabel={`Musik: ${title}`}>
        <Ionicons name="musical-notes" size={sf(unit * 7.5)} color={GOLD_INK} />
      </View>
    );
  }

  if (overlay.style === 'pill') {
    return (
      <View style={[styles.pill, { paddingHorizontal: unit * 3.5, paddingVertical: unit * 1.8, borderRadius: unit * 6, maxWidth: boxWidth * 0.75 }]}>
        <Ionicons name="musical-notes" size={sf(unit * 5)} color={GOLD_INK} />
        <Text style={[styles.pillText, { fontSize: sf(unit * 4.8), marginLeft: unit * 1.5 }]} numberOfLines={1}>
          {artist ? `${title} · ${artist}` : title}
        </Text>
      </View>
    );
  }

  // card
  return (
    <View style={[styles.card, { width: boxWidth * 0.62, padding: unit * 3, borderRadius: unit * 4 }]}>
      <View style={[styles.cover, { width: unit * 13, height: unit * 13, borderRadius: unit * 2.5 }]}>
        <Ionicons name="musical-notes" size={sf(unit * 7)} color={COLORS.background} />
      </View>
      <View style={[styles.cardText, { marginLeft: unit * 3 }]}>
        <Text style={[styles.cardTitle, { fontSize: sf(unit * 5.2) }]} numberOfLines={1}>{title}</Text>
        {artist ? <Text style={[styles.cardArtist, { fontSize: sf(unit * 4.2) }]} numberOfLines={1}>{artist}</Text> : null}
        <View style={[styles.bars, { marginTop: unit * 1.5, height: unit * 3.5 }]}>
          {[0.5, 1, 0.7, 0.9, 0.4, 0.8, 0.6].map((height, index) => (
            <View key={index} style={[styles.bar, { width: unit * 0.9, marginRight: unit * 0.7, height: unit * 3.5 * height, borderRadius: unit * 0.5 }]} />
          ))}
        </View>
      </View>
    </View>
  );
}

const shadow = { shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 4 };

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.white, ...shadow },
  cover: { alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.gold },
  cardText: { flex: 1, minWidth: 0 },
  cardTitle: { color: '#111111', fontWeight: '800' },
  cardArtist: { color: '#555555', fontWeight: '600', marginTop: 1 },
  bars: { flexDirection: 'row', alignItems: 'flex-end' },
  bar: { backgroundColor: GOLD_INK },
  pill: { flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.white, ...shadow },
  pillText: { color: '#111111', fontWeight: '800', flexShrink: 1 },
  icon: { alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.white, ...shadow },
  hidden: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(0,0,0,0.45)', borderWidth: 1, borderStyle: 'dashed', borderColor: 'rgba(255,255,255,0.7)' },
  hiddenText: { color: COLORS.white, fontWeight: '700' },
});
