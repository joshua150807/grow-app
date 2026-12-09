import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import ScheduleMessageSheet from './ScheduleMessageSheet';

export const MESSAGE_MAX_LENGTH = 2000;
const COUNTER_THRESHOLD = 1800;

export default function ChatComposer({ onSend, onSchedule = null, onTyping = null, disabledReason = null, placeholder = 'Nachricht …' }) {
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
          onChangeText={(value) => {
            setText(value);
            // B1: "typing" hint (throttled by the caller); not for clearing the field.
            if (onTyping && value.length > 0) onTyping();
          }}
          placeholder={placeholder}
          placeholderTextColor="#9C94A3"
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
        <Ionicons name="arrow-up" size={s(22)} color="#1A1206" />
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
    paddingHorizontal: s(14),
    paddingTop: sv(8),
    paddingBottom: sv(10),
    backgroundColor: COLORS.background,
  },
  inputWrap: {
    flex: 1,
    borderRadius: s(26),
    borderWidth: 1,
    borderColor: 'rgba(196,170,214,0.24)',
    backgroundColor: '#1A1220',
    paddingHorizontal: s(18),
    paddingVertical: sv(7),
    minHeight: sv(50),
    justifyContent: 'center',
  },
  input: {
    color: COLORS.white,
    fontSize: sf(17),
    maxHeight: sv(130),
    paddingTop: sv(5),
    paddingBottom: sv(5),
    ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : null),
  },
  counter: {
    alignSelf: 'flex-end',
    color: COLORS.textDim,
    fontSize: sf(11),
  },
  sendButton: {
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
  sendButtonDisabled: {
    opacity: 0.35,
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
