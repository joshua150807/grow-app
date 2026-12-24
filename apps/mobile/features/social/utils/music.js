/**
 * S17c: music for stories and posts. Plain logic (no React, no native modules), so it can be tested.
 * The library and the files come from the backend (/v1/social/music); a story or post stores the
 * track id, the start and the length of the clip (5-15 s).
 */

export const MIN_CLIP_MS = 5000;
export const MAX_CLIP_MS = 15_000;
export const CLIP_LENGTHS = [5000, 10_000, 15_000];
export const DEFAULT_CLIP_MS = 15_000;
/** Sticker looks; "hidden" plays the music without a sticker ("Nur Ton"). */
export const MUSIC_STYLES = ['card', 'pill', 'icon', 'hidden'];

export const MUSIC_GENRES = ['chill', 'lofi', 'pop', 'hiphop', 'electronic', 'rock', 'acoustic', 'cinematic', 'ambient', 'classical', 'energy'];
export const MUSIC_GENRE_LABELS = {
  chill: 'Chill',
  lofi: 'Lo-Fi',
  pop: 'Pop',
  hiphop: 'Hip-Hop',
  electronic: 'Electronic',
  rock: 'Rock',
  acoustic: 'Akustik',
  cinematic: 'Cinematic',
  ambient: 'Ambient',
  classical: 'Klassik',
  energy: 'Workout',
};

const text = (value) => (typeof value === 'string' && value.trim() ? value.trim() : null);
const httpsUrl = (value) => (typeof value === 'string' && /^https:\/\//i.test(value) ? value : null);
const int = (value) => (Number.isFinite(Number(value)) ? Math.round(Number(value)) : null);

/** "1:05" */
export function formatMs(ms) {
  const total = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** A library track from the API; null when it cannot be played. */
export function normalizeTrack(raw) {
  if (!raw || typeof raw.id !== 'string') return null;
  const durationMs = int(raw.duration_ms);
  const url = httpsUrl(raw.url);
  if (!durationMs || durationMs < MIN_CLIP_MS || !url) return null;
  return {
    id: raw.id,
    title: text(raw.title) ?? 'Ohne Titel',
    artist: text(raw.artist) ?? '',
    genre: MUSIC_GENRES.includes(raw.genre) ? raw.genre : null,
    durationMs,
    waveform: Array.isArray(raw.waveform) ? raw.waveform.map((value) => Math.max(0, Math.min(100, Number(value) || 0))) : [],
    url,
    attribution: text(raw.attribution),
  };
}

export function normalizeTrackPage(payload) {
  const tracks = Array.isArray(payload?.tracks) ? payload.tracks.map(normalizeTrack).filter(Boolean) : [];
  return { tracks, nextOffset: Number.isInteger(payload?.next_offset) ? payload.next_offset : null };
}

export function normalizeGenres(payload) {
  const genres = Array.isArray(payload?.genres) ? payload.genres : [];
  return genres
    .filter((item) => MUSIC_GENRES.includes(item?.genre) && Number(item?.count) > 0)
    .map((item) => ({ genre: item.genre, label: MUSIC_GENRE_LABELS[item.genre], count: Number(item.count) }));
}

/**
 * Music of a story layer or a post from the API (title, artist and signed link included);
 * null when it cannot be played.
 */
export function normalizePlayback(raw) {
  if (!raw || typeof raw.track_id !== 'string') return null;
  const url = httpsUrl(raw.url);
  const startMs = int(raw.start_ms);
  const durationMs = int(raw.duration_ms);
  if (!url || startMs === null || startMs < 0 || !durationMs || durationMs < MIN_CLIP_MS || durationMs > MAX_CLIP_MS) return null;
  return {
    trackId: raw.track_id,
    title: text(raw.title) ?? 'Musik',
    artist: text(raw.artist) ?? '',
    attribution: text(raw.attribution),
    url,
    startMs,
    durationMs,
  };
}

/** The clip length that fits into the track (the track can be shorter than the wanted length). */
export function clipLength(wantedMs, trackDurationMs) {
  const wanted = Math.min(MAX_CLIP_MS, Math.max(MIN_CLIP_MS, Number(wantedMs) || DEFAULT_CLIP_MS));
  return Math.max(MIN_CLIP_MS, Math.min(wanted, Number(trackDurationMs) || wanted));
}

/** Keeps the clip inside the track; whole 100 ms steps. */
export function clampClipStart(startMs, durationMs, trackDurationMs) {
  const latest = Math.max(0, (Number(trackDurationMs) || 0) - durationMs);
  const start = Math.min(latest, Math.max(0, Number(startMs) || 0));
  return Math.floor(start / 100) * 100;
}

/**
 * A good default start: the loudest stretch of the waveform (often the chorus), skipping the
 * first seconds of quiet intros.
 */
export function suggestedStart(track, durationMs) {
  const bars = track?.waveform ?? [];
  const total = Number(track?.durationMs) || 0;
  if (bars.length < 4 || total <= durationMs) return 0;
  const barMs = total / bars.length;
  const window = Math.max(1, Math.round(durationMs / barMs));
  let best = 0;
  let bestSum = -1;
  for (let start = 0; start + window <= bars.length; start += 1) {
    let sum = 0;
    for (let index = start; index < start + window; index += 1) sum += bars[index];
    if (sum > bestSum) {
      bestSum = sum;
      best = start;
    }
  }
  return clampClipStart(best * barMs, durationMs, total);
}

/** Bars of the waveform squeezed or stretched to `count` bars. */
export function resampleWaveform(waveform, count) {
  const bars = Array.isArray(waveform) && waveform.length ? waveform : [];
  if (!bars.length || count <= 0) return new Array(Math.max(0, count)).fill(20);
  return Array.from({ length: count }, (_, index) => {
    const from = Math.floor((index * bars.length) / count);
    const to = Math.max(from + 1, Math.floor(((index + 1) * bars.length) / count));
    let peak = 0;
    for (let bar = from; bar < to && bar < bars.length; bar += 1) peak = Math.max(peak, bars[bar]);
    return peak;
  });
}

/** The chosen clip, as the editors keep it. */
export function createSelection(track, startMs, durationMs) {
  if (!track) return null;
  const length = clipLength(durationMs, track.durationMs);
  return {
    trackId: track.id,
    title: track.title,
    artist: track.artist,
    attribution: track.attribution ?? null,
    url: track.url,
    startMs: clampClipStart(startMs, length, track.durationMs),
    durationMs: length,
  };
}

/** Story layer for a chosen clip, a bit above the middle. */
export function createMusicOverlay(selection, localId, style = 'card') {
  if (!selection) return null;
  return {
    id: localId,
    type: 'music',
    ...selection,
    style: MUSIC_STYLES.includes(style) ? style : 'card',
    x: 0.5,
    y: 0.32,
    scale: 1,
    rotation: 0,
  };
}

/** What the API stores for a post (no title or link; the server looks those up). */
export function toApiClip(selection) {
  if (!selection?.trackId) return null;
  return { track_id: selection.trackId, start_ms: Math.max(0, Math.round(selection.startMs)), duration_ms: Math.round(selection.durationMs) };
}

/** Next sticker look when the sticker is tapped in the editor. */
export function nextMusicStyle(style) {
  const index = MUSIC_STYLES.indexOf(style);
  return MUSIC_STYLES[(index + 1) % MUSIC_STYLES.length];
}

/** "Titel · Künstler" for one line. */
export function trackLabel(item) {
  if (!item) return '';
  return item.artist ? `${item.title} · ${item.artist}` : item.title;
}
