import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import { SUPPORT_EMAIL } from '../../../constants/support';
import { blockUser } from '../services/communityApi';
import { reportContent } from '../services/reportApi';
import { getCommunityErrorMessage } from '../utils/communityErrors';
import { getReportTitle, REPORT_REASONS, REPORT_THANKS } from '../utils/reportReasons';

/**
 * target: { type: 'user'|'message'|'conversation', id, userId?, username? }
 * When userId is set, the user can also block that person in the same step.
 */
export default function ReportSheet({ target, onClose, onBlocked }) {
  const insets = useSafeAreaInsets();
  const visible = Boolean(target);
  const [reason, setReason] = useState(null);
  const [note, setNote] = useState('');
  const [alsoBlock, setAlsoBlock] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const [done, setDone] = useState(false);
  const mountedRef = useRef(true);

  useEffect(() => () => {
    mountedRef.current = false;
  }, []);

  useEffect(() => {
    if (!visible) return;
    setReason(null);
    setNote('');
    setAlsoBlock(false);
    setError(null);
    setDone(false);
  }, [visible, target?.id]);

  const canBlock = Boolean(target?.userId) && target?.canBlock !== false;

  const handleSubmit = useCallback(async () => {
    if (!target || !reason || sending) return;
    setSending(true);
    setError(null);
    try {
      await reportContent({ targetType: target.type, targetId: target.id, reason, note: note.trim() || undefined });
      if (alsoBlock && canBlock) {
        await blockUser(target.userId);
        onBlocked?.(target.userId);
      }
      if (mountedRef.current) setDone(true);
    } catch (err) {
      if (mountedRef.current) setError(getCommunityErrorMessage(err, 'Meldung konnte nicht gesendet werden.'));
    } finally {
      if (mountedRef.current) setSending(false);
    }
  }, [alsoBlock, canBlock, note, onBlocked, reason, sending, target]);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={sending ? undefined : onClose} accessibilityLabel="Schließen" />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.wrap} pointerEvents="box-none">
        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, sv(12)) }]}>
          <View style={styles.handle} />
          <View style={styles.headerRow}>
            <Text style={styles.title}>{done ? 'Gemeldet' : getReportTitle(target?.type)}</Text>
            <Pressable onPress={onClose} disabled={sending} hitSlop={s(10)} accessibilityLabel="Schließen">
              <Ionicons name="close" size={s(22)} color={COLORS.textDim} />
            </Pressable>
          </View>

          {done ? (
            <View style={styles.doneBox}>
              <Ionicons name="shield-checkmark-outline" size={s(40)} color={COLORS.gold} />
              <Text style={styles.doneText}>{REPORT_THANKS}</Text>
              {alsoBlock && canBlock ? <Text style={styles.doneSub}>@{target?.username ?? 'Die Person'} ist jetzt blockiert.</Text> : null}
              <Text style={styles.doneSub}>Dringender Fall? {SUPPORT_EMAIL}</Text>
              <Pressable onPress={onClose} style={styles.submit} accessibilityRole="button">
                <Text style={styles.submitText}>Fertig</Text>
              </Pressable>
            </View>
          ) : (
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              <Text style={styles.label}>Warum meldest du das?</Text>
              {REPORT_REASONS.map((item) => {
                const selected = reason === item.key;
                return (
                  <Pressable
                    key={item.key}
                    onPress={() => setReason(item.key)}
                    style={styles.reasonRow}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                  >
                    <Ionicons name={selected ? 'radio-button-on' : 'radio-button-off'} size={s(20)} color={selected ? COLORS.gold : COLORS.textFaint} />
                    <Text style={styles.reasonText}>{item.label}</Text>
                  </Pressable>
                );
              })}

              <TextInput
                value={note}
                onChangeText={setNote}
                placeholder="Details (optional)"
                placeholderTextColor={COLORS.textFaint}
                maxLength={1000}
                multiline
                style={styles.note}
              />

              {canBlock ? (
                <View style={styles.blockRow}>
                  <Text style={styles.blockText}>@{target?.username ?? 'Person'} auch blockieren</Text>
                  <Switch
                    value={alsoBlock}
                    onValueChange={setAlsoBlock}
                    trackColor={{ false: COLORS.borderMid, true: COLORS.mutedGold }}
                    thumbColor={alsoBlock ? COLORS.gold : COLORS.textSecondary}
                  />
                </View>
              ) : null}

              {error ? <Text style={styles.error}>{error}</Text> : null}

              <Pressable
                onPress={handleSubmit}
                disabled={!reason || sending}
                style={[styles.submit, (!reason || sending) && styles.submitDisabled]}
                accessibilityRole="button"
              >
                {sending ? <ActivityIndicator color={COLORS.background} /> : <Text style={styles.submitText}>Meldung senden</Text>}
              </Pressable>
            </ScrollView>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  wrap: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '88%',
    backgroundColor: COLORS.backgroundDeep,
    borderTopLeftRadius: s(22),
    borderTopRightRadius: s(22),
    borderWidth: 1,
    borderColor: COLORS.goldBorder,
    paddingHorizontal: s(16),
    paddingTop: sv(8),
  },
  handle: {
    alignSelf: 'center',
    width: s(40),
    height: sv(4),
    borderRadius: 999,
    backgroundColor: COLORS.borderMid,
    marginBottom: sv(10),
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: sv(8),
  },
  title: {
    color: COLORS.textPrimary,
    fontSize: sf(18),
    fontWeight: '900',
  },
  label: {
    color: COLORS.textDim,
    fontSize: sf(13),
    marginBottom: sv(6),
  },
  reasonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: sv(9),
  },
  reasonText: {
    color: COLORS.white,
    fontSize: sf(15),
    marginLeft: s(10),
  },
  note: {
    color: COLORS.white,
    fontSize: sf(14),
    minHeight: sv(70),
    maxHeight: sv(120),
    borderRadius: s(12),
    borderWidth: 1,
    borderColor: COLORS.toolsCardBorder,
    backgroundColor: COLORS.toolsCardSoft,
    paddingHorizontal: s(12),
    paddingVertical: sv(10),
    marginTop: sv(8),
    textAlignVertical: 'top',
  },
  blockRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: sv(12),
  },
  blockText: {
    color: COLORS.textSecondary,
    fontSize: sf(14),
    fontWeight: '600',
    flexShrink: 1,
  },
  error: {
    color: COLORS.errorLight,
    fontSize: sf(13),
    textAlign: 'center',
    marginTop: sv(6),
  },
  submit: {
    minHeight: sv(46),
    borderRadius: s(14),
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.gold,
    marginTop: sv(12),
    marginBottom: sv(4),
    alignSelf: 'stretch',
  },
  submitDisabled: {
    opacity: 0.45,
  },
  submitText: {
    color: COLORS.background,
    fontSize: sf(15),
    fontWeight: '800',
  },
  doneBox: {
    alignItems: 'center',
    paddingVertical: sv(16),
  },
  doneText: {
    color: COLORS.textSecondary,
    fontSize: sf(15),
    lineHeight: sf(21),
    textAlign: 'center',
    marginTop: sv(12),
  },
  doneSub: {
    color: COLORS.textDim,
    fontSize: sf(13),
    marginTop: sv(6),
  },
});
