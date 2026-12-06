import { Pressable, Text, View } from 'react-native';

import { communityStyles as styles } from '../styles/communityStyles';
import UserAvatar from './UserAvatar';

export default function UserRow({ user, subtitle, onPress, right = null }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [styles.card, pressed && onPress ? styles.pressed : null]}
      accessibilityRole={onPress ? 'button' : undefined}
    >
      <View style={styles.row}>
        <UserAvatar uri={user.avatarUrl} username={user.username} preview onPress={onPress} />
        <View style={styles.rowText}>
          <Text style={styles.rowTitle} numberOfLines={1}>@{user.username}</Text>
          {subtitle ? <Text style={styles.rowSubtitle} numberOfLines={1}>{subtitle}</Text> : null}
        </View>
        {right}
      </View>
    </Pressable>
  );
}
