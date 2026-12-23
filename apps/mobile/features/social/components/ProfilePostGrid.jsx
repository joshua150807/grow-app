import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { router, useFocusEffect } from 'expo-router';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';
import { getCommunityErrorMessage } from '../../community/utils/communityErrors';
import { getProfilePosts, getSavedPosts, getTaggedPosts } from '../services/postApi';
import { getProfileReposts } from '../services/profileExtrasApi';
import { getCreatorVideos } from '../../creator/services/creatorApi';
import ProfileContentPlaceholder from './ProfileContentPlaceholder';
import { PROFILE_ASSETS, SEEDS_TAB_RATIO } from './profile/profileAssets';
import { GOLD_STOPS, PROFILE_THEME } from './profile/profileTheme';

const COLUMNS = 3;
const GAP = 2;
// Profil-Redesign: portrait tiles (4:5).
const TILE_RATIO = 1.25;

const TABS = [
  { key: 'posts', icon: 'apps', label: 'Beiträge' },
  // Profil-Redesign: reposted feed videos ("Seeds").
  { key: 'seeds', icon: 'seeds', label: 'Seeds' },
  { key: 'tagged', icon: 'tagged', label: 'Markiert' },
];
// Creator-System: approved creator videos, only on creator profiles.
const VIDEOS_TAB = { key: 'videos', icon: 'film-outline', activeIcon: 'film', label: 'Videos' };
// B10: only on your own profile, only you see it.
const SAVED_TAB = { key: 'saved', icon: 'bookmark-outline', activeIcon: 'bookmark', label: 'Gespeichert' };

async function fetchTab(tab, userId, cursor) {
  if (tab === 'saved') return getSavedPosts(cursor);
  if (tab === 'tagged') return getTaggedPosts(userId, cursor);
  if (tab === 'videos') {
    const result = await getCreatorVideos(userId);
    return {
      posts: result.videos.map((video) => ({ id: video.id, thumbUrl: video.thumbnail, kind: 'creator', status: 'published', mediaCount: 1 })),
      nextCursor: null,
    };
  }
  if (tab === 'seeds') {
    const page = await getProfileReposts(userId, cursor);
    return {
      posts: page.videos.map((video) => ({ id: video.id, thumbUrl: video.thumbnail, kind: 'seed', status: 'published', mediaCount: 1 })),
      nextCursor: page.nextCursor,
    };
  }
  return getProfilePosts(userId, cursor);
}

/** Leaf with a play triangle (designed artwork): the Seeds tab. Dimmed while inactive. */
function SeedsIcon({ size, active = true }) {
  const width = size * SEEDS_TAB_RATIO;
  return (
    <Image
      source={PROFILE_ASSETS.seedsTab}
      style={{ width, height: size, opacity: active ? 1 : 0.85 }}
      resizeMode="contain"
    />
  );
}

/** Outline camera with a person inside (the design's "Markiert" icon). */
function TaggedIcon({ color, size }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect x={2.5} y={6} width={19} height={14} rx={3} stroke={color} strokeWidth={1.7} />
      <Path d="M8 6 L9.6 3.6 H14.4 L16 6" stroke={color} strokeWidth={1.7} strokeLinejoin="round" />
      <Circle cx={12} cy={11.6} r={2.6} stroke={color} strokeWidth={1.7} />
      <Path d="M7.6 18.6 C8.4 16.1 10 15.2 12 15.2 C14 15.2 15.6 16.1 16.4 18.6" stroke={color} strokeWidth={1.7} strokeLinecap="round" />
    </Svg>
  );
}

function TabIcon({ item, active }) {
  const color = active ? PROFILE_THEME.goldBright : PROFILE_THEME.goldMid;
  const size = s(27);
  if (item.icon === 'seeds') return <SeedsIcon size={size} active={active} />;
  if (item.icon === 'tagged') return <TaggedIcon color={color} size={size} />;
  return <Ionicons name={active && item.activeIcon ? item.activeIcon : item.icon} size={size} color={color} />;
}

