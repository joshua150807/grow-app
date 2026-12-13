// B5: voice messages — pure helpers (recording limits, waveform, gestures, playback order).

export const VOICE_MAX_MS = 10 * 60 * 1000;
/** Haptic warning 10 seconds before the limit; at the limit the recording is sent. */
export const VOICE_WARN_MS = VOICE_MAX_MS - 10_000;
/** Shorter recordings are not sent ("Zum Aufnehmen gedrückt halten"). */
export const VOICE_MIN_MS = 1_000;
export const VOICE_WAVEFORM_BARS = 48;
export const VOICE_RATES = [1, 1.5, 2];
/** Slide left this far to cancel, up this far to lock (points). */
export const VOICE_CANCEL_DX = -110;
export const VOICE_LOCK_DY = -80;
export const VOICE_HOLD_HINT = 'Zum Aufnehmen gedrückt halten';

/** "0:07", "1:15", "10:00". */
export function formatVoiceDuration(ms) {
  const total = Number.isFinite(ms) && ms > 0 ? Math.round(ms / 1000) : 0;
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

/** Text for previews and old builds: "🎤 Sprachnachricht (0:12)". */
export function voicePreviewText(ms) {
  return Number.isFinite(ms) && ms > 0 ? `🎤 Sprachnachricht (${formatVoiceDuration(ms)})` : '🎤 Sprachnachricht';
}

/**
 * Recorder metering (dBFS, about -160..0) → level 0..100. Quiet room noise (< -50 dB) is flat,
 * speech lands in the upper half.
 */
export function meteringToLevel(db) {
  if (!Number.isFinite(db)) return 0;
  const floor = -50;
  if (db <= floor) return 0;
  if (db >= 0) return 100;
  return Math.round(((db - floor) / -floor) ** 1.5 * 100);
}

/** Squeezes the levels of a whole recording into `bars` bars (average per slice), 0..100 each. */
export function compressWaveform(levels, bars = VOICE_WAVEFORM_BARS) {
  const list = Array.isArray(levels) ? levels.filter((value) => Number.isFinite(value)) : [];
  const count = Math.max(1, Math.min(64, Math.floor(bars)));
  if (!list.length) return [];
  if (list.length <= count) return list.map((value) => clampLevel(value));
  const result = [];
  for (let bar = 0; bar < count; bar += 1) {
    const start = Math.floor((bar * list.length) / count);
    const end = Math.max(start + 1, Math.floor(((bar + 1) * list.length) / count));
    let sum = 0;
    let peak = 0;
    for (let index = start; index < end; index += 1) {
      sum += list[index];
      peak = Math.max(peak, list[index]);
    }
    // Mix of average and peak: short syllables stay visible.
    result.push(clampLevel((sum / (end - start)) * 0.6 + peak * 0.4));
  }
  return result;
}

/** Bars for display: stretches/fills the stored waveform to `bars`; a flat line when none. */
export function displayWaveform(waveform, bars = 32) {
  const list = Array.isArray(waveform) ? waveform : [];
  if (!list.length) return Array.from({ length: bars }, () => 12);
  return Array.from({ length: bars }, (_, index) => {
    const value = list[Math.min(list.length - 1, Math.floor((index * list.length) / bars))];
    return Math.max(8, clampLevel(value));
  });
}

function clampLevel(value) {
  return Math.max(0, Math.min(100, Math.round(value)));
}

/**
 * Finger position while holding the mic (dx/dy since the press): 'cancel' after sliding left,
 * 'lock' after sliding up, else 'record'. Cancel wins once reached.
 */
export function recordGestureState(dx, dy) {
  if (Number.isFinite(dx) && dx <= VOICE_CANCEL_DX) return 'cancel';
  if (Number.isFinite(dy) && dy <= VOICE_LOCK_DY) return 'lock';
  return 'record';
}

/** 0..1: how far the "‹ Abbrechen" slide is (for fading the hint). */
export function cancelProgress(dx) {
  if (!Number.isFinite(dx) || dx >= 0) return 0;
  return Math.min(1, dx / VOICE_CANCEL_DX);
}

/** What happens when recording ends: too short → hint only, otherwise send. */
export function finishDecision(durationMs) {
  return Number.isFinite(durationMs) && durationMs >= VOICE_MIN_MS ? 'send' : 'too_short';
}

export function nextRate(rate) {
  const index = VOICE_RATES.indexOf(rate);
  return VOICE_RATES[(index + 1) % VOICE_RATES.length];
}

export function rateLabel(rate) {
  return `${String(rate).replace('.', ',')}×`;
}

/**
 * Auto-play: after a voice message ends, the next newer voice message right below it from the
 * same sender plays. `messages` is newest first (as the chat list).
 */
export function nextVoiceInRun(messages, messageId) {
  if (!Array.isArray(messages)) return null;
  const index = messages.findIndex((item) => item?.id === messageId);
  if (index <= 0) return null;
  const current = messages[index];
  const next = messages[index - 1];
  if (!next || next.kind !== 'voice' || next.deleted || next.status !== 'sent' || !next.voice?.url) return null;
  if ((next.sender?.id ?? null) !== (current.sender?.id ?? null)) return null;
  return next;
}

/** Position 0..1 on the waveform → milliseconds. */
export function seekPosition(fraction, durationMs) {
  if (!Number.isFinite(fraction) || !Number.isFinite(durationMs) || durationMs <= 0) return 0;
  return Math.round(Math.max(0, Math.min(1, fraction)) * durationMs);
}
