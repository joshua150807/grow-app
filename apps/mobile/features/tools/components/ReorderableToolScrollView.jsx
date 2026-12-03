import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LayoutAnimation, ScrollView, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';

import { REORDER_HOLD_MS } from './DragHandle';
import { moveItem, projectReorderIndex } from '../utils/reorderMath';

const EDGE_SIZE = 64;
const EDGE_STEP = 9;

function ReorderableRow({ index, item, itemKey, scrollGesture, fingerY, onActivate, onMove, onFinish, renderItem, active }) {
  const gesture = useMemo(() => Gesture.Pan()
    .activateAfterLongPress(REORDER_HOLD_MS)
    .simultaneousWithExternalGesture(scrollGesture)
    .onStart(event => {
      fingerY.value = event.absoluteY;
      runOnJS(onActivate)(index, event.absoluteY);
    })
    .onUpdate(event => {
      fingerY.value = event.absoluteY;
      runOnJS(onMove)(event.absoluteY);
    })
    .onFinalize(() => runOnJS(onFinish)(itemKey)), [fingerY, index, itemKey, onActivate, onFinish, onMove, scrollGesture]);

  return (
    <View style={active ? styles.hiddenRow : null}>
      {renderItem({ item, index, drag: gesture, isActive: active })}
    </View>
  );
}

