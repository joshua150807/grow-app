import { useCallback, useMemo, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { Gesture } from 'react-native-gesture-handler';
import {
  NestedReorderableList,
  ScrollViewContainer,
  reorderItems,
  useReorderableDrag,
} from 'react-native-reorderable-list';

import { triggerHaptic } from '../../../lib/haptics';
import { s } from '../../../constants/layout';
import { REORDER_HOLD_MS } from './DragHandle';

// Edge auto-scroll while dragging; the library default (1) felt too slow on long lists.
const AUTOSCROLL_SPEED_SCALE = 1.75;

// The held item keeps the library's slight scale-up but stays fully opaque, so its gold border
// stays visible (the default also fades the active item).
const CELL_ANIMATIONS = { opacity: 1 };

// The list clips what sticks out of it. Widen its box by this gutter (and pad it back) so the
// expanded cards (see REORDER_EXPAND in DragHandle) and the scaled-up held card keep their side
// borders. Must not exceed the screens' horizontal content padding (18-20).
const LIST_GUTTER = s(18);
const LIST_STYLE = { marginHorizontal: -LIST_GUTTER };
const LIST_CONTENT_STYLE = { paddingHorizontal: LIST_GUTTER };

// The tools stack allows the iOS swipe-back from the whole left third of the screen, where the
// list's drag gesture also listens. Let the drag gesture give up as soon as a touch moves
// sideways before an item is lifted, so the swipe-back can take over.
const SWIPE_BACK_FAIL_OFFSET = s(15);

export function unlockNativeScroll(scrollView) {
  try {
    scrollView?.setNativeProps?.({ scrollEnabled: true });
  } catch (_error) {
    // The view may already be unmounted; nothing to unlock then.
  }
}

function ReorderableRow({ item, index, renderItem, isEditing, onStartEditing, onStopEditing }) {
  // Starts the library drag: the held item sticks to the finger and follows it in the same touch.
  const drag = useReorderableDrag();
  const dragProps = useMemo(() => ({
    delayLongPress: REORDER_HOLD_MS,
    onLongPress: () => {
      onStartEditing();
      drag();
    },
    // In edit mode a short tap only closes edit mode instead of the item's normal action
    // (checking it off, opening it).
    ...(isEditing ? { onPress: onStopEditing } : null),
  }), [drag, isEditing, onStartEditing, onStopEditing]);
  return renderItem({ item, index, dragProps, isEditing });
}

/**
 * Scroll screen with a header, a sortable list of items and a footer.
 *
 * Holding an item opens edit mode and lifts the item: dragging it moves it. Edit mode stays
 * open after letting go (grips visible, cards slightly wider) until the user taps an item once,
 * or leaves the screen.
 *
 * renderItem receives { item, index, dragProps, isEditing }:
 * - dragProps: spread onto the item's main Pressable(s) after their own onPress.
 * - isEditing: true while the list is in edit mode (shows the grips).
 *
 * onReorder(newItems) is called once after an item is dropped at a new position.
 */
export default function ReorderableToolScrollView({
  data,
  keyExtractor,
  renderItem,
  onReorder,
  ListHeaderComponent,
  ListFooterComponent,
  ItemSeparatorComponent,
  contentContainerStyle,
  showsVerticalScrollIndicator = false,
}) {
  const [isEditing, setIsEditing] = useState(false);
  const scrollRef = useRef(null);
  // The library locks scrolling with setNativeProps when a drag starts and only unlocks it when
  // the pan gesture state changes afterwards. A hold that is interrupted (tab switch, navigation,
  // a long press that never turns into a pan) can leave the screen unable to scroll, so unlock it
  // ourselves whenever the screen gains focus or a drag/edit session ends.
  const unlockScroll = useCallback(() => {
    unlockNativeScroll(scrollRef.current);
  }, []);
  const panGesture = useMemo(
    () => Gesture.Pan().failOffsetX([-SWIPE_BACK_FAIL_OFFSET, SWIPE_BACK_FAIL_OFFSET]),
    [],
  );
  const dataRef = useRef(data);
  dataRef.current = data;
  const onReorderRef = useRef(onReorder);
  onReorderRef.current = onReorder;

  const startEditing = useCallback(() => {
    void triggerHaptic('medium');
    setIsEditing(true);
  }, []);

  const stopEditing = useCallback(() => {
    void triggerHaptic('selection');
    setIsEditing(false);
    unlockScroll();
  }, [unlockScroll]);

  // Coming back to the screen unlocks scrolling; leaving it closes edit mode.
  useFocusEffect(useCallback(() => {
    unlockScroll();
    return () => {
      setIsEditing(false);
      unlockScroll();
    };
  }, [unlockScroll]));

  const handleReorder = useCallback(({ from, to }) => {
    unlockScroll();
    if (from === to) return;
    onReorderRef.current?.(reorderItems(dataRef.current, from, to));
  }, [unlockScroll]);

  const renderRow = useCallback(({ item, index }) => (
    <ReorderableRow
      item={item}
      index={index}
      renderItem={renderItem}
      isEditing={isEditing}
      onStartEditing={startEditing}
      onStopEditing={stopEditing}
    />
  ), [isEditing, renderItem, startEditing, stopEditing]);

  return (
    <ScrollViewContainer
      ref={scrollRef}
      contentContainerStyle={contentContainerStyle}
      showsVerticalScrollIndicator={showsVerticalScrollIndicator}
      keyboardShouldPersistTaps="handled"
      // A drag that ends without a pan state change can leave scrolling locked; every finished
      // touch outside an active drag unlocks it again.
      onTouchEnd={unlockScroll}
      onTouchCancel={unlockScroll}
    >
      {ListHeaderComponent}
      <NestedReorderableList
        data={data}
        keyExtractor={keyExtractor}
        renderItem={renderRow}
        extraData={isEditing}
        style={LIST_STYLE}
        contentContainerStyle={LIST_CONTENT_STYLE}
        onReorder={handleReorder}
        panGesture={panGesture}
        autoscrollSpeedScale={AUTOSCROLL_SPEED_SCALE}
        cellAnimations={CELL_ANIMATIONS}
        ItemSeparatorComponent={ItemSeparatorComponent}
        // Only the outer screen scrolls. A scrollable, virtualized inner list could take the
        // vertical swipe or stop rendering after the first rows (e.g. a long habit day
        // showed only 6 items and could not be scrolled). Tool lists are short, so render all.
        scrollEnabled={false}
        initialNumToRender={Math.max(20, data?.length ?? 0)}
        maxToRenderPerBatch={50}
        windowSize={50}
      />
      {ListFooterComponent}
    </ScrollViewContainer>
  );
}
