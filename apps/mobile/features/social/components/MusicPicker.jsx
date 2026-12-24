import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';
import { listMusic, listMusicGenres } from '../services/musicApi';
import { playClip, stopClip, useMusicPlayerState } from '../services/musicPlayer';
import {
  CLIP_LENGTHS,
  DEFAULT_CLIP_MS,
  clampClipStart,
  clipLength,
  createSelection,
  formatMs,
  resampleWaveform,
  suggestedStart,
} from '../utils/music';

const PREVIEW_KEY = 'music-picker';
const PREVIEW_MS = 15_000;
const BARS_PER_WINDOW = 30;
const MAX_BARS = 900;
const SEARCH_DELAY_MS = 300;

/**
 * S17c: music library for stories and posts. Step 1: search, "Beliebt"/"Neu", genres; the play
 * button plays a preview. Step 2: choose the part (5/10/15 s) on the waveform; it plays in a loop.
 * `onDone(selection)` with { trackId, title, artist, url, startMs, durationMs }.
 */
export default function MusicPicker({ visible, onClose, onDone, initial = null }) {
  const insets = useSafeAreaInsets();
  const [track, setTrack] = useState(null);

  useEffect(() => {
    if (!visible) {
      stopClip(PREVIEW_KEY);
      setTrack(null);
    }
  }, [visible]);

  useEffect(() => () => stopClip(PREVIEW_KEY), []);

  const close = useCallback(() => {
    stopClip(PREVIEW_KEY);
    onClose?.();
  }, [onClose]);

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={track ? () => setTrack(null) : close}>
      <View style={[styles.screen, { paddingTop: insets.top + sv(8), paddingBottom: insets.bottom + sv(8) }]}>
        {track ? (
          <ClipStep
            track={track}
            initial={initial?.trackId === track.id ? initial : null}
            onBack={() => { stopClip(PREVIEW_KEY); setTrack(null); }}
            onDone={(selection) => { stopClip(PREVIEW_KEY); onDone?.(selection); }}
          />
        ) : (
          <LibraryStep onClose={close} onPick={(item) => { stopClip(PREVIEW_KEY); setTrack(item); }} />
        )}
      </View>
    </Modal>
  );
}

