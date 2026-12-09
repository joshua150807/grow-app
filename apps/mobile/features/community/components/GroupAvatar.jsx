import { Image, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s } from '../../../constants/layout';
import { avatarPreviewProps } from '../../social/utils/avatarPreview';

/**
 * Group picture, or the people icon when the admin has not set one. With `preview`, a long
 * press shows the picture large (like profile pictures); pass the surrounding onPress along.
 */
export default function GroupAvatar({ uri, title, size = s(44), preview = false, onPress }) {
  const dimensions = { width: size, height: size, borderRadius: size / 2 };
  const content = uri ? (
    <Image source={{ uri }} style={[styles.image, dimensions]} accessibilityIgnoresInvertColors />
  ) : (
    <View style={[styles.fallback, dimensions]}>
      <Ionicons name="people" size={Math.round(size * 0.46)} color={COLORS.softGold} />
    </View>
  );

  if (preview && uri) {
    return (
      <Pressable
        onPress={onPress}
        {...avatarPreviewProps(uri, title)}
        accessibilityRole={onPress ? 'button' : 'image'}
        accessibilityHint="Lange drücken, um das Gruppenbild groß zu sehen"
      >
        {content}
      </Pressable>
    );
  }
  return content;
}

const styles = StyleSheet.create({
  image: { backgroundColor: COLORS.darkCard2 },
  fallback: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(231,201,138,0.10)',
    borderWidth: 1,
    borderColor: COLORS.goldBorder,
  },
});
