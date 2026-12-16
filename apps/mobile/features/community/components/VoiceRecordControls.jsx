import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import { HAPTIC_TYPE, triggerHaptic } from '../../../lib/haptics';
import { useVoiceRecorder } from '../hooks/useVoiceRecorder';
import {
  VOICE_HOLD_HINT,
  VOICE_MAX_MS,
  VOICE_WARN_MS,
  cancelProgress,
  finishDecision,
  formatVoiceDuration,
  recordGestureState,
} from '../utils/chatVoice';

const HINT_MS = 2200;

/**
 * B5: hold-to-record mic like WhatsApp. Hold: records; release: sends; slide left: cancels;
 * slide up: locks (then 🗑 or send). Under 1 second nothing is sent and the hint shows.
 * Rendered inside the composer bar: the overlay covers the input while recording.
 * `onSend({ uri, durationMs, waveform })`.
 */
export default function VoiceRecordControls({ onSend, onRecordingChange = null }) {
  const voice = useVoiceRecorder();
  const [phase, setPhase] = useState('idle'); // idle | holding | locked
  const [dx, setDx] = useState(0);
  const [lockReady, setLockReady] = useState(false);
  const [hint, setHint] = useState(null);
  const phaseRef = useRef('idle');
  const doneRef = useRef(false);
  const warnedRef = useRef(false);
  const hintTimerRef = useRef(null);
  const pulse = useRef(new Animated.Value(1)).current;
  const onSendRef = useRef(onSend);
  onSendRef.current = onSend;

  const setPhaseBoth = (next) => {
    phaseRef.current = next;
    setPhase(next);
    onRecordingChange?.(next !== 'idle');
  };

  const showHint = (text) => {
    setHint(text);
    if (hintTimerRef.current) clearTimeout(hintTimerRef.current);
    hintTimerRef.current = setTimeout(() => setHint(null), HINT_MS);
  };
  useEffect(() => () => { if (hintTimerRef.current) clearTimeout(hintTimerRef.current); }, []);

  const reset = () => {
    setPhaseBoth('idle');
    setDx(0);
    setLockReady(false);
    warnedRef.current = false;
  };

  const cancel = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    reset();
    void voice.cancel();
  };

  const finish = async () => {
    if (doneRef.current) return;
    doneRef.current = true;
    reset();
    const result = await voice.finish();
    if (!result) return;
    if (finishDecision(result.durationMs) === 'too_short' || !result.uri) {
      showHint(VOICE_HOLD_HINT);
      return;
    }
    void triggerHaptic(HAPTIC_TYPE.light);
    onSendRef.current?.(result);
  };
  const finishRef = useRef(finish);
  finishRef.current = finish;
  const cancelRef = useRef(cancel);
  cancelRef.current = cancel;

  const responder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => phaseRef.current === 'idle',
    onMoveShouldSetPanResponder: () => phaseRef.current === 'holding',
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => {
      doneRef.current = false;
      setPhaseBoth('holding');
      void voice.start().then((ok) => {
        // Not allowed yet (the system just asked): nothing to record.
        if (!ok && phaseRef.current !== 'idle') {
          doneRef.current = true;
          reset();
        }
      });
    },
    onPanResponderMove: (_event, gesture) => {
      if (phaseRef.current !== 'holding' || doneRef.current) return;
      const state = recordGestureState(gesture.dx, gesture.dy);
      setDx(Math.min(0, gesture.dx));
      setLockReady(gesture.dy < -20);
      if (state === 'cancel') cancelRef.current();
      else if (state === 'lock') {
        void triggerHaptic(HAPTIC_TYPE.selection);
        setDx(0);
        setPhaseBoth('locked');
      }
    },
    onPanResponderRelease: () => {
      if (phaseRef.current === 'holding') void finishRef.current();
    },
    onPanResponderTerminate: () => {
      if (phaseRef.current === 'holding') cancelRef.current();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), []);

  // 10 seconds before the limit: haptic warning; at 10:00 the recording is sent.
  useEffect(() => {
    if (phase === 'idle') return;
    if (voice.durationMs >= VOICE_WARN_MS && !warnedRef.current) {
      warnedRef.current = true;
      void triggerHaptic(HAPTIC_TYPE.warning);
    }
    if (voice.durationMs >= VOICE_MAX_MS) void finishRef.current();
  }, [phase, voice.durationMs]);

  useEffect(() => {
    if (phase === 'idle') return undefined;
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 0.25, duration: 600, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 1, duration: 600, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [phase, pulse]);

  const timer = formatVoiceDuration(voice.durationMs);
  const near = voice.durationMs >= VOICE_WARN_MS;
  const slide = cancelProgress(dx);

  return (
    <>
      {hint ? (
        <View pointerEvents="none" style={styles.hint} accessibilityLiveRegion="polite">
          <Text style={styles.hintText}>{hint}</Text>
        </View>
      ) : null}
      {phase !== 'idle' ? (
        <View style={styles.overlay} accessibilityLabel={`Aufnahme läuft, ${timer}`}>
          {phase === 'locked' ? (
            <Pressable onPress={cancel} hitSlop={s(8)} style={styles.trash} accessibilityRole="button" accessibilityLabel="Aufnahme verwerfen">
              <Ionicons name="trash-outline" size={s(22)} color={COLORS.errorLight ?? '#FF8A8A'} />
            </Pressable>
          ) : null}
          <Animated.View style={[styles.dot, { opacity: pulse }]} />
          <Text style={[styles.timer, near && styles.timerNear]}>{timer}</Text>
          {phase === 'locked' ? (
            <View style={styles.liveWave}>
              {voice.live.map((level, index) => (
                // eslint-disable-next-line react/no-array-index-key
                <View key={index} style={[styles.liveBar, { height: sv(4) + (level / 100) * sv(22) }]} />
              ))}
            </View>
          ) : (
            <View style={styles.slideClip}>
              <View style={[styles.slideHint, { opacity: 1 - slide * 0.8, transform: [{ translateX: dx * 0.5 }] }]}>
                <Ionicons name="chevron-back" size={s(16)} color="#B8B0BE" />
                <Text style={styles.slideText} numberOfLines={1}>Zum Abbrechen wischen</Text>
              </View>
            </View>
          )}
        </View>
      ) : null}
      {phase === 'holding' ? (
        <View pointerEvents="none" style={[styles.lockPill, lockReady && styles.lockPillReady]}>
          <Ionicons name="lock-closed-outline" size={s(18)} color={lockReady ? COLORS.gold : '#CFC7D4'} />
          <Ionicons name="chevron-up" size={s(16)} color="#B8B0BE" />
        </View>
      ) : null}
      {phase === 'locked' ? (
        <Pressable
          onPress={() => { void finish(); }}
          style={({ pressed }) => [styles.micButton, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel="Sprachnachricht senden"
        >
          <Ionicons name="send" size={s(20)} color="#1A1206" />
        </Pressable>
      ) : (
        <View
          {...responder.panHandlers}
          style={[styles.micButton, phase === 'holding' && styles.micHolding]}
          accessible
          accessibilityRole="button"
          accessibilityLabel="Sprachnachricht aufnehmen"
          accessibilityHint="Gedrückt halten zum Aufnehmen, loslassen zum Senden"
          testID="voice-mic"
        >
          <Ionicons name="mic" size={s(24)} color="#1A1206" />
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  micButton: {
    width: s(50),
    height: s(50),
    borderRadius: s(25),
    marginLeft: s(10),
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#D9B46C',
    borderWidth: 1,
    borderColor: '#F3D99A',
  },
  micHolding: {
    transform: [{ scale: 1.35 }],
    backgroundColor: '#E7C98A',
  },
  pressed: { opacity: 0.8 },
  overlay: {
    position: 'absolute',
    left: s(14),
    right: s(14) + s(60),
    top: sv(8),
    bottom: sv(10),
    borderRadius: s(26),
    backgroundColor: '#1A1220',
    borderWidth: 1,
    borderColor: 'rgba(196,170,214,0.24)',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: s(16),
    overflow: 'hidden',
  },
  trash: { marginRight: s(12), padding: s(2) },
  dot: {
    width: s(10),
    height: s(10),
    borderRadius: s(5),
    backgroundColor: '#FF4D5E',
    marginRight: s(8),
  },
  timer: { color: '#F4EFF6', fontSize: sf(16), fontVariant: ['tabular-nums'], fontWeight: '600', minWidth: s(44) },
  timerNear: { color: '#FF8A8A' },
  slideClip: { flex: 1, overflow: 'hidden', marginLeft: s(8) },
  slideHint: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  slideText: { color: '#B8B0BE', fontSize: sf(14.5), marginLeft: s(2) },
  liveWave: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', marginLeft: s(10), overflow: 'hidden' },
  liveBar: { width: s(3), borderRadius: s(2), marginLeft: s(2), backgroundColor: COLORS.gold },
  lockPill: {
    position: 'absolute',
    right: s(14) + s(6),
    bottom: sv(10) + s(76),
    width: s(38),
    paddingVertical: sv(10),
    borderRadius: s(19),
    alignItems: 'center',
    backgroundColor: '#1A1220',
    borderWidth: 1,
    borderColor: 'rgba(196,170,214,0.3)',
  },
  lockPillReady: { borderColor: COLORS.gold },
  hint: {
    position: 'absolute',
    right: s(14),
    bottom: sv(10) + s(60),
    paddingHorizontal: s(14),
    paddingVertical: sv(8),
    borderRadius: s(14),
    backgroundColor: '#2A2030',
    borderWidth: 1,
    borderColor: 'rgba(231,201,138,0.35)',
  },
  hintText: { color: '#F4EFF6', fontSize: sf(14) },
});
