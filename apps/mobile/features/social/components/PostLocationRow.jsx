import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';
import { LocationComposer } from './StoryMoreComposers';
import { cleanPlace, placeLabel } from '../utils/places';

/**
 * S22e: "Standort hinzufügen" in the post details. Opens the same place search as the story sticker
 * (typing always works; with expo-location also places nearby). Only name + town are kept.
 */
export default function PostLocationRow({ value, onChange, disabled = false }) {
  const [open, setOpen] = useState(false);
  const label = placeLabel(value);

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        disabled={disabled}
        style={({ pressed }) => [styles.row, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={label ? `Standort: ${label}. Ändern` : 'Standort hinzufügen'}
      >
        <Ionicons name="location-outline" size={s(19)} color={COLORS.softGold} />
        <View style={styles.flex}>
          <Text style={styles.title}>{label ? 'Standort' : 'Standort hinzufügen'}</Text>
          {label ? <Text style={styles.value} numberOfLines={1}>{label}</Text> : null}
        </View>
        {label && !disabled ? (
          <Pressable onPress={() => onChange(null)} hitSlop={s(10)} accessibilityRole="button" accessibilityLabel="Standort entfernen">
            <Ionicons name="close-circle" size={s(19)} color={COLORS.textDim} />
          </Pressable>
        ) : (
          <Ionicons name="chevron-forward" size={s(16)} color={COLORS.textFaint} />
        )}
      </Pressable>
      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={styles.modal}>
          {open ? (
            <LocationComposer
              onCancel={() => setOpen(false)}
              onPick={(place) => {
                setOpen(false);
                onChange(cleanPlace(place));
              }}
            />
          ) : null}
        </View>
      </Modal>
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
  modal: { flex: 1, backgroundColor: COLORS.background },
});
