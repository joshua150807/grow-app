import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';

function Arrow({ direction, enabled, onPress }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!enabled}
      style={({ pressed }) => [styles.arrow, !enabled && styles.arrowDisabled, pressed && styles.pressed]}
      hitSlop={10}
      accessibilityRole="button"
      accessibilityLabel={direction === 'back' ? 'Vorheriger Zeitraum' : 'Nächster Zeitraum'}
      accessibilityState={{ disabled: !enabled }}
    >
      <Ionicons name={direction === 'back' ? 'chevron-back' : 'chevron-forward'} size={s(22)} color={COLORS.softGold} />
    </Pressable>
  );
}

/** "‹ 23.–29. November 2026 ›" – opens earlier or later periods; hidden arrows for "Gesamt". */
export default function PeriodNavigator({ label, showArrows, canGoBack, canGoForward, onBack, onForward }) {
  return (
    <View style={styles.row}>
      {showArrows ? <Arrow direction="back" enabled={canGoBack} onPress={onBack} /> : <View style={styles.arrow} />}
      <Text style={styles.label} numberOfLines={1} adjustsFontSizeToFit accessibilityRole="text" accessibilityLiveRegion="polite">
        {label}
      </Text>
      {showArrows ? <Arrow direction="forward" enabled={canGoForward} onPress={onForward} /> : <View style={styles.arrow} />}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: sv(14) },
  arrow: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  arrowDisabled: { opacity: 0.25 },
  label: { flexShrink: 1, color: COLORS.textPrimary, fontSize: sf(17), fontWeight: '600', textAlign: 'center', marginHorizontal: s(8) },
  pressed: { opacity: 0.7 },
});
