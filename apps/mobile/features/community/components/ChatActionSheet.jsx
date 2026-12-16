import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import { getConversationTitle } from '../utils/chatFormat';
import { MUTE_OPTIONS, canChangeChatState, isMutedNow, mutedUntilLabel } from '../utils/chatListState';

function ActionRow({ action, last }) {
  return (
    <Pressable
      onPress={action.onPress}
      style={({ pressed }) => [styles.action, !last && styles.actionDivider, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={action.label}
    >
      <Ionicons name={action.icon} size={s(24)} color={action.destructive ? COLORS.errorLight : '#EDE7F0'} />
      <View style={styles.actionText}>
        <Text style={[styles.actionLabel, action.destructive && styles.destructive]}>{action.label}</Text>
        {action.hint ? <Text style={styles.actionHint}>{action.hint}</Text> : null}
      </View>
    </Pressable>
  );
}

function Group({ actions }) {
  if (!actions.length) return null;
  return (
    <View style={styles.group}>
      {actions.map((action, index) => <ActionRow key={action.key} action={action} last={index === actions.length - 1} />)}
    </View>
  );
}

/**
 * B3: "Chat halten" in the chat list (and the ⋮ menu in the chat): pin, mute (8 Stunden ·
 * 1 Woche · Immer) and archive. `leadingActions` / `footerAction` let the chat screen add
 * its own entries (Gruppeninfo, Melden).
 */
export default function ChatActionSheet({
  conversation,
  onClose,
  onPin,
  onMute,
  onArchive,
  leadingActions = [],
  footerAction = null,
  initialStep = 'main',
}) {
  const [step, setStep] = useState(initialStep);
  useEffect(() => {
    setStep(initialStep);
  }, [conversation?.id, initialStep]);

  if (!conversation) return null;
  const title = getConversationTitle(conversation);
  const changeable = canChangeChatState(conversation);
  const muted = isMutedNow(conversation);
  const run = (callback) => () => {
    onClose?.();
    callback?.();
  };

  const listActions = [];
  if (changeable && onPin) {
    listActions.push(conversation.pinned
      ? { key: 'unpin', icon: 'pin-outline', label: 'Lösen', onPress: run(() => onPin(false)) }
      : { key: 'pin', icon: 'pin', label: 'Anpinnen', onPress: run(() => onPin(true)) });
  }
  if (onMute) {
    listActions.push(muted
      ? {
        key: 'unmute',
        icon: 'notifications-outline',
        label: 'Ton an',
        hint: mutedUntilLabel(conversation.mutedUntil) ?? 'Stumm, bis du den Ton wieder anmachst',
        onPress: run(() => onMute(null)),
      }
      : { key: 'mute', icon: 'notifications-off-outline', label: 'Stummschalten', onPress: () => setStep('mute') });
  }
  if (changeable && onArchive) {
    listActions.push(conversation.archived
      ? { key: 'unarchive', icon: 'arrow-undo-outline', label: 'Aus dem Archiv holen', onPress: run(() => onArchive(false)) }
      : { key: 'archive', icon: 'archive-outline', label: 'Archivieren', onPress: run(() => onArchive(true)) });
  }

  const muteActions = MUTE_OPTIONS.map((option) => ({
    key: option.key,
    icon: option.key === 'forever' ? 'notifications-off' : 'time-outline',
    label: option.label,
    onPress: run(() => onMute(option.key)),
  }));

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Schließen">
        <ScrollView contentContainerStyle={styles.center} bounces={false}>
          <Pressable style={styles.stack} onPress={() => {}}>
            <Text style={styles.title} numberOfLines={1}>{title}</Text>
            {step === 'mute' ? (
              <>
                <Text style={styles.subtitle}>Stummschalten für</Text>
                <Group actions={muteActions} />
                <View style={[styles.group, styles.footer]}>
                  <ActionRow action={{ key: 'back', icon: 'chevron-back', label: 'Zurück', onPress: () => setStep('main') }} last />
                </View>
              </>
            ) : (
              <>
                <Group actions={leadingActions} />
                <Group actions={listActions} />
                {footerAction ? (
                  <View style={[styles.group, styles.footer]}>
                    <ActionRow action={{ ...footerAction, onPress: run(footerAction.onPress) }} last />
                  </View>
                ) : null}
              </>
            )}
          </Pressable>
        </ScrollView>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(4,2,6,0.82)',
  },
  center: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: s(28),
    paddingVertical: sv(40),
  },
  stack: { width: '100%' },
  title: {
    color: COLORS.white,
    fontSize: sf(20),
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: sv(14),
  },
  subtitle: {
    color: '#BDB6C2',
    fontSize: sf(15),
    textAlign: 'center',
    marginTop: -sv(6),
    marginBottom: sv(12),
  },
  group: {
    borderRadius: s(18),
    borderWidth: 1,
    borderColor: 'rgba(231,201,138,0.35)',
    backgroundColor: '#1A1220',
    overflow: 'hidden',
    marginBottom: sv(12),
  },
  footer: { marginTop: sv(4) },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: s(18),
    paddingVertical: sv(15),
  },
  actionDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255,255,255,0.12)',
  },
  pressed: { backgroundColor: 'rgba(255,255,255,0.06)' },
  actionText: { marginLeft: s(14), flex: 1 },
  actionLabel: { color: '#EDE7F0', fontSize: sf(17), fontWeight: '500' },
  actionHint: { color: '#A39CA8', fontSize: sf(13), marginTop: sv(2) },
  destructive: { color: COLORS.errorLight },
});
