import { StyleSheet, View } from 'react-native';

import { COLORS } from '../../../constants/colors';
import { s } from '../../../constants/layout';

// How long an item has to be held before it sticks to the finger and can be moved.
export const REORDER_HOLD_MS = 300;

const ROWS = [0, 1, 2];

// While a list is in drag mode its cards grow outward by this much on each side, so the grip
// fits next to the content. Margin and padding change together: the content keeps its exact
// position and width, so no card changes height while the list is measuring it.
export const REORDER_EXPAND = s(10);

export function expandedCardStyle(basePaddingHorizontal) {
  return {
    marginHorizontal: -REORDER_EXPAND,
    paddingHorizontal: basePaddingHorizontal + REORDER_EXPAND,
  };
}

/**
 * Purely visual grip: three rows of two dots, shown only while an item of the list is held or
 * moved. It sits in the right padding of the expanded card (absolute), so it takes no space.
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
    right: s(6),
    justifyContent: 'center',
    gap: s(4),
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
