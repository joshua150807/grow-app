import { requestApiV1 } from '../../../services/apiClient';
import { normalizeGenres, normalizeTrackPage } from '../utils/music';

/** S17c: the music library (search, genre, "Beliebt"/"Neu"), page by page. */
export function listMusic({ query = '', genre = null, sort = 'popular', offset = 0, signal } = {}) {
  const q = `${query ?? ''}`.trim().slice(0, 60);
  return requestApiV1('/v1/social/music', {
    query: { ...(q ? { q } : {}), ...(genre ? { genre } : {}), sort, ...(offset ? { offset } : {}) },
    signal,
  }, normalizeTrackPage);
}

export function listMusicGenres() {
  return requestApiV1('/v1/social/music/genres', {}, normalizeGenres);
}
