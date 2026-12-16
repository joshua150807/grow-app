import { useEffect, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import { NOTE_MAX_LENGTH } from '../services/noteNormalizers';
import { deleteMyNote, saveMyNote } from '../services/noteApi';
import { getCommunityErrorMessage } from '../utils/communityErrors';
import { noteRemaining } from '../utils/noteTray';
import GoldButton from './ui/GoldButton';
import NoteBubble from './NoteBubble';
import UserAvatar from './UserAvatar';

/**
 * B7: write, replace or delete the own note (60 characters, friends, 24 hours). With a current
 * note the sheet also lists who liked it (only the author sees that).
 */
export default function NoteEditSheet({ visible, note, me, onClose, onSaved }) {
  const insets = useSafeAreaInsets();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(null); // 'save' | 'delete'
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!visible) return;
    setText('');
    setError(null);
    setBusy(null);
  }, [visible]);

  if (!visible) return null;
  const clean = text.replace(/\s+/g, ' ').trim();
  const canSave = clean.length > 0 && !busy;
  const avatar = note?.user ?? me ?? null;

  const save = async () => {
    if (!canSave) return;
    setBusy('save');
    setError(null);
    try {
      const saved = await saveMyNote(clean);
      onSaved?.(saved);
      onClose?.();
    } catch (saveError) {
      setError(getCommunityErrorMessage(saveError, 'Die Notiz konnte nicht geteilt werden.'));
    } finally {
      setBusy(null);
    }
  };

  const remove = () => {
    Alert.alert('Notiz löschen?', 'Deine Freunde sehen sie dann nicht mehr.', [
      { text: 'Abbrechen', style: 'cancel' },
      {
        text: 'Löschen',
        style: 'destructive',
        onPress: async () => {
          setBusy('delete');
          setError(null);
          try {
            await deleteMyNote();
            onSaved?.(null);
            onClose?.();
          } catch (deleteError) {
            setError(getCommunityErrorMessage(deleteError, 'Die Notiz konnte nicht gelöscht werden.'));
          } finally {
            setBusy(null);
          }
        },
      },
    ]);
  };

  const preview = clean || note?.text || null;
  const likers = note?.likers ?? [];

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Schließen" />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + sv(16) }]}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <Text style={styles.title}>Deine Notiz</Text>
            <Pressable onPress={onClose} hitSlop={s(10)} accessibilityRole="button" accessibilityLabel="Schließen">
              <Ionicons name="close" size={s(24)} color="#B8B0BE" />
            </Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
            <View style={styles.previewWrap}>
              {preview ? <NoteBubble text={preview} large /> : <NoteBubble text="Was steht an?" large style={styles.ghost} />}
              <View style={styles.avatarRing}>
                <UserAvatar uri={avatar?.avatarUrl ?? null} username={avatar?.username ?? ''} size={s(72)} />
              </View>
            </View>

            <View style={styles.inputWrap}>
              <TextInput
                value={text}
                onChangeText={(value) => setText(value.replace(/[\r\n]+/g, ' '))}
                placeholder={note ? 'Neue Notiz schreiben …' : 'z. B. Abendrunde?'}
                placeholderTextColor="#9C94A3"
                maxLength={NOTE_MAX_LENGTH}
                returnKeyType="done"
                onSubmitEditing={save}
                autoFocus={!note}
                style={styles.input}
                accessibilityLabel="Notiz schreiben"
              />
              <Text style={[styles.counter, text.length >= NOTE_MAX_LENGTH && styles.counterFull]}>
                {text.length}/{NOTE_MAX_LENGTH}
              </Text>
            </View>
            <Text style={styles.hint}>
              <Ionicons name="people-outline" size={s(13)} color={COLORS.textDim} /> Für deine Freunde · 24 Std. sichtbar
              {note?.expiresAt ? ` · ${noteRemaining(note.expiresAt)}` : ''}
            </Text>
            {error ? <Text style={styles.error}>{error}</Text> : null}

            <GoldButton
              label={note ? 'Neue Notiz teilen' : 'Teilen'}
              onPress={save}
              busy={busy === 'save'}
              disabled={!canSave}
              style={styles.save}
            />

            {note ? (
              <>
                <View style={styles.likesHeader}>
                  <Ionicons name="heart" size={s(16)} color={COLORS.gold} />
                  <Text style={styles.likesTitle}>
                    {note.likeCount === 0 ? 'Noch keine Herzen' : note.likeCount === 1 ? '1 Herz' : `${note.likeCount} Herzen`}
                  </Text>
                </View>
                {likers.map((liker) => (
                  <View key={liker.id} style={styles.likerRow}>
                    <UserAvatar uri={liker.avatarUrl} username={liker.username} size={s(34)} />
                    <Text style={styles.likerName} numberOfLines={1}>{liker.username}</Text>
                    <Ionicons name="heart" size={s(14)} color="#E45B78" />
                  </View>
                ))}
                <Pressable
                  onPress={remove}
                  disabled={Boolean(busy)}
                  style={({ pressed }) => [styles.delete, pressed && styles.pressed]}
                  accessibilityRole="button"
                >
                  <Ionicons name="trash-outline" size={s(17)} color={COLORS.errorLight} />
                  <Text style={styles.deleteText}>{busy === 'delete' ? 'Wird gelöscht …' : 'Notiz löschen'}</Text>
                </Pressable>
              </>
            ) : null}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export const noteSheetStyles = StyleSheet.create({
  flex: { flex: 1 },
  backdrop: { flex: 1, backgroundColor: 'rgba(4,2,6,0.55)' },
  sheet: {
    width: '100%',
    maxWidth: 640,
    maxHeight: '88%',
    alignSelf: 'center',
    borderTopLeftRadius: s(24),
    borderTopRightRadius: s(24),
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: 'rgba(231,201,138,0.35)',
    backgroundColor: '#140E19',
    paddingTop: sv(8),
  },
  handle: {
    alignSelf: 'center',
    width: s(40),
    height: sv(4),
    borderRadius: s(2),
    backgroundColor: 'rgba(255,255,255,0.22)',
    marginBottom: sv(6),
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: s(18),
    paddingBottom: sv(6),
  },
  title: { color: '#F2ECF4', fontSize: sf(17), fontWeight: '700' },
  content: { paddingHorizontal: s(18), paddingBottom: sv(8) },
  previewWrap: { alignItems: 'center', marginTop: sv(8), marginBottom: sv(14) },
  avatarRing: {
    marginTop: sv(4),
    padding: s(3),
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: 'rgba(231,201,138,0.6)',
  },
  pressed: { opacity: 0.7 },
});

