import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';

/** Title bar of the statistics screens with a back arrow to the previous screen (the profile). */
export default function StatisticsHeader({ title }) {
  return (
    <View style={styles.header}>
      <Pressable
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/profile'))}
        style={({ pressed }) => [styles.back, pressed && styles.pressed]}
        hitSlop={12}
        accessibilityRole="button"
        accessibilityLabel="Zurück"
      >
        <Ionicons name="chevron-back" size={s(26)} color={COLORS.softGold} />
      </Pressable>
      <Text style={styles.title} numberOfLines={1} adjustsFontSizeToFit accessibilityRole="header">
        {title}
      </Text>
      <View style={styles.back} />
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: s(12),
    paddingVertical: sv(10),
  },
  back: { width: s(44), height: s(44), alignItems: 'center', justifyContent: 'center' },
  title: {
    flex: 1,
    color: COLORS.textPrimary,
    fontSize: sf(20),
    fontWeight: '800',
    letterSpacing: 3,
    textAlign: 'center',
    textTransform: 'uppercase',
  },
  pressed: { opacity: 0.7 },
});
