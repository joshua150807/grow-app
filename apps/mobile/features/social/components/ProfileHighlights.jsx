import { useCallback, useState } from 'react';
import { Alert, Image, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';
import { getCommunityErrorMessage } from '../../community/utils/communityErrors';
import { deleteHighlight, getUserHighlights } from '../services/storyApi';
import { GoldRing } from './profile/GoldVisuals';

const VISIBLE_COUNT = 5;
const GAP = s(10);

/**
 * Highlight circles below the profile header (S13), gold-ringed (Profil-Redesign): five fit the width,
 * more scroll. Your own profile ends with a "+" circle that opens the story archive; a long press on
 * your highlight deletes it. Titles stay for screen readers only.
 */
export default function ProfileHighlights({ userId, isSelf = false, canView = true, horizontalInset = 0 }) {
  const { width } = useWindowDimensions();
  const size = Math.floor((width - 2 * horizontalInset - (VISIBLE_COUNT - 1) * GAP) / VISIBLE_COUNT);
  const [highlights, setHighlights] = useState([]);
  // Stories switched off on the server (404): no row at all, not even the "Neu" circle.
  const [available, setAvailable] = useState(false);

  const load = useCallback(async () => {
    if (!userId || !canView) { setHighlights([]); return; }
    try {
      setHighlights(await getUserHighlights(userId));
      setAvailable(true);
    } catch {
      setHighlights([]);
      setAvailable(false);
    }
  }, [canView, userId]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const confirmDelete = useCallback((highlight) => {
    Alert.alert(`„${highlight.title}“ löschen?`, 'Die Stories bleiben in deinem Archiv.', [
      { text: 'Abbrechen', style: 'cancel' },
      {
        text: 'Löschen',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteHighlight(highlight.id);
            setHighlights((list) => list.filter((item) => item.id !== highlight.id));
          } catch (err) {
            Alert.alert('Fehler', getCommunityErrorMessage(err, 'Das Highlight konnte nicht gelöscht werden.'));
          }
        },
      },
    ]);
  }, []);

  if (!available || (!isSelf && highlights.length === 0)) return null;

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{ marginHorizontal: -horizontalInset }}
      contentContainerStyle={[styles.row, { paddingHorizontal: horizontalInset }]}
    >
      {highlights.map((highlight) => (
        <Pressable
          key={highlight.id}
          onPress={() => router.push({ pathname: '/social/highlight/[highlightId]', params: { highlightId: highlight.id } })}
          onLongPress={isSelf ? () => confirmDelete(highlight) : undefined}
          accessibilityRole="button"
          accessibilityLabel={`Highlight ${highlight.title}`}
          style={({ pressed }) => pressed && styles.pressed}
        >
          <GoldRing size={size} width={s(2.5)} gap={s(2.5)}>
            {highlight.coverUrl ? (
              <Image source={{ uri: highlight.coverUrl }} style={styles.cover} />
            ) : (
              <View style={styles.placeholder}>
                <Ionicons name="albums-outline" size={s(22)} color={COLORS.textDim} />
              </View>
            )}
          </GoldRing>
        </Pressable>
      ))}
      {isSelf ? (
        <Pressable
          onPress={() => router.push('/social/stories/archive')}
          accessibilityRole="button"
          accessibilityLabel="Neues Highlight"
          style={({ pressed }) => pressed && styles.pressed}
        >
          <View style={[styles.addCircle, { width: size, height: size, borderRadius: size / 2 }]}>
            <Ionicons name="add" size={s(26)} color={COLORS.softGold} />
            {highlights.length === 0 ? <Text style={styles.addText}>Highlight</Text> : null}
          </View>
        </Pressable>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { paddingVertical: sv(10), gap: GAP },
  addCircle: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: COLORS.goldBorderLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addText: { color: COLORS.textDim, fontSize: sf(9.5), marginTop: -sv(2) },
  cover: { width: '100%', height: '100%' },
  placeholder: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.darkCard },
  pressed: { opacity: 0.75 },
});
