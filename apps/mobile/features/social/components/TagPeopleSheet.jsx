import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';
import UserAvatar from '../../community/components/UserAvatar';
import { getCommunityErrorMessage } from '../../community/utils/communityErrors';
import { searchTaggablePeople } from '../services/postApi';
import { MAX_POST_TAGS, addTag, removeTag } from '../utils/postTags';
import { carouselAspect } from './MediaCarousel';
import TagLabel from './TagLabel';

const SEARCH_DEBOUNCE_MS = 250;

/**
 * Full-screen editor for photo tags (S20): swipe through the photos, tap a spot, pick a person.
 * Tap a label to remove it. Videos cannot be tagged. `photos`: [{ key, uri, isVideo, width, height }].
 * The photo box uses the same crop as the feed, so x/y match what others see.
 */
export default function TagPeopleSheet({ visible, photos, tags, onDone, onClose }) {
  const window = useWindowDimensions();
  const width = window.width;
  const height = Math.round(width / carouselAspect(photos));
  const [draft, setDraft] = useState(tags ?? []);
  const [index, setIndex] = useState(0);
  const [pending, setPending] = useState(null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState(null);
  const requestRef = useRef(0);

  useEffect(() => {
    if (!visible) return;
    setDraft(tags ?? []);
    setIndex(0);
    setPending(null);
    setQuery('');
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const requestId = ++requestRef.current;
    const term = query.trim().replace(/^@/, '');
    if (!pending || !/^[A-Za-z0-9_.]{1,30}$/.test(term)) {
      setResults([]);
      setSearching(false);
      return undefined;
    }
    setSearching(true);
    const timer = setTimeout(() => {
      searchTaggablePeople(term)
        .then((users) => { if (requestId === requestRef.current) { setResults(users); setError(null); } })
        .catch((err) => { if (requestId === requestRef.current) { setResults([]); setError(getCommunityErrorMessage(err, 'Suche fehlgeschlagen.')); } })
        .finally(() => { if (requestId === requestRef.current) setSearching(false); });
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [pending, query]);

  const photo = photos?.[index];

  const tapPhoto = useCallback((event) => {
    if (!photo || photo.isVideo) return;
    if (draft.length >= MAX_POST_TAGS) {
      setError(`Du kannst höchstens ${MAX_POST_TAGS} Personen markieren.`);
      return;
    }
    const { locationX, locationY } = event.nativeEvent;
    setPending({ key: photo.key, x: locationX / width, y: locationY / height });
    setQuery('');
    setError(null);
  }, [draft.length, height, photo, width]);

  const choose = useCallback((user) => {
    if (!pending || !user.canTag) return;
    setDraft((current) => addTag(current, { ...pending, userId: user.id, username: user.username }));
    setPending(null);
    setQuery('');
  }, [pending]);

  const onScroll = useCallback((event) => {
    const next = Math.round(event.nativeEvent.contentOffset.x / width);
    if (next !== index) { setIndex(next); setPending(null); }
  }, [index, width]);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} presentationStyle="fullScreen">
      <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <Pressable onPress={onClose} hitSlop={s(10)} accessibilityRole="button"><Text style={styles.cancel}>Abbrechen</Text></Pressable>
          <Text style={styles.title}>Personen markieren</Text>
          <Pressable onPress={() => onDone(draft)} hitSlop={s(10)} accessibilityRole="button"><Text style={styles.done}>Fertig</Text></Pressable>
        </View>

        <View style={{ width, height }}>
          <FlatList
            data={photos}
            keyExtractor={(item) => item.key}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            onScroll={onScroll}
            scrollEventThrottle={32}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => (
              <Pressable onPress={tapPhoto} style={{ width, height }} accessibilityLabel="Tippe, um eine Person zu markieren">
                {item.isVideo ? (
                  <View style={[styles.video, { width, height }]}>
                    <Ionicons name="videocam-outline" size={s(32)} color={COLORS.textDim} />
                    <Text style={styles.videoText}>Auf Videos kann man niemanden markieren.</Text>
                  </View>
                ) : (
                  <Image source={{ uri: item.uri }} style={[styles.fullImage, { width, height }]} resizeMode="contain" />
                )}
                {draft.filter((tag) => tag.key === item.key).map((tag) => (
                  <TagLabel
                    key={tag.userId}
                    username={tag.username}
                    x={tag.x}
                    y={tag.y}
                    boxWidth={width}
                    boxHeight={height}
                    removable
                    onPress={() => setDraft((current) => removeTag(current, tag.userId))}
                  />
                ))}
                {pending?.key === item.key ? (
                  <View pointerEvents="none" style={[styles.pendingDot, { left: pending.x * width - s(8), top: pending.y * height - s(8) }]} />
                ) : null}
              </Pressable>
            )}
          />
        </View>
        {photos?.length > 1 ? <Text style={styles.pageHint}>Foto {index + 1} von {photos.length} · wischen für weitere</Text> : null}

        {pending ? (
          <View style={styles.search}>
            <View style={styles.searchRow}>
              <Ionicons name="search" size={s(16)} color={COLORS.textDim} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder="Person suchen"
                placeholderTextColor={COLORS.textFaint}
                style={styles.searchInput}
                autoFocus
                autoCapitalize="none"
                autoCorrect={false}
              />
              {searching ? <ActivityIndicator color={COLORS.softGold} /> : null}
            </View>
            <ScrollView keyboardShouldPersistTaps="handled" style={styles.results}>
              {results.map((user) => (
                <Pressable
                  key={user.id}
                  onPress={() => choose(user)}
                  disabled={!user.canTag}
                  style={({ pressed }) => [styles.result, pressed && styles.pressed]}
                  accessibilityRole="button"
                  accessibilityLabel={user.canTag ? `@${user.username} markieren` : `@${user.username} erlaubt keine Markierungen`}
                >
                  <UserAvatar uri={user.avatarUrl} username={user.username} size={s(32)} />
                  <View style={styles.resultText}>
                    <Text style={[styles.resultName, !user.canTag && styles.muted]}>{user.username}</Text>
                    {!user.canTag ? <Text style={styles.resultHint}>Erlaubt keine Markierungen</Text> : null}
                  </View>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        ) : (
          <View style={styles.help}>
            <Text style={styles.helpText}>
              Tippe auf das Foto, um eine Person zu markieren. Tippe auf einen Namen, um die Markierung zu entfernen.
            </Text>
            <Text style={styles.helpCount}>{draft.length}/{MAX_POST_TAGS} markiert</Text>
          </View>
        )}
        {error ? <Text style={styles.error}>{error}</Text> : null}
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  // Pictures are never cropped: the whole image is shown, the rest is filled black.
  fullImage: { backgroundColor: '#000' },
  screen: { flex: 1, backgroundColor: COLORS.background },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: s(16), paddingVertical: sv(12) },
  cancel: { color: COLORS.textSecondary, fontSize: sf(15), fontWeight: '600' },
  title: { color: COLORS.textPrimary, fontSize: sf(16), fontWeight: '800' },
  done: { color: COLORS.gold, fontSize: sf(15), fontWeight: '800' },
  video: { alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.darkCard },
  videoText: { color: COLORS.textDim, fontSize: sf(13), marginTop: sv(8) },
  pendingDot: {
    position: 'absolute', width: s(16), height: s(16), borderRadius: s(8),
    borderWidth: 2, borderColor: COLORS.white, backgroundColor: 'rgba(231,201,138,0.8)',
  },
  pageHint: { color: COLORS.textFaint, fontSize: sf(11), textAlign: 'center', marginTop: sv(6) },
  search: { flex: 1, paddingHorizontal: s(14), paddingTop: sv(10) },
  searchRow: {
    flexDirection: 'row', alignItems: 'center', borderRadius: s(12), borderWidth: 1, borderColor: COLORS.goldBorder,
    paddingHorizontal: s(10), backgroundColor: COLORS.toolsCardSoft,
  },
  searchInput: { flex: 1, color: COLORS.white, fontSize: sf(15), paddingVertical: sv(9), marginLeft: s(8) },
  results: { marginTop: sv(6) },
  result: { flexDirection: 'row', alignItems: 'center', paddingVertical: sv(8) },
  pressed: { opacity: 0.7 },
  resultText: { marginLeft: s(10), flex: 1 },
  resultName: { color: COLORS.textPrimary, fontSize: sf(14), fontWeight: '700' },
  muted: { color: COLORS.textDim },
  resultHint: { color: COLORS.textFaint, fontSize: sf(11), marginTop: sv(1) },
  help: { paddingHorizontal: s(20), paddingTop: sv(16), alignItems: 'center' },
  helpText: { color: COLORS.textDim, fontSize: sf(13), lineHeight: sf(19), textAlign: 'center' },
  helpCount: { color: COLORS.textFaint, fontSize: sf(12), marginTop: sv(8) },
  error: { color: COLORS.errorLight, fontSize: sf(12), textAlign: 'center', paddingHorizontal: s(16), paddingBottom: sv(8) },
});
