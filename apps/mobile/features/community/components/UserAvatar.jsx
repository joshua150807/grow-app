import { Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { COLORS } from '../../../constants/colors';
import { s, sf } from '../../../constants/layout';
import { avatarPreviewProps } from '../../social/utils/avatarPreview';

/**
 * `preview` (S19): long press shows the picture large. The avatar then becomes its own touch target,
 * so pass the surrounding row's `onPress` along, or a tap on the picture would do nothing.
 */
export default function UserAvatar({ uri, username, size = s(44), preview = false, onPress }) {
  if (preview && uri) {
    return (
      <Pressable
        onPress={onPress}
        {...avatarPreviewProps(uri, username)}
        accessibilityRole={onPress ? 'button' : 'image'}
        accessibilityHint="Lange drücken, um das Profilbild groß zu sehen"
      >
        <UserAvatar uri={uri} username={username} size={size} />
      </Pressable>
    );
  }
  const initial = typeof username === 'string' && username.length ? username[0].toUpperCase() : '?';
  const dimensions = { width: size, height: size, borderRadius: size / 2 };

  if (uri) {
    return <Image source={{ uri }} style={[styles.image, dimensions]} accessibilityIgnoresInvertColors />;
  }

  return (
    <View style={[styles.fallback, dimensions]}>
      <Text style={[styles.initial, { fontSize: sf(Math.max(12, size * 0.38)) }]}>{initial}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  image: {
    backgroundColor: COLORS.darkCard2,
  },
  fallback: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(231,201,138,0.10)',
    borderWidth: 1,
    borderColor: COLORS.goldBorder,
  },
  initial: {
    color: COLORS.softGold,
    fontWeight: '800',
  },
});
