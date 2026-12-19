const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { loadModule } = require('../community/testUtils/loadModule.cjs');

const music = loadModule(path.resolve(__dirname, './utils/music.js'));
const socialNormalizers = loadModule(path.resolve(__dirname, './services/socialNormalizers.js'));
const drawing = loadModule(path.resolve(__dirname, './utils/drawing.js'));
const stories = loadModule(path.resolve(__dirname, './services/storyNormalizers.js'), { './socialNormalizers': socialNormalizers, '../utils/music': music, '../utils/drawing': drawing });
const state = loadModule(path.resolve(__dirname, './utils/storyState.js'), { './drawing': drawing });
const posts = loadModule(path.resolve(__dirname, './services/postNormalizers.js'), { './socialNormalizers': socialNormalizers, '../utils/music': music });

const rawTrack = {
  id: 't1', title: 'Morning Run', artist: 'Grow', genre: 'energy', duration_ms: 60_000,
  waveform: [10, 20, 150, -5], url: 'https://media.example.com/music/t1.m4a', attribution: null,
};
const rawPlayback = { track_id: 't1', title: 'Morning Run', artist: 'Grow', attribution: null, url: 'https://media.example.com/music/t1.m4a', start_ms: 12_000, duration_ms: 15_000 };

test('S17c: tracks are normalized and unplayable ones are dropped', () => {
  const track = music.normalizeTrack(rawTrack);
  assert.equal(track.durationMs, 60_000);
  assert.deepEqual(track.waveform, [10, 20, 100, 0]);
  assert.equal(track.genre, 'energy');
  assert.equal(music.normalizeTrack({ ...rawTrack, url: 'http://insecure.example.com/a.m4a' }), null);
  assert.equal(music.normalizeTrack({ ...rawTrack, duration_ms: 3000 }), null);
  const page = music.normalizeTrackPage({ tracks: [rawTrack, { id: 1 }], next_offset: 30 });
  assert.equal(page.tracks.length, 1);
  assert.equal(page.nextOffset, 30);
  assert.equal(music.normalizeTrackPage({ tracks: [], next_offset: null }).nextOffset, null);
});

test('S17c: genres keep only known ones with tracks and get German labels', () => {
  const genres = music.normalizeGenres({ genres: [{ genre: 'energy', count: 3 }, { genre: 'polka', count: 2 }, { genre: 'chill', count: 0 }] });
  assert.deepEqual(genres, [{ genre: 'energy', label: 'Workout', count: 3 }]);
});

test('S17c: playback needs a https link and a 5–15 s clip', () => {
  assert.deepEqual(music.normalizePlayback(rawPlayback), {
    trackId: 't1', title: 'Morning Run', artist: 'Grow', attribution: null, url: rawPlayback.url, startMs: 12_000, durationMs: 15_000,
  });
  assert.equal(music.normalizePlayback({ ...rawPlayback, url: null }), null);
  assert.equal(music.normalizePlayback({ ...rawPlayback, duration_ms: 20_000 }), null);
  assert.equal(music.normalizePlayback({ ...rawPlayback, start_ms: -1 }), null);
  assert.equal(music.normalizePlayback(null), null);
});

test('S17c: the clip stays inside the track', () => {
  assert.equal(music.clipLength(15_000, 60_000), 15_000);
  assert.equal(music.clipLength(15_000, 8000), 8000);
  assert.equal(music.clipLength(99_000, 60_000), 15_000);
  assert.equal(music.clipLength(1000, 60_000), 5000);
  assert.equal(music.clampClipStart(55_000, 15_000, 60_000), 45_000);
  assert.equal(music.clampClipStart(-10, 15_000, 60_000), 0);
  assert.equal(music.clampClipStart(12_345, 15_000, 60_000), 12_300);
});

test('S17c: the suggested start is the loudest stretch', () => {
  const track = { durationMs: 40_000, waveform: [5, 5, 5, 5, 90, 90, 5, 5] };
  assert.equal(music.suggestedStart(track, 10_000), 20_000);
  assert.equal(music.suggestedStart({ durationMs: 10_000, waveform: [1, 2, 3, 4] }, 15_000), 0);
});

test('S17c: waveform resampling keeps the peaks', () => {
  assert.deepEqual(music.resampleWaveform([1, 9, 2, 8], 2), [9, 8]);
  assert.equal(music.resampleWaveform([1, 2], 6).length, 6);
  assert.deepEqual(music.resampleWaveform([], 3), [20, 20, 20]);
});

test('S17c: selection, story layer and API clip', () => {
  const track = music.normalizeTrack(rawTrack);
  const selection = music.createSelection(track, 50_000, 15_000);
  assert.equal(selection.startMs, 45_000);
  assert.equal(selection.durationMs, 15_000);
  const layer = music.createMusicOverlay(selection, 'l1');
  assert.equal(layer.type, 'music');
  assert.equal(layer.style, 'card');
  assert.equal(music.createMusicOverlay(selection, 'l2', 'odd').style, 'card');
  assert.deepEqual(music.toApiClip(selection), { track_id: 't1', start_ms: 45_000, duration_ms: 15_000 });
  assert.equal(music.toApiClip(null), null);
  assert.equal(music.nextMusicStyle('card'), 'pill');
  assert.equal(music.nextMusicStyle('hidden'), 'card');
  assert.equal(music.trackLabel(selection), 'Morning Run · Grow');
  assert.equal(music.formatMs(75_400), '1:15');
});

test('S17c: music layers go to the API and image stories last as long as the clip', () => {
  const track = music.normalizeTrack(rawTrack);
  const layer = music.createMusicOverlay(music.createSelection(track, 0, 10_000), 'l1', 'pill');
  const [api] = state.toApiOverlays([layer]);
  assert.equal(api.type, 'music');
  assert.equal(api.track_id, 't1');
  assert.equal(api.start_ms, 0);
  assert.equal(api.duration_ms, 10_000);
  assert.equal(api.style, 'pill');
  assert.equal(state.toApiOverlays([{ ...layer, durationMs: 20_000 }]).length, 0);
  assert.equal(state.storyDurationMs({ media: { kind: 'image' }, overlays: [{ type: 'music', durationMs: 10_000 }] }), 10_000);
});

test('S17c: stories and posts read music from the API', () => {
  const overlay = stories.normalizeOverlay({ type: 'music', x: 0.5, y: 0.3, scale: 1, rotation: 0, style: 'icon', ...rawPlayback });
  assert.equal(overlay.type, 'music');
  assert.equal(overlay.style, 'icon');
  assert.equal(overlay.startMs, 12_000);
  assert.equal(overlay.url, rawPlayback.url);
  assert.equal(stories.normalizeOverlay({ type: 'music', x: 0.5, y: 0.3, ...rawPlayback, url: null }), null);
  const base = {
    id: 'p1', author: { id: 'u1', username: 'alpha', avatar_url: '' }, caption: '', comments_enabled: true, status: 'published',
    media: [{ id: 'm1', url: 'https://d', thumb_url: null, width: 1, height: 1 }], like_count: 0, comment_count: 0, created_at: '2026-12-06 10:00:00+00',
  };
  assert.equal(posts.normalizePost({ post: { ...base, music: rawPlayback } }).music.trackId, 't1');
  assert.equal(posts.normalizePost({ post: base }).music, null);
});
