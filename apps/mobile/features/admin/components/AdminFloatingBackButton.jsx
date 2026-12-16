import { Pressable, StyleSheet } from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sv } from '../../../constants/layout';

// Back button of the admin screens. Rendered after the scroll view (as a sibling, not inside
// it) so it stays in the top-left corner while the list scrolls. Its position matches the
// header spacer (styles.backSpacer) the screens keep in place of the old in-list button.
export default function AdminFloatingBackButton() {
  return (
    <Pressable
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}
      onPress={() => router.back()}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel="Zurück"
    >
      <Feather name="chevron-left" size={s(24)} color={COLORS.softGold} />
    </Pressable>
  );
}

export const ADMIN_BACK_BUTTON_SIZE = s(42);

const styles = StyleSheet.create({
  button: {
    position: 'absolute',
    top: sv(56),
    left: s(20),
    zIndex: 5,
    width: ADMIN_BACK_BUTTON_SIZE,
    height: ADMIN_BACK_BUTTON_SIZE,
    borderRadius: ADMIN_BACK_BUTTON_SIZE / 2,
    // Opaque so scrolled content never shows through the button.
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.goldBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.75 },
});
