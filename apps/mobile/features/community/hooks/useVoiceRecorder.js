import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Linking } from 'react-native';
import {
  AudioQuality,
  IOSOutputFormat,
  getRecordingPermissionsAsync,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';

import { logger } from '../../../lib/logger';
import { HAPTIC_TYPE, triggerHaptic } from '../../../lib/haptics';
import { stopVoice } from '../services/voicePlayer';
import { compressWaveform, meteringToLevel } from '../utils/chatVoice';

/** B5: AAC in M4A, mono, about 48 kbit/s (≈ 3.6 MB for 10 minutes). */
export const VOICE_RECORDING_OPTIONS = {
  extension: '.m4a',
  sampleRate: 44100,
  numberOfChannels: 1,
  bitRate: 48000,
  isMeteringEnabled: true,
  android: { outputFormat: 'mpeg4', audioEncoder: 'aac' },
  ios: { outputFormat: IOSOutputFormat.MPEG4AAC, audioQuality: AudioQuality.MEDIUM },
  web: { mimeType: 'audio/webm', bitsPerSecond: 48000 },
};
const LIVE_BARS = 40;

/**
 * B5: recording for the hold-to-record mic. `start()` resolves false when the microphone is not
 * allowed (the first press only asks, like WhatsApp). `finish()` resolves
 * { uri, durationMs, waveform } or null; `cancel()` throws the recording away.
 */
export function useVoiceRecorder() {
  const recorder = useAudioRecorder(VOICE_RECORDING_OPTIONS);
  const status = useAudioRecorderState(recorder, 100);
  const levelsRef = useRef([]);
  const startingRef = useRef(null);
  const activeRef = useRef(false);
  const [live, setLive] = useState([]);
  const [recording, setRecording] = useState(false);

  // Live waveform from the metering of each status update.
  useEffect(() => {
    if (!activeRef.current || !status?.isRecording) return;
    const level = meteringToLevel(status.metering);
    levelsRef.current.push(level);
    setLive((current) => [...current.slice(-(LIVE_BARS - 1)), level]);
  }, [status?.durationMillis, status?.isRecording, status?.metering]);

  const ensurePermission = useCallback(async () => {
    try {
      const current = await getRecordingPermissionsAsync();
      if (current?.granted) return true;
      if (current?.canAskAgain === false) {
        Alert.alert(
          'Mikrofon nicht erlaubt',
          'Für Sprachnachrichten braucht Grow Zugriff auf dein Mikrofon. Du kannst ihn in den Einstellungen erlauben.',
          [{ text: 'Abbrechen', style: 'cancel' }, { text: 'Einstellungen', onPress: () => { void Linking.openSettings(); } }],
        );
        return false;
      }
      await requestRecordingPermissionsAsync();
      // The press that asked does not record; the next one does.
      return false;
    } catch (error) {
      logger.debug('[Voice] Permission failed:', error?.message ?? 'UNKNOWN');
      return false;
    }
  }, []);

  const start = useCallback(() => {
    if (activeRef.current || startingRef.current) return startingRef.current ?? Promise.resolve(true);
    const run = (async () => {
      if (!(await ensurePermission())) return false;
      stopVoice();
      try {
        await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true, interruptionMode: 'doNotMix' });
        await recorder.prepareToRecordAsync();
        recorder.record();
        levelsRef.current = [];
        setLive([]);
        activeRef.current = true;
        setRecording(true);
        void triggerHaptic(HAPTIC_TYPE.medium);
        return true;
      } catch (error) {
        logger.debug('[Voice] Start failed:', error?.message ?? 'UNKNOWN');
        Alert.alert('Aufnahme nicht möglich', 'Das Mikrofon konnte nicht gestartet werden. Bitte versuch es erneut.');
        return false;
      }
    })();
    startingRef.current = run;
    void run.finally(() => { startingRef.current = null; });
    return run;
  }, [ensurePermission, recorder]);

  const stopRecorder = useCallback(async () => {
    if (startingRef.current) await startingRef.current;
    if (!activeRef.current) return null;
    activeRef.current = false;
    setRecording(false);
    const durationMs = Math.round(recorder.getStatus?.()?.durationMillis ?? status?.durationMillis ?? 0);
    try {
      await recorder.stop();
    } catch (error) {
      logger.debug('[Voice] Stop failed:', error?.message ?? 'UNKNOWN');
    }
    try {
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
    } catch {
      // ignore
    }
    return { uri: recorder.uri ?? null, durationMs };
  }, [recorder, status?.durationMillis]);

  const finish = useCallback(async () => {
    const result = await stopRecorder();
    if (!result?.uri) return result ? { ...result, waveform: [] } : null;
    return { ...result, waveform: compressWaveform(levelsRef.current) };
  }, [stopRecorder]);

  const cancel = useCallback(async () => {
    const result = await stopRecorder();
    if (result) void triggerHaptic(HAPTIC_TYPE.light);
  }, [stopRecorder]);

  // Leaving the chat while recording throws the recording away.
  useEffect(() => () => {
    if (activeRef.current) {
      activeRef.current = false;
      void recorder.stop?.().catch?.(() => null);
    }
  }, [recorder]);

  return {
    start,
    finish,
    cancel,
    recording,
    durationMs: recording ? Math.round(status?.durationMillis ?? 0) : 0,
    live,
  };
}
