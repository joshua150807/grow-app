import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import { getMessageReactions } from '../services/conversationApi';
import { getCommunityErrorMessage } from '../utils/communityErrors';
import UserAvatar from './UserAvatar';

const ALL = '__all__';

/**
 * B2a: who reacted to a message. Filter chips per emoji; tapping the own row takes the
 * own reaction back. Users I blocked are not in the list (the backend leaves them out).
 */
export default function ReactionsSheet({ conversationId, message, onRemoveMine, onClose }) {
  const [state, setState] = useState({ loading: true, error: null, items: [] });
  const [filter, setFilter] = useState(ALL);
  const messageId = message?.id ?? null;
  // Refetch when the counts change (realtime) while the sheet is open.
  const reactionKey = (message?.reactions ?? []).map((item) => `${item.emoji}${item.count}`).join('|');

  useEffect(() => {
    if (!messageId) return undefined;
    let alive = true;
    setState((current) => ({ ...current, loading: true, error: null }));
    getMessageReactions(conversationId, messageId)
      .then((items) => { if (alive) setState({ loading: false, error: null, items }); })
      .catch((error) => {
        if (alive) setState({ loading: false, error: getCommunityErrorMessage(error, 'Reaktionen konnten nicht geladen werden.'), items: [] });
      });
    return () => { alive = false; };
  }, [conversationId, messageId, reactionKey]);

  const chips = useMemo(() => {
    const counts = new Map();
    for (const item of state.items) counts.set(item.emoji, (counts.get(item.emoji) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [state.items]);
  const visible = filter === ALL ? state.items : state.items.filter((item) => item.emoji === filter);

  if (!message) return null;

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Schließen" />
      <View style={styles.sheet}>
        <View style={styles.handle} />
        <View style={styles.header}>
          <Text style={styles.title}>Reaktionen</Text>
          <Pressable onPress={onClose} hitSlop={s(10)} accessibilityRole="button" accessibilityLabel="Schließen">
            <Ionicons name="close" size={s(22)} color="#B8B0BE" />
          </Pressable>
        </View>
        {chips.length > 1 ? (
          <View style={styles.chips}>
            {[[ALL, state.items.length], ...chips].map(([emoji, count]) => {
              const active = filter === emoji;
              return (
                <Pressable
                  key={emoji}
                  onPress={() => setFilter(emoji)}
                  style={[styles.chip, active && styles.chipActive]}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>
                    {emoji === ALL ? 'Alle' : emoji} {count}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}
        {state.loading && !state.items.length ? (
          <ActivityIndicator color={COLORS.gold} style={styles.status} />
        ) : state.error ? (
          <Text style={styles.error}>{state.error}</Text>
        ) : (
          <FlatList
            data={visible}
            keyExtractor={(item) => item.user.id}
            contentContainerStyle={styles.list}
            renderItem={({ item }) => (
              <Pressable
                onPress={item.mine ? () => { onRemoveMine?.(); onClose(); } : undefined}
                disabled={!item.mine}
                style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
                accessibilityRole={item.mine ? 'button' : undefined}
                accessibilityHint={item.mine ? 'Tippen, um deine Reaktion zu entfernen' : undefined}
              >
                <UserAvatar uri={item.user.avatarUrl} username={item.user.username} size={s(40)} />
                <View style={styles.rowText}>
                  <Text style={styles.name} numberOfLines={1}>{item.mine ? 'Du' : `@${item.user.username}`}</Text>
                  {item.mine ? <Text style={styles.hint}>Tippen zum Entfernen</Text> : null}
                </View>
                <Text style={styles.emoji}>{item.emoji}</Text>
              </Pressable>
            )}
          />
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(4,2,6,0.6)' },
  sheet: {
    maxHeight: '60%',
    minHeight: sv(220),
    backgroundColor: '#150E19',
    borderTopLeftRadius: s(22),
    borderTopRightRadius: s(22),
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: 'rgba(231,201,138,0.32)',
    paddingBottom: sv(18),
  },
  handle: {
    alignSelf: 'center',
    width: s(40),
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.18)',
    marginTop: sv(8),
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: s(18),
    paddingTop: sv(10),
    paddingBottom: sv(8),
  },
  title: { color: '#F4EFF6', fontSize: sf(17), fontWeight: '700' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: s(14), paddingBottom: sv(6) },
  chip: {
    paddingHorizontal: s(12),
    paddingVertical: sv(6),
    borderRadius: s(14),
    borderWidth: 1,
    borderColor: 'rgba(196,170,214,0.2)',
    marginRight: s(8),
    marginBottom: sv(6),
  },
  chipActive: { borderColor: COLORS.gold, backgroundColor: 'rgba(231,201,138,0.12)' },
  chipText: { color: '#CFC7D4', fontSize: sf(14) },
  chipTextActive: { color: COLORS.gold, fontWeight: '700' },
  status: { marginTop: sv(30) },
  error: { color: COLORS.errorLight, fontSize: sf(14), textAlign: 'center', marginTop: sv(24), paddingHorizontal: s(20) },
  list: { paddingHorizontal: s(10) },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: s(8), paddingVertical: sv(9), borderRadius: s(12) },
  rowPressed: { backgroundColor: 'rgba(255,255,255,0.05)' },
  rowText: { flex: 1, marginLeft: s(12) },
  name: { color: '#F4EFF6', fontSize: sf(16), fontWeight: '600' },
  hint: { color: '#9C94A3', fontSize: sf(12.5), marginTop: sv(1) },
  emoji: { fontSize: sf(24) },
});
