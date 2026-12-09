import { useCallback, useState } from 'react';
import { Alert, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';
import { getCommunityErrorMessage } from '../../community/utils/communityErrors';
import { deleteHighlight, getUserHighlights } from '../services/storyApi';

/**
 * Highlight circles below the profile header (S13). Your own profile adds a "Neu" circle that
 * opens the story archive; a long press on your highlight deletes it.
 */
export default function ProfileHighlights({ userId, isSelf = false, canView = true, horizontalInset = 0 }) {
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
      {isSelf ? (
        <Pressable style={styles.item} onPress={() => router.push('/social/stories/archive')} accessibilityRole="button" accessibilityLabel="Neues Highlight">
          <View style={[styles.circle, styles.addCircle]}>
            <Ionicons name="add" size={s(26)} color={COLORS.softGold} />
          </View>
          <Text style={styles.title} numberOfLines={1}>Neu</Text>
        </Pressable>
      ) : null}
      {highlights.map((highlight) => (
        <Pressable
          key={highlight.id}
          style={styles.item}
          onPress={() => router.push({ pathname: '/social/highlight/[highlightId]', params: { highlightId: highlight.id } })}
          onLongPress={isSelf ? () => confirmDelete(highlight) : undefined}
          accessibilityRole="button"
          accessibilityLabel={`Highlight ${highlight.title}`}
        >
          <View style={styles.circle}>
            {highlight.coverUrl ? <Image source={{ uri: highlight.coverUrl }} style={styles.cover} /> : <Ionicons name="albums-outline" size={s(22)} color={COLORS.textDim} />}
          </View>
          <Text style={styles.title} numberOfLines={1}>{highlight.title}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const SIZE = s(62);

const styles = StyleSheet.create({
  row: { paddingVertical: sv(8), gap: s(14) },
  item: { alignItems: 'center', width: SIZE + s(8) },
  circle: {
    width: SIZE, height: SIZE, borderRadius: SIZE / 2, borderWidth: 1.5, borderColor: COLORS.borderMid,
    alignItems: 'center', justifyContent: 'center', overflow: 'hidden', backgroundColor: COLORS.darkCard,
  },
  addCircle: { borderStyle: 'dashed', borderColor: COLORS.goldBorderLight, backgroundColor: 'transparent' },
  cover: { width: SIZE, height: SIZE },
  title: { color: COLORS.textSecondary, fontSize: sf(11), marginTop: sv(5), maxWidth: SIZE + s(8) },
});
