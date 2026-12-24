import { useCallback, useEffect, useState } from 'react';
import { useIsFocused } from '@react-navigation/native';
import { Alert, RefreshControl, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';

import ToolStateCard from '../../../components/ui/ToolStateCard';
import { useDelayedLoading } from '../../../hooks/useDelayedLoading';
import CommunityTopBar from '../../community/components/CommunityTopBar';
import ErrorBanner from '../../community/components/ErrorBanner';
import ReportSheet from '../../community/components/ReportSheet';
import { getCommunityErrorMessage } from '../../community/utils/communityErrors';
import { communityStyles } from '../../community/styles/communityStyles';
import PostCard from '../components/PostCard';
import SharePostSheet from '../components/SharePostSheet';
import { usePostActions } from '../hooks/usePostActions';
import { getPost } from '../services/postApi';

/** A single post with its actions; own posts can be edited or deleted, others reported (S5/S7). */
export default function PostDetailScreen() {
  const { postId } = useLocalSearchParams();
  // S17c: music and videos only play while this screen is on top.
  const focused = useIsFocused();
  const [post, setPost] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [missing, setMissing] = useState(false);
  const [reportTarget, setReportTarget] = useState(null);
  const [sharePost, setSharePost] = useState(null);
  const showLoading = useDelayedLoading(loading && !post, 300);

  const load = useCallback(async ({ quiet = false } = {}) => {
    if (!postId) return;
    if (!quiet) setLoading(true);
    setError(null);
    try {
      setPost(await getPost(String(postId)));
      setMissing(false);
    } catch (err) {
      if (err?.code === 'POST_NOT_FOUND' || err?.status === 404) setMissing(true);
      else setError(getCommunityErrorMessage(err, 'Der Beitrag konnte nicht geladen werden.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [postId]);

  useEffect(() => { void load(); }, [load]);
  // Comment counts change on the comments screen; refresh quietly when coming back.
  useFocusEffect(useCallback(() => { if (post) void load({ quiet: true }); }, [load, post?.id])); // eslint-disable-line react-hooks/exhaustive-deps

  const actions = usePostActions({
    onChange: setPost,
    onDeleted: () => { setPost(null); setMissing(true); router.back(); },
  });

  const openMore = useCallback((current) => {
    if (current.isOwn) {
      Alert.alert('Beitrag', undefined, [
        { text: 'Bearbeiten', onPress: () => router.push({ pathname: '/social/post/edit/[postId]', params: { postId: current.id } }) },
        { text: 'Löschen', style: 'destructive', onPress: () => actions.confirmDelete(current) },
        { text: 'Abbrechen', style: 'cancel' },
      ]);
      return;
    }
    Alert.alert('Beitrag', undefined, [
      ...(current.taggedMe ? [{ text: 'Markierung entfernen', onPress: () => actions.confirmRemoveTag(current) }] : []),
      {
        text: 'Melden',
        style: 'destructive',
        onPress: () => setReportTarget({ type: 'post', id: current.id, userId: current.author.id, username: current.author.username }),
      },
      { text: 'Abbrechen', style: 'cancel' },
    ]);
  }, [actions]);

  return (
    <SafeAreaView style={communityStyles.screen} edges={['top']}>
      <CommunityTopBar backLabel="Zurück" onBack={() => router.back()} />
      <ScrollView
        contentContainerStyle={{ paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load({ quiet: true }); }} />}
      >
        <ErrorBanner message={error} />
        {showLoading ? <ToolStateCard icon="image-outline" title="Beitrag wird geladen …" /> : null}
        {missing ? (
          <ToolStateCard icon="image-outline" title="Beitrag nicht verfügbar" subtitle="Er wurde gelöscht oder ist für dich nicht sichtbar." />
        ) : null}
        {post && !missing ? (
          <PostCard
            post={post}
            active={focused}
            onLike={actions.toggleLike}
            onDoubleTapLike={actions.likeFromDoubleTap}
            onComments={actions.openComments}
            onLikers={actions.openLikers}
            onSave={actions.toggleSave}
            onAuthor={actions.openAuthor}
            onShare={post.status === 'published' ? setSharePost : undefined}
            onMore={openMore}
          />
        ) : null}
      </ScrollView>
      <ReportSheet target={reportTarget} onClose={() => setReportTarget(null)} onBlocked={() => router.back()} />
      <SharePostSheet post={sharePost} onClose={() => setSharePost(null)} />
    </SafeAreaView>
  );
}
