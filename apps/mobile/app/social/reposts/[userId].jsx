import { useCallback } from 'react';
import { useLocalSearchParams } from 'expo-router';

import VideoFeed from '../../../features/feed/components/VideoFeed';
import { getSavedVideoIds } from '../../../features/feed/services/videos';
import { getProfileReposts } from '../../../features/social/services/profileExtrasApi';

const MAX_PAGES = 4;
const first = (value) => (Array.isArray(value) ? value[0] : value);

/** Profil-Redesign: plays the Seeds a person reposted, starting at the tapped one. */
export default function ProfileRepostsFeedScreen() {
  const params = useLocalSearchParams();
  const userId = first(params.userId);
  const initialIndex = Math.max(0, Number(first(params.initialIndex) ?? 0) || 0);

  const loadVideos = useCallback(async () => {
    if (!userId) return [];
    const videos = [];
    let cursor = null;
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const result = await getProfileReposts(userId, cursor);
      videos.push(...result.videos);
      cursor = result.nextCursor;
      if (!cursor) break;
    }
    const savedIds = new Set(await getSavedVideoIds().catch(() => []));
    return videos.map((video) => ({ ...video, saved: savedIds.has(video.id) }));
  }, [userId]);

  return (
    <VideoFeed
      loadVideos={loadVideos}
      initialIndex={initialIndex}
      emptyTitle="Keine Seeds"
      emptyText="Hier wurden noch keine Seeds gepostet."
      errorMessage="Seeds konnten nicht geladen werden."
      showBackButton
    />
  );
}
