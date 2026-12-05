import { Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../../constants/colors';
import { s } from '../../../../constants/layout';
import PressableScale from '../../../../components/ui/PressableScale';
import { styles } from '../styles/leitfragenStyles';

export default function GoldButton({ label, onPress, disabled = false, showChevron = true }) {
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled}
      haptic="light"
      style={[styles.goldButton, disabled && styles.goldButtonDisabled]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Text style={styles.goldButtonText}>{label}</Text>
      {showChevron ? (
        <Ionicons name="chevron-forward" size={s(22)} color={COLORS.paleGold} />
      ) : null}
    </PressableScale>
  );
}
