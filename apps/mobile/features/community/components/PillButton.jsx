import { ActivityIndicator, Pressable, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s } from '../../../constants/layout';
import { communityStyles as styles } from '../styles/communityStyles';

export default function PillButton({ label, icon, onPress, busy = false, disabled = false, variant = 'primary' }) {
  const secondary = variant === 'secondary';
  const color = secondary ? COLORS.softGold : COLORS.background;

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || busy}
      hitSlop={s(6)}
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || busy, busy }}
      style={({ pressed }) => [
        styles.pillButton,
        secondary && styles.pillButtonSecondary,
        (disabled || busy) && styles.pillButtonDisabled,
        pressed ? styles.pressed : null,
      ]}
    >
      {busy ? (
        <ActivityIndicator size="small" color={color} />
      ) : icon ? (
        <Ionicons name={icon} size={s(15)} color={color} />
      ) : null}
      <Text style={[styles.pillButtonText, secondary && styles.pillButtonSecondaryText]}>{label}</Text>
    </Pressable>
  );
}
