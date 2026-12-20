import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';

import ToolStateCard from '../../../components/ui/ToolStateCard';
import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';
import CommunityTopBar from '../../community/components/CommunityTopBar';
import ErrorBanner from '../../community/components/ErrorBanner';
import PillButton from '../../community/components/PillButton';
import { useCurrentUserId } from '../../community/hooks/useCurrentUserId';
import { getCommunityErrorMessage } from '../../community/utils/communityErrors';
import { communityStyles } from '../../community/styles/communityStyles';
import { parseTimestamp } from '../services/postNormalizers';
import { createHighlight, getStoryArchive, getUserHighlights, updateHighlight } from '../services/storyApi';
import { MAX_HIGHLIGHT_TITLE, toggleSelection } from '../utils/storyState';

const COLUMNS = 3;
const GAP = 2;

/**
 * Your story archive (S13): every story you posted, also after 24 h. Select stories to start a
 * highlight or add them to an existing one. Only you see the archive.
 */
export default function StoryArchiveScreen() {
  const params = useLocalSearchParams();
  const preselect = typeof params.preselect === 'string' ? params.preselect : null;
  const currentUserId = useCurrentUserId();
  const { width } = useWindowDimensions();
  const tile = Math.floor((width - GAP * (COLUMNS - 1)) / COLUMNS);
  const [stories, setStories] = useState([]);
  const [cursor, setCursor] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selected, setSelected] = useState(preselect ? [preselect] : []);
  const [titleOpen, setTitleOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async (nextCursor = null) => {
    setLoading(true);
    setError(null);
    try {
      const page = await getStoryArchive(nextCursor);
      setStories((current) => (nextCursor ? [...current, ...page.stories.filter((item) => !current.some((old) => old.id === item.id))] : page.stories));
      setCursor(page.nextCursor);
    } catch (err) {
      setError(getCommunityErrorMessage(err, 'Das Archiv konnte nicht geladen werden.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const create = useCallback(async () => {
    const value = title.trim();
    if (!value || selected.length === 0 || saving) return;
    setSaving(true);
    try {
      await createHighlight({ title: value, storyIds: selected });
      setTitleOpen(false);
      router.back();
    } catch (err) {
      Alert.alert('Fehler', getCommunityErrorMessage(err, 'Das Highlight konnte nicht erstellt werden.'));
    } finally {
      setSaving(false);
    }
  }, [saving, selected, title]);

  const addToExisting = useCallback(async () => {
    if (!currentUserId || selected.length === 0) return;
    try {
      const highlights = await getUserHighlights(currentUserId);
      if (highlights.length === 0) { setTitleOpen(true); return; }
      Alert.alert('Zu Highlight hinzufügen', undefined, [
        ...highlights.slice(0, 8).map((highlight) => ({
          text: highlight.title,
          onPress: async () => {
            try {
              await updateHighlight(highlight.id, { addStoryIds: selected });
              router.back();
            } catch (err) {
              Alert.alert('Fehler', getCommunityErrorMessage(err, 'Die Stories konnten nicht hinzugefügt werden.'));
            }
          },
        })),
        { text: 'Neues Highlight', onPress: () => setTitleOpen(true) },
        { text: 'Abbrechen', style: 'cancel' },
      ]);
    } catch (err) {
      Alert.alert('Fehler', getCommunityErrorMessage(err, 'Highlights konnten nicht geladen werden.'));
    }
  }, [currentUserId, selected]);

  return (
    <SafeAreaView style={communityStyles.screen} edges={['top', 'bottom']}>
      <CommunityTopBar
        backLabel="Zurück"
        onBack={() => router.back()}
        right={selected.length > 0 ? <PillButton label={`Weiter (${selected.length})`} onPress={addToExisting} /> : null}
      />
      <FlatList
        data={stories}
        keyExtractor={(item) => item.id}
        numColumns={COLUMNS}
        columnWrapperStyle={{ gap: GAP }}
        contentContainerStyle={{ gap: GAP, paddingBottom: sv(40) }}
        ListHeaderComponent={(
          <View style={styles.header}>
            <Text style={communityStyles.title}>Story-Archiv</Text>
            <Text style={communityStyles.hint}>Nur du siehst dein Archiv. Wähle Stories aus, um sie als Highlight auf deinem Profil zu zeigen.</Text>
            <ErrorBanner message={error} />
          </View>
        )}
        onEndReached={() => { if (cursor && !loading) void load(cursor); }}
        onEndReachedThreshold={0.4}
        renderItem={({ item }) => {
          const order = selected.indexOf(item.id);
          const date = parseTimestamp(item.createdAt);
          return (
            <Pressable
              onPress={() => setSelected((list) => toggleSelection(list, item.id))}
              style={{ width: tile, height: tile * 1.6 }}
              accessibilityRole="button"
              accessibilityState={{ selected: order >= 0 }}
            >
              {item.media.thumbUrl ? <Image source={{ uri: item.media.thumbUrl }} style={StyleSheet.absoluteFill} /> : <View style={[StyleSheet.absoluteFill, styles.placeholder]} />}
              {item.media.kind === 'video' ? <Ionicons name="play" size={s(14)} color={COLORS.white} style={styles.kind} /> : null}
              {item.status === 'pending_review' ? <Ionicons name="time-outline" size={s(14)} color={COLORS.softGold} style={styles.kind} /> : null}
              {date ? <Text style={styles.date}>{date.toLocaleDateString('de-DE', { day: 'numeric', month: 'short' })}</Text> : null}
              <View style={[styles.check, order >= 0 && styles.checkActive]}>
                {order >= 0 ? <Text style={styles.checkText}>{order + 1}</Text> : null}
              </View>
            </Pressable>
          );
        }}
        ListEmptyComponent={!loading && !error ? (
          <View style={styles.header}>
            <ToolStateCard icon="albums-outline" title="Noch keine Stories" subtitle="Deine Stories landen nach dem Teilen automatisch hier." />
          </View>
        ) : null}
        ListFooterComponent={loading ? <ActivityIndicator color={COLORS.softGold} style={{ marginVertical: 16 }} /> : null}
      />

      <Modal visible={titleOpen} transparent animationType="fade" onRequestClose={() => setTitleOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modal}>
            <Text style={styles.modalTitle}>Neues Highlight</Text>
            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder="Name, z. B. Gym"
              placeholderTextColor={COLORS.textFaint}
              maxLength={MAX_HIGHLIGHT_TITLE}
              autoFocus
              style={styles.input}
              onSubmitEditing={create}
            />
            <View style={styles.modalActions}>
              <Pressable onPress={() => setTitleOpen(false)} style={styles.modalButton} accessibilityRole="button">
                <Text style={styles.modalCancel}>Abbrechen</Text>
              </Pressable>
              <PillButton label="Erstellen" busy={saving} disabled={!title.trim()} onPress={create} />
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: s(16), paddingBottom: sv(10) },
  placeholder: { backgroundColor: COLORS.darkCard },
  kind: { position: 'absolute', top: s(6), right: s(6) },
  date: { position: 'absolute', left: s(6), bottom: s(6), color: COLORS.white, fontSize: sf(11), fontWeight: '800', textShadowColor: 'rgba(0,0,0,0.7)', textShadowRadius: 3 },
  check: {
    position: 'absolute', top: s(6), left: s(6), width: s(22), height: s(22), borderRadius: s(11),
    borderWidth: 2, borderColor: COLORS.white, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.3)',
  },
  checkActive: { backgroundColor: COLORS.gold, borderColor: COLORS.gold },
  checkText: { color: COLORS.background, fontSize: sf(11), fontWeight: '900' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', padding: s(24) },
  modal: { backgroundColor: COLORS.darkCard2, borderRadius: s(18), padding: s(18), borderWidth: 1, borderColor: COLORS.borderSubtle },
  modalTitle: { color: COLORS.textPrimary, fontSize: sf(17), fontWeight: '900', marginBottom: sv(12) },
  input: { color: COLORS.textPrimary, fontSize: sf(15), borderWidth: 1, borderColor: COLORS.borderMid, borderRadius: s(12), paddingHorizontal: s(12), paddingVertical: sv(10) },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: s(14), marginTop: sv(16) },
  modalButton: { padding: s(6) },
  modalCancel: { color: COLORS.textDim, fontSize: sf(14), fontWeight: '700' },
});
