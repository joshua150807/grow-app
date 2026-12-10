import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';
import { STORY_EMOJIS, timeLabel } from '../utils/storyState';

/**
 * Sticker sheet of the story editor: sticker tiles that look like the sticker they add, then emojis.
 * `onSticker(type)` for every sticker type (S17b, S22b), `onEmoji(emoji)` for an emoji.
 */
export default function StoryStickerTray({ onClose, onSticker, onEmoji }) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const tiles = [
    { type: 'time', label: 'Uhrzeit', content: <Text style={styles.timeTile}>{timeLabel()}</Text> },
    { type: 'mention', label: '@Erwähnung', content: <Text style={styles.tileGold}>@ERWÄHNUNG</Text> },
    { type: 'poll', label: 'Umfrage', content: <TileWithIcon icon="stats-chart" text="UMFRAGE" /> },
    { type: 'question', label: 'Frage', content: <TileWithIcon icon="help-circle" text="FRAGEN" /> },
    { type: 'location', label: 'Standort', content: <TileWithIcon icon="location-sharp" text="STANDORT" /> },
    { type: 'link', label: 'Link', content: <TileWithIcon icon="link" text="LINK" /> },
    { type: 'hashtag', label: 'Hashtag', content: <Text style={styles.tileGold}>#HASHTAG</Text> },
    { type: 'quiz', label: 'Quiz', content: <TileWithIcon icon="school" text="QUIZ" /> },
    { type: 'slider', label: 'Emoji-Regler', content: <Text style={styles.sliderTile}>😍 ━━━</Text> },
    { type: 'countdown', label: 'Countdown', content: <TileWithIcon icon="hourglass" text="COUNTDOWN" /> },
  ];

  return (
    <View style={styles.backdrop}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="Sticker schließen" />
      <View style={[styles.sheet, { maxHeight: height * 0.72, paddingBottom: insets.bottom + sv(8) }]}>
        <View style={styles.handle} />
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <View style={styles.tiles}>
            {tiles.map((tile) => (
              <Pressable
                key={tile.type}
                onPress={() => onSticker(tile.type)}
                style={({ pressed }) => [styles.tileCell, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel={`${tile.label}-Sticker hinzufügen`}
              >
                <View style={styles.tile}>{tile.content}</View>
              </Pressable>
            ))}
          </View>
          <Text style={styles.section}>Emojis</Text>
          <View style={styles.emojis}>
            {STORY_EMOJIS.map((emoji) => (
              <Pressable
                key={emoji}
                onPress={() => onEmoji(emoji)}
                style={({ pressed }) => [styles.emojiCell, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel={`Emoji ${emoji}`}
              >
                <Text style={styles.emoji}>{emoji}</Text>
              </Pressable>
            ))}
          </View>
        </ScrollView>
      </View>
    </View>
  );
}

function TileWithIcon({ icon, text }) {
  return (
    <View style={styles.iconTile}>
      <Ionicons name={icon} size={s(15)} color={COLORS.gold} />
      <Text style={styles.tileGold}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: 'rgba(28,28,30,0.97)', borderTopLeftRadius: s(22), borderTopRightRadius: s(22) },
  handle: { alignSelf: 'center', width: s(40), height: s(5), borderRadius: s(3), backgroundColor: 'rgba(255,255,255,0.35)', marginVertical: sv(10) },
  content: { paddingHorizontal: s(14), paddingBottom: sv(12) },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', rowGap: sv(14) },
  tileCell: { width: '33.33%', alignItems: 'center' },
  tile: {
    backgroundColor: COLORS.white, borderRadius: s(10), paddingHorizontal: s(10), paddingVertical: sv(8),
    shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 4, shadowOffset: { width: 0, height: 2 }, elevation: 2,
    transform: [{ rotate: '-2deg' }],
  },
  timeTile: { color: '#111111', fontSize: sf(17), fontWeight: '900', fontVariant: ['tabular-nums'] },
  tileGold: { color: COLORS.gold, fontSize: sf(13), fontWeight: '900', letterSpacing: 0.3 },
  sliderTile: { color: COLORS.gold, fontSize: sf(14), fontWeight: '900' },
  iconTile: { flexDirection: 'row', alignItems: 'center', gap: s(4) },
  section: { color: COLORS.textDim, fontSize: sf(12), fontWeight: '800', marginTop: sv(22), marginBottom: sv(6), textTransform: 'uppercase', letterSpacing: 0.6 },
  emojis: { flexDirection: 'row', flexWrap: 'wrap' },
  emojiCell: { width: '16.66%', alignItems: 'center', paddingVertical: sv(9) },
  emoji: { fontSize: sf(34) },
  pressed: { opacity: 0.6 },
});
