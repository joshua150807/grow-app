import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import { getGifs } from '../services/conversationApi';
import { GIF_SEARCH_DELAY_MS, appendGifs, splitGifColumns } from '../utils/chatGifs';
import { getCommunityErrorMessage } from '../utils/communityErrors';
import SegmentedControl from './SegmentedControl';
import SearchPill from './ui/SearchPill';

const SEGMENTS = [
  { key: 'gif', label: 'GIFs' },
  { key: 'sticker', label: 'Sticker' },
];
const GAP = s(6);
const LOAD_MORE_DISTANCE = 600;

function GifTile({ item, height, width, onPress }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    <Pressable
      onPress={() => onPress(item)}
      style={({ pressed }) => [styles.tile, item.type === 'sticker' && styles.stickerTile, { width, height }, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={item.title ? `${item.type === 'sticker' ? 'Sticker' : 'GIF'}: ${item.title}` : item.type === 'sticker' ? 'Sticker senden' : 'GIF senden'}
    >
      <Image
        source={{ uri: item.previewUrl }}
        style={{ width, height }}
        resizeMode={item.type === 'sticker' ? 'contain' : 'cover'}
        onError={() => setFailed(true)}
      />
    </Pressable>
  );
}

/**
 * B6: GIF and sticker picker of the chat (GIPHY). Empty search shows trending, typing searches
 * after a short pause; scrolling down loads the next page. Tapping an item sends it right away
 * (`onSelect(item)`) and closes the sheet. GIPHY requires the "Powered by GIPHY" note.
 */
export default function GifPicker({ visible, onClose, onSelect }) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [type, setType] = useState('gif');
  const [query, setQuery] = useState('');
  const [items, setItems] = useState([]);
  const [nextCursor, setNextCursor] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const requestRef = useRef(0);
  const loadingMoreRef = useRef(false);

  const load = useCallback(async (nextType, nextQuery, cursor = null) => {
    const requestId = cursor ? requestRef.current : ++requestRef.current;
    if (!cursor) {
      setLoading(true);
      setError(null);
    }
    try {
      const page = await getGifs({ type: nextType, q: nextQuery, cursor });
      if (requestId !== requestRef.current) return;
      setItems((current) => (cursor ? appendGifs(current, page.gifs) : appendGifs([], page.gifs)));
      setNextCursor(page.nextCursor);
    } catch (loadError) {
      if (requestId !== requestRef.current) return;
      if (!cursor) {
        setItems([]);
        setNextCursor(null);
        setError(getCommunityErrorMessage(loadError, 'GIFs konnten nicht geladen werden.'));
      }
    } finally {
      if (requestId === requestRef.current) setLoading(false);
    }
  }, []);

  // New tab or search text: reload after a short pause (immediately for trending).
  useEffect(() => {
    if (!visible) return undefined;
    const delay = query.trim() ? GIF_SEARCH_DELAY_MS : 0;
    const timer = setTimeout(() => load(type, query), delay);
    return () => clearTimeout(timer);
  }, [visible, type, query, load]);

  // Closing resets the search so the next opening starts with trending GIFs.
  useEffect(() => {
    if (visible) return;
    requestRef.current += 1;
    setQuery('');
    setItems([]);
    setNextCursor(null);
    setError(null);
  }, [visible]);

  const loadMore = async () => {
    if (!nextCursor || loading || loadingMoreRef.current) return;
    loadingMoreRef.current = true;
    try {
      await load(type, query, nextCursor);
    } finally {
      loadingMoreRef.current = false;
    }
  };

  const handleScroll = ({ nativeEvent }) => {
    const { contentOffset, contentSize, layoutMeasurement } = nativeEvent;
    if (contentSize.height - contentOffset.y - layoutMeasurement.height < LOAD_MORE_DISTANCE) loadMore();
  };

  const choose = (item) => {
    onSelect?.(item);
    onClose?.();
  };

  if (!visible) return null;
  const sheetWidth = Math.min(width, 640);
  const columnWidth = Math.floor((sheetWidth - s(16) * 2 - GAP) / 2);
  const columns = splitGifColumns(items, columnWidth);
  const searching = Boolean(query.trim());

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Schließen" />
        <View style={[styles.sheet, { height: Math.round(height * 0.75), paddingBottom: insets.bottom + sv(8) }]}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <SegmentedControl segments={SEGMENTS} value={type} onChange={setType} size="sm" style={styles.segments} />
            <Pressable onPress={onClose} hitSlop={s(10)} accessibilityRole="button" accessibilityLabel="Schließen">
              <Ionicons name="close" size={s(24)} color="#B8B0BE" />
            </Pressable>
          </View>
          <SearchPill
            value={query}
            onChangeText={setQuery}
            placeholder={type === 'sticker' ? 'Sticker suchen' : 'GIFs suchen'}
            loading={loading && searching}
            maxLength={50}
            style={styles.search}
          />
          <ScrollView
            style={styles.flex}
            contentContainerStyle={styles.grid}
            onScroll={handleScroll}
            scrollEventThrottle={200}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
          >
            {error ? (
              <View style={styles.state}>
                <Ionicons name="cloud-offline-outline" size={s(30)} color={COLORS.textDim} />
                <Text style={styles.stateText}>{error}</Text>
                <Pressable onPress={() => load(type, query)} style={({ pressed }) => [styles.retry, pressed && styles.pressed]} accessibilityRole="button">
                  <Text style={styles.retryText}>Erneut versuchen</Text>
                </Pressable>
              </View>
            ) : loading && !items.length ? (
              <View style={styles.state}><ActivityIndicator color={COLORS.gold} /></View>
            ) : !items.length ? (
              <View style={styles.state}>
                <Ionicons name="search-outline" size={s(30)} color={COLORS.textDim} />
                <Text style={styles.stateText}>{searching ? 'Nichts gefunden. Versuch einen anderen Begriff.' : 'Gerade keine GIFs verfügbar.'}</Text>
              </View>
            ) : (
              <View style={styles.columns}>
                {columns.map((column, index) => (
                  <View key={index} style={[styles.column, { width: columnWidth }]}>
                    {column.map(({ item, height: tileHeight }) => (
                      <GifTile key={item.id} item={item} width={columnWidth} height={tileHeight} onPress={choose} />
                    ))}
                  </View>
                ))}
              </View>
            )}
            {items.length && nextCursor ? <ActivityIndicator style={styles.more} color={COLORS.gold} /> : null}
          </ScrollView>
          <Text style={styles.attribution} accessibilityRole="text">Powered by GIPHY</Text>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  backdrop: { flex: 1, backgroundColor: 'rgba(4,2,6,0.55)' },
  sheet: {
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
    borderTopLeftRadius: s(24),
    borderTopRightRadius: s(24),
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: 'rgba(231,201,138,0.35)',
    backgroundColor: '#140E19',
    paddingTop: sv(8),
  },
  handle: {
    alignSelf: 'center',
    width: s(40),
    height: sv(4),
    borderRadius: s(2),
    backgroundColor: 'rgba(255,255,255,0.22)',
    marginBottom: sv(10),
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: s(16),
    gap: s(12),
  },
  segments: { flex: 1 },
  search: { marginHorizontal: s(16), marginTop: sv(12), marginBottom: sv(10) },
  grid: { paddingHorizontal: s(16), paddingBottom: sv(12), flexGrow: 1 },
  columns: { flexDirection: 'row', justifyContent: 'space-between' },
  column: { gap: GAP },
  tile: {
    borderRadius: s(10),
    overflow: 'hidden',
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  stickerTile: { backgroundColor: 'rgba(255,255,255,0.03)' },
  state: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: sv(48),
    paddingHorizontal: s(24),
    gap: sv(10),
  },
  stateText: { color: COLORS.textDim, fontSize: sf(14), textAlign: 'center' },
  retry: {
    paddingHorizontal: s(16),
    paddingVertical: sv(8),
    borderRadius: s(16),
    borderWidth: 1,
    borderColor: 'rgba(231,201,138,0.5)',
  },
  retryText: { color: COLORS.gold, fontSize: sf(14), fontWeight: '600' },
  more: { marginVertical: sv(14) },
  attribution: {
    color: '#9C94A3',
    fontSize: sf(11),
    fontWeight: '600',
    letterSpacing: 0.4,
    textAlign: 'center',
    paddingTop: sv(6),
  },
  pressed: { opacity: 0.7 },
});
