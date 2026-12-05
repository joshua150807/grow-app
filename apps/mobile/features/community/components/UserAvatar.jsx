import { Image, StyleSheet, Text, View } from 'react-native';

import { COLORS } from '../../../constants/colors';
import { s, sf } from '../../../constants/layout';

export default function UserAvatar({ uri, username, size = s(44) }) {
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
