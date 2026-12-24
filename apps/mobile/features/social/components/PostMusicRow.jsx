import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';
import MusicPicker from './MusicPicker';
import { formatMs, trackLabel } from '../utils/music';

/**
 * S17c: "Musik hinzufügen" in the post details. The chosen part (5–15 s) plays in the feed instead
 * of the video sound. Only one song per post.
 */
export default function PostMusicRow({ value, onChange, disabled = false }) {
  const [open, setOpen] = useState(false);
  const label = value ? trackLabel(value) : null;

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        disabled={disabled}
        style={({ pressed }) => [styles.row, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={label ? `Musik: ${label}. Ändern` : 'Musik hinzufügen'}
      >
        <Ionicons name="musical-notes-outline" size={s(19)} color={COLORS.softGold} />
        <View style={styles.flex}>
          <Text style={styles.title}>{label ? 'Musik' : 'Musik hinzufügen'}</Text>
          {label ? (
            <Text style={styles.value} numberOfLines={1}>
              {label} · ab {formatMs(value.startMs)} · {Math.round(value.durationMs / 1000)} s
            </Text>
          ) : null}
        </View>
        {label && !disabled ? (
          <Pressable onPress={() => onChange(null)} hitSlop={s(10)} accessibilityRole="button" accessibilityLabel="Musik entfernen">
            <Ionicons name="close-circle" size={s(19)} color={COLORS.textDim} />
          </Pressable>
        ) : (
          <Ionicons name="chevron-forward" size={s(16)} color={COLORS.textFaint} />
        )}
      </Pressable>
      <MusicPicker
        visible={open}
        initial={value}
        onClose={() => setOpen(false)}
        onDone={(selection) => {
          setOpen(false);
          if (selection) onChange(selection);
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: s(10), paddingVertical: sv(12),
    borderBottomWidth: StyleSheet.hairlineWidth, borderColor: COLORS.borderSubtle, marginBottom: sv(6),
  },
  pressed: { opacity: 0.7 },
  title: { color: COLORS.textPrimary, fontSize: sf(15), fontWeight: '700' },
  value: { color: COLORS.gold, fontSize: sf(12), marginTop: sv(2) },
});
