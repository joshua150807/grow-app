const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { loadModule } = require('../testUtils/loadModule.cjs');

const voice = loadModule(path.resolve(__dirname, './chatVoice.js'));
const images = loadModule(path.resolve(__dirname, './chatImages.js'));
const actions = loadModule(path.resolve(__dirname, './messageActions.js'), { './chatImages': images });
const communityNormalizers = loadModule(path.resolve(__dirname, '../services/communityNormalizers.js'));
const normalizers = loadModule(path.resolve(__dirname, '../services/conversationNormalizers.js'), {
  './communityNormalizers': communityNormalizers,
});

test('duration and preview texts', () => {
  assert.equal(voice.formatVoiceDuration(0), '0:00');
  assert.equal(voice.formatVoiceDuration(7_400), '0:07');
  assert.equal(voice.formatVoiceDuration(75_000), '1:15');
  assert.equal(voice.formatVoiceDuration(600_000), '10:00');
  assert.equal(voice.formatVoiceDuration(NaN), '0:00');
  assert.equal(voice.voicePreviewText(12_400), '🎤 Sprachnachricht (0:12)');
  assert.equal(voice.voicePreviewText(null), '🎤 Sprachnachricht');
});

test('metering to level: silence flat, loud speech high, bounds kept', () => {
  assert.equal(voice.meteringToLevel(-160), 0);
  assert.equal(voice.meteringToLevel(-50), 0);
  assert.equal(voice.meteringToLevel(0), 100);
  assert.equal(voice.meteringToLevel(5), 100);
  assert.equal(voice.meteringToLevel(undefined), 0);
  const mid = voice.meteringToLevel(-20);
  assert.ok(mid > 30 && mid < 80, String(mid));
});

test('waveform is squeezed to at most 48 bars within 0..100', () => {
  assert.deepEqual(voice.compressWaveform([]), []);
  assert.deepEqual(voice.compressWaveform([10, 120, -5]), [10, 100, 0]);
  const long = Array.from({ length: 1000 }, (_, index) => (index % 10) * 10);
  const bars = voice.compressWaveform(long);
  assert.equal(bars.length, 48);
  assert.ok(bars.every((bar) => bar >= 0 && bar <= 100 && Number.isInteger(bar)));
  assert.equal(voice.compressWaveform(long, 200).length, 64);
  assert.equal(voice.displayWaveform([], 5).length, 5);
  assert.deepEqual(voice.displayWaveform([0, 100], 4), [8, 8, 100, 100]);
});

test('hold gesture: slide left cancels, slide up locks, short recordings are not sent', () => {
  assert.equal(voice.recordGestureState(0, 0), 'record');
  assert.equal(voice.recordGestureState(-60, -20), 'record');
  assert.equal(voice.recordGestureState(-120, 0), 'cancel');
  assert.equal(voice.recordGestureState(-10, -90), 'lock');
  assert.equal(voice.recordGestureState(-130, -90), 'cancel');
  assert.equal(voice.cancelProgress(-55), 0.5);
  assert.equal(voice.cancelProgress(20), 0);
  assert.equal(voice.finishDecision(999), 'too_short');
  assert.equal(voice.finishDecision(1000), 'send');
  assert.equal(voice.VOICE_MAX_MS, 600_000);
  assert.equal(voice.VOICE_WARN_MS, 590_000);
});

test('speed cycles 1× → 1,5× → 2× → 1× and seeking stays within the recording', () => {
  assert.equal(voice.nextRate(1), 1.5);
  assert.equal(voice.nextRate(1.5), 2);
  assert.equal(voice.nextRate(2), 1);
  assert.equal(voice.rateLabel(1.5), '1,5×');
  assert.equal(voice.seekPosition(0.5, 10_000), 5_000);
  assert.equal(voice.seekPosition(2, 10_000), 10_000);
  assert.equal(voice.seekPosition(-1, 10_000), 0);
});

test('auto-play continues only with the next voice message of the same sender', () => {
  const v = (id, sender, extra = {}) => ({ id, kind: 'voice', status: 'sent', sender: { id: sender }, voice: { url: `u${id}` }, ...extra });
  // newest first
  const list = [v('4', 'a'), { id: '3', kind: 'text', status: 'sent', sender: { id: 'a' } }, v('2', 'b'), v('1', 'b'), v('0', 'a')];
  assert.equal(voice.nextVoiceInRun(list, '1')?.id, '2');
  assert.equal(voice.nextVoiceInRun(list, '2'), null);
  assert.equal(voice.nextVoiceInRun(list, '0'), null);
  assert.equal(voice.nextVoiceInRun(list, '4'), null);
  assert.equal(voice.nextVoiceInRun([v('2', 'b', { deleted: true }), v('1', 'b')], '1'), null);
  assert.equal(voice.nextVoiceInRun([v('2', 'b', { voice: { url: null } }), v('1', 'b')], '1'), null);
});

