import { useEffect, useMemo, useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import { EMOJI_GROUPS } from '../data/emojiCatalog';
import { loadRecentEmojis } from '../services/recentEmojis';

const COLUMNS = 8;
const RECENT_KEY = 'recent';

/**
 * B2a: full emoji choice for reactions ("+" in the hold menu). Category tabs on top,
 * "Zuletzt" first once something was picked. `selected` marks the current reaction.
 */
export default function EmojiPicker({ visible, selected = null, onSelect, onClose }) {
  const { width, height } = useWindowDimensions();
  const [recent, setRecent] = useState([]);
  const [groupKey, setGroupKey] = useState(EMOJI_GROUPS[0].key);

  useEffect(() => {
    if (!visible) return undefined;
    let alive = true;
    loadRecentEmojis().then((list) => {
      if (!alive) return;
      setRecent(list);
      setGroupKey(list.length ? RECENT_KEY : EMOJI_GROUPS[0].key);
    });
    return () => { alive = false; };
  }, [visible]);

  const tabs = useMemo(() => (
    recent.length
      ? [{ key: RECENT_KEY, label: 'Zuletzt', icon: 'time-outline', emojis: recent }, ...EMOJI_GROUPS]
      : EMOJI_GROUPS
  ), [recent]);
  const group = tabs.find((item) => item.key === groupKey) ?? tabs[0];
  const cell = Math.floor((Math.min(width, 520) - s(24)) / COLUMNS);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Schließen" />
      <View style={[styles.sheet, { height: Math.min(height * 0.62, sv(520)) }]}>
        <View style={styles.handle} />
        <View style={styles.header}>
          <Text style={styles.title}>{group.label}</Text>
          <Pressable onPress={onClose} hitSlop={s(10)} accessibilityRole="button" accessibilityLabel="Schließen">
            <Ionicons name="close" size={s(22)} color="#B8B0BE" />
          </Pressable>
        </View>
        <FlatList
          key={group.key}
          data={group.emojis}
          keyExtractor={(item, index) => `${item}-${index}`}
          numColumns={COLUMNS}
          contentContainerStyle={styles.grid}
          initialNumToRender={64}
          windowSize={7}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => onSelect(item)}
              style={({ pressed }) => [
                styles.cell,
                { width: cell, height: cell },
                item === selected && styles.cellSelected,
                pressed && styles.cellPressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel={item}
            >
              <Text style={[styles.emoji, { fontSize: Math.round(cell * 0.62) }]}>{item}</Text>
            </Pressable>
          )}
        />
        <View style={styles.tabs}>
          {tabs.map((tab) => {
            const active = tab.key === group.key;
            return (
              <Pressable
                key={tab.key}
                onPress={() => setGroupKey(tab.key)}
                style={[styles.tab, active && styles.tabActive]}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                accessibilityLabel={tab.label}
              >
                <Ionicons name={tab.icon} size={s(20)} color={active ? COLORS.gold : '#8E8696'} />
              </Pressable>
            );
          })}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(4,2,6,0.6)',
  },
  sheet: {
    backgroundColor: '#150E19',
    borderTopLeftRadius: s(22),
    borderTopRightRadius: s(22),
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: 'rgba(231,201,138,0.32)',
    paddingBottom: sv(14),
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
    paddingBottom: sv(6),
  },
  title: { color: '#F4EFF6', fontSize: sf(16), fontWeight: '700' },
  grid: { paddingHorizontal: s(12) },
  cell: { alignItems: 'center', justifyContent: 'center', borderRadius: s(10) },
  cellSelected: { backgroundColor: 'rgba(231,201,138,0.22)' },
  cellPressed: { backgroundColor: 'rgba(255,255,255,0.08)' },
  emoji: { textAlign: 'center' },
  tabs: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.08)',
    paddingTop: sv(8),
    paddingHorizontal: s(6),
  },
  tab: { padding: s(6), borderRadius: s(10) },
  tabActive: { backgroundColor: 'rgba(231,201,138,0.14)' },
});
