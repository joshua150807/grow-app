import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';

/**
 * B7: small thought bubble above an avatar in the moments row ("Abendrunde?"). Without text it
 * is the own placeholder ("Notiz +"). `large` is the bigger variant in the note sheets.
 */
export default function NoteBubble({ text, placeholder = false, large = false, onPress, accessibilityLabel, style }) {
  const content = (
    <View style={[styles.wrap, style]}>
      <View style={[styles.bubble, large && styles.bubbleLarge, placeholder && styles.placeholder]}>
        {placeholder ? (
          <View style={styles.placeholderRow}>
            <Text style={styles.placeholderText}>Notiz</Text>
            <Ionicons name="add" size={s(13)} color={COLORS.gold} />
          </View>
        ) : (
          <Text style={[styles.text, large && styles.textLarge]} numberOfLines={large ? 3 : 2}>{text}</Text>
        )}
      </View>
      <View style={[styles.dot, styles.dotBig, large && styles.dotBigLarge, placeholder && styles.placeholderDot]} />
      <View style={[styles.dot, styles.dotSmall, large && styles.dotSmallLarge, placeholder && styles.placeholderDot]} />
    </View>
  );
  if (!onPress) return content;
  return (
    <Pressable
      onPress={onPress}
      hitSlop={s(4)}
      style={({ pressed }) => pressed && styles.pressed}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? (placeholder ? 'Notiz hinzufügen' : `Notiz: ${text}`)}
    >
      {content}
    </Pressable>
  );
}

const BORDER = 'rgba(231,201,138,0.45)';
const FILL = '#221829';

const styles = StyleSheet.create({
  wrap: { alignItems: 'center' },
  bubble: {
    maxWidth: s(86),
    minWidth: s(40),
    paddingHorizontal: s(6),
    paddingVertical: sv(5),
    borderRadius: s(14),
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: FILL,
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  bubbleLarge: {
    maxWidth: s(240),
    paddingHorizontal: s(16),
    paddingVertical: sv(10),
    borderRadius: s(20),
  },
  text: {
    color: '#F2ECF4',
    fontSize: sf(10.5),
    lineHeight: sf(13.5),
    fontWeight: '600',
    textAlign: 'center',
  },
  textLarge: { fontSize: sf(17), lineHeight: sf(22) },
  placeholder: { borderStyle: 'dashed', backgroundColor: 'rgba(34,24,41,0.85)' },
  placeholderRow: { flexDirection: 'row', alignItems: 'center', gap: s(2) },
  placeholderText: { color: '#B9B1BF', fontSize: sf(11.5), fontWeight: '600' },
  dot: {
    borderRadius: 99,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: FILL,
    alignSelf: 'center',
  },
  dotBig: { width: s(7), height: s(7), marginTop: sv(2), marginLeft: -s(14) },
  dotSmall: { width: s(4), height: s(4), marginTop: sv(1), marginLeft: -s(22) },
  dotBigLarge: { width: s(10), height: s(10), marginTop: sv(3), marginLeft: -s(16) },
  dotSmallLarge: { width: s(6), height: s(6), marginTop: sv(2), marginLeft: -s(26) },
  placeholderDot: { borderStyle: 'dashed' },
  pressed: { opacity: 0.75 },
});
