import { useCallback, useRef } from 'react';
import { Alert } from 'react-native';
import { router } from 'expo-router';

import { getCommunityErrorMessage } from '../../community/utils/communityErrors';
import { deletePost, getPost, likePost, removeMyTag, savePost, unlikePost, unsavePost } from '../services/postApi';

/** Optimistic like toggle: flip at once, revert if the API says no. */
export function toggleLikeState(post) {
  const liked = !post.likedByMe;
  return { ...post, likedByMe: liked, likeCount: Math.max(0, post.likeCount + (liked ? 1 : -1)) };
}

/**
 * Post actions shared by feed, detail and grid screens. `onChange(post)` receives the updated
 * post, `onDeleted(postId)` fires after a successful delete.
 */
export function usePostActions({ onChange, onDeleted } = {}) {
  const pendingLikes = useRef(new Set());

  const toggleLike = useCallback(async (post) => {
    if (pendingLikes.current.has(post.id) || post.status !== 'published') return;
    pendingLikes.current.add(post.id);
    const optimistic = toggleLikeState(post);
    onChange?.(optimistic);
    try {
      const result = optimistic.likedByMe ? await likePost(post.id) : await unlikePost(post.id);
      onChange?.({ ...optimistic, likedByMe: result.liked, likeCount: result.likeCount });
    } catch (error) {
      onChange?.(post);
      if (error?.code === 'POST_NOT_FOUND') onDeleted?.(post.id);
      else Alert.alert('Gefällt mir', getCommunityErrorMessage(error));
    } finally {
      pendingLikes.current.delete(post.id);
    }
  }, [onChange, onDeleted]);

  // B10: optimistic bookmark.
  const pendingSaves = useRef(new Set());
  const toggleSave = useCallback(async (post) => {
    if (pendingSaves.current.has(post.id) || post.status !== 'published' || !post.canSave) return;
    pendingSaves.current.add(post.id);
    const optimistic = { ...post, savedByMe: !post.savedByMe };
    onChange?.(optimistic);
    try {
      const result = optimistic.savedByMe ? await savePost(post.id) : await unsavePost(post.id);
      onChange?.({ ...optimistic, savedByMe: result.saved });
    } catch (error) {
      onChange?.(post);
      if (error?.code === 'POST_NOT_FOUND') onDeleted?.(post.id);
      else Alert.alert('Speichern', getCommunityErrorMessage(error));
    } finally {
      pendingSaves.current.delete(post.id);
    }
  }, [onChange, onDeleted]);

  const likeFromDoubleTap = useCallback((post) => {
    if (!post.likedByMe) void toggleLike(post);
  }, [toggleLike]);

  const confirmDelete = useCallback((post) => {
    Alert.alert('Beitrag löschen?', 'Der Beitrag wird mit allen Likes und Kommentaren endgültig gelöscht.', [
      { text: 'Abbrechen', style: 'cancel' },
      {
        text: 'Löschen',
        style: 'destructive',
        onPress: async () => {
          try {
            await deletePost(post.id);
            onDeleted?.(post.id);
          } catch (error) {
            Alert.alert('Löschen fehlgeschlagen', getCommunityErrorMessage(error));
          }
        },
      },
    ]);
  }, [onDeleted]);

  // S20: remove yourself from a post you are tagged on.
  const confirmRemoveTag = useCallback((post) => {
    Alert.alert('Markierung entfernen?', 'Du wirst aus diesem Beitrag entfernt und er erscheint nicht mehr unter „Markiert“ in deinem Profil.', [
      { text: 'Abbrechen', style: 'cancel' },
      {
        text: 'Entfernen',
        style: 'destructive',
        onPress: async () => {
          try {
            await removeMyTag(post.id);
          } catch (error) {
            if (error?.code !== 'TAG_NOT_FOUND') {
              Alert.alert('Entfernen fehlgeschlagen', getCommunityErrorMessage(error));
              return;
            }
          }
          try {
            onChange?.(await getPost(post.id));
          } catch (error) {
            // Tagged was what let a private post be opened; without it the post may be gone for you.
            if (error?.code === 'POST_NOT_FOUND') onDeleted?.(post.id);
          }
        },
      },
    ]);
  }, [onChange, onDeleted]);

  const openComments = useCallback((post) => {
    router.push({ pathname: '/social/post/comments/[postId]', params: { postId: post.id } });
  }, []);

  const openLikers = useCallback((post) => {
    router.push({ pathname: '/social/post/likes/[postId]', params: { postId: post.id } });
  }, []);

  const openAuthor = useCallback((post) => {
    if (post.isOwn) router.push('/(tabs)/profile');
    else router.push(`/user/${post.author.id}`);
  }, []);

  return { toggleLike, toggleSave, likeFromDoubleTap, confirmDelete, confirmRemoveTag, openComments, openLikers, openAuthor };
}
