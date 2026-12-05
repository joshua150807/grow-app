import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import { communityStyles } from '../styles/communityStyles';
import UserAvatar from './UserAvatar';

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
      <View style={communityStyles.inputWrap}>
        <Ionicons name="search" size={s(16)} color={COLORS.textDim} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Freunde suchen"
          placeholderTextColor={COLORS.textFaint}
          autoCapitalize="none"
          autoCorrect={false}
          style={communityStyles.input}
        />
      </View>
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
            <UserAvatar uri={friend.avatarUrl} username={friend.username} size={s(38)} />
            <Text style={styles.name} numberOfLines={1}>@{friend.username}</Text>
            <Ionicons name={selected ? 'checkmark-circle' : 'ellipse-outline'} size={s(22)} color={selected ? COLORS.gold : COLORS.textFaint} />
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
    paddingVertical: sv(8),
  },
  disabled: {
    opacity: 0.45,
  },
  name: {
    flex: 1,
    color: COLORS.white,
    fontSize: sf(15),
    fontWeight: '600',
    marginLeft: s(12),
  },
  empty: {
    color: COLORS.textDim,
    fontSize: sf(13),
    textAlign: 'center',
    marginVertical: sv(20),
  },
});
