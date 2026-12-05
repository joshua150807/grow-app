import { requestApiV1 } from '../../../services/apiClient';
import { CommunityResponseError } from './communityNormalizers';

function nullableText(value) {
  return typeof value === 'string' && value.trim() ? value : null;
}

export function normalizeSharedVideo(payload) {
  const video = payload?.video;
  if (!video || typeof video.id !== 'string' || !nullableText(video.video_url)) throw new CommunityResponseError();
  return {
    id: video.id,
    title: nullableText(video.title),
    source: video.video_url,
    thumbnail: nullableText(video.thumbnail_url),
  };
}

export function normalizeShareResults(payload) {
  if (!Array.isArray(payload?.results)) throw new CommunityResponseError();
  const results = payload.results.map((result) => ({
    target: result?.target ?? null,
    status: result?.status === 'sent' ? 'sent' : 'failed',
    conversationId: nullableText(result?.conversation_id),
    errorCode: nullableText(result?.error_code),
  }));
  return { results, sentCount: results.filter((result) => result.status === 'sent').length };
}

export function getSharedVideo(videoId) {
  return requestApiV1(`/v1/videos/${encodeURIComponent(videoId)}`, {}, normalizeSharedVideo);
}

export function shareVideo({ videoId, targets, body, clientShareId }) {
  return requestApiV1('/v1/video-shares', {
    method: 'POST',
    body: {
      video_id: videoId,
      client_share_id: clientShareId,
      targets,
      ...(body ? { body } : {}),
    },
  }, normalizeShareResults);
}
