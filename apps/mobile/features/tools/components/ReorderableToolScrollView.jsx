import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { runOnJS } from 'react-native-reanimated';
import {
  NestedReorderableList,
  ScrollViewContainer,
  reorderItems,
  useReorderableDrag,
} from 'react-native-reorderable-list';

import { triggerHaptic } from '../../../lib/haptics';
import { s } from '../../../constants/layout';
import { REORDER_HOLD_MS } from './DragHandle';

// After the finger lifts from a held item, wait this long for the list to report a real drag
// before treating it as "held and released without moving".
const HOLD_RELEASE_GRACE_MS = 250;

// Edge auto-scroll while dragging; the library default (1) felt too slow on long lists.
const AUTOSCROLL_SPEED_SCALE = 1.75;

// The held item keeps the library's slight scale-up but stays fully opaque, so its gold border
// stays visible (the default also fades the active item).
const CELL_ANIMATIONS = { opacity: 1 };

// The list clips what sticks out of it. Widen its box by this gutter (and pad it back) so the
// expanded cards (see REORDER_EXPAND in DragHandle) and the scaled-up held card keep their side borders. Must not
// exceed the screens' horizontal content padding (18-20), so the list never leaves the screen.
const LIST_GUTTER = s(18);
const LIST_STYLE = { marginHorizontal: -LIST_GUTTER };
const LIST_CONTENT_STYLE = { paddingHorizontal: LIST_GUTTER };

function ReorderableRow({ item, index, renderItem, isDragging, onHoldStart, onHoldEnd }) {
  // Starts the library drag: the held item sticks to the finger and follows it in the same touch.
  const drag = useReorderableDrag();
  const dragProps = useMemo(() => ({
    delayLongPress: REORDER_HOLD_MS,
    onLongPress: () => {
      onHoldStart(index);
      drag();
    },
    onPressOut: () => onHoldEnd(index),
  }), [drag, index, onHoldEnd, onHoldStart]);
  return renderItem({ item, index, dragProps, isDragging });
}

/**
 * Scroll screen with a header, a reorderable list of items and a footer.
 *
 * renderItem receives { item, index, dragProps, isDragging }:
 * - dragProps: spread onto the item's main Pressable(s); holding it starts the drag.
 * - isDragging: true while an item of this list is held or moved (shows the grips).
 *
 * onReorder(newItems) is called once after an item is dropped at a new position.
 * onHoldRelease(item) is called when an item was held and released without moving, so a
 * screen can keep "hold to edit" next to "hold and drag to move".
 */
export default function ReorderableToolScrollView({
  data,
  keyExtractor,
  renderItem,
  onReorder,
  onHoldRelease,
  ListHeaderComponent,
  ListFooterComponent,
  ItemSeparatorComponent,
  contentContainerStyle,
  showsVerticalScrollIndicator = false,
}) {
  const [isDragging, setIsDragging] = useState(false);
  // { index, dragReported, released } while an item is held or dragged.
  const holdRef = useRef(null);
  const movedRef = useRef(false);
  const timerRef = useRef(null);
  const dataRef = useRef(data);
  dataRef.current = data;
  const onReorderRef = useRef(onReorder);
  onReorderRef.current = onReorder;
  const onHoldReleaseRef = useRef(onHoldRelease);
  onHoldReleaseRef.current = onHoldRelease;

  useEffect(() => () => clearTimeout(timerRef.current), []);

  const finishHold = useCallback((from, to) => {
    if (!holdRef.current) return;
    holdRef.current = null;
    clearTimeout(timerRef.current);
    setIsDragging(false);
    if (from === to && !movedRef.current) {
      const item = dataRef.current?.[from];
      if (item) onHoldReleaseRef.current?.(item);
    }
  }, []);

  const handleHoldStart = useCallback((index) => {
    clearTimeout(timerRef.current);
    holdRef.current = { index, dragReported: false, released: false };
    movedRef.current = false;
    setIsDragging(true);
    void triggerHaptic('medium');
  }, []);

  const handleHoldEnd = useCallback((index) => {
    const hold = holdRef.current;
    if (!hold || hold.index !== index || hold.released) return;
    hold.released = true;
    // If the list reports a drag, its drag end finishes the hold. Otherwise the item was
    // only held: finish here so the grips disappear and "hold to edit" still works.
    timerRef.current = setTimeout(() => {
      if (holdRef.current === hold && !hold.dragReported) finishHold(hold.index, hold.index);
    }, HOLD_RELEASE_GRACE_MS);
  }, [finishHold]);

  const reportDragStart = useCallback((index) => {
    if (holdRef.current) {
      holdRef.current.dragReported = true;
    } else {
      holdRef.current = { index, dragReported: true, released: false };
      movedRef.current = false;
      setIsDragging(true);
    }
  }, []);

  const reportMoved = useCallback(() => {
    movedRef.current = true;
  }, []);

  const handleReorder = useCallback(({ from, to }) => {
    if (from === to) return;
    onReorderRef.current?.(reorderItems(dataRef.current, from, to));
  }, []);

  // Library callbacks run on the UI thread and must be worklets.
  const handleDragStart = useCallback((event) => {
    'worklet';
    runOnJS(reportDragStart)(event.index);
  }, [reportDragStart]);

  const handleIndexChange = useCallback(() => {
    'worklet';
    runOnJS(reportMoved)();
  }, [reportMoved]);

  const handleDragEnd = useCallback((event) => {
    'worklet';
    runOnJS(finishHold)(event.from, event.to);
  }, [finishHold]);

  const renderRow = useCallback(({ item, index }) => (
    <ReorderableRow
      item={item}
      index={index}
      renderItem={renderItem}
      isDragging={isDragging}
      onHoldStart={handleHoldStart}
      onHoldEnd={handleHoldEnd}
    />
  ), [handleHoldEnd, handleHoldStart, isDragging, renderItem]);

  return (
    <ScrollViewContainer
      contentContainerStyle={contentContainerStyle}
      showsVerticalScrollIndicator={showsVerticalScrollIndicator}
      keyboardShouldPersistTaps="handled"
    >
      {ListHeaderComponent}
      <NestedReorderableList
        data={data}
        keyExtractor={keyExtractor}
        renderItem={renderRow}
        extraData={isDragging}
        style={LIST_STYLE}
        contentContainerStyle={LIST_CONTENT_STYLE}
        onReorder={handleReorder}
        onDragStart={handleDragStart}
        onIndexChange={handleIndexChange}
        onDragEnd={handleDragEnd}
        autoscrollSpeedScale={AUTOSCROLL_SPEED_SCALE}
        cellAnimations={CELL_ANIMATIONS}
        ItemSeparatorComponent={ItemSeparatorComponent}
      />
      {ListFooterComponent}
    </ScrollViewContainer>
  );
}
