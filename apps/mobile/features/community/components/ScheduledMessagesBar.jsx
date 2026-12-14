import { useState } from 'react';
import { Alert, FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import { formatScheduleTime } from '../utils/scheduledMessages';

/** Small bar above the composer: "2 geplante Nachrichten" → list with delete. */
export default function ScheduledMessagesBar({ items, onCancel }) {
  const [open, setOpen] = useState(false);
  if (!items?.length) return null;

  const confirmCancel = (item) => {
    Alert.alert('Geplante Nachricht löschen?', 'Sie wird dann nicht gesendet.', [
      { text: 'Behalten', style: 'cancel' },
      {
        text: 'Löschen',
        style: 'destructive',
        onPress: async () => {
          const error = await onCancel(item.id);
          if (error) Alert.alert('Nicht gelöscht', error);
          else if (items.length <= 1) setOpen(false);
        },
      },
    ]);
  };

  const label = items.length === 1 ? '1 geplante Nachricht' : `${items.length} geplante Nachrichten`;

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.bar, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={`${label} anzeigen`}
      >
        <Ionicons name="time-outline" size={s(15)} color={COLORS.gold} />
        <Text style={styles.barText}>{label} · nächste {formatScheduleTime(items[0].sendAt)}</Text>
        <Ionicons name="chevron-up" size={s(15)} color={COLORS.textDim} />
      </Pressable>
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={styles.root}>
          <Pressable style={styles.backdrop} onPress={() => setOpen(false)} accessibilityLabel="Schließen" />
          <View style={styles.sheet}>
            <Text style={styles.title}>Geplante Nachrichten</Text>
            <Text style={styles.hint}>Nur du siehst sie, bis sie gesendet werden.</Text>
            <FlatList
              data={items}
              keyExtractor={(item) => item.id}
              style={styles.list}
              renderItem={({ item }) => (
                <View style={styles.row}>
                  <View style={styles.rowText}>
                    <Text style={styles.time}>{formatScheduleTime(item.sendAt)}</Text>
                    <Text style={styles.body} numberOfLines={3}>{item.body}</Text>
                  </View>
                  <Pressable
                    onPress={() => confirmCancel(item)}
                    hitSlop={s(8)}
                    accessibilityRole="button"
                    accessibilityLabel="Geplante Nachricht löschen"
                  >
                    <Ionicons name="trash-outline" size={s(19)} color={COLORS.textDim} />
                  </Pressable>
                </View>
              )}
            />
            <Pressable onPress={() => setOpen(false)} style={styles.close} accessibilityRole="button">
              <Text style={styles.closeText}>Schließen</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row', alignItems: 'center', gap: s(6),
    paddingHorizontal: s(14), paddingVertical: sv(7),
    borderTopWidth: 1, borderTopColor: COLORS.borderDeep, backgroundColor: COLORS.background,
  },
  barText: { flex: 1, color: COLORS.textDim, fontSize: sf(12) },
  pressed: { opacity: 0.7 },
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.6)' },
  sheet: {
    maxHeight: '70%', backgroundColor: COLORS.background,
    borderTopLeftRadius: s(22), borderTopRightRadius: s(22), borderWidth: 1, borderColor: COLORS.borderDeep,
    paddingHorizontal: s(18), paddingTop: sv(16), paddingBottom: sv(28),
  },
  title: { color: COLORS.white, fontSize: sf(17), fontWeight: '700' },
  hint: { color: COLORS.textDim, fontSize: sf(12), marginTop: sv(4), marginBottom: sv(8) },
  list: { flexGrow: 0 },
  row: {
    flexDirection: 'row', alignItems: 'center', paddingVertical: sv(11),
    borderBottomWidth: 1, borderBottomColor: COLORS.borderDeep,
  },
  rowText: { flex: 1, marginRight: s(12) },
  time: { color: COLORS.gold, fontSize: sf(12), fontWeight: '600', marginBottom: sv(3) },
  body: { color: COLORS.white, fontSize: sf(14) },
  close: { alignItems: 'center', paddingVertical: sv(14), marginTop: sv(4) },
  closeText: { color: COLORS.textDim, fontSize: sf(15) },
});
