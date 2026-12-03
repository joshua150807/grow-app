import { Pressable, StyleSheet, View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import { useReorderableDrag } from 'react-native-reorderable-list';

import { COLORS } from '../../../constants/colors';
import { s, sv } from '../../../constants/layout';

export const REORDER_HOLD_MS = 200;

export function DragHandle({ drag, disabled = false }) {
  if (disabled || !drag) return null;

  const handle = (
    <Pressable
      onPress={event => event.stopPropagation()}
      onLongPress={typeof drag === 'function' ? drag : undefined}
      delayLongPress={REORDER_HOLD_MS}
      hitSlop={s(8)}
      style={styles.handle}
      accessibilityRole="button"
      accessibilityLabel={`Zum Sortieren ${REORDER_HOLD_MS} Millisekunden halten`}
    >
      {Array.from({ length: 6 }, (_, index) => <View key={index} style={styles.dot} />)}
    </Pressable>
  );

  return typeof drag === 'function'
    ? handle
    : <GestureDetector gesture={drag}>{handle}</GestureDetector>;
}

export function ReorderableListDragHandle({ disabled = false }) {
  const drag = useReorderableDrag();
  return <DragHandle drag={drag} disabled={disabled} />;
}

const styles = StyleSheet.create({
  handle: {
    width: s(30),
    minHeight: sv(42),
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignContent: 'center',
    justifyContent: 'center',
    gap: s(4),
  },
  dot: {
    width: s(4),
    height: s(4),
    borderRadius: s(2),
    backgroundColor: COLORS.softGold,
  },
});
