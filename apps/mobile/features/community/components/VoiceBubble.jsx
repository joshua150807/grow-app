import { memo, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import { cycleVoiceRate, seekVoice, toggleVoice, useVoicePlayback } from '../services/voicePlayer';
import { displayWaveform, formatVoiceDuration, rateLabel } from '../utils/chatVoice';

const BARS = 30;

/**
 * B5: voice message inside a bubble: ▶/❚❚, waveform (tap to jump), time, speed while playing.
 * The mic turns gold once the recording was played ("angehört": for the sender only when the
 * other side keeps read receipts on; received ones show a dot until played).
 * `playback` = { getNext, onStart } for auto-play and marking.
 */
function VoiceBubble({ message, mine, playback = null, onPressFailed = null, onLongPress = null, meta = null }) {
  const voice = message.voice;
  const state = useVoicePlayback(message.id);
  const widthRef = useRef(0);
  const failed = message.status === 'failed';
  const unavailable = !voice?.url;
  const durationMs = state.active && state.durationMs ? state.durationMs : voice?.durationMs ?? 0;
  const progress = state.active && durationMs > 0 ? Math.min(1, state.positionMs / durationMs) : 0;
  const bars = displayWaveform(voice?.waveform, BARS);
  const played = Boolean(voice?.played);
  const shown = state.active && (state.playing || state.positionMs > 0) ? state.positionMs : durationMs;

  const onToggle = () => {
    if (failed) {
      onPressFailed?.(message);
      return;
    }
    if (!unavailable) toggleVoice(message, playback ?? undefined);
  };

  const onSeek = (event) => {
    if (failed || unavailable || !widthRef.current) return;
    void seekVoice(message, event.nativeEvent.locationX / widthRef.current, playback ?? undefined);
  };

  return (
    <View style={styles.wrap}>
      <Pressable
        onPress={onToggle}
        onLongPress={onLongPress ? () => onLongPress(message) : undefined}
        delayLongPress={350}
        hitSlop={s(6)}
        style={[styles.play, mine ? styles.playMine : styles.playTheirs, unavailable && styles.playOff]}
        accessibilityRole="button"
        accessibilityLabel={state.playing ? 'Pause' : `Sprachnachricht abspielen, ${formatVoiceDuration(durationMs)}`}
      >
        <Ionicons name={state.playing ? 'pause' : 'play'} size={s(20)} color={mine ? '#1A1206' : COLORS.gold} style={state.playing ? null : styles.playIcon} />
      </Pressable>
      <View style={styles.main}>
        <Pressable
          onPress={onSeek}
          onLongPress={onLongPress ? () => onLongPress(message) : undefined}
          delayLongPress={350}
          onLayout={(event) => { widthRef.current = event.nativeEvent.layout.width; }}
          style={styles.wave}
          accessibilityLabel="Position wählen"
        >
          {bars.map((level, index) => {
            const filled = (index + 0.5) / BARS <= progress;
            return (
              <View
                // eslint-disable-next-line react/no-array-index-key
                key={index}
                style={[
                  styles.bar,
                  { height: sv(4) + (level / 100) * sv(22) },
                  filled ? styles.barFilled : (mine ? styles.barMine : styles.barTheirs),
                ]}
              />
            );
          })}
        </Pressable>
        <View style={styles.info}>
          <Text style={styles.duration}>{formatVoiceDuration(shown)}</Text>
          {!mine && !played && !unavailable ? <View style={styles.newDot} accessibilityLabel="Noch nicht angehört" /> : null}
          {state.active ? (
            <Pressable onPress={() => cycleVoiceRate()} hitSlop={s(8)} style={styles.rate} accessibilityRole="button" accessibilityLabel={`Geschwindigkeit ${rateLabel(state.rate)}`}>
              <Text style={styles.rateText}>{rateLabel(state.rate)}</Text>
            </Pressable>
          ) : null}
          {unavailable && message.status === 'sent' ? <Text style={styles.gone}>nicht verfügbar</Text> : null}
          <View style={styles.metaSlot}>{meta}</View>
        </View>
      </View>
      <View style={styles.micSlot}>
        <Ionicons
          name="mic"
          size={s(18)}
          color={played ? COLORS.gold : '#8E8696'}
          accessibilityLabel={played ? 'Angehört' : undefined}
        />
      </View>
    </View>
  );
}

export default memo(VoiceBubble);

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'center', width: s(236), paddingTop: sv(2) },
  play: {
    width: s(40),
    height: s(40),
    borderRadius: s(20),
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: s(10),
  },
  playMine: { backgroundColor: COLORS.gold },
  playTheirs: { backgroundColor: 'rgba(231,201,138,0.14)', borderWidth: 1, borderColor: 'rgba(231,201,138,0.5)' },
  playOff: { opacity: 0.4 },
  playIcon: { marginLeft: s(2) },
  main: { flex: 1 },
  wave: { height: sv(30), flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  bar: { width: s(3), borderRadius: s(2) },
  barMine: { backgroundColor: 'rgba(244,239,246,0.45)' },
  barTheirs: { backgroundColor: 'rgba(244,239,246,0.35)' },
  barFilled: { backgroundColor: COLORS.gold },
  info: { flexDirection: 'row', alignItems: 'center', minHeight: sv(18) },
  duration: { color: '#CFC7D4', fontSize: sf(12.5), fontVariant: ['tabular-nums'] },
  newDot: { width: s(7), height: s(7), borderRadius: s(4), backgroundColor: COLORS.gold, marginLeft: s(6) },
  rate: {
    marginLeft: s(8),
    paddingHorizontal: s(7),
    paddingVertical: sv(1),
    borderRadius: s(9),
    backgroundColor: 'rgba(231,201,138,0.18)',
  },
  rateText: { color: COLORS.gold, fontSize: sf(12), fontWeight: '700' },
  metaSlot: { flex: 1, alignItems: 'flex-end' },
  gone: { color: COLORS.textFaint, fontSize: sf(12), marginLeft: s(8) },
  micSlot: { marginLeft: s(8), alignSelf: 'flex-start', paddingTop: sv(10) },
});
