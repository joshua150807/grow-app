import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';
import { STORY_SHAPES, searchStickers, timeLabel } from '../utils/storyState';
import StoryShape, { canDrawShape } from './StoryShape';
import { GOLD_INK } from './StorySticker';

/**
 * Sticker sheet of the story editor: sticker tiles that look like the sticker they add, then emojis.
 * `onSticker(type)` for every sticker type (S17b, S22b), `onEmoji(emoji)` for an emoji.
 * S22f: search field on top (sticker names and German emoji words).
 * S22g: `photo` adds the photo sticker tile.
 * S22h: shapes (filled and outlined) under the stickers; `onShape(shape, style)`.
 * S17c: `music` adds the music tile (first, like in the big story apps).
 */
const SHAPE_LABELS = { square: 'Viereck', circle: 'Kreis', heart: 'Herz', star: 'Stern', arrow: 'Pfeil', line: 'Linie' };

export default function StoryStickerTray({ onClose, onSticker, onEmoji, onShape, photo = false, music = false }) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [query, setQuery] = useState('');
  const tiles = [
    // S17c
    music ? { type: 'music', label: 'Musik', keywords: 'song lied sound audio ton', content: <TileWithIcon icon="musical-notes" text="MUSIK" /> } : null,
    photo ? { type: 'photo', label: 'Foto', keywords: 'bild galerie photo selfie', content: <TileWithIcon icon="image" text="FOTO" /> } : null,
    { type: 'time', label: 'Uhrzeit', keywords: 'zeit time', content: <Text style={styles.timeTile}>{timeLabel()}</Text> },
    { type: 'mention', label: '@Erwähnung', keywords: 'person markieren erwähnen', content: <Text style={styles.tileGold}>@ERWÄHNUNG</Text> },
    { type: 'poll', label: 'Umfrage', keywords: 'abstimmung poll', content: <TileWithIcon icon="stats-chart" text="UMFRAGE" /> },
    { type: 'question', label: 'Frage', keywords: 'fragen antwort', content: <TileWithIcon icon="help-circle" text="FRAGEN" /> },
    { type: 'location', label: 'Standort', keywords: 'ort platz location', content: <TileWithIcon icon="location-sharp" text="STANDORT" /> },
    { type: 'link', label: 'Link', keywords: 'url webseite', content: <TileWithIcon icon="link" text="LINK" /> },
    { type: 'hashtag', label: 'Hashtag', keywords: '#', content: <Text style={styles.tileGold}>#HASHTAG</Text> },
    { type: 'quiz', label: 'Quiz', keywords: 'rätsel frage', content: <TileWithIcon icon="school" text="QUIZ" /> },
    { type: 'slider', label: 'Emoji-Regler', keywords: 'slider bewertung', content: <Text style={styles.sliderTile}>😍 ━━━</Text> },
    { type: 'countdown', label: 'Countdown', keywords: 'timer datum termin', content: <TileWithIcon icon="hourglass" text="COUNTDOWN" /> },
  ].filter(Boolean);
  const found = searchStickers(query, tiles);
  const needle = query.trim().toLowerCase();
  const shapeItems = onShape ? STORY_SHAPES
    .filter((shape) => canDrawShape(shape))
    .flatMap((shape) => (shape === 'line' ? [[shape, 'fill']] : [[shape, 'fill'], [shape, 'outline']]))
    .filter(([shape]) => !needle || 'formen'.includes(needle) || SHAPE_LABELS[shape].toLowerCase().includes(needle)) : [];

  return (
    <KeyboardAvoidingView style={styles.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="Sticker schließen" />
      <View style={[styles.sheet, { maxHeight: height * 0.72, paddingBottom: insets.bottom + sv(8) }]}>
        <View style={styles.handle} />
        <View style={styles.search}>
          <Ionicons name="search" size={s(16)} color="rgba(255,255,255,0.6)" />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Suchen"
            placeholderTextColor="rgba(255,255,255,0.5)"
            style={styles.searchInput}
            autoCorrect={false}
            returnKeyType="search"
            accessibilityLabel="Sticker suchen"
          />
          {query ? (
            <Pressable onPress={() => setQuery('')} hitSlop={s(8)} accessibilityRole="button" accessibilityLabel="Suche löschen">
              <Ionicons name="close-circle" size={s(16)} color="rgba(255,255,255,0.6)" />
            </Pressable>
          ) : null}
        </View>
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          <View style={styles.tiles}>
            {found.tiles.map((tile) => (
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
          {shapeItems.length ? <Text style={styles.section}>Formen</Text> : null}
          <View style={styles.shapes}>
            {shapeItems.map(([shape, style]) => (
              <Pressable
                key={`${shape}-${style}`}
                onPress={() => onShape(shape, style)}
                style={({ pressed }) => [styles.shapeCell, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel={`${SHAPE_LABELS[shape]}${style === 'outline' ? ' als Rahmen' : ''} hinzufügen`}
              >
                <StoryShape overlay={{ shape, style, color: '#FFFFFF' }} boxWidth={s(100)} />
              </Pressable>
            ))}
          </View>
          {found.emojis.length ? <Text style={styles.section}>Emojis</Text> : null}
          {!found.tiles.length && !found.emojis.length && !shapeItems.length ? <Text style={styles.empty}>Nichts gefunden.</Text> : null}
          <View style={styles.emojis}>
            {found.emojis.map((emoji) => (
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
    </KeyboardAvoidingView>
  );
}

function TileWithIcon({ icon, text }) {
  return (
    <View style={styles.iconTile}>
      <Ionicons name={icon} size={s(15)} color={GOLD_INK} />
      <Text style={styles.tileGold}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: 'rgba(28,28,30,0.97)', borderTopLeftRadius: s(22), borderTopRightRadius: s(22) },
  handle: { alignSelf: 'center', width: s(40), height: s(5), borderRadius: s(3), backgroundColor: 'rgba(255,255,255,0.35)', marginVertical: sv(10) },
  content: { paddingHorizontal: s(14), paddingBottom: sv(12) },
  search: {
    flexDirection: 'row', alignItems: 'center', gap: s(8), marginHorizontal: s(14), marginBottom: sv(14),
    height: s(38), borderRadius: s(12), paddingHorizontal: s(12), backgroundColor: 'rgba(255,255,255,0.1)',
  },
  searchInput: { flex: 1, color: COLORS.white, fontSize: sf(15), paddingVertical: 0 },
  empty: { color: COLORS.textDim, fontSize: sf(14), textAlign: 'center', marginTop: sv(16) },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', rowGap: sv(14) },
  tileCell: { width: '33.33%', alignItems: 'center' },
  tile: {
    backgroundColor: COLORS.white, borderRadius: s(10), paddingHorizontal: s(10), paddingVertical: sv(8),
    shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 4, shadowOffset: { width: 0, height: 2 }, elevation: 2,
    transform: [{ rotate: '-2deg' }],
  },
  timeTile: { color: '#111111', fontSize: sf(17), fontWeight: '900', fontVariant: ['tabular-nums'] },
  tileGold: { color: GOLD_INK, fontSize: sf(13), fontWeight: '900', letterSpacing: 0.3 },
  sliderTile: { color: GOLD_INK, fontSize: sf(14), fontWeight: '900' },
  iconTile: { flexDirection: 'row', alignItems: 'center', gap: s(4) },
  section: { color: COLORS.textDim, fontSize: sf(12), fontWeight: '800', marginTop: sv(22), marginBottom: sv(6), textTransform: 'uppercase', letterSpacing: 0.6 },
  emojis: { flexDirection: 'row', flexWrap: 'wrap' },
  shapes: { flexDirection: 'row', flexWrap: 'wrap' },
  shapeCell: { width: '16.66%', height: s(54), alignItems: 'center', justifyContent: 'center' },
  emojiCell: { width: '16.66%', alignItems: 'center', paddingVertical: sv(9) },
  emoji: { fontSize: sf(34) },
  pressed: { opacity: 0.6 },
});
