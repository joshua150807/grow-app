import { Pressable, StyleSheet, Text, View } from 'react-native';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';
import UserAvatar from '../../community/components/UserAvatar';

/** People matching the @word being typed (S20). Those who do not allow it are shown greyed out. */
export default function MentionSuggestionList({ suggestions, onPick, style }) {
  if (!suggestions?.length) return null;
  return (
    <View style={[styles.wrap, style]}>
      {suggestions.map((user) => (
        <Pressable
          key={user.id}
          onPress={() => onPick(user)}
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={`@${user.username} erwähnen`}
        >
          <UserAvatar uri={user.avatarUrl} username={user.username} size={s(28)} />
          <Text style={[styles.name, !user.canTag && styles.muted]} numberOfLines={1}>{user.username}</Text>
          {!user.canTag ? <Text style={styles.hint}>keine Benachrichtigung</Text> : null}
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.borderSubtle,
    backgroundColor: COLORS.toolsCard,
    paddingVertical: sv(4),
  },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: s(14), paddingVertical: sv(7) },
  pressed: { opacity: 0.7 },
  name: { flex: 1, marginLeft: s(10), color: COLORS.textPrimary, fontSize: sf(14), fontWeight: '700' },
  muted: { color: COLORS.textDim },
  hint: { color: COLORS.textFaint, fontSize: sf(11) },
});
