import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import { formatMessageTime } from '../utils/chatFormat';
import { QUICK_REACTIONS } from '../data/emojiCatalog';
import { imagePreviewText } from '../utils/chatImages';
import { voicePreviewText } from '../utils/chatVoice';
import { gifPreviewText } from '../utils/chatGifs';

function previewText(message) {
  if (message.kind === 'video_share') return 'Seed';
  if (message.kind === 'post_share') return 'Beitrag';
  if (message.kind === 'image') return imagePreviewText(message.caption);
  if (message.kind === 'voice') return voicePreviewText(message.voice?.durationMs);
  if (message.kind === 'gif') return gifPreviewText(message.gif?.type);
  return message.body ?? '';
}

function ActionRow({ action, last }) {
  return (
    <Pressable
      onPress={action.onPress}
      style={({ pressed }) => [styles.action, !last && styles.actionDivider, pressed && styles.pressed]}
      accessibilityRole="button"
    >
      <Ionicons name={action.icon} size={s(24)} color={action.destructive ? COLORS.errorLight : '#EDE7F0'} />
      <Text style={[styles.actionText, action.destructive && styles.destructive]}>{action.label}</Text>
    </Pressable>
  );
}

/** B2a: six quick reactions and "+" for the full picker. The current one is ringed. */
function ReactionBar({ mine, selected, onReact, onMore }) {
  const custom = selected && !QUICK_REACTIONS.includes(selected) ? selected : null;
  return (
    <View style={[styles.reactionBar, mine ? styles.reactionBarMine : styles.reactionBarTheirs]}>
      {QUICK_REACTIONS.map((emoji) => (
        <Pressable
          key={emoji}
          onPress={() => onReact(emoji)}
          style={({ pressed }) => [styles.reactionButton, selected === emoji && styles.reactionSelected, pressed && styles.reactionPressed]}
          accessibilityRole="button"
          accessibilityLabel={selected === emoji ? `Reaktion ${emoji} entfernen` : `Mit ${emoji} reagieren`}
        >
          <Text style={styles.reactionEmoji}>{emoji}</Text>
        </Pressable>
      ))}
      <Pressable
        onPress={onMore}
        style={({ pressed }) => [styles.reactionButton, styles.moreButton, custom && styles.reactionSelected, pressed && styles.reactionPressed]}
        accessibilityRole="button"
        accessibilityLabel="Alle Emojis"
      >
        {custom ? <Text style={styles.reactionEmoji}>{custom}</Text> : <Ionicons name="add" size={s(24)} color="#EDE7F0" />}
      </Pressable>
    </View>
  );
}

/**
 * "Nachricht halten" (community redesign): the held message on top, the actions below and,
 * separated, the action that concerns the other person or only me (Melden / Für mich löschen).
 * `actions` and `footerAction` come from the chat screen, so new actions (B2) plug in there.
 */
export default function MessageActionSheet({ message, mine, actions = [], footerAction = null, onClose, reaction = null }) {
  if (!message) return null;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Schließen">
        <ScrollView contentContainerStyle={styles.center} bounces={false}>
          <Pressable style={styles.stack} onPress={() => {}}>
            {reaction ? <ReactionBar mine={mine} selected={reaction.selected} onReact={reaction.onReact} onMore={reaction.onMore} /> : null}
            <View style={[styles.preview, mine ? styles.previewMine : styles.previewTheirs]}>
              <Text style={styles.previewText} numberOfLines={6}>{previewText(message)}</Text>
              <Text style={styles.previewTime}>{formatMessageTime(message.createdAt)}</Text>
            </View>
            {actions.length ? (
              <View style={styles.group}>
                {actions.map((action, index) => (
                  <ActionRow key={action.key} action={action} last={index === actions.length - 1} />
                ))}
              </View>
            ) : null}
            {footerAction ? (
              <View style={[styles.group, styles.footer]}>
                <ActionRow action={footerAction} last />
              </View>
            ) : null}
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
  stack: {
    width: '100%',
  },
  reactionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: s(30),
    borderWidth: 1,
    borderColor: 'rgba(231,201,138,0.45)',
    backgroundColor: '#1C1321',
    paddingHorizontal: s(6),
    paddingVertical: sv(5),
    marginBottom: sv(12),
  },
  reactionBarMine: { alignSelf: 'flex-end' },
  reactionBarTheirs: { alignSelf: 'flex-start' },
  reactionButton: {
    width: s(42),
    height: s(42),
    borderRadius: s(21),
    alignItems: 'center',
    justifyContent: 'center',
  },
  reactionSelected: { backgroundColor: 'rgba(231,201,138,0.24)' },
  reactionPressed: { transform: [{ scale: 1.18 }] },
  reactionEmoji: { fontSize: sf(26) },
  moreButton: { backgroundColor: 'rgba(255,255,255,0.08)', marginLeft: s(2) },
  preview: {
    maxWidth: '85%',
    borderRadius: s(18),
    borderWidth: 1.2,
    paddingHorizontal: s(16),
    paddingVertical: sv(12),
    marginBottom: sv(16),
    flexDirection: 'row',
    alignItems: 'flex-end',
  },
  previewMine: {
    alignSelf: 'flex-end',
    backgroundColor: '#3A2340',
    borderColor: 'rgba(231,201,138,0.75)',
  },
  previewTheirs: {
    alignSelf: 'flex-start',
    backgroundColor: '#1E1424',
    borderColor: 'rgba(231,201,138,0.45)',
  },
  previewText: {
    color: COLORS.white,
    fontSize: sf(17),
    fontWeight: '600',
    flexShrink: 1,
  },
  previewTime: {
    color: '#B8B0BE',
    fontSize: sf(12.5),
    marginLeft: s(10),
  },
  group: {
    borderRadius: s(18),
    borderWidth: 1,
    borderColor: 'rgba(231,201,138,0.38)',
    backgroundColor: '#150E19',
    overflow: 'hidden',
  },
  footer: {
    marginTop: sv(14),
  },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: s(18),
    paddingVertical: sv(15),
  },
  actionDivider: {
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.08)',
  },
  actionText: {
    color: '#F4EFF6',
    fontSize: sf(17),
    marginLeft: s(16),
  },
  destructive: {
    color: COLORS.errorLight,
  },
  pressed: {
    backgroundColor: 'rgba(231,201,138,0.08)',
  },
});
