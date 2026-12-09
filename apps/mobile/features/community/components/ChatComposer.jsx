import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import ScheduleMessageSheet from './ScheduleMessageSheet';

export const MESSAGE_MAX_LENGTH = 2000;
const COUNTER_THRESHOLD = 1800;

export default function ChatComposer({ onSend, onSchedule = null, disabledReason = null }) {
  const [text, setText] = useState('');
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const canSend = !disabledReason && text.trim().length > 0;

  if (disabledReason) {
    return (
      <View style={styles.disabledBar}>
        <Ionicons name="lock-closed-outline" size={s(14)} color={COLORS.textDim} />
        <Text style={styles.disabledText}>{disabledReason}</Text>
      </View>
    );
  }

  const handleSend = () => {
    if (!canSend) return;
    if (onSend(text)) setText('');
  };

  // Long press on send: choose when the message goes out ("Nachricht planen").
  const handleLongPress = () => {
    if (!canSend || !onSchedule) return;
    setScheduleOpen(true);
  };

  const handleSchedule = async (date) => {
    const error = await onSchedule(text, date);
    if (!error) {
      setText('');
      setScheduleOpen(false);
    }
    return error;
  };

  return (
    <View style={styles.bar}>
      <View style={styles.inputWrap}>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder="Nachricht"
          placeholderTextColor={COLORS.textFaint}
          multiline
          maxLength={MESSAGE_MAX_LENGTH}
          style={styles.input}
          accessibilityLabel="Nachricht schreiben"
        />
        {text.length >= COUNTER_THRESHOLD ? (
          <Text style={styles.counter}>{MESSAGE_MAX_LENGTH - text.length}</Text>
        ) : null}
      </View>
      <Pressable
        onPress={handleSend}
        onLongPress={onSchedule ? handleLongPress : undefined}
        delayLongPress={350}
        disabled={!canSend}
        style={({ pressed }) => [styles.sendButton, !canSend && styles.sendButtonDisabled, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel="Senden"
        accessibilityHint={onSchedule ? 'Lange drücken, um die Nachricht zu planen' : undefined}
        accessibilityState={{ disabled: !canSend }}
        accessibilityActions={onSchedule && canSend ? [{ name: 'longpress', label: 'Nachricht planen' }] : undefined}
        onAccessibilityAction={(event) => { if (event.nativeEvent.actionName === 'longpress') handleLongPress(); }}
      >
        <Ionicons name="arrow-up" size={s(20)} color={COLORS.background} />
      </Pressable>
      {onSchedule ? (
        <ScheduleMessageSheet
          visible={scheduleOpen}
          messagePreview={text.trim()}
          onSchedule={handleSchedule}
          onClose={() => setScheduleOpen(false)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: s(12),
    paddingTop: sv(8),
    paddingBottom: sv(8),
    borderTopWidth: 1,
    borderTopColor: COLORS.borderDeep,
    backgroundColor: COLORS.background,
  },
  inputWrap: {
    flex: 1,
    borderRadius: s(20),
    borderWidth: 1,
    borderColor: COLORS.goldBorder,
    backgroundColor: COLORS.toolsCardSoft,
    paddingHorizontal: s(14),
    paddingVertical: sv(6),
    minHeight: sv(40),
    justifyContent: 'center',
  },
  input: {
    color: COLORS.white,
    fontSize: sf(15),
    maxHeight: sv(120),
    paddingTop: sv(4),
    paddingBottom: sv(4),
  },
  counter: {
    alignSelf: 'flex-end',
    color: COLORS.textDim,
    fontSize: sf(11),
  },
  sendButton: {
    width: s(40),
    height: s(40),
    borderRadius: s(20),
    marginLeft: s(8),
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.gold,
  },
  sendButtonDisabled: {
    opacity: 0.4,
  },
  pressed: {
    opacity: 0.8,
  },
  disabledBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: s(16),
    paddingVertical: sv(14),
    borderTopWidth: 1,
    borderTopColor: COLORS.borderDeep,
  },
  disabledText: {
    color: COLORS.textDim,
    fontSize: sf(13),
    marginLeft: s(6),
    textAlign: 'center',
    flexShrink: 1,
  },
});
