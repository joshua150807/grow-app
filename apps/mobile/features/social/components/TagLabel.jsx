import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';

const LABEL_WIDTH_GUESS = 120;

/**
 * Dark name bubble with a small arrow at the tagged spot (S20). Kept inside the photo box:
 * near the edges it shifts sideways, in the lower part of the photo it sits above the spot.
 */
export default function TagLabel({ username, x, y, boxWidth, boxHeight, removable = false, onPress }) {
  const left = Math.min(Math.max(x * boxWidth - LABEL_WIDTH_GUESS / 2, s(4)), boxWidth - LABEL_WIDTH_GUESS - s(4));
  const above = y > 0.8;
  const top = above ? y * boxHeight - sv(34) : y * boxHeight + sv(4);
  return (
    <View style={[styles.wrap, { left, top, width: LABEL_WIDTH_GUESS }]} pointerEvents="box-none">
      <Pressable
        onPress={onPress}
        hitSlop={s(6)}
        style={styles.bubble}
        accessibilityRole="button"
        accessibilityLabel={removable ? `Markierung von @${username} entfernen` : `Profil von @${username}`}
      >
        <Text style={styles.name} numberOfLines={1}>{username}</Text>
        {removable ? <Ionicons name="close" size={s(12)} color={COLORS.white} style={styles.close} /> : null}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', alignItems: 'center' },
  bubble: {
    flexDirection: 'row', alignItems: 'center', maxWidth: LABEL_WIDTH_GUESS,
    backgroundColor: 'rgba(0,0,0,0.78)', borderRadius: s(8), paddingHorizontal: s(9), paddingVertical: sv(5),
  },
  name: { color: COLORS.white, fontSize: sf(12), fontWeight: '700', flexShrink: 1 },
  close: { marginLeft: s(4) },
});
