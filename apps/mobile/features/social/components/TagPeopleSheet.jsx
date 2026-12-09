import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  FlatList,
  Image,
  Keyboard,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';
import UserAvatar from '../../community/components/UserAvatar';
import { getCommunityErrorMessage } from '../../community/utils/communityErrors';
import { searchTaggablePeople } from '../services/postApi';
import { MAX_POST_TAGS, addTag, moveTag, removeTag, tagSearchTerm } from '../utils/postTags';
import { carouselAspect } from './MediaCarousel';
import TagLabel from './TagLabel';

const SEARCH_DEBOUNCE_MS = 250;
// The photo never takes more than this share of the screen, so the help text stays visible.
const MAX_PHOTO_SHARE = 0.6;
// Inside a Modal the status bar inset can read 0 on some devices; never go below this on iOS.
const MIN_IOS_TOP_INSET = 47;

/** A tag label that can be dragged to another spot; a tap still removes it. */
function DraggableTag({ tag, boxWidth, boxHeight, onMove, onRemove }) {
  const offset = useRef(new Animated.ValueXY()).current;
  const pan = Gesture.Pan()
    .runOnJS(true)
    .minDistance(6)
    .onUpdate((event) => offset.setValue({ x: event.translationX, y: event.translationY }))
    .onEnd((event) => {
      onMove(tag.x + event.translationX / boxWidth, tag.y + event.translationY / boxHeight);
    })
    .onFinalize(() => offset.setValue({ x: 0, y: 0 }));

  return (
    <GestureDetector gesture={pan}>
      <Animated.View
        pointerEvents="box-none"
        style={[StyleSheet.absoluteFill, { transform: offset.getTranslateTransform() }]}
      >
        <TagLabel
          username={tag.username}
          x={tag.x}
          y={tag.y}
          boxWidth={boxWidth}
          boxHeight={boxHeight}
          removable
          onPress={onRemove}
        />
      </Animated.View>
    </GestureDetector>
  );
}

/**
 * Full-screen editor for photo tags (S20): swipe through the photos, tap a spot, pick a person.
 * Drag a label to move it, tap a label to remove it. Videos cannot be tagged.
 * `photos`: [{ key, uri, isVideo, width, height }]. The photo box keeps the feed's aspect, so
 * x/y match what others see.
 */
export default function TagPeopleSheet(props) {
  return (
    <Modal visible={props.visible} animationType="slide" onRequestClose={props.onClose} presentationStyle="fullScreen">
      {/* A Modal is its own native window: it needs its own safe-area and gesture roots. */}
      <SafeAreaProvider>
        <GestureHandlerRootView style={styles.root}>
          <TagPeopleContent {...props} />
        </GestureHandlerRootView>
      </SafeAreaProvider>
    </Modal>
  );
}

