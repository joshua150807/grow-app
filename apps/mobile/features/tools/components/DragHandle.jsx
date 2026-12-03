import { StyleSheet, View } from 'react-native';

import { COLORS } from '../../../constants/colors';
import { s, sv } from '../../../constants/layout';

// How long an item has to be held before it sticks to the finger and can be moved.
export const REORDER_HOLD_MS = 300;

const ROWS = [0, 1, 2];

/**
 * Purely visual grip: three rows of two dots. It is only visible while a reorder drag is
 * active; its space stays reserved so no row changes size in the middle of a drag (the list
 * measures the rows when the drag starts). Dragging itself starts with a long press on the
 * whole item, not on this grip.
 */
export function DragHandle({ visible = false }) {
  return (
    <View
      pointerEvents="none"
      style={[styles.handle, !visible && styles.hidden]}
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
    width: s(30),
    minHeight: sv(42),
    alignItems: 'center',
    justifyContent: 'center',
    gap: s(4),
  },
  hidden: {
    opacity: 0,
  },
  row: {
    flexDirection: 'row',
    gap: s(4),
  },
  dot: {
    width: s(4),
    height: s(4),
    borderRadius: s(2),
    backgroundColor: COLORS.softGold,
  },
});
