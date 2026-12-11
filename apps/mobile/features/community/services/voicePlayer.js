import { useSyncExternalStore } from 'react';
import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';

import { logger } from '../../../lib/logger';
import { nextRate } from '../utils/chatVoice';

/**
 * B5: one player for all voice messages of the app, so only one plays at a time. Plays with the
 * silent switch on (like WhatsApp) and continues with the next voice message of the same sender
 * (`getNext`). `onStart` is called once per message and session (marks it as played).
 */
const IDLE = Object.freeze({ messageId: null, playing: false, positionMs: 0, durationMs: 0, rate: 1 });

let state = IDLE;
let rate = 1;
let player = null;
let subscription = null;
let context = null;
const listeners = new Set();
const started = new Set();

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
    if (!state.messageId) return;
    const durationMs = Number.isFinite(status?.duration) && status.duration > 0 ? Math.round(status.duration * 1000) : state.durationMs;
    if (status?.didJustFinish) {
      finish();
      return;
    }
    emit({
      playing: Boolean(status?.playing),
      positionMs: Number.isFinite(status?.currentTime) ? Math.round(status.currentTime * 1000) : state.positionMs,
      durationMs,
    });
  });
  return player;
}

function finish() {
  const done = context;
  const finishedId = state.messageId;
  emit({ ...IDLE, rate });
  context = null;
  const next = done?.getNext?.(finishedId);
  if (next) void start(next, done);
}

async function start(message, options = {}) {
  const url = message?.voice?.url;
  if (!url) return;
  context = { getNext: options.getNext ?? null, onStart: options.onStart ?? null };
  emit({ messageId: message.id, playing: true, positionMs: 0, durationMs: message.voice.durationMs ?? 0, rate });
  try {
    await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false, shouldPlayInBackground: false, interruptionMode: 'doNotMix' });
  } catch (error) {
    logger.debug('[Voice] Audio mode failed:', error?.message ?? 'UNKNOWN');
  }
  try {
    const audio = getPlayer();
    audio.replace({ uri: url });
    audio.setPlaybackRate?.(rate);
    audio.play();
    if (!started.has(message.id)) {
      started.add(message.id);
      options.onStart?.(message);
    }
  } catch (error) {
    logger.debug('[Voice] Play failed:', error?.message ?? 'UNKNOWN');
    emit({ ...IDLE, rate });
  }
}

/** Play / pause the message; another message playing stops first. */
export function toggleVoice(message, options) {
  if (!message?.id) return;
  if (state.messageId === message.id && player) {
    if (state.playing) {
      player.pause();
      emit({ playing: false });
    } else {
      player.play();
      emit({ playing: true });
    }
    return;
  }
  void start(message, options);
}

/** Jump to a position (0..1) of the message; starts it when another one was playing. */
export async function seekVoice(message, fraction, options) {
  if (!message?.id) return;
  const durationMs = state.messageId === message.id && state.durationMs ? state.durationMs : message.voice?.durationMs ?? 0;
  const positionMs = Math.round(Math.max(0, Math.min(1, fraction)) * durationMs);
  if (state.messageId !== message.id) await start(message, options);
  try {
    await player?.seekTo(positionMs / 1000);
    emit({ positionMs });
  } catch (error) {
    logger.debug('[Voice] Seek failed:', error?.message ?? 'UNKNOWN');
  }
}

/** 1× → 1,5× → 2× (kept for the next messages). */
export function cycleVoiceRate() {
  rate = nextRate(rate);
  player?.setPlaybackRate?.(rate);
  emit({ rate });
  return rate;
}

/** Stops playback (recording starts, chat closes). */
export function stopVoice() {
  if (!state.messageId) return;
  try {
    player?.pause();
  } catch {
    // ignore
  }
  context = null;
  emit({ ...IDLE, rate });
}

export function getVoiceState() {
  return state;
}

/** State of one message: idle values unless it is the one playing. */
export function useVoicePlayback(messageId) {
  const snapshot = useSyncExternalStore(subscribe, getVoiceState, getVoiceState);
  if (snapshot.messageId !== messageId) return { active: false, playing: false, positionMs: 0, durationMs: 0, rate: snapshot.rate };
  return { active: true, ...snapshot };
}

/** For tests: forget the player. */
export function resetVoicePlayerForTests() {
  subscription?.remove?.();
  subscription = null;
  player = null;
  context = null;
  rate = 1;
  started.clear();
  state = IDLE;
}