function TagPeopleContent({ visible, photos, tags, onDone, onClose }) {
  const window = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const topInset = Platform.OS === 'ios' ? Math.max(insets.top, MIN_IOS_TOP_INSET) : insets.top;
  // Same aspect as the feed's photo box (so x/y match), scaled down for tall photos.
  const aspect = carouselAspect(photos);
  const height = Math.min(Math.round(window.width / aspect), Math.round(window.height * MAX_PHOTO_SHARE));
  const width = Math.min(window.width, Math.round(height * aspect));
  const [draft, setDraft] = useState(tags ?? []);
  const [index, setIndex] = useState(0);
  const [pending, setPending] = useState(null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState(null);
  const requestRef = useRef(0);
  const listRef = useRef(null);

  useEffect(() => {
    if (!visible) return;
    setDraft(tags ?? []);
    setIndex(0);
    setPending(null);
    setQuery('');
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps

  // Suggestions appear from the first letter on (usernames start with what you type).
  useEffect(() => {
    const requestId = ++requestRef.current;
    const term = tagSearchTerm(query);
    if (!pending || !term) {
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

  const cancelSearch = useCallback(() => {
    Keyboard.dismiss();
    setPending(null);
    setQuery('');
  }, []);

  const choose = useCallback((user) => {
    if (!pending || !user.canTag) return;
    setDraft((current) => addTag(current, { ...pending, userId: user.id, username: user.username }));
    Keyboard.dismiss();
    setPending(null);
    setQuery('');
  }, [pending]);

  const onScroll = useCallback((event) => {
    const next = Math.round(event.nativeEvent.contentOffset.x / width);
    if (next !== index) { setIndex(next); setPending(null); }
  }, [index, width]);

  const term = tagSearchTerm(query);

  return (
    <View style={[styles.screen, { paddingTop: topInset, paddingBottom: insets.bottom }]}>
      <View style={styles.header}>
        <Pressable onPress={onClose} hitSlop={s(10)} accessibilityRole="button"><Text style={styles.cancel}>Abbrechen</Text></Pressable>
        <Text style={styles.title}>Personen markieren</Text>
        <Pressable onPress={() => { Keyboard.dismiss(); onDone(draft); }} hitSlop={s(10)} accessibilityRole="button">
          <Text style={styles.done}>Fertig</Text>
        </Pressable>
      </View>

      {pending ? (
        // While searching, the search sits at the top so the keyboard never covers what you type.
        <View style={styles.search}>
          <View style={styles.searchRow}>
            <Ionicons name="search" size={s(16)} color={COLORS.textDim} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Name eingeben …"
              placeholderTextColor={COLORS.textFaint}
              style={styles.searchInput}
              autoFocus
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="search"
              maxLength={31}
            />
            {searching ? <ActivityIndicator color={COLORS.softGold} /> : null}
            <Pressable onPress={cancelSearch} hitSlop={s(8)} accessibilityRole="button" accessibilityLabel="Suche schließen">
              <Ionicons name="close-circle" size={s(18)} color={COLORS.textDim} />
            </Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" style={styles.results}>
            {!term ? (
              <Text style={styles.searchHint}>Tippe die ersten Buchstaben des Nutzernamens, Vorschläge erscheinen sofort.</Text>
            ) : null}
            {results.map((user) => (
              <Pressable
                key={user.id}
                onPress={() => choose(user)}
                disabled={!user.canTag}
                style={({ pressed }) => [styles.result, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel={user.canTag ? `@${user.username} markieren` : `@${user.username} erlaubt keine Markierungen`}
              >
                <UserAvatar uri={user.avatarUrl} username={user.username} size={s(36)} />
                <View style={styles.resultText}>
                  <Text style={[styles.resultName, !user.canTag && styles.muted]}>{user.username}</Text>
                  {!user.canTag ? <Text style={styles.resultHint}>Erlaubt keine Markierungen</Text> : null}
                </View>
              </Pressable>
            ))}
            {term && !searching && results.length === 0 && !error ? (
              <Text style={styles.searchHint}>Niemand mit „{term}“ gefunden.</Text>
            ) : null}
          </ScrollView>
        </View>
      ) : (
        <>
          <View style={[styles.photoBox, { width, height }]}>
            <FlatList
              ref={listRef}
              data={photos}
              keyExtractor={(item) => item.key}
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              onScroll={onScroll}
              scrollEventThrottle={32}
              initialScrollIndex={index}
              getItemLayout={(_data, itemIndex) => ({ length: width, offset: width * itemIndex, index: itemIndex })}
              keyboardShouldPersistTaps="handled"
              renderItem={({ item }) => (
                <View style={{ width, height }}>
                  <Pressable onPress={tapPhoto} style={StyleSheet.absoluteFill} accessibilityLabel="Tippe, um eine Person zu markieren">
                    {item.isVideo ? (
                      <View style={[styles.video, { width, height }]}>
                        <Ionicons name="videocam-outline" size={s(32)} color={COLORS.textDim} />
                        <Text style={styles.videoText}>Auf Videos kann man niemanden markieren.</Text>
                      </View>
                    ) : (
                      <Image source={{ uri: item.uri }} style={[styles.fullImage, { width, height }]} resizeMode="contain" />
                    )}
                  </Pressable>
                  {draft.filter((tag) => tag.key === item.key).map((tag) => (
                    <DraggableTag
                      key={tag.userId}
                      tag={tag}
                      boxWidth={width}
                      boxHeight={height}
                      onMove={(x, y) => setDraft((current) => moveTag(current, tag.userId, x, y))}
                      onRemove={() => setDraft((current) => removeTag(current, tag.userId))}
                    />
                  ))}
                </View>
              )}
            />
          </View>
          {photos?.length > 1 ? <Text style={styles.pageHint}>Foto {index + 1} von {photos.length} · wischen für weitere</Text> : null}
          <View style={styles.help}>
            <Text style={styles.helpText}>
              Tippe auf das Foto, um eine Person zu markieren. Ziehe einen Namen, um ihn zu verschieben, tippe darauf, um ihn zu entfernen.
            </Text>
            <Text style={styles.helpCount}>{draft.length}/{MAX_POST_TAGS} markiert</Text>
          </View>
        </>
      )}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  // Pictures are never cropped: the whole image is shown, the rest is filled black.
  fullImage: { backgroundColor: '#000' },
  screen: { flex: 1, backgroundColor: COLORS.background },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: s(16), paddingVertical: sv(12) },
  cancel: { color: COLORS.textSecondary, fontSize: sf(15), fontWeight: '600' },
  title: { color: COLORS.textPrimary, fontSize: sf(16), fontWeight: '800' },
  done: { color: COLORS.gold, fontSize: sf(15), fontWeight: '800' },
  photoBox: { backgroundColor: '#000', alignSelf: 'center' },
  video: { alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.darkCard },
  videoText: { color: COLORS.textDim, fontSize: sf(13), marginTop: sv(8) },
  pageHint: { color: COLORS.textFaint, fontSize: sf(11), textAlign: 'center', marginTop: sv(6) },
  search: { flex: 1, paddingHorizontal: s(14), paddingTop: sv(4) },
  searchRow: {
    flexDirection: 'row', alignItems: 'center', gap: s(8), borderRadius: s(12), borderWidth: 1, borderColor: COLORS.goldBorder,
    paddingHorizontal: s(10), backgroundColor: COLORS.toolsCardSoft,
  },
  searchInput: { flex: 1, color: COLORS.white, fontSize: sf(15), paddingVertical: sv(10) },
  searchHint: { color: COLORS.textDim, fontSize: sf(13), textAlign: 'center', marginTop: sv(14), paddingHorizontal: s(12) },
  results: { marginTop: sv(6) },
  result: { flexDirection: 'row', alignItems: 'center', paddingVertical: sv(8) },
  pressed: { opacity: 0.7 },
  resultText: { marginLeft: s(10), flex: 1 },
  resultName: { color: COLORS.textPrimary, fontSize: sf(15), fontWeight: '700' },
  muted: { color: COLORS.textDim },
  resultHint: { color: COLORS.textFaint, fontSize: sf(11), marginTop: sv(1) },
  help: { paddingHorizontal: s(20), paddingTop: sv(16), alignItems: 'center' },
  helpText: { color: COLORS.textDim, fontSize: sf(13), lineHeight: sf(19), textAlign: 'center' },
  helpCount: { color: COLORS.textFaint, fontSize: sf(12), marginTop: sv(8) },
  error: { color: COLORS.errorLight, fontSize: sf(12), textAlign: 'center', paddingHorizontal: s(16), paddingBottom: sv(8) },
});
