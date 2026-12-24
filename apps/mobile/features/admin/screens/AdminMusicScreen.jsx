import { useCallback, useRef, useState } from 'react';
import { Alert, FlatList, Linking, Pressable, RefreshControl, StyleSheet, Switch, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import { logger } from '../../../lib/logger';
import { playClip, stopClip, useMusicPlayerState } from '../../social/services/musicPlayer';
import { formatMs, MUSIC_GENRE_LABELS } from '../../social/utils/music';
import AdminFloatingBackButton from '../components/AdminFloatingBackButton';
import AdminLoadingState from '../components/AdminLoadingState';
import AdminRangeChips from '../components/AdminRangeChips';
import AdminTile from '../components/AdminTile';
import { MUSIC_STATUS_FILTERS, loadAdminMusic, setAdminTrackActive } from '../services/adminMusic';
import { adminStyles } from '../styles/adminScreenStyles';

const PREVIEW_KEY = 'admin-music';

/**
 * S17c: the music library. Tracks can be heard and switched off (e.g. after a complaint): they then
 * disappear from the picker, from stories and from posts. Import runs via script (docs/profile-social/music-import.md).
 */
export default function AdminMusicScreen() {
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(null);
  const [error, setError] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const requestRef = useRef(0);
  const player = useMusicPlayerState();
  const [previewId, setPreviewId] = useState(null);

  const load = useCallback(async (nextStatus, { refresh = false } = {}) => {
    const requestId = requestRef.current + 1;
    requestRef.current = requestId;
    if (refresh) setRefreshing(true);
    setError(null);
    try {
      const result = await loadAdminMusic({ status: nextStatus });
      if (requestId === requestRef.current) setPage(result);
    } catch (loadError) {
      logger.debug('Musik konnte nicht geladen werden:', loadError?.code ?? 'UNKNOWN');
      if (requestId === requestRef.current) setError('Die Musikbibliothek konnte nicht geladen werden. Ist die Migration gelaufen?');
    } finally {
      if (requestId === requestRef.current) setRefreshing(false);
    }
  }, []);

  useFocusEffect(useCallback(() => {
    void load(status);
    return () => {
      requestRef.current += 1;
      stopClip(PREVIEW_KEY);
    };
  }, [load, status]));

  const loadMore = useCallback(async () => {
    if (!page?.nextOffset) return;
    const requestId = requestRef.current;
    try {
      const more = await loadAdminMusic({ status, offset: page.nextOffset });
      if (requestId === requestRef.current) setPage((current) => ({ ...current, tracks: [...current.tracks, ...more.tracks], nextOffset: more.nextOffset }));
    } catch (loadError) {
      logger.debug('Weitere Tracks konnten nicht geladen werden:', loadError?.code ?? 'UNKNOWN');
    }
  }, [page, status]);

  const toggle = useCallback(async (track) => {
    const next = !track.isActive;
    const apply = async () => {
      setBusyId(track.id);
      try {
        const updated = await setAdminTrackActive(track.id, next);
        if (updated) {
          setPage((current) => ({
            ...current,
            tracks: current.tracks.map((item) => (item.id === updated.id ? updated : item)),
            counts: {
              active: current.counts.active + (next ? 1 : -1),
              inactive: current.counts.inactive + (next ? -1 : 1),
            },
          }));
        }
      } catch (toggleError) {
        logger.debug('Track konnte nicht geändert werden:', toggleError?.code ?? 'UNKNOWN');
        Alert.alert('Nicht gespeichert', 'Bitte versuche es noch einmal.');
      } finally {
        setBusyId(null);
      }
    };
    if (next) {
      void apply();
      return;
    }
    Alert.alert(
      'Track deaktivieren?',
      `„${track.title}“ verschwindet aus der Auswahl und spielt in ${track.useCount.toLocaleString('de-DE')} Storys/Beiträgen nicht mehr.`,
      [{ text: 'Abbrechen', style: 'cancel' }, { text: 'Deaktivieren', style: 'destructive', onPress: () => { void apply(); } }],
    );
  }, []);

  const preview = useCallback((track) => {
    if (previewId === track.id && player.key === PREVIEW_KEY && player.playing) {
      stopClip(PREVIEW_KEY);
      setPreviewId(null);
      return;
    }
    if (!track.url) return;
    setPreviewId(track.id);
    void playClip({ key: PREVIEW_KEY, url: track.url, startMs: 0, durationMs: Math.min(track.durationMs, 30_000), place: 'editor' });
  }, [player.key, player.playing, previewId]);

  if (!page && !error) return <AdminLoadingState text="Musik wird geladen..." />;

  return (
    <View style={adminStyles.screen}>
      <FlatList
        data={page?.tracks ?? []}
        keyExtractor={(item) => item.id}
        contentContainerStyle={adminStyles.content}
        showsVerticalScrollIndicator={false}
        onEndReachedThreshold={0.4}
        onEndReached={loadMore}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(status, { refresh: true })} tintColor={COLORS.softGold} />}
        ListHeaderComponent={(
          <>
            <View style={adminStyles.header}>
              <View style={adminStyles.backSpacer} />
              <View style={adminStyles.headerTextBox}>
                <Text style={adminStyles.topLabel}>GROW INTERNAL</Text>
                <Text style={adminStyles.title}>Musik</Text>
                <Text style={adminStyles.subtitle}>Lizenzfreie Bibliothek für Storys und Beiträge. Neue Tracks kommen per Import-Skript.</Text>
              </View>
            </View>
            {error ? (
              <View style={adminStyles.errorBox}>
                <Text style={adminStyles.errorText}>{error}</Text>
                <Pressable onPress={() => load(status)}><Text style={adminStyles.retryText}>Erneut laden</Text></Pressable>
              </View>
            ) : null}
            {page ? (
              <View style={adminStyles.tileGrid}>
                <AdminTile value={page.counts.active.toLocaleString('de-DE')} label="Aktiv" />
                <AdminTile value={page.counts.inactive.toLocaleString('de-DE')} label="Deaktiviert" />
              </View>
            ) : null}
            <AdminRangeChips options={MUSIC_STATUS_FILTERS} value={status} onChange={setStatus} />
          </>
        )}
        ListEmptyComponent={page ? <Text style={adminStyles.muted}>Keine Tracks in dieser Ansicht.</Text> : null}
        renderItem={({ item }) => {
          const playing = previewId === item.id && player.key === PREVIEW_KEY && player.playing;
          return (
            <View style={[adminStyles.card, !item.isActive && styles.inactive]}>
              <View style={styles.row}>
                <Pressable onPress={() => preview(item)} disabled={!item.url} hitSlop={s(6)} style={styles.play} accessibilityRole="button" accessibilityLabel={playing ? 'Stopp' : 'Anhören'}>
                  <Ionicons name={playing ? 'stop' : 'play'} size={s(16)} color={COLORS.background} />
                </Pressable>
                <View style={styles.flex}>
                  <Text style={styles.title} numberOfLines={1}>{item.title}</Text>
                  <Text style={adminStyles.muted} numberOfLines={1}>
                    {item.artist || 'Unbekannt'} · {MUSIC_GENRE_LABELS[item.genre] ?? item.genre ?? '–'} · {formatMs(item.durationMs)}
                  </Text>
                </View>
                <Switch
                  value={item.isActive}
                  onValueChange={() => toggle(item)}
                  disabled={busyId === item.id}
                  trackColor={{ true: COLORS.gold, false: COLORS.goldBorder }}
                  accessibilityLabel={item.isActive ? 'Track deaktivieren' : 'Track aktivieren'}
                />
              </View>
              <Text style={styles.meta}>
                {item.licenseLabel} · {item.sourceName || 'ohne Quelle'} · {item.useCount.toLocaleString('de-DE')}× genutzt
              </Text>
              {item.attribution ? <Text style={styles.meta} numberOfLines={2}>{item.attribution}</Text> : null}
              {item.sourceUrl ? (
                <Text style={styles.link} numberOfLines={1} onPress={() => { Linking.openURL(item.sourceUrl).catch(() => null); }}>
                  Quelle öffnen
                </Text>
              ) : null}
            </View>
          );
        }}
      />
      <AdminFloatingBackButton />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  inactive: { opacity: 0.55 },
  row: { flexDirection: 'row', alignItems: 'center', gap: s(12) },
  play: { width: s(34), height: s(34), borderRadius: s(17), backgroundColor: COLORS.softGold, alignItems: 'center', justifyContent: 'center' },
  title: { color: COLORS.white, fontSize: sf(15), fontWeight: '800' },
  meta: { color: COLORS.textSecondary, fontSize: sf(12), marginTop: sv(8) },
  link: { color: COLORS.softGold, fontSize: sf(12), fontWeight: '700', marginTop: sv(6) },
});