function LibraryStep({ onClose, onPick }) {
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('popular');
  const [genre, setGenre] = useState(null);
  const [genres, setGenres] = useState([]);
  const [tracks, setTracks] = useState([]);
  const [nextOffset, setNextOffset] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(null);
  const [previewId, setPreviewId] = useState(null);
  const player = useMusicPlayerState();
  const requestRef = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => setSearch(query.trim()), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    let alive = true;
    listMusicGenres().then((list) => { if (alive) setGenres(list); }).catch(() => null);
    return () => { alive = false; };
  }, []);

  const load = useCallback(async (offset) => {
    const request = ++requestRef.current;
    if (offset === 0) { setLoading(true); setError(null); } else setLoadingMore(true);
    try {
      const page = await listMusic({ query: search, genre, sort, offset });
      if (request !== requestRef.current) return;
      setTracks((current) => (offset === 0 ? page.tracks : [...current, ...page.tracks.filter((item) => !current.some((known) => known.id === item.id))]));
      setNextOffset(page.nextOffset);
    } catch (err) {
      if (request !== requestRef.current) return;
      if (offset === 0) {
        setTracks([]);
        setError(err?.status === 404 ? 'Musik ist gerade nicht verfügbar.' : 'Die Musik konnte nicht geladen werden.');
      }
    } finally {
      if (request === requestRef.current) {
        setLoading(false);
        setLoadingMore(false);
      }
    }
  }, [genre, search, sort]);

  useEffect(() => { void load(0); }, [load]);

  const togglePreview = useCallback((item) => {
    if (previewId === item.id && player.key === PREVIEW_KEY && player.playing) {
      stopClip(PREVIEW_KEY);
      setPreviewId(null);
      return;
    }
    setPreviewId(item.id);
    const length = clipLength(PREVIEW_MS, item.durationMs);
    void playClip({ key: PREVIEW_KEY, url: item.url, startMs: suggestedStart(item, length), durationMs: length, place: 'editor' });
  }, [player.key, player.playing, previewId]);

  const renderTrack = useCallback(({ item }) => {
    const active = previewId === item.id && player.key === PREVIEW_KEY && player.playing;
    return (
      <Pressable
        onPress={() => onPick(item)}
        style={({ pressed }) => [styles.row, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={`${item.title} von ${item.artist} auswählen`}
      >
        <Pressable
          onPress={() => togglePreview(item)}
          hitSlop={s(6)}
          style={[styles.play, active && styles.playActive]}
          accessibilityRole="button"
          accessibilityLabel={active ? 'Vorschau stoppen' : 'Vorschau abspielen'}
        >
          {active && player.loading ? <ActivityIndicator size="small" color={COLORS.background} /> : (
            <Ionicons name={active ? 'pause' : 'play'} size={s(18)} color={active ? COLORS.background : COLORS.gold} />
          )}
        </Pressable>
        <View style={styles.rowText}>
          <Text style={styles.rowTitle} numberOfLines={1}>{item.title}</Text>
          <Text style={styles.rowMeta} numberOfLines={1}>{[item.artist, formatMs(item.durationMs)].filter(Boolean).join(' · ')}</Text>
        </View>
        <Ionicons name="add-circle-outline" size={s(24)} color={COLORS.softGold} />
      </Pressable>
    );
  }, [onPick, player.key, player.loading, player.playing, previewId, togglePreview]);

  return (
    <>
      <View style={styles.header}>
        <Pressable onPress={onClose} hitSlop={s(10)} accessibilityRole="button" accessibilityLabel="Schließen">
          <Ionicons name="close" size={s(26)} color={COLORS.white} />
        </Pressable>
        <Text style={styles.headerTitle}>Musik</Text>
        <View style={styles.headerSpacer} />
      </View>

      <View style={styles.search}>
        <Ionicons name="search" size={s(16)} color="rgba(255,255,255,0.6)" />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Songs oder Künstler suchen"
          placeholderTextColor="rgba(255,255,255,0.5)"
          style={styles.searchInput}
          autoCorrect={false}
          returnKeyType="search"
          maxLength={60}
          accessibilityLabel="Musik suchen"
        />
        {query ? (
          <Pressable onPress={() => setQuery('')} hitSlop={s(8)} accessibilityRole="button" accessibilityLabel="Suche löschen">
            <Ionicons name="close-circle" size={s(16)} color="rgba(255,255,255,0.6)" />
          </Pressable>
        ) : null}
      </View>

      <View style={styles.tabs}>
        {[['popular', 'Beliebt'], ['new', 'Neu']].map(([value, label]) => (
          <Pressable key={value} onPress={() => setSort(value)} style={[styles.tab, sort === value && styles.tabActive]} accessibilityRole="tab" accessibilityState={{ selected: sort === value }}>
            <Text style={[styles.tabText, sort === value && styles.tabTextActive]}>{label}</Text>
          </Pressable>
        ))}
      </View>

      {genres.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.genres} style={styles.genreBar} keyboardShouldPersistTaps="handled">
          {[{ genre: null, label: 'Alle' }, ...genres].map((item) => (
            <Pressable
              key={item.genre ?? 'all'}
              onPress={() => setGenre(item.genre)}
              style={[styles.genre, genre === item.genre && styles.genreActive]}
              accessibilityRole="button"
              accessibilityState={{ selected: genre === item.genre }}
            >
              <Text style={[styles.genreText, genre === item.genre && styles.genreTextActive]}>{item.label}</Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}

      {loading ? (
        <View style={styles.center}><ActivityIndicator color={COLORS.softGold} /></View>
      ) : error ? (
        <View style={styles.center}>
          <Text style={styles.emptyText}>{error}</Text>
          <Pressable onPress={() => load(0)} style={styles.retry} accessibilityRole="button"><Text style={styles.retryText}>Erneut versuchen</Text></Pressable>
        </View>
      ) : (
        <FlatList
          data={tracks}
          keyExtractor={(item) => item.id}
          renderItem={renderTrack}
          keyboardShouldPersistTaps="handled"
          onEndReachedThreshold={0.4}
          onEndReached={() => { if (nextOffset !== null && !loadingMore) void load(nextOffset); }}
          ListEmptyComponent={<View style={styles.center}><Text style={styles.emptyText}>{search ? 'Keine Songs gefunden.' : 'Noch keine Musik in der Bibliothek.'}</Text></View>}
          ListFooterComponent={loadingMore ? <ActivityIndicator style={styles.footer} color={COLORS.softGold} /> : null}
        />
      )}
    </>
  );
}

function ClipStep({ track, initial, onBack, onDone }) {
  const { width } = useWindowDimensions();
  const [length, setLength] = useState(() => clipLength(initial?.durationMs ?? DEFAULT_CLIP_MS, track.durationMs));
  const [startMs, setStartMs] = useState(() => (initial ? clampClipStart(initial.startMs, clipLength(initial.durationMs, track.durationMs), track.durationMs) : suggestedStart(track, clipLength(DEFAULT_CLIP_MS, track.durationMs))));
  const scrollRef = useRef(null);
  const windowWidth = Math.round(width * 0.62);
  const side = Math.round((width - windowWidth) / 2);
  const totalWidth = Math.max(windowWidth, Math.round((track.durationMs / length) * windowWidth));
  const barCount = Math.min(MAX_BARS, Math.max(BARS_PER_WINDOW, Math.round((track.durationMs / length) * BARS_PER_WINDOW)));
  const bars = useMemo(() => resampleWaveform(track.waveform, barCount), [barCount, track.waveform]);
  const barWidth = totalWidth / barCount;
  const scrollable = track.durationMs > length;
  const lengths = CLIP_LENGTHS.filter((value) => value <= track.durationMs);

  const play = useCallback((from, size) => {
    void playClip({ key: PREVIEW_KEY, url: track.url, startMs: from, durationMs: size, place: 'editor' });
  }, [track.url]);

  // Start position on the waveform, and play the clip whenever start or length change.
  useEffect(() => {
    const x = (startMs / track.durationMs) * totalWidth;
    scrollRef.current?.scrollTo({ x, animated: false });
    play(startMs, length);
    // Only when the length changes (the scroll sets the start itself).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [length]);

  const startFromOffset = useCallback((x) => clampClipStart((x / totalWidth) * track.durationMs, length, track.durationMs), [length, totalWidth, track.durationMs]);

  const onScroll = useCallback((event) => {
    setStartMs(startFromOffset(event.nativeEvent.contentOffset.x));
  }, [startFromOffset]);

  const settle = useCallback((event) => {
    const next = startFromOffset(event.nativeEvent.contentOffset.x);
    setStartMs(next);
    play(next, length);
  }, [length, play, startFromOffset]);

  const changeLength = useCallback((value) => {
    const next = clipLength(value, track.durationMs);
    setStartMs((current) => clampClipStart(current, next, track.durationMs));
    setLength(next);
  }, [track.durationMs]);

  return (
    <>
      <View style={styles.header}>
        <Pressable onPress={onBack} hitSlop={s(10)} accessibilityRole="button" accessibilityLabel="Zurück zur Liste">
          <Ionicons name="chevron-back" size={s(26)} color={COLORS.white} />
        </Pressable>
        <Text style={styles.headerTitle}>Ausschnitt wählen</Text>
        <Pressable
          onPress={() => onDone(createSelection(track, startMs, length))}
          hitSlop={s(10)}
          style={styles.done}
          accessibilityRole="button"
          accessibilityLabel="Musik übernehmen"
        >
          <Text style={styles.doneText}>Fertig</Text>
        </Pressable>
      </View>

      <View style={styles.clipInfo}>
        <View style={styles.cover}><Ionicons name="musical-notes" size={s(34)} color={COLORS.background} /></View>
        <Text style={styles.clipTitle} numberOfLines={2}>{track.title}</Text>
        {track.artist ? <Text style={styles.clipArtist} numberOfLines={1}>{track.artist}</Text> : null}
      </View>

      <View style={styles.lengths}>
        {lengths.map((value) => (
          <Pressable
            key={value}
            onPress={() => changeLength(value)}
            style={[styles.length, length === value && styles.lengthActive]}
            accessibilityRole="button"
            accessibilityState={{ selected: length === value }}
            accessibilityLabel={`${value / 1000} Sekunden`}
          >
            <Text style={[styles.lengthText, length === value && styles.lengthTextActive]}>{value / 1000} s</Text>
          </Pressable>
        ))}
      </View>

      <Text style={styles.range}>{formatMs(startMs)} – {formatMs(startMs + length)}</Text>

      <View style={styles.waveArea}>
        <ScrollView
          ref={scrollRef}
          horizontal
          scrollEnabled={scrollable}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: side }}
          onScroll={onScroll}
          scrollEventThrottle={32}
          onScrollEndDrag={settle}
          onMomentumScrollEnd={settle}
          decelerationRate="fast"
          accessibilityLabel="Ausschnitt verschieben"
        >
          <View style={[styles.wave, { width: totalWidth }]}>
            {bars.map((value, index) => (
              <View key={index} style={[styles.waveBar, { width: Math.max(1, barWidth * 0.6), marginRight: Math.max(0.5, barWidth * 0.4), height: `${Math.max(8, value)}%` }]} />
            ))}
          </View>
        </ScrollView>
        <View pointerEvents="none" style={[styles.window, { left: side, width: windowWidth }]} />
      </View>
      <Text style={styles.hint}>{scrollable ? 'Wische über die Wellenform, um den Ausschnitt zu verschieben.' : 'Der ganze Song wird verwendet.'}</Text>
      {track.attribution ? <Text style={styles.attribution}>{track.attribution}</Text> : null}
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background },
  pressed: { opacity: 0.7 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: s(16), paddingBottom: sv(10) },
  headerTitle: { color: COLORS.white, fontSize: sf(17), fontWeight: '800' },
  headerSpacer: { width: s(26) },
  done: { paddingHorizontal: s(12), paddingVertical: sv(6), borderRadius: s(16), backgroundColor: COLORS.gold },
  doneText: { color: COLORS.background, fontWeight: '800', fontSize: sf(14) },
  search: { flexDirection: 'row', alignItems: 'center', gap: s(8), marginHorizontal: s(16), paddingHorizontal: s(12), height: sv(40), borderRadius: s(12), backgroundColor: 'rgba(255,255,255,0.08)' },
  searchInput: { flex: 1, color: COLORS.white, fontSize: sf(15), paddingVertical: 0 },
  tabs: { flexDirection: 'row', marginHorizontal: s(16), marginTop: sv(12), gap: s(8) },
  tab: { flex: 1, alignItems: 'center', paddingVertical: sv(8), borderRadius: s(10), backgroundColor: 'rgba(255,255,255,0.05)' },
  tabActive: { backgroundColor: 'rgba(231,201,138,0.16)', borderWidth: 1, borderColor: COLORS.goldBorderLight },
  tabText: { color: COLORS.textSecondary, fontWeight: '700', fontSize: sf(14) },
  tabTextActive: { color: COLORS.gold },
  genreBar: { flexGrow: 0, marginTop: sv(10) },
  genres: { paddingHorizontal: s(16), gap: s(8) },
  genre: { paddingHorizontal: s(14), paddingVertical: sv(6), borderRadius: s(16), borderWidth: 1, borderColor: COLORS.borderMid },
  genreActive: { backgroundColor: COLORS.gold, borderColor: COLORS.gold },
  genreText: { color: COLORS.textSecondary, fontWeight: '700', fontSize: sf(13) },
  genreTextActive: { color: COLORS.background },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: s(16), paddingVertical: sv(10), gap: s(12) },
  play: { width: s(44), height: s(44), borderRadius: s(10), alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(231,201,138,0.12)', borderWidth: 1, borderColor: COLORS.goldBorder },
  playActive: { backgroundColor: COLORS.gold, borderColor: COLORS.gold },
  rowText: { flex: 1, minWidth: 0 },
  rowTitle: { color: COLORS.white, fontSize: sf(15), fontWeight: '700' },
  rowMeta: { color: COLORS.textDim, fontSize: sf(13), marginTop: 2 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: s(24), minHeight: sv(200) },
  emptyText: { color: COLORS.textSecondary, fontSize: sf(14), textAlign: 'center' },
  retry: { marginTop: sv(12), paddingHorizontal: s(16), paddingVertical: sv(8), borderRadius: s(16), borderWidth: 1, borderColor: COLORS.goldBorderLight },
  retryText: { color: COLORS.gold, fontWeight: '700' },
  footer: { marginVertical: sv(16) },
  clipInfo: { alignItems: 'center', marginTop: sv(24), paddingHorizontal: s(24) },
  cover: { width: s(96), height: s(96), borderRadius: s(18), backgroundColor: COLORS.gold, alignItems: 'center', justifyContent: 'center' },
  clipTitle: { color: COLORS.white, fontSize: sf(18), fontWeight: '800', marginTop: sv(14), textAlign: 'center' },
  clipArtist: { color: COLORS.textSecondary, fontSize: sf(14), marginTop: sv(4) },
  lengths: { flexDirection: 'row', justifyContent: 'center', gap: s(10), marginTop: sv(28) },
  length: { paddingHorizontal: s(16), paddingVertical: sv(7), borderRadius: s(16), borderWidth: 1, borderColor: COLORS.borderMid },
  lengthActive: { backgroundColor: COLORS.gold, borderColor: COLORS.gold },
  lengthText: { color: COLORS.textSecondary, fontWeight: '700' },
  lengthTextActive: { color: COLORS.background },
  range: { color: COLORS.softGold, textAlign: 'center', fontSize: sf(14), fontWeight: '700', marginTop: sv(18), fontVariant: ['tabular-nums'] },
  waveArea: { height: sv(84), marginTop: sv(12), justifyContent: 'center' },
  wave: { flexDirection: 'row', alignItems: 'center', height: sv(72) },
  waveBar: { backgroundColor: 'rgba(242,223,180,0.55)', borderRadius: 2 },
  window: { position: 'absolute', top: 0, bottom: 0, borderRadius: s(12), borderWidth: 2, borderColor: COLORS.gold, backgroundColor: 'rgba(231,201,138,0.12)' },
  hint: { color: COLORS.textDim, fontSize: sf(12), textAlign: 'center', marginTop: sv(12), paddingHorizontal: s(24) },
  attribution: { color: COLORS.textFaint, fontSize: sf(11), textAlign: 'center', marginTop: sv(16), paddingHorizontal: s(24) },
});
