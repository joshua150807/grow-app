import { useEffect, useSyncExternalStore } from 'react';
import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';

import { logger } from '../../../lib/logger';

/**
 * S17c: one player for story and post music, so only one clip plays at a time. A clip loops between
 * its start and end. Sound on/off is remembered per place for the session: stories start with
 * sound, posts in the feed start muted (like their videos).
 */
const IDLE = Object.freeze({ key: null, playing: false, loading: false });
const muted = { story: false, post: true, editor: false };

let state = { ...IDLE, muted: { ...muted } };
let player = null;
let subscription = null;
let clip = null;
const listeners = new Set();

function emit(patch) {
  state = { ...state, ...patch };
  for (const listener of listeners) listener();
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getPlayer() {
  if (player) return player;
  player = createAudioPlayer(null, { updateInterval: 100 });
  subscription = player.addListener?.('playbackStatusUpdate', (status) => {
    if (!clip) return;
    const position = Number.isFinite(status?.currentTime) ? status.currentTime * 1000 : 0;
    // Loop the clip: back to its start at its end (or when the file ends first).
    if (status?.didJustFinish || position >= clip.startMs + clip.durationMs) {
      if (clip.loop) {
        void player.seekTo(clip.startMs / 1000).catch(() => null);
        if (!player.playing && !clip.paused) player.play();
      } else {
        player.pause();
        emit({ playing: false });
      }
      return;
    }
    if (state.loading && status?.isLoaded) emit({ loading: false });
  });
  return player;
}

/** Set before every new clip: voice messages and recordings change the audio mode, too. */
async function ensureMode() {
  try {
    await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false, shouldPlayInBackground: false, interruptionMode: 'doNotMix' });
  } catch (error) {
    logger.debug('[MusicPlayer] audio mode failed:', error);
  }
}

function applyVolume() {
  if (!player || !clip) return;
  player.muted = Boolean(muted[clip.place]);
}

/**
 * Plays a clip. `key` names who plays (e.g. the story id); the same key with the same clip only
 * resumes. `place`: story, post or editor (sound on/off is kept per place).
 */
export async function playClip({ key, url, startMs, durationMs, place = 'story', loop = true }) {
  if (!key || !url) return;
  try {
    await ensureMode();
    const instance = getPlayer();
    const same = clip && clip.key === key && clip.url === url && clip.startMs === startMs && clip.durationMs === durationMs;
    if (same) {
      clip.paused = false;
      clip.place = place;
      applyVolume();
      instance.play();
      emit({ key, playing: true });
      return;
    }
    clip = { key, url, startMs, durationMs, place, loop, paused: false };
    emit({ key, playing: true, loading: true });
    instance.replace({ uri: url });
    applyVolume();
    await instance.seekTo(startMs / 1000).catch(() => null);
    if (clip?.key !== key) return;
    instance.play();
  } catch (error) {
    logger.debug('[MusicPlayer] play failed:', error);
    emit({ ...IDLE });
  }
}

/** Pauses when `key` is playing (or always without a key). */
export function pauseClip(key = null) {
  if (!player || !clip || (key && clip.key !== key)) return;
  clip.paused = true;
  player.pause();
  emit({ playing: false });
}

/** Stops when `key` is playing (or always without a key). */
export function stopClip(key = null) {
  if (!player || !clip || (key && clip.key !== key)) return;
  clip = null;
  player.pause();
  emit({ ...IDLE });
}

export function setMusicMuted(place, value) {
  muted[place] = Boolean(value);
  applyVolume();
  emit({ muted: { ...muted } });
}

export function toggleMusicMuted(place) {
  setMusicMuted(place, !muted[place]);
}

export function useMusicPlayerState() {
  return useSyncExternalStore(subscribe, () => state, () => state);
}

/**
 * Plays `playback` (normalized music of a story or post) while `active`; pauses when it is not,
 * stops when the screen goes away.
 */
export function useClipPlayback(key, playback, active, place) {
  const url = playback?.url ?? null;
  const startMs = playback?.startMs ?? 0;
  const durationMs = playback?.durationMs ?? 0;
  useEffect(() => {
    if (!key || !url) return undefined;
    if (active) void playClip({ key, url, startMs, durationMs, place });
    else pauseClip(key);
    return undefined;
  }, [active, durationMs, key, place, startMs, url]);
  useEffect(() => () => { if (key) stopClip(key); }, [key]);
}

/** For tests and sign-out: forget the player. */
export function releaseMusicPlayer() {
  clip = null;
  subscription?.remove?.();
  subscription = null;
  try {
    player?.remove?.();
  } catch {
    // already released
  }
  player = null;
  state = { ...IDLE, muted: { ...muted } };
}
