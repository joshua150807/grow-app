import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';

import ToolStateCard from '../../../components/ui/ToolStateCard';
import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';
import CommunityTopBar from '../../community/components/CommunityTopBar';
import ErrorBanner from '../../community/components/ErrorBanner';
import UserAvatar from '../../community/components/UserAvatar';
import { avatarPreviewProps } from '../utils/avatarPreview';
import { getCommunityErrorMessage } from '../../community/utils/communityErrors';
import { communityStyles } from '../../community/styles/communityStyles';
import { activityText, getActivity, markActivitySeen } from '../services/activityApi';
import { formatRelativeTime } from '../services/postNormalizers';

/** Likes, comments and follows around you from the last 30 days (S14). Opening it clears the dot. */
export default function ActivityScreen() {
  const [items, setItems] = useState([]);
  const [cursor, setCursor] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async (nextCursor = null) => {
    setLoading(true);
    setError(null);
    try {
      const page = await getActivity(nextCursor);
      setItems((current) => (nextCursor ? [...current, ...page.items.filter((item) => !current.some((old) => old.key === item.key))] : page.items));
      setCursor(page.nextCursor);
      if (!nextCursor) void markActivitySeen();
    } catch (err) {
      setError(getCommunityErrorMessage(err, 'Die Aktivitäten konnten nicht geladen werden.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const open = useCallback((item) => {
    if (item.type === 'follow_request') router.push('/social/requests');
    else if ((item.type === 'comment' || (item.type === 'mention' && item.commentId)) && item.postId) router.push({ pathname: '/social/post/comments/[postId]', params: { postId: item.postId } });
    else if (item.postId) router.push({ pathname: '/social/post/[postId]', params: { postId: item.postId } });
    // Story likes (S18a) open the viewer list of that story, where the hearts are.
    else if (item.type === 'story_like' && item.storyId) router.push({ pathname: '/social/stories/viewers/[storyId]', params: { storyId: item.storyId } });
    // S17b: an @ sticker opens the author's stories; an answer the own answer list.
    else if (item.type === 'story_mention') router.push({ pathname: '/social/stories/[userId]', params: { userId: item.actor.id } });
    else if (item.type === 'story_answer' && item.storyId) router.push({ pathname: '/social/stories/viewers/[storyId]', params: { storyId: item.storyId, question: '1', tab: 'answers' } });
    else router.push(`/user/${item.actor.id}`);
  }, []);

  return (
    <SafeAreaView style={communityStyles.screen} edges={['top']}>
      <CommunityTopBar backLabel="Zurück" onBack={() => router.back()} />
      <FlatList
        data={items}
        keyExtractor={(item) => item.key}
        contentContainerStyle={communityStyles.contentNoTabBar}
        ListHeaderComponent={(
          <>
            <Text style={communityStyles.title}>Aktivität</Text>
            <ErrorBanner message={error} />
          </>
        )}
        onEndReached={() => { if (cursor && !loading) void load(cursor); }}
        onEndReachedThreshold={0.4}
        refreshing={false}
        onRefresh={() => load()}
        renderItem={({ item }) => (
          <Pressable onPress={() => open(item)} style={({ pressed }) => [styles.row, pressed && styles.pressed]} accessibilityRole="button">
            <Pressable onPress={() => router.push(`/user/${item.actor.id}`)} {...avatarPreviewProps(item.actor.avatarUrl, item.actor.username)} hitSlop={s(4)} accessibilityRole="button" accessibilityLabel={`Profil von ${item.actor.username}`}>
              <UserAvatar uri={item.actor.avatarUrl} username={item.actor.username} size={s(42)} />
            </Pressable>
            <Text style={styles.text} numberOfLines={3}>
              <Text style={styles.name}>{item.actor.username} </Text>
              {activityText(item)}
              <Text style={styles.time}>  {formatRelativeTime(item.createdAt)}</Text>
            </Text>
            {item.thumbUrl ? <Image source={{ uri: item.thumbUrl }} style={styles.thumb} /> : null}
          </Pressable>
        )}
        ListEmptyComponent={!loading && !error ? (
          <ToolStateCard icon="heart-outline" title="Noch nichts passiert" subtitle="Hier siehst du Likes, Kommentare und neue Follower der letzten 30 Tage." />
        ) : null}
        ListFooterComponent={loading ? <ActivityIndicator color={COLORS.softGold} style={{ marginVertical: 16 }} /> : <View style={{ height: sv(20) }} />}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: s(12), paddingVertical: sv(10) },
  pressed: { opacity: 0.7 },
  text: { flex: 1, color: COLORS.textSecondary, fontSize: sf(14), lineHeight: sf(19) },
  name: { color: COLORS.textPrimary, fontWeight: '800' },
  time: { color: COLORS.textFaint, fontSize: sf(12) },
  thumb: { width: s(44), height: s(44), borderRadius: s(6), backgroundColor: COLORS.darkCard },
});
