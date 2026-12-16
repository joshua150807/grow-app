import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import { communityStyles } from '../styles/communityStyles';
import { RingedAvatar } from './ConversationRow';
import SearchPill from './ui/SearchPill';

/** Multi-select over the friend list (rendered inline, parent scrolls). */
export default function FriendPicker({ friends, selectedIds, onToggle, max, excludeIds = [] }) {
  const [query, setQuery] = useState('');
  const excluded = useMemo(() => new Set(excludeIds), [excludeIds]);
  const visible = useMemo(() => {
    const needle = query.trim().replace(/^@/, '').toLowerCase();
    return friends
      .filter((friend) => !excluded.has(friend.id))
      .filter((friend) => !needle || friend.username.toLowerCase().includes(needle));
  }, [excluded, friends, query]);

  return (
    <View>
      <SearchPill value={query} onChangeText={setQuery} placeholder="Freunde suchen" />
      <Text style={communityStyles.hint}>{selectedIds.size} von maximal {max} ausgewählt</Text>

      {visible.map((friend) => {
        const selected = selectedIds.has(friend.id);
        const disabled = !selected && selectedIds.size >= max;
        return (
          <Pressable
            key={friend.id}
            onPress={() => onToggle(friend.id)}
            disabled={disabled}
            style={[styles.row, disabled && styles.disabled]}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: selected, disabled }}
          >
            <RingedAvatar uri={friend.avatarUrl} username={friend.username} size={s(42)} />
            <Text style={styles.name} numberOfLines={1}>{friend.username}</Text>
            <Ionicons name={selected ? 'checkmark-circle' : 'ellipse-outline'} size={s(26)} color={selected ? COLORS.gold : '#8E8998'} />
          </Pressable>
        );
      })}

      {visible.length === 0 ? (
        <Text style={styles.empty}>{friends.length ? 'Keine passenden Freunde.' : 'Du hast noch keine Freunde, die du hinzufügen kannst.'}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: sv(9),
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.06)',
  },
  disabled: {
    opacity: 0.45,
  },
  name: {
    flex: 1,
    color: COLORS.white,
    fontSize: sf(17),
    fontWeight: '600',
    marginLeft: s(14),
  },
  empty: {
    color: COLORS.textDim,
    fontSize: sf(13),
    textAlign: 'center',
    marginVertical: sv(20),
  },
});
