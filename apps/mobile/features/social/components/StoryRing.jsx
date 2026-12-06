import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s } from '../../../constants/layout';
import UserAvatar from '../../community/components/UserAvatar';
import { avatarPreviewProps } from '../utils/avatarPreview';

/**
 * Avatar with a story ring (S10): gold while something is unseen, grey once all is seen,
 * no ring without stories. `showAdd` puts a small "+" on your own avatar.
 * `preview` (S19): long press shows the picture large, unless `onLongPress` is taken.
 * `closeFriends` (S17d): green instead of gold while unseen.
 */
export default function StoryRing({ uri, username, size = s(64), state = 'none', showAdd = false, closeFriends = false, onPress, onLongPress, preview = false, accessibilityLabel }) {
  const unseenColor = closeFriends ? COLORS.closeFriends : COLORS.gold;
  const ring = state === 'unseen' ? unseenColor : state === 'seen' ? COLORS.borderStrong : 'transparent';
  const outer = size + s(8);
  const content = (
    <View style={[styles.ring, { width: outer, height: outer, borderRadius: outer / 2, borderColor: ring }]}>
      <UserAvatar uri={uri} username={username} size={size} />
      {showAdd ? (
        <View style={[styles.add, { width: s(20), height: s(20), borderRadius: s(10) }]}>
          <Ionicons name="add" size={s(14)} color={COLORS.background} />
        </View>
      ) : null}
    </View>
  );
  const previewProps = preview && !onLongPress ? avatarPreviewProps(uri, username) : {};
  if (!onPress && !onLongPress && !previewProps.onLongPress) return content;
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} {...previewProps} accessibilityRole={onPress ? 'button' : 'image'} accessibilityLabel={accessibilityLabel} hitSlop={s(4)}>
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  ring: { borderWidth: s(2.5), alignItems: 'center', justifyContent: 'center' },
  add: {
    position: 'absolute', right: 0, bottom: 0, backgroundColor: COLORS.gold,
    alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: COLORS.background,
  },
});
