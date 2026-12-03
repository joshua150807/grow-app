import { StyleSheet, View } from 'react-native';

import { COLORS } from '../../../constants/colors';
import { s } from '../../../constants/layout';

// How long an item has to be held before it sticks to the finger and can be moved.
export const REORDER_HOLD_MS = 300;

const ROWS = [0, 1, 2];

/**
 * Purely visual grip: three rows of two dots, shown only while an item of the list is held or
 * moved. It floats over the card's right padding (absolute), so it never takes space: the card
 * keeps its normal size with or without the grip, and nothing changes size during a drag.
 * Dragging itself starts with a long press on the whole item, not on this grip.
 */
export function DragHandle({ visible = false }) {
  if (!visible) return null;
  return (
    <View
      pointerEvents="none"
      style={styles.handle}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {ROWS.map(row => (
        <View key={row} style={styles.row}>
          <View style={styles.dot} />
          <View style={styles.dot} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  handle: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: s(3),
    justifyContent: 'center',
    gap: s(3),
  },
  row: {
    flexDirection: 'row',
    gap: s(3),
  },
  dot: {
    width: s(3),
    height: s(3),
    borderRadius: s(1.5),
    backgroundColor: COLORS.softGold,
  },
});
