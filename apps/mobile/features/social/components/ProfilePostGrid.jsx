import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';
import { getCommunityErrorMessage } from '../../community/utils/communityErrors';
import { getProfilePosts } from '../services/postApi';
import ProfileContentPlaceholder from './ProfileContentPlaceholder';

const COLUMNS = 3;
const GAP = 2;

/**
 * Three-column post grid below the profile header (S5). Private profiles show the lock notice,
 * own posts under review carry a clock badge. Reloads on focus so new posts appear at once.
 * `horizontalInset` is the parent's horizontal padding; the grid bleeds to the screen edges.
 */
export default function ProfilePostGrid({ profile, horizontalInset = 0, onCreate }) {
  const { width } = useWindowDimensions();
  const tile = Math.floor((width - GAP * (COLUMNS - 1)) / COLUMNS);
  const [posts, setPosts] = useState([]);
  const [cursor, setCursor] = useState(null);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState(null);
  const requestRef = useRef(0);
  const canView = profile?.canViewContent === true;
  const userId = profile?.id;

  const load = useCallback(async (nextCursor = null) => {
    if (!userId || !canView) return;
    const requestId = ++requestRef.current;
    setLoading(true);
    setError(null);
    try {
      const page = await getProfilePosts(userId, nextCursor);
      if (requestId !== requestRef.current) return;
      setPosts((current) => {
        if (!nextCursor) return page.posts;
        const seen = new Set(current.map((post) => post.id));
        return [...current, ...page.posts.filter((post) => !seen.has(post.id))];
      });
      setCursor(page.nextCursor);
      setLoaded(true);
    } catch (err) {
      if (requestId !== requestRef.current) return;
      setError(getCommunityErrorMessage(err, 'Beiträge konnten nicht geladen werden.'));
    } finally {
      if (requestId === requestRef.current) setLoading(false);
    }
  }, [canView, userId]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));
  useEffect(() => { if (!canView) { setPosts([]); setLoaded(false); } }, [canView]);

  if (!canView) return <ProfileContentPlaceholder profile={profile} />;

  if (loaded && posts.length === 0 && !error) {
    return (
      <View style={styles.empty}>
        <View style={styles.iconRing}>
          <Ionicons name="camera-outline" size={s(26)} color={COLORS.softGold} />
        </View>
        <Text style={styles.emptyTitle}>{profile.isSelf ? 'Teile deinen ersten Beitrag' : 'Noch keine Beiträge'}</Text>
        {profile.isSelf && onCreate ? (
          <Pressable onPress={onCreate} accessibilityRole="button">
            <Text style={styles.emptyAction}>Beitrag erstellen</Text>
          </Pressable>
        ) : null}
      </View>
    );
  }

  return (
    <View style={[styles.wrap, { marginHorizontal: -horizontalInset }]}>
      <View style={styles.tabRow}>
        <Ionicons name="grid" size={s(20)} color={COLORS.textPrimary} />
      </View>
      {error ? (
        <Pressable onPress={() => load()} style={styles.error} accessibilityRole="button">
          <Text style={styles.errorText}>{error} Tippen zum Wiederholen.</Text>
        </Pressable>
      ) : null}
      <View style={styles.grid}>
        {posts.map((post, index) => (
          <Pressable
            key={post.id}
            onPress={() => router.push({ pathname: '/social/post/[postId]', params: { postId: post.id } })}
            style={[styles.tile, { width: tile, height: tile, marginRight: index % COLUMNS === COLUMNS - 1 ? 0 : GAP }]}
            accessibilityRole="button"
            accessibilityLabel="Beitrag öffnen"
          >
            {post.thumbUrl ? <Image source={{ uri: post.thumbUrl }} style={styles.image} /> : <View style={styles.image} />}
            {post.kind === 'video' ? <Ionicons name="play" size={s(16)} color={COLORS.white} style={styles.badge} /> : null}
            {post.kind !== 'video' && post.mediaCount > 1 ? <Ionicons name="copy" size={s(15)} color={COLORS.white} style={styles.badge} /> : null}
            {post.status === 'pending_review' ? (
              <View style={styles.pending}>
                <Ionicons name="time-outline" size={s(18)} color={COLORS.gold} />
                <Text style={styles.pendingText}>In Prüfung</Text>
              </View>
            ) : null}
          </Pressable>
        ))}
      </View>
      {loading ? <ActivityIndicator color={COLORS.softGold} style={styles.loader} /> : null}
      {!loading && cursor ? (
        <Pressable onPress={() => load(cursor)} style={styles.moreButton} accessibilityRole="button">
          <Text style={styles.moreText}>Weitere Beiträge laden</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: COLORS.borderSubtle },
  tabRow: { alignItems: 'center', paddingVertical: sv(10) },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: GAP },
  tile: { backgroundColor: COLORS.darkCard },
  image: { width: '100%', height: '100%', backgroundColor: COLORS.darkCard },
  badge: { position: 'absolute', top: s(6), right: s(6), textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 3 },
  pending: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.55)' },
  pendingText: { color: COLORS.gold, fontSize: sf(11), fontWeight: '800', marginTop: sv(2) },
  loader: { marginVertical: sv(16) },
  moreButton: { alignItems: 'center', paddingVertical: sv(14) },
  moreText: { color: COLORS.softGold, fontSize: sf(13), fontWeight: '800' },
  error: { paddingHorizontal: s(16), paddingVertical: sv(10) },
  errorText: { color: COLORS.errorLight, fontSize: sf(13) },
  empty: {
    alignItems: 'center',
    paddingVertical: sv(36),
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.borderSubtle,
  },
  iconRing: {
    width: s(60),
    height: s(60),
    borderRadius: s(30),
    borderWidth: 1.5,
    borderColor: COLORS.goldBorderLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: sv(12),
  },
  emptyTitle: { color: COLORS.textPrimary, fontSize: sf(16), fontWeight: '800' },
  emptyAction: { color: COLORS.gold, fontSize: sf(14), fontWeight: '800', marginTop: sv(8) },
});
