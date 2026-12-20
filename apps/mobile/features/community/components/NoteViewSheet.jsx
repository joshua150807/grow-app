import { useEffect, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import { createClientMessageId } from '../services/clientMessageId';
import { replyToNote } from '../services/noteApi';
import { getCommunityErrorMessage } from '../utils/communityErrors';
import { noteAge } from '../utils/noteTray';
import NoteBubble from './NoteBubble';
import { noteSheetStyles } from './NoteEditSheet';
import UserAvatar from './UserAvatar';

const REPLY_MAX_LENGTH = 2000;

/**
 * B7: a friend's note. Heart it, answer (the answer goes into the direct chat with a quote of
 * the note), open the story if there is one, or report the note.
 */
export default function NoteViewSheet({ entry, onClose, onToggleLike, onOpenStory, onReport, onReplied }) {
  const insets = useSafeAreaInsets();
  const note = entry?.note ?? null;
  const [reply, setReply] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState(null);
  // One client id per answer, so a retry after a network error is stored only once.
  const clientIdRef = useRef(null);
  const closeTimer = useRef(null);

  useEffect(() => {
    setReply('');
    setSending(false);
    setSent(false);
    setError(null);
    clientIdRef.current = null;
    return () => clearTimeout(closeTimer.current);
  }, [note?.id]);

  if (!note) return null;
  const user = entry.user ?? note.user;
  const body = reply.trim();

  const send = async () => {
    if (!body || sending) return;
    setSending(true);
    setError(null);
    clientIdRef.current ??= createClientMessageId();
    try {
      const result = await replyToNote(note.id, { clientMessageId: clientIdRef.current, body });
      setSent(true);
      setReply('');
      clientIdRef.current = null;
      onReplied?.(result);
      closeTimer.current = setTimeout(() => onClose?.(), 1600);
    } catch (sendError) {
      setError(getCommunityErrorMessage(sendError, 'Die Antwort konnte nicht gesendet werden.'));
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Schließen" />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + sv(14) }]}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <View style={styles.flexShrink}>
              <Text style={styles.title} numberOfLines={1}>{user.username}</Text>
              <Text style={styles.age}>Notiz · {noteAge(note.createdAt)}</Text>
            </View>
            <Pressable onPress={onClose} hitSlop={s(10)} accessibilityRole="button" accessibilityLabel="Schließen">
              <Ionicons name="close" size={s(24)} color="#B8B0BE" />
            </Pressable>
          </View>

          <View style={styles.previewWrap}>
            <NoteBubble text={note.text} large />
            <View style={styles.avatarRing}>
              <UserAvatar uri={user.avatarUrl} username={user.username} size={s(72)} />
            </View>
          </View>

          <View style={styles.actions}>
            <Pressable
              onPress={() => onToggleLike?.(note, !note.likedByMe)}
              style={({ pressed }) => [styles.action, note.likedByMe && styles.actionActive, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityState={{ selected: note.likedByMe }}
              accessibilityLabel={note.likedByMe ? 'Herz entfernen' : 'Notiz mit Herz markieren'}
            >
              <Ionicons name={note.likedByMe ? 'heart' : 'heart-outline'} size={s(20)} color={note.likedByMe ? '#E45B78' : '#EDE7F0'} />
              <Text style={styles.actionText}>{note.likedByMe ? 'Gefällt dir' : 'Herz'}</Text>
            </Pressable>
            {entry.story ? (
              <Pressable
                onPress={() => onOpenStory?.(entry)}
                style={({ pressed }) => [styles.action, pressed && styles.pressed]}
                accessibilityRole="button"
              >
                <Ionicons name="play-circle-outline" size={s(20)} color={COLORS.gold} />
                <Text style={styles.actionText}>Moment ansehen</Text>
              </Pressable>
            ) : null}
          </View>

          <View style={styles.replyBar}>
            <TextInput
              value={reply}
              onChangeText={(value) => { setReply(value); if (sent) setSent(false); }}
              placeholder={`Antworten an ${user.username} …`}
              placeholderTextColor="#9C94A3"
              maxLength={REPLY_MAX_LENGTH}
              multiline
              style={styles.input}
              accessibilityLabel="Auf die Notiz antworten"
            />
            <Pressable
              onPress={send}
              disabled={!body || sending}
              style={({ pressed }) => [styles.send, (!body || sending) && styles.sendDisabled, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel="Antwort senden"
            >
              <Ionicons name="arrow-up" size={s(20)} color="#1A1206" />
            </Pressable>
          </View>
          {sent ? (
            <Text style={styles.sent}><Ionicons name="checkmark-circle" size={s(14)} color={COLORS.gold} /> Gesendet · im Chat mit {user.username}</Text>
          ) : error ? (
            <Text style={styles.error}>{error}</Text>
          ) : (
            <Text style={styles.hint}>Deine Antwort landet im Chat mit {user.username}.</Text>
          )}

          <Pressable
            onPress={() => onReport?.(entry)}
            style={({ pressed }) => [styles.report, pressed && styles.pressed]}
            accessibilityRole="button"
          >
            <Ionicons name="flag-outline" size={s(15)} color="#B8B0BE" />
            <Text style={styles.reportText}>Notiz melden</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  ...noteSheetStyles,
  flexShrink: { flexShrink: 1 },
  age: { color: COLORS.textDim, fontSize: sf(13), marginTop: sv(2) },
  actions: { flexDirection: 'row', justifyContent: 'center', gap: s(10), marginBottom: sv(14) },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(6),
    paddingHorizontal: s(14),
    paddingVertical: sv(8),
    borderRadius: s(18),
    borderWidth: 1,
    borderColor: 'rgba(231,201,138,0.35)',
    backgroundColor: '#1D1424',
  },
  actionActive: { borderColor: 'rgba(228,91,120,0.6)' },
  actionText: { color: '#EDE7F0', fontSize: sf(14), fontWeight: '600' },
  replyBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: s(8),
    marginHorizontal: s(16),
  },
  input: {
    flex: 1,
    minHeight: s(46),
    maxHeight: sv(110),
    color: '#F2ECF4',
    fontSize: sf(16),
    paddingHorizontal: s(16),
    paddingTop: Platform.OS === 'ios' ? sv(13) : sv(10),
    paddingBottom: Platform.OS === 'ios' ? sv(13) : sv(10),
    borderRadius: s(23),
    borderWidth: 1,
    borderColor: 'rgba(231,201,138,0.35)',
    backgroundColor: '#1D1424',
  },
  send: {
    width: s(46),
    height: s(46),
    borderRadius: s(23),
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.gold,
  },
  sendDisabled: { opacity: 0.45 },
  hint: { color: COLORS.textDim, fontSize: sf(12.5), textAlign: 'center', marginTop: sv(8) },
  sent: { color: COLORS.gold, fontSize: sf(13), textAlign: 'center', marginTop: sv(8), fontWeight: '600' },
  error: { color: COLORS.errorLight, fontSize: sf(13), textAlign: 'center', marginTop: sv(8) },
  report: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: s(6), marginTop: sv(14), paddingVertical: sv(6) },
  reportText: { color: '#B8B0BE', fontSize: sf(14) },
});
