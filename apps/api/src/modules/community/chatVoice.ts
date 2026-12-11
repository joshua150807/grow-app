/** B5: voice messages (docs/community/b5-plan.md). */

export const VOICE_WAVEFORM_MAX = 64;

/** "0:07", "1:30", "10:00". */
export function formatVoiceDuration(durationMs: number | null | undefined): string {
  const seconds = Math.max(0, Math.round((Number(durationMs) || 0) / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/** What old builds, pushes and previews show instead of the recording. */
export function voiceFallbackText(durationMs?: number | null): string {
  return durationMs ? `🎤 Sprachnachricht (${formatVoiceDuration(durationMs)})` : '🎤 Sprachnachricht';
}

/**
 * One recording as the app sees it. `played`: for the sender in a direct chat, whether the other
 * person played it (only when neither turned read receipts off); for everyone else, whether
 * they played it themselves. url null when the file is gone or could not be signed.
 */
export type ChatVoiceView = {
  id: string;
  url: string | null;
  duration_ms: number;
  waveform: number[];
  played: boolean;
};