function DragOverlayRow({ item, index, renderItem }) {
  const inertHandleGesture = useMemo(() => Gesture.Tap().enabled(false), []);
  return renderItem({ item, index, drag: inertHandleGesture, isActive: true });
}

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
  const [displayData, setDisplayData] = useState(data);
  const [activeKey, setActiveKey] = useState(null);
  const [overlayFrame, setOverlayFrame] = useState({ left: 0, width: '100%' });
  const overlayBaseTop = useSharedValue(0);
  const dragStartY = useSharedValue(0);
  const fingerY = useSharedValue(0);
  const overlayStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: overlayBaseTop.value + fingerY.value - dragStartY.value }],
  }));
  const scrollRef = useRef(null);
  const containerRef = useRef(null);
  const displayRef = useRef(data);
  const layoutsRef = useRef(new Map());
  const scrollOffsetRef = useRef(0);
  const pageYRef = useRef(0);
  const viewportHeightRef = useRef(0);
  const contentHeightRef = useRef(0);
  const activeRef = useRef(null);
  const latestFingerYRef = useRef(0);
  const autoScrollRef = useRef(null);
  const scrollGesture = useMemo(() => Gesture.Native(), []);

  useEffect(() => {
    if (!activeRef.current) {
      displayRef.current = data;
      setDisplayData(data);
    }
  }, [data]);

  const stopAutoScroll = useCallback(() => {
    if (autoScrollRef.current) clearInterval(autoScrollRef.current.timer);
    autoScrollRef.current = null;
  }, []);

  const projectAt = useCallback((absoluteY) => {
    const active = activeRef.current;
    if (!active) return;
    const contentY = absoluteY - pageYRef.current + scrollOffsetRef.current;
    const layouts = displayRef.current.map(item => layoutsRef.current.get(keyExtractor(item)));
    const nextIndex = projectReorderIndex(contentY, layouts, active.index);
    if (nextIndex < 0 || nextIndex === active.index) return;
    const next = moveItem(displayRef.current, active.index, nextIndex);
    active.index = nextIndex;
    displayRef.current = next;
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setDisplayData(next);
  }, [keyExtractor]);

  const updateAutoScroll = useCallback((absoluteY) => {
    latestFingerYRef.current = absoluteY;
    const localY = absoluteY - pageYRef.current;
    const direction = localY < EDGE_SIZE ? -1 : localY > viewportHeightRef.current - EDGE_SIZE ? 1 : 0;
    if (!direction) {
      stopAutoScroll();
      return;
    }
    if (autoScrollRef.current?.direction === direction) return;
    stopAutoScroll();
    const timer = setInterval(() => {
      if (!activeRef.current) return stopAutoScroll();
      const maxOffset = Math.max(0, contentHeightRef.current - viewportHeightRef.current);
      const nextOffset = Math.min(maxOffset, Math.max(0, scrollOffsetRef.current + direction * EDGE_STEP));
      if (nextOffset === scrollOffsetRef.current) return;
      scrollOffsetRef.current = nextOffset;
      scrollRef.current?.scrollTo({ y: nextOffset, animated: false });
      projectAt(latestFingerYRef.current);
    }, 16);
    autoScrollRef.current = { timer, direction };
  }, [projectAt, stopAutoScroll]);

  const activate = useCallback((index, absoluteY) => {
    const item = displayRef.current[index];
    const layout = item ? layoutsRef.current.get(keyExtractor(item)) : null;
    if (!item || !layout) return;
    activeRef.current = { key: keyExtractor(item), index };
    latestFingerYRef.current = absoluteY;
    overlayBaseTop.value = layout.y - scrollOffsetRef.current;
    dragStartY.value = absoluteY;
    fingerY.value = absoluteY;
    setOverlayFrame({ left: layout.x, width: layout.width });
    setActiveKey(keyExtractor(item));
  }, [dragStartY, fingerY, keyExtractor, overlayBaseTop]);

  const move = useCallback((absoluteY) => {
    const active = activeRef.current;
    if (!active) return;
    latestFingerYRef.current = absoluteY;
    projectAt(absoluteY);
    updateAutoScroll(absoluteY);
  }, [projectAt, updateAutoScroll]);

  const finish = useCallback((itemKey) => {
    if (!activeRef.current || activeRef.current.key !== itemKey) return;
    const finalData = displayRef.current;
    stopAutoScroll();
    activeRef.current = null;
    setActiveKey(null);
    onReorder?.(finalData);
  }, [onReorder, stopAutoScroll]);

  useEffect(() => () => stopAutoScroll(), [stopAutoScroll]);

  const activeItem = activeKey
    ? displayData.find(item => keyExtractor(item) === activeKey)
    : null;

  return (
    <View
      ref={containerRef}
      style={styles.container}
      onLayout={event => {
        viewportHeightRef.current = event.nativeEvent.layout.height;
        containerRef.current?.measureInWindow((_x, y) => { pageYRef.current = y; });
      }}
    >
      <GestureDetector gesture={scrollGesture}>
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={contentContainerStyle}
          showsVerticalScrollIndicator={showsVerticalScrollIndicator}
          scrollEventThrottle={16}
          onContentSizeChange={(_width, height) => { contentHeightRef.current = height; }}
          onScroll={event => { scrollOffsetRef.current = event.nativeEvent.contentOffset.y; }}
        >
          {ListHeaderComponent}
          {displayData.map((item, index) => {
            const key = keyExtractor(item, index);
            return (
              <View
                key={key}
                onLayout={event => layoutsRef.current.set(key, event.nativeEvent.layout)}
              >
                {index > 0 && ItemSeparatorComponent ? <ItemSeparatorComponent /> : null}
                <ReorderableRow
                  index={index}
                  item={item}
                  itemKey={key}
                  scrollGesture={scrollGesture}
                  fingerY={fingerY}
                  onActivate={activate}
                  onMove={move}
                  onFinish={finish}
                  renderItem={renderItem}
                  active={activeKey === key}
                />
              </View>
            );
          })}
          {ListFooterComponent}
        </ScrollView>
      </GestureDetector>
      {activeItem ? (
        <Animated.View pointerEvents="none" style={[styles.overlay, overlayFrame, overlayStyle]}> 
          <DragOverlayRow
            item={activeItem}
            index={activeRef.current?.index ?? 0}
            renderItem={renderItem}
          />
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  hiddenRow: { opacity: 0 },
  overlay: {
    position: 'absolute',
    zIndex: 100,
    elevation: 20,
  },
});
