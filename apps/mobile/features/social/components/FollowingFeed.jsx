import { forwardRef, useCallback, useImperativeHandle, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';

import ToolStateCard from '../../../components/ui/ToolStateCard';
import { COLORS } from '../../../constants/colors';
import { sf, sv } from '../../../constants/layout';
import ReportSheet from '../../community/components/ReportSheet';
import { getCommunityErrorMessage } from '../../community/utils/communityErrors';
import { usePostActions } from '../hooks/usePostActions';
import { getFeed } from '../services/postApi';
import { activeIndexFor, mergeFeedPage } from '../utils/feedState';
import PostCard from './PostCard';
import SharePostSheet from './SharePostSheet';
import StoryTray from './StoryTray';
import SectionHeader from '../../community/components/ui/SectionHeader';
import SegmentedControl from '../../community/components/SegmentedControl';

const FEED_VIEWS = [
  { key: 'following', label: 'Gefolgt' },
  { key: 'discover', label: 'Entdecken' },
];

/**
 * Story row (S10) and posts of accounts you follow plus your own (S8), rendered inside the Community ScrollView.
 * B10: "Gefolgt · Entdecken" switch; people who follow nobody yet start on "Entdecken".
 * The parent forwards scroll position and viewport height so only the most visible video plays,
 * and calls `ref.reload()` on focus / pull to refresh and `ref.loadMore()` near the end.
 */
function FollowingFeed({ horizontalInset = 0, scrollY = 0, viewportHeight = 0, active = true }, ref) {
  const [posts, setPosts] = useState([]);
  const [cursor, setCursor] = useState(null);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState(null);
  const [reportTarget, setReportTarget] = useState(null);
  const [sharePost, setSharePost] = useState(null);
  const [view, setView] = useState('following');
  const autoDiscoverRef = useRef(false);
  const layoutsRef = useRef(new Map());
  const offsetRef = useRef(0);
  const requestRef = useRef(0);
  const trayRef = useRef(null);

  const load = useCallback(async (nextCursor = null, feedView = view) => {
    const requestId = ++requestRef.current;
    setLoading(true);
    setError(null);
    try {
      const page = await getFeed(nextCursor, { view: feedView });
      if (requestId !== requestRef.current) return;
      // Nothing from other people yet: start on "Entdecken" once (like Instagram).
      if (feedView === 'following' && !nextCursor && !autoDiscoverRef.current && page.posts.every((post) => post.isOwn)) {
        autoDiscoverRef.current = true;
        setView('discover');
        setPosts([]);
        void load(null, 'discover');
        return;
      }
      autoDiscoverRef.current = true;
      setPosts((current) => mergeFeedPage(current, page.posts, Boolean(nextCursor)));
      setCursor(page.nextCursor);
      setLoaded(true);
    } catch (err) {
      if (requestId === requestRef.current) setError(getCommunityErrorMessage(err, 'Der Feed konnte nicht geladen werden.'));
    } finally {
      if (requestId === requestRef.current) setLoading(false);
    }
  }, [view]);

  const switchView = useCallback((next) => {
    if (next === view) return;
    autoDiscoverRef.current = true;
    layoutsRef.current = new Map();
    setView(next);
    setPosts([]);
    setCursor(null);
    setLoaded(false);
    void load(null, next);
  }, [load, view]);

  useImperativeHandle(ref, () => ({
    reload: () => { void trayRef.current?.reload(); return load(); },
    loadMore: () => { if (cursor && !loading) void load(cursor); },
  }), [cursor, load, loading]);

  const updatePost = useCallback((post) => {
    setPosts((current) => current.map((item) => (item.id === post.id ? post : item)));
  }, []);
  const removePost = useCallback((postId) => {
    setPosts((current) => current.filter((item) => item.id !== postId));
  }, []);
  const actions = usePostActions({ onChange: updatePost, onDeleted: removePost });

  const openMore = useCallback((post) => {
    if (post.isOwn) {
      Alert.alert('Beitrag', undefined, [
        { text: 'Bearbeiten', onPress: () => router.push({ pathname: '/social/post/edit/[postId]', params: { postId: post.id } }) },
        { text: 'Löschen', style: 'destructive', onPress: () => actions.confirmDelete(post) },
        { text: 'Abbrechen', style: 'cancel' },
      ]);
      return;
    }
    Alert.alert('Beitrag', undefined, [
      ...(post.taggedMe ? [{ text: 'Markierung entfernen', onPress: () => actions.confirmRemoveTag(post) }] : []),
      { text: 'Melden', style: 'destructive', onPress: () => setReportTarget({ type: 'post', id: post.id, userId: post.author.id, username: post.author.username }) },
      { text: 'Abbrechen', style: 'cancel' },
    ]);
  }, [actions]);

  const playingIndex = active
    ? activeIndexFor(posts.map((post) => layoutsRef.current.get(post.id)), scrollY - offsetRef.current, viewportHeight)
    : -1;

  return (
    <View
      style={{ marginHorizontal: -horizontalInset }}
      onLayout={(event) => { offsetRef.current = event.nativeEvent.layout.y; }}
    >
      <SectionHeader title="Momente" style={{ paddingHorizontal: horizontalInset, marginTop: sv(4), marginBottom: sv(2) }} />
      <StoryTray ref={trayRef} horizontalInset={horizontalInset} bleed={false} />
      <View style={{ paddingHorizontal: horizontalInset, marginTop: sv(12) }}>
        <SegmentedControl value={view} onChange={switchView} segments={FEED_VIEWS} />
      </View>
      {error ? (
        <Pressable onPress={() => load()} style={styles.error} accessibilityRole="button">
          <Text style={styles.errorText}>{error} Tippen zum Wiederholen.</Text>
        </Pressable>
      ) : null}
      {loaded && posts.length === 0 && !error && view === 'discover' ? (
        <View style={{ paddingHorizontal: horizontalInset }}>
          <ToolStateCard
            icon="compass-outline"
            title="Noch nichts zu entdecken"
            subtitle="Hier erscheinen beliebte Beiträge aus öffentlichen Profilen. Schau bald wieder vorbei."
          />
        </View>
      ) : null}
      {loaded && posts.length === 0 && !error && view === 'following' ? (
        <View style={{ paddingHorizontal: horizontalInset }}>
          <ToolStateCard
            icon="images-outline"
            title="Dein Feed ist noch leer"
            subtitle="Folge Leuten, um ihre Beiträge hier zu sehen. Neue Leute findest du unter „Entdecken“."
            actionLabel="Beitrag erstellen"
            onAction={() => router.push('/social/create-post')}
          />
        </View>
      ) : null}
      {posts.map((post, index) => (
        <View
          key={post.id}
          onLayout={(event) => {
            const { y, height } = event.nativeEvent.layout;
            layoutsRef.current.set(post.id, { y, height });
          }}
        >
          <PostCard
            post={post}
            framed
            active={index === playingIndex}
            onLike={actions.toggleLike}
            onDoubleTapLike={actions.likeFromDoubleTap}
            onComments={actions.openComments}
            onLikers={actions.openLikers}
            onSave={actions.toggleSave}
            onAuthor={actions.openAuthor}
            onShare={post.status === 'published' ? setSharePost : undefined}
            onMore={openMore}
          />
        </View>
      ))}
      {loading ? <ActivityIndicator color={COLORS.softGold} style={styles.loader} /> : null}
      {!loading && cursor ? (
        <Pressable onPress={() => load(cursor)} style={styles.more} accessibilityRole="button">
          <Text style={styles.moreText}>Weitere Beiträge laden</Text>
        </Pressable>
      ) : null}
      {loaded && !cursor && posts.length > 0 ? <Text style={styles.end}>{view === 'discover' ? 'Das war alles für jetzt.' : 'Du bist auf dem neuesten Stand.'}</Text> : null}
      <ReportSheet target={reportTarget} onClose={() => setReportTarget(null)} onBlocked={() => load()} />
      <SharePostSheet post={sharePost} onClose={() => setSharePost(null)} />
    </View>
  );
}

export default forwardRef(FollowingFeed);

const styles = StyleSheet.create({
  error: { paddingHorizontal: 16, paddingVertical: sv(10) },
  errorText: { color: COLORS.errorLight, fontSize: sf(13) },
  loader: { marginVertical: sv(16) },
  more: { alignItems: 'center', paddingVertical: sv(14) },
  moreText: { color: COLORS.softGold, fontSize: sf(13), fontWeight: '800' },
  end: { textAlign: 'center', color: COLORS.textFaint, fontSize: sf(12), paddingVertical: sv(16) },
});
