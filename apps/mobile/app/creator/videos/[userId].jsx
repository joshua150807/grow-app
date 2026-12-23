import { useCallback } from 'react';
import { useLocalSearchParams } from 'expo-router';

import { getCreatorVideos } from '../../../features/creator/services/creatorApi';
import VideoFeed from '../../../features/feed/components/VideoFeed';
import { getSavedVideoIds } from '../../../features/feed/services/videos';

const first = (value) => (Array.isArray(value) ? value[0] : value);

/** Creator-System: plays a creator's approved videos, starting at the tapped one. */
export default function CreatorVideosFeedScreen() {
  const params = useLocalSearchParams();
  const userId = first(params.userId);
  const initialIndex = Math.max(0, Number(first(params.initialIndex) ?? 0) || 0);

  const loadVideos = useCallback(async () => {
    if (!userId) return [];
    const { videos } = await getCreatorVideos(userId);
    const savedIds = new Set(await getSavedVideoIds().catch(() => []));
    return videos.map((video) => ({ ...video, saved: savedIds.has(video.id) }));
  }, [userId]);

  return (
    <VideoFeed
      loadVideos={loadVideos}
      initialIndex={initialIndex}
      emptyTitle="Keine Videos"
      emptyText="Hier gibt es noch keine Videos."
      errorMessage="Videos konnten nicht geladen werden."
      showBackButton
    />
  );
}