test('voice messages: normalized, forwardable, not editable', () => {
  const message = normalizers.normalizeMessage({
    id: 'm1', created_at: '2026-12-01 10:00:00+00', kind: 'voice', body: '🎤 Sprachnachricht (0:12)', sender: { id: 'me' },
    voice: { id: 'u1', url: 'https://r2/a.m4a', duration_ms: 12_400, waveform: [5, 300, -2, 'x'], played: true },
  });
  assert.equal(message.kind, 'voice');
  assert.deepEqual(message.voice, { id: 'u1', url: 'https://r2/a.m4a', durationMs: 12_400, waveform: [5, 100, 0, 0], played: true });
  assert.equal(actions.canForward(message), true);
  assert.equal(actions.canForward({ ...message, voice: { ...message.voice, url: null } }), false);
  assert.equal(actions.canEdit({ ...message, createdAt: new Date().toISOString() }, 'me'), false);
  assert.equal(normalizers.normalizeMessage({ id: 'm2', created_at: 'x', kind: 'voice', deleted: true, voice: { id: 'u1' } }).voice, null);
});

test('voice upload: file path streams from disk, grant asks for chat audio, errors are clear', async () => {
  class MediaUploadError extends Error { constructor(code, message) { super(message); this.code = code; } }
  const upload = loadModule(path.resolve(__dirname, '../services/chatVoiceUpload.js'), {
    '../../social/services/postApi': {},
    '../../social/services/mediaUpload': { MediaUploadError },
    '../../social/services/nativeFileUpload': { createNativeFileUploader: () => null },
  });
  const calls = [];
  const api = {
    createMediaUpload: async (input) => { calls.push(['grant', input]); return { upload: { id: 'up1' }, uploadUrl: 'https://r2/put', uploadHeaders: { 'content-type': 'audio/mp4' } }; },
    completeMediaUpload: async (id) => { calls.push(['complete', id]); return { id, durationMs: 4000 }; },
  };
  const fileUploader = {
    size: async () => 50_000,
    put: async (url, uri) => { calls.push(['put', url, uri]); return { ok: true }; },
  };
  const result = await upload.uploadVoiceRecording('file:///rec.m4a', { api, fileUploader });
  assert.equal(result.id, 'up1');
  assert.deepEqual(calls, [
    ['grant', { purpose: 'chat', contentType: 'audio/mp4', byteSize: 50_000 }],
    ['put', 'https://r2/put', 'file:///rec.m4a'],
    ['complete', 'up1'],
  ]);

  // Without the native uploader (web): blob via fetch.
  const fetchImpl = async (url, options) => (options ? { ok: true } : { blob: async () => ({ size: 10 }) });
  assert.equal((await upload.uploadVoiceRecording('blob:rec', { api, fileUploader: null, fetchImpl })).id, 'up1');

  await assert.rejects(upload.uploadVoiceRecording('', { api, fileUploader }), { code: 'MEDIA_INVALID' });
  await assert.rejects(upload.uploadVoiceRecording('file:///a', { api, fileUploader: { ...fileUploader, size: async () => 11 * 1024 * 1024 } }), { code: 'MEDIA_TOO_LARGE' });
  await assert.rejects(upload.uploadVoiceRecording('file:///a', { api, fileUploader: { ...fileUploader, put: async () => ({ ok: false }) } }), { code: 'MEDIA_UPLOAD_FAILED' });
});

test('central player: one message at a time, plays in silent mode, continues with the next and marks once', async () => {
  const events = [];
  let statusListener = null;
  const fakePlayer = {
    replace: (source) => events.push(['replace', source.uri]),
    setPlaybackRate: (r) => events.push(['rate', r]),
    play: () => events.push(['play']),
    pause: () => events.push(['pause']),
    seekTo: async (seconds) => events.push(['seek', seconds]),
    addListener: (name, listener) => { statusListener = listener; return { remove() {} }; },
  };
  const modes = [];
  const player = loadModule(path.resolve(__dirname, '../services/voicePlayer.js'), {
    react: { useSyncExternalStore: (_s, get) => get() },
    'expo-audio': { createAudioPlayer: () => fakePlayer, setAudioModeAsync: async (mode) => modes.push(mode) },
    '../../../lib/logger': { logger: { debug() {} } },
    '../utils/chatVoice': voice,
  });
  const m = (id) => ({ id, kind: 'voice', status: 'sent', sender: { id: 'b' }, voice: { url: `https://r2/${id}.m4a`, durationMs: 4000 } });
  const marked = [];
  const options = { getNext: (id) => (id === '1' ? m('2') : null), onStart: (message) => marked.push(message.id) };

  player.toggleVoice(m('1'), options);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(modes[0].playsInSilentMode, true);
  assert.equal(player.getVoiceState().messageId, '1');
  assert.deepEqual(events.slice(0, 3), [['replace', 'https://r2/1.m4a'], ['rate', 1], ['play']]);

  player.toggleVoice(m('1'), options);
  assert.equal(player.getVoiceState().playing, false);
  player.toggleVoice(m('1'), options);
  assert.equal(player.getVoiceState().playing, true);

  assert.equal(player.cycleVoiceRate(), 1.5);
  statusListener({ currentTime: 1.2, duration: 4, playing: true });
  assert.equal(player.getVoiceState().positionMs, 1200);

  statusListener({ didJustFinish: true });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(player.getVoiceState().messageId, '2');
  assert.ok(events.some((event) => event[0] === 'replace' && event[1] === 'https://r2/2.m4a'));

  player.toggleVoice(m('1'), options);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(marked, ['1', '2']);

  player.stopVoice();
  assert.equal(player.getVoiceState().messageId, null);
  player.resetVoicePlayerForTests();
});
