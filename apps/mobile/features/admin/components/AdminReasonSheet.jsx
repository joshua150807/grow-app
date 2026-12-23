import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';

/**
 * Small dialog with one text field (Alert.prompt exists only on iOS). `request` is
 * { title, message, placeholder, confirmLabel, required, initialValue, maxLength, destructive }.
 * onSubmit receives the trimmed text.
 */
export default function AdminReasonSheet({ request, onCancel, onSubmit }) {
  const [value, setValue] = useState('');

  useEffect(() => { setValue(request?.initialValue ?? ''); }, [request]);

  const trimmed = value.trim();
  const canSubmit = !request?.required || trimmed.length > 0;

  return (
    <Modal visible={Boolean(request)} transparent animationType="fade" onRequestClose={onCancel}>
      <KeyboardAvoidingView style={styles.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.sheet}>
          <Text style={styles.title}>{request?.title}</Text>
          {request?.message ? <Text style={styles.message}>{request.message}</Text> : null}
          <TextInput
            style={styles.input}
            value={value}
            onChangeText={setValue}
            placeholder={request?.placeholder}
            placeholderTextColor={COLORS.textFaint}
            maxLength={request?.maxLength ?? 500}
            multiline
            autoFocus
          />
          <View style={styles.actions}>
            <Pressable onPress={onCancel} style={[styles.button, styles.cancel]} accessibilityRole="button">
              <Text style={styles.cancelText}>Abbrechen</Text>
            </Pressable>
            <Pressable
              onPress={() => { if (canSubmit) onSubmit(trimmed); }}
              disabled={!canSubmit}
              style={[styles.button, request?.destructive ? styles.danger : styles.confirm, !canSubmit && styles.disabled]}
              accessibilityRole="button"
            >
              <Text style={styles.confirmText}>{request?.confirmLabel ?? 'OK'}</Text>
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'center', padding: s(20) },
  sheet: { backgroundColor: COLORS.backgroundCard, borderRadius: s(18), borderWidth: 1, borderColor: COLORS.goldBorder, padding: s(18) },
  title: { color: COLORS.white, fontSize: sf(18), fontWeight: '900' },
  message: { color: COLORS.textSecondary, fontSize: sf(14), lineHeight: sf(20), marginTop: sv(6) },
  input: {
    minHeight: sv(90),
    marginTop: sv(14),
    borderRadius: s(12),
    borderWidth: 1,
    borderColor: COLORS.borderMid,
    backgroundColor: COLORS.darkCard,
    color: COLORS.white,
    fontSize: sf(15),
    padding: s(12),
    textAlignVertical: 'top',
  },
  actions: { flexDirection: 'row', gap: s(10), marginTop: sv(16) },
  button: { flex: 1, minHeight: sv(42), borderRadius: s(12), alignItems: 'center', justifyContent: 'center' },
  cancel: { borderWidth: 1, borderColor: COLORS.goldBorder },
  confirm: { backgroundColor: COLORS.gold },
  danger: { backgroundColor: 'rgba(255,80,80,0.75)' },
  disabled: { opacity: 0.45 },
  cancelText: { color: COLORS.softGold, fontSize: sf(14), fontWeight: '800' },
  confirmText: { color: COLORS.background, fontSize: sf(14), fontWeight: '900' },
});
