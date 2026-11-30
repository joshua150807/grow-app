import { supabase } from '../../../services/supabaseClient';
import { ProfileApiError, requestProfileV1 } from '../../profile/services/profiles';

export async function loadAdminVideoAnalytics(limit = 100) {
  const { data, error } = await supabase.rpc('get_admin_video_analytics', {
    limit_count: limit,
  });

  if (error) {
    throw error;
  }

  return (data ?? []).map((item) => ({
    id: item.video_id,
    title: item.title ?? 'Unbenanntes Video',
    thumbnailUrl: item.thumbnail_url ?? null,
    videoUrl: item.video_url ?? null,
    viewsCount: Number(item.views_count ?? 0),
    savesCount: Number(item.saves_count ?? 0),
    ratingsCount: Number(item.ratings_count ?? 0),
    thumbsDownCount: Number(item.thumbs_down_count ?? 0),
    negativeCount: Number(item.thumbs_down_count ?? 0),
    neutralCount: Number(item.neutral_count ?? 0),
    thumbsUpCount: Number(item.thumbs_up_count ?? 0),
    goodCount: Number(item.thumbs_up_count ?? 0),
    fireCount: Number(item.fire_count ?? 0),
    score: Number(item.score ?? 0),
  }));
}
// Fallback for the CEO dashboard preview when the analytics RPC row carries no video_url.
export async function resolveAdminVideoUrl(videoId) {
  if (!videoId) return null;

  const { data, error } = await supabase
    .from('videos')
    .select('video_url')
    .eq('id', videoId)
    .maybeSingle();

  if (error) {
    throw error;
  }

  return data?.video_url ?? null;
}

const KNOWN_RATING_KEYS = new Set(['fire', 'thumbs_up', 'neutral', 'thumbs_down']);

export function normalizeAdminVideoRatings(payload) {
  if (!payload || !Array.isArray(payload.ratings)) {
    throw new ProfileApiError('Admin video ratings returned an invalid response.', {
      code: 'ADMIN_VIDEO_RATINGS_INVALID_RESPONSE',
    });
  }

  return payload.ratings.map((item) => ({
    userId: String(item?.userId ?? ''),
    username: typeof item?.username === 'string' && item.username.trim() ? item.username : null,
    rating: KNOWN_RATING_KEYS.has(item?.rating) ? item.rating : 'unknown',
    ratedAt: typeof item?.ratedAt === 'string' ? item.ratedAt : null,
  }));
}

// Who rated a video how. Served by the API (admin/CEO only, checked in the backend), since
// the app itself may only read the signed-in user's own rows from video_ratings.
export async function loadAdminVideoRatings(videoId) {
  return requestProfileV1(
    `/v1/admin/videos/${encodeURIComponent(videoId)}/ratings`,
    { method: 'GET' },
    normalizeAdminVideoRatings,
  );
}