const styles = StyleSheet.create({
  ...noteSheetStyles,
  ghost: { opacity: 0.45 },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: s(18),
    borderWidth: 1,
    borderColor: 'rgba(231,201,138,0.35)',
    backgroundColor: '#1D1424',
    paddingHorizontal: s(14),
  },
  input: {
    flex: 1,
    color: '#F2ECF4',
    fontSize: sf(16),
    paddingVertical: Platform.OS === 'ios' ? sv(12) : sv(8),
  },
  counter: { color: COLORS.textDim, fontSize: sf(12), marginLeft: s(8) },
  counterFull: { color: COLORS.gold },
  hint: { color: COLORS.textDim, fontSize: sf(13), marginTop: sv(8), textAlign: 'center' },
  error: { color: COLORS.errorLight, fontSize: sf(13), marginTop: sv(8), textAlign: 'center' },
  save: { marginTop: sv(14) },
  likesHeader: { flexDirection: 'row', alignItems: 'center', gap: s(6), marginTop: sv(22), marginBottom: sv(6) },
  likesTitle: { color: '#EDE7F0', fontSize: sf(14), fontWeight: '700' },
  likerRow: { flexDirection: 'row', alignItems: 'center', gap: s(10), paddingVertical: sv(6) },
  likerName: { flex: 1, color: '#EDE7F0', fontSize: sf(15) },
  delete: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: s(6),
    marginTop: sv(18),
    paddingVertical: sv(10),
  },
  deleteText: { color: COLORS.errorLight, fontSize: sf(15), fontWeight: '600' },
});
