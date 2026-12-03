import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';

/** One row of "GROW & Community": icon, title, a meaningful value and a chevron when it opens details. */
export default function CommunityRow({ icon, image, title, value, onPress }) {
  const interactive = typeof onPress === 'function';
  return (
    <Pressable
      onPress={onPress}
      disabled={!interactive}
      style={({ pressed }) => [styles.row, pressed && interactive && styles.pressed]}
      accessibilityRole={interactive ? 'button' : 'text'}
      accessibilityLabel={`${title}, ${value}`}
    >
      <View style={styles.icon}>
        {image ? <Image source={image} style={styles.image} resizeMode="contain" /> : <Ionicons name={icon} size={s(24)} color={COLORS.gold} />}
      </View>
      <Text style={styles.title} numberOfLines={1}>{title}</Text>
      <Text style={styles.value} numberOfLines={1}>{value}</Text>
      {interactive ? <Ionicons name="chevron-forward" size={s(18)} color={COLORS.softGold} /> : <View style={styles.chevronSpace} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: sv(58),
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.goldBorderLight,
  },
  icon: { width: s(40), alignItems: 'flex-start', justifyContent: 'center' },
  image: { width: s(30), height: s(30) },
  title: { flex: 1, color: COLORS.textPrimary, fontSize: sf(16), fontWeight: '600' },
  value: { color: COLORS.textSecondary, fontSize: sf(15), marginRight: s(8), maxWidth: '45%' },
  chevronSpace: { width: s(18) },
  pressed: { opacity: 0.7 },
});