function GoldLine({ width }) {
  if (!width) return null;
  return (
    <Svg width={width} height={3} style={tabStyles.line} pointerEvents="none">
      <Defs>
        <LinearGradient id="tabLine" x1="0" y1="0" x2="1" y2="0">
          {GOLD_STOPS.map((stop) => <Stop key={stop.offset} offset={stop.offset} stopColor={stop.color} />)}
        </LinearGradient>
      </Defs>
      <Rect x={0} y={0} width={width} height={3} rx={1.5} fill="url(#tabLine)" />
    </Svg>
  );
}

const tabStyles = StyleSheet.create({
  line: { position: 'absolute', bottom: 0, left: s(4) },
});

/**
 * Three-column post grid below the profile header (S5), with a "Markiert" tab (S20). Private profiles show the lock notice,
 * own posts under review carry a clock badge. Reloads on focus so new posts appear at once.
 * `horizontalInset` is the parent's horizontal padding; the grid bleeds to the screen edges.
 */
export default function ProfilePostGrid({ profile, horizontalInset = 0, onCreate, isCreator = false }) {
  const { width } = useWindowDimensions();
  const tile = Math.floor((width - GAP * (COLUMNS - 1)) / COLUMNS);
  const tileHeight = Math.round(tile * TILE_RATIO);
  const [tabWidth, setTabWidth] = useState(0);
  const [posts, setPosts] = useState([]);
  const [cursor, setCursor] = useState(null);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState(null);
  const [tab, setTab] = useState('posts');
  const requestRef = useRef(0);
  const canView = profile?.canViewContent === true;
  const userId = profile?.id;

  const load = useCallback(async (nextCursor = null) => {
    if (!userId || !canView) return;
    const requestId = ++requestRef.current;
    setLoading(true);
    setError(null);
    try {
      const page = await fetchTab(tab, userId, nextCursor);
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
  }, [canView, tab, userId]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));
  useEffect(() => { if (!canView) { setPosts([]); setLoaded(false); } }, [canView]);

  const switchTab = useCallback((next) => {
    if (next === tab) return;
    requestRef.current += 1;
    setTab(next);
    setPosts([]);
    setCursor(null);
    setLoaded(false);
    setError(null);
  }, [tab]);

  useEffect(() => { if (!isCreator && tab === 'videos') switchTab('posts'); }, [isCreator, switchTab, tab]);

  if (!canView) return <ProfileContentPlaceholder profile={profile} />;

  const empty = loaded && posts.length === 0 && !error;
  const emptyTagged = tab === 'tagged';
  const baseTabs = isCreator ? [TABS[0], TABS[1], VIDEOS_TAB, TABS[2]] : TABS;
  const tabs = profile.isSelf ? [...baseTabs, SAVED_TAB] : baseTabs;

  return (
    <View style={[styles.wrap, { marginHorizontal: -horizontalInset }]}>
      <View style={[styles.tabRow, { marginHorizontal: horizontalInset }]}>
        {tabs.map((item) => (
          <Pressable
            key={item.key}
            onPress={() => switchTab(item.key)}
            onLayout={(event) => setTabWidth(event.nativeEvent.layout.width)}
            style={styles.tab}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === item.key }}
            accessibilityLabel={item.label}
          >
            <TabIcon item={item} active={tab === item.key} />
            {tab === item.key ? <GoldLine width={Math.max(0, tabWidth - s(8))} /> : null}
          </Pressable>
        ))}
      </View>
      {tab === 'saved' && !empty ? <Text style={styles.savedHint}>Nur du kannst sehen, was du gespeichert hast.</Text> : null}
      {empty && tab === 'saved' ? (
        <View style={styles.empty}>
          <View style={styles.iconRing}>
            <Ionicons name="bookmark-outline" size={s(26)} color={COLORS.softGold} />
          </View>
          <Text style={styles.emptyTitle}>Noch nichts gespeichert</Text>
          <Text style={styles.emptyHint}>Tippe bei einem Beitrag auf das Lesezeichen, um ihn hier zu sammeln. Nur du siehst diese Liste.</Text>
        </View>
      ) : null}
      {empty && tab === 'seeds' ? (
        <View style={styles.empty}>
          <View style={styles.iconRing}>
            <SeedsIcon size={s(26)} />
          </View>
          <Text style={styles.emptyTitle}>{profile.isSelf ? 'Noch keine Seeds gepostet' : 'Noch keine Seeds'}</Text>
          {profile.isSelf ? (
            <Text style={styles.emptyHint}>Tippe im Feed bei einem Video auf das Repost-Symbol. Es erscheint dann hier auf deinem Profil.</Text>
          ) : null}
        </View>
      ) : null}
      {empty && tab === 'videos' ? (
        <View style={styles.empty}>
          <View style={styles.iconRing}>
            <Ionicons name="film-outline" size={s(26)} color={COLORS.softGold} />
          </View>
          <Text style={styles.emptyTitle}>Noch keine Videos</Text>
          {profile.isSelf ? (
            <Text style={styles.emptyHint}>Freigegebene Creator-Videos erscheinen hier und im Feed.</Text>
          ) : null}
        </View>
      ) : null}
      {empty && tab !== 'saved' && tab !== 'seeds' && tab !== 'videos' ? (
        <View style={styles.empty}>
          <View style={styles.iconRing}>
            <Ionicons name={emptyTagged ? 'person-circle-outline' : 'camera-outline'} size={s(26)} color={COLORS.softGold} />
          </View>
          <Text style={styles.emptyTitle}>
            {emptyTagged
              ? (profile.isSelf ? 'Fotos, auf denen du markiert bist' : 'Noch keine Markierungen')
              : (profile.isSelf ? 'Teile deinen ersten Beitrag' : 'Noch keine Beiträge')}
          </Text>
          {emptyTagged && profile.isSelf ? <Text style={styles.emptyHint}>Wenn dich jemand auf einem Foto markiert, erscheint es hier.</Text> : null}
          {!emptyTagged && profile.isSelf && onCreate ? (
            <Pressable onPress={onCreate} accessibilityRole="button">
              <Text style={styles.emptyAction}>Beitrag erstellen</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {error ? (
        <Pressable onPress={() => load()} style={styles.error} accessibilityRole="button">
          <Text style={styles.errorText}>{error} Tippen zum Wiederholen.</Text>
        </Pressable>
      ) : null}
      <View style={styles.grid}>
        {posts.map((post, index) => (
          <Pressable
            key={post.id}
            onPress={() => {
              if (post.kind === 'seed') router.push({ pathname: '/social/reposts/[userId]', params: { userId, initialIndex: String(index) } });
              else if (post.kind === 'creator') router.push({ pathname: '/creator/videos/[userId]', params: { userId, initialIndex: String(index) } });
              else router.push({ pathname: '/social/post/[postId]', params: { postId: post.id } });
            }}
            style={[styles.tile, { width: tile, height: tileHeight, marginRight: index % COLUMNS === COLUMNS - 1 ? 0 : GAP }]}
            accessibilityRole="button"
            accessibilityLabel={post.kind === 'seed' ? 'Seed abspielen' : post.kind === 'creator' ? 'Video abspielen' : 'Beitrag öffnen'}
          >
            {post.thumbUrl ? <Image source={{ uri: post.thumbUrl }} style={styles.image} /> : <View style={styles.image} />}
            {post.kind === 'video' || post.kind === 'seed' || post.kind === 'creator' ? <Ionicons name="play" size={s(16)} color={COLORS.white} style={styles.badge} /> : null}
            {post.kind !== 'video' && post.kind !== 'creator' && post.mediaCount > 1 ? <Ionicons name="copy" size={s(15)} color={COLORS.white} style={styles.badge} /> : null}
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
          <Text style={styles.moreText}>{tab === 'seeds' ? 'Weitere Seeds laden' : 'Weitere Beiträge laden'}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: sv(8) },
  tabRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: PROFILE_THEME.divider, marginBottom: sv(14) },
  tab: { flex: 1, alignItems: 'center', paddingTop: sv(8), paddingBottom: sv(14) },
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
  empty: { alignItems: 'center', paddingVertical: sv(36), paddingHorizontal: s(24) },
  savedHint: { color: COLORS.textDim, fontSize: sf(12), textAlign: 'center', paddingVertical: sv(10) },
  emptyHint: { color: COLORS.textDim, fontSize: sf(13), textAlign: 'center', marginTop: sv(6) },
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
