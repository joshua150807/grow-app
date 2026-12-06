import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import { RATING_ICONS } from '../../../constants/ratingAssets';
import { loadAdminVideoRatings } from '../services/adminVideoAnalytics';

const RATING_META = {
  fire: { icon: RATING_ICONS.fire, label: 'Feuer' },
  thumbs_up: { icon: RATING_ICONS.thumbsUp, label: 'Gut' },
  neutral: { icon: RATING_ICONS.neutral, label: 'Neutral' },
  thumbs_down: { icon: RATING_ICONS.thumbsDown, label: 'Schlecht' },
};

function formatRatedAt(value) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit' });
}

// Lists who rated one video how (CEO dashboard). Content is only mounted while open, so
// the analytics list never loads per-video rating details up front.
export default function AdminVideoRatingsModal({ video, onClose }) {
  return (
    <Modal visible={Boolean(video)} animationType="slide" transparent onRequestClose={onClose}>
      {video ? <AdminVideoRatingsContent video={video} onClose={onClose} /> : null}
    </Modal>
  );
}

function AdminVideoRatingsContent({ video, onClose }) {
  const insets = useSafeAreaInsets();
  const [ratings, setRatings] = useState(null);
  const [error, setError] = useState(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setRatings(null);
    setError(null);
    loadAdminVideoRatings(video.id)
      .then((items) => { if (!cancelled) setRatings(items); })
      .catch((nextError) => { if (!cancelled) setError(nextError); });
    return () => { cancelled = true; };
  }, [video.id, attempt]);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);

  const errorText = error?.status === 403
    ? 'Nur Admins und CEO können Einzelbewertungen sehen.'
    : 'Die Bewertungen konnten nicht geladen werden.';

  return (
    <View style={styles.backdrop}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Schließen" />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + sv(16) }]}>
        <View style={styles.header}>
          <View style={styles.headerText}>
            <Text style={styles.title}>Bewertungen</Text>
            <Text style={styles.subtitle} numberOfLines={1}>{video.title}</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Bewertungen schließen"
            onPress={onClose}
            hitSlop={s(10)}
            style={({ pressed }) => [styles.closeButton, pressed && styles.pressed]}
          >
            <Ionicons name="close" size={s(20)} color={COLORS.softGold} />
          </Pressable>
        </View>

        {error ? (
          <View style={styles.stateBox}>
            <Text style={styles.stateText}>{errorText}</Text>
            {error?.status !== 403 ? (
              <Pressable onPress={retry} style={({ pressed }) => [styles.retryButton, pressed && styles.pressed]}>
                <Text style={styles.retryText}>Erneut versuchen</Text>
              </Pressable>
            ) : null}
          </View>
        ) : ratings === null ? (
          <View style={styles.stateBox}>
            <ActivityIndicator color={COLORS.gold} />
          </View>
        ) : ratings.length === 0 ? (
          <View style={styles.stateBox}>
            <Text style={styles.stateText}>Noch keine Bewertungen.</Text>
          </View>
        ) : (
          <FlatList
            data={ratings}
            keyExtractor={(item, index) => `${item.userId}-${index}`}
            style={styles.list}
            renderItem={({ item }) => {
              const meta = RATING_META[item.rating];
              const ratedAt = formatRatedAt(item.ratedAt);
              return (
                <View style={styles.row}>
                  {meta ? (
                    <Image source={meta.icon} style={styles.ratingIcon} resizeMode="contain" />
                  ) : (
                    <Ionicons name="help-circle-outline" size={s(24)} color={COLORS.textSecondary} />
                  )}
                  <View style={styles.rowText}>
                    <Text style={styles.username} numberOfLines={1}>
                      {item.username ? `@${item.username}` : 'Unbekannter Nutzer'}
                    </Text>
                    <Text style={styles.meta}>
                      {meta?.label ?? 'Unbekannt'}{ratedAt ? ` · ${ratedAt}` : ''}
                    </Text>
                  </View>
                </View>
              );
            }}
          />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  sheet: {
    maxHeight: '80%',
    borderTopLeftRadius: s(22),
    borderTopRightRadius: s(22),
    paddingTop: sv(16),
    paddingHorizontal: s(18),
    backgroundColor: '#111111',
    borderWidth: 1,
    borderColor: COLORS.goldBorder,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(12),
    marginBottom: sv(12),
  },
  headerText: {
    flex: 1,
  },
  title: {
    color: COLORS.white,
    fontSize: sf(18),
    fontWeight: '800',
  },
  subtitle: {
    color: COLORS.textSecondary,
    fontSize: sf(13),
    marginTop: sv(2),
  },
  closeButton: {
    width: s(34),
    height: s(34),
    borderRadius: s(17),
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  pressed: {
    opacity: 0.7,
  },
  list: {
    flexGrow: 0,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(12),
    paddingVertical: sv(10),
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255,255,255,0.08)',
  },
  ratingIcon: {
    width: s(28),
    height: s(28),
  },
  rowText: {
    flex: 1,
  },
  username: {
    color: COLORS.white,
    fontSize: sf(14),
    fontWeight: '700',
  },
  meta: {
    color: COLORS.textSecondary,
    fontSize: sf(12),
    marginTop: sv(2),
  },
  stateBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: sv(32),
    gap: sv(12),
  },
  stateText: {
    color: COLORS.textSecondary,
    fontSize: sf(14),
    textAlign: 'center',
  },
  retryButton: {
    paddingVertical: sv(8),
    paddingHorizontal: s(16),
    borderRadius: s(999),
    borderWidth: 1,
    borderColor: COLORS.goldBorder,
  },
  retryText: {
    color: COLORS.gold,
    fontSize: sf(13),
    fontWeight: '700',
  },
});
