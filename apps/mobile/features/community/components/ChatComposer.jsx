import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import { activeMentionQuery, insertMention } from '../../social/utils/mentions';
import { mentionSuggestions } from '../utils/messageActions';
import ScheduleMessageSheet from './ScheduleMessageSheet';
import UserAvatar from './UserAvatar';

export const MESSAGE_MAX_LENGTH = 2000;
const COUNTER_THRESHOLD = 1800;
/**
 * `replyTo` (B2a): { id, name, preview } of the quoted message; shows the bar above the input.
 * `editing` (B2b): { id, text } of an own message; the field holds its text and send saves it.
 * `mentionCandidates` (B2b, groups): members offered after "@".
 */
export default function ChatComposer({
  onSend,
  onSchedule = null,
  onTyping = null,
  disabledReason = null,
  placeholder = 'Nachricht …',
  replyTo = null,
  onCancelReply = null,
  editing = null,
  onCancelEdit = null,
  mentionCandidates = null,
}) {
  const [text, setText] = useState('');
  // Cursor for the "@" suggestions; the field is only given a selection right after inserting a name.
  const [cursor, setCursor] = useState(null);
  const [forcedSelection, setForcedSelection] = useState(null);
  const inputRef = useRef(null);
  const replyId = replyTo?.id ?? null;
  const editId = editing?.id ?? null;
  const editText = editing?.text ?? '';
  const wasEditingRef = useRef(false);

  // Choosing "Antworten" opens the keyboard right away.
  useEffect(() => {
    if (replyId) inputRef.current?.focus?.();
  }, [replyId]);

  // "Bearbeiten" puts the text into the field; leaving edit mode empties it again.
  useEffect(() => {
    if (editId) {
      setText(editText);
      setCursor(null);
      wasEditingRef.current = true;
      inputRef.current?.focus?.();
    } else if (wasEditingRef.current) {
      wasEditingRef.current = false;
      setText('');
    }
  }, [editId, editText]);

  const mention = mentionCandidates?.length ? activeMentionQuery(text, cursor ?? text.length) : null;
  const suggestions = mention ? mentionSuggestions(mentionCandidates, mention.query) : [];
  const pickMention = (username) => {
    const next = insertMention(text, mention.start, username);
    setText(next.text);
    setCursor(next.cursor);
    setForcedSelection({ start: next.cursor, end: next.cursor });
  };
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
    if (!canSend || !onSchedule || editing) return;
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
    <View style={styles.container}>
      {suggestions.length ? (
        <View style={styles.mentionList} accessibilityRole="menu">
          {suggestions.map((candidate) => (
            <Pressable
              key={candidate.id}
              onPress={() => pickMention(candidate.username)}
              style={({ pressed }) => [styles.mentionRow, pressed && styles.mentionPressed]}
              accessibilityRole="menuitem"
              accessibilityLabel={`@${candidate.username} erwähnen`}
            >
              <UserAvatar uri={candidate.avatarUrl ?? null} username={candidate.username} size={s(30)} />
              <Text style={styles.mentionName} numberOfLines={1}>@{candidate.username}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {editing ? (
        <View style={styles.replyBar}>
          <View style={styles.replyAccent} />
          <View style={styles.replyContent}>
            <Text style={styles.replyTitle} numberOfLines={1}>
              <Ionicons name="create-outline" size={s(13)} color={COLORS.gold} /> Nachricht bearbeiten
            </Text>
            <Text style={styles.replyPreview} numberOfLines={1}>{editText}</Text>
          </View>
          <Pressable
            onPress={onCancelEdit}
            hitSlop={s(10)}
            style={({ pressed }) => [styles.replyClose, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel="Bearbeiten abbrechen"
          >
            <Ionicons name="close" size={s(20)} color="#B8B0BE" />
          </Pressable>
        </View>
      ) : replyTo ? (
        <View style={styles.replyBar}>
          <View style={styles.replyAccent} />
          <View style={styles.replyContent}>
            <Text style={styles.replyTitle} numberOfLines={1}>
              <Ionicons name="arrow-undo" size={s(13)} color={COLORS.gold} /> Antwort an {replyTo.name}
            </Text>
            <Text style={styles.replyPreview} numberOfLines={1}>{replyTo.preview}</Text>
          </View>
          <Pressable
            onPress={onCancelReply}
            hitSlop={s(10)}
            style={({ pressed }) => [styles.replyClose, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel="Antwort abbrechen"
          >
            <Ionicons name="close" size={s(20)} color="#B8B0BE" />
          </Pressable>
        </View>
      ) : null}
    <View style={styles.bar}>
      <View style={styles.inputWrap}>
        <TextInput
          ref={inputRef}
          value={text}
          selection={forcedSelection ?? undefined}
          onSelectionChange={(event) => {
            setCursor(event.nativeEvent.selection?.end ?? null);
            if (forcedSelection) setForcedSelection(null);
          }}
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
        onLongPress={onSchedule && !editing ? handleLongPress : undefined}
        delayLongPress={350}
        disabled={!canSend}
        style={({ pressed }) => [styles.sendButton, !canSend && styles.sendButtonDisabled, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={editing ? 'Änderung speichern' : 'Senden'}
        accessibilityHint={onSchedule ? 'Lange drücken, um die Nachricht zu planen' : undefined}
        accessibilityState={{ disabled: !canSend }}
        accessibilityActions={onSchedule && canSend ? [{ name: 'longpress', label: 'Nachricht planen' }] : undefined}
        onAccessibilityAction={(event) => { if (event.nativeEvent.actionName === 'longpress') handleLongPress(); }}
      >
        <Ionicons name={editing ? 'checkmark' : 'arrow-up'} size={s(22)} color="#1A1206" />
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
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: COLORS.background,
  },
  replyBar: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: s(14),
    marginTop: sv(8),
    paddingVertical: sv(8),
    paddingRight: s(10),
    borderRadius: s(14),
    backgroundColor: '#1A1220',
    borderWidth: 1,
    borderColor: 'rgba(231,201,138,0.28)',
    overflow: 'hidden',
  },
  replyAccent: {
    alignSelf: 'stretch',
    width: 3,
    backgroundColor: COLORS.gold,
    marginRight: s(12),
  },
  replyContent: { flex: 1 },
  replyTitle: { color: COLORS.gold, fontSize: sf(13.5), fontWeight: '700' },
  replyPreview: { color: '#CFC7D4', fontSize: sf(14), marginTop: sv(2) },
  replyClose: { padding: s(4), marginLeft: s(8) },
  mentionList: {
    marginHorizontal: s(14),
    marginTop: sv(8),
    borderRadius: s(14),
    borderWidth: 1,
    borderColor: 'rgba(231,201,138,0.28)',
    backgroundColor: '#1A1220',
    overflow: 'hidden',
  },
  mentionRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: s(12), paddingVertical: sv(8) },
  mentionPressed: { backgroundColor: 'rgba(231,201,138,0.10)' },
  mentionName: { color: '#F4EFF6', fontSize: sf(15), fontWeight: '600', marginLeft: s(10), flexShrink: 1 },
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
