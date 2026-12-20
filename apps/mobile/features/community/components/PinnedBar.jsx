import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import { pinPreviewText } from '../utils/messageActions';

/**
 * B2b: pinned messages under the chat header (newest first, up to 3). A tap jumps to the
 * shown one and moves on to the next; the marks on the left show which one is shown.
 * ✕ unpins the shown message (only for people who may pin).
 */
export default function PinnedBar({ pins, onJump, onUnpin = null, currentUserId = null }) {
  const [index, setIndex] = useState(0);
  const count = pins?.length ?? 0;

  useEffect(() => {
    if (index >= count) setIndex(0);
  }, [count, index]);

  if (!count) return null;
  const shown = pins[Math.min(index, count - 1)];

  return (
    <View style={styles.bar}>
      <View style={styles.marks}>
        {pins.map((pin, markIndex) => (
          <View key={pin.messageId} style={[styles.mark, markIndex === index && styles.markActive]} />
        ))}
      </View>
      <Pressable
        onPress={() => {
          onJump(shown);
          if (count > 1) setIndex((current) => (current + 1) % count);
        }}
        style={({ pressed }) => [styles.content, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={`Angepinnte Nachricht ${index + 1} von ${count}: ${pinPreviewText(shown)}`}
        accessibilityHint="Springt zur Nachricht"
      >
        <Text style={styles.title} numberOfLines={1}>
          <Ionicons name="pin" size={s(13)} color={COLORS.gold} /> Angepinnt{count > 1 ? ` · ${index + 1}/${count}` : ''}
        </Text>
        <Text style={styles.preview} numberOfLines={1}>
          {shown.sender?.id && shown.sender.id === currentUserId
            ? <Text style={styles.sender}>Du: </Text>
            : shown.sender?.username ? <Text style={styles.sender}>@{shown.sender.username}: </Text> : null}
          {pinPreviewText(shown)}
        </Text>
      </Pressable>
      {onUnpin ? (
        <Pressable
          onPress={() => onUnpin(shown)}
          hitSlop={s(10)}
          style={({ pressed }) => [styles.close, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel="Nachricht lösen"
        >
          <Ionicons name="close" size={s(18)} color="#B8B0BE" />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: s(12),
    marginBottom: sv(6),
    paddingVertical: sv(8),
    paddingLeft: s(10),
    paddingRight: s(8),
    borderRadius: s(14),
    borderWidth: 1,
    borderColor: 'rgba(231,201,138,0.35)',
    backgroundColor: '#1A1220',
  },
  marks: { alignSelf: 'stretch', justifyContent: 'center', marginRight: s(10) },
  mark: { width: 3, flex: 1, maxHeight: sv(14), borderRadius: 2, backgroundColor: 'rgba(231,201,138,0.25)', marginVertical: 1 },
  markActive: { backgroundColor: COLORS.gold },
  content: { flex: 1 },
  title: { color: COLORS.gold, fontSize: sf(13), fontWeight: '700' },
  preview: { color: '#E6E0EA', fontSize: sf(14), marginTop: sv(2) },
  sender: { color: '#CFC7D4', fontWeight: '600' },
  close: { padding: s(4), marginLeft: s(6) },
  pressed: { opacity: 0.75 },
});
