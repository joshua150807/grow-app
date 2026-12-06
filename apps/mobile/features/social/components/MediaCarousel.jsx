import { useCallback, useRef, useState } from 'react';
import { FlatList, Image, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s } from '../../../constants/layout';
import PostVideo from './PostVideo';

/** Like other platforms: portrait at most 4:5, landscape at most 1.91:1; the first item sets the height. */
export function carouselAspect(media) {
  const first = media?.[0];
  if (!first?.width || !first?.height) return 1;
  return Math.min(1.91, Math.max(0.8, first.width / first.height));
}

const DOUBLE_TAP_MS = 260;

/**
 * Swipeable post media with page dots. A double tap calls onDoubleTap (like), a single tap on a
 * video toggles its sound.
 */
export default function MediaCarousel({ media, onDoubleTap, width: fixedWidth, active = true }) {
  const window = useWindowDimensions();
  const width = fixedWidth ?? window.width;
  const height = Math.round(width / carouselAspect(media));
  const [index, setIndex] = useState(0);
  const [burst, setBurst] = useState(false);
  const lastTapRef = useRef(0);

  const onScroll = useCallback((event) => {
    const next = Math.round(event.nativeEvent.contentOffset.x / width);
    if (next !== index) setIndex(next);
  }, [index, width]);

  const handlePress = useCallback(() => {
    const now = Date.now();
    if (now - lastTapRef.current < DOUBLE_TAP_MS) {
      lastTapRef.current = 0;
      onDoubleTap?.();
      setBurst(true);
      setTimeout(() => setBurst(false), 650);
    } else {
      lastTapRef.current = now;
    }
  }, [onDoubleTap]);

  if (!media?.length) return <View style={[styles.empty, { width, height: width }]} />;

  return (
    <View style={{ width, height }}>
      <FlatList
        data={media}
        keyExtractor={(item) => item.id}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onScroll={onScroll}
        scrollEventThrottle={32}
        renderItem={({ item, index: itemIndex }) => (
          <Pressable onPress={handlePress} style={{ width, height }} accessibilityLabel={`Bild ${itemIndex + 1} von ${media.length}`}>
            {item.kind === 'video' ? (
              <PostVideo media={item} width={width} height={height} playing={active && itemIndex === index} />
            ) : (
              <Image source={{ uri: item.url ?? item.thumbUrl }} style={{ width, height }} resizeMode="cover" />
            )}
          </Pressable>
        )}
      />
      {burst ? (
        <View pointerEvents="none" style={styles.burst}>
          <Ionicons name="heart" size={s(84)} color="rgba(255,255,255,0.92)" />
        </View>
      ) : null}
      {media.length > 1 ? (
        <>
          <View style={styles.counter} pointerEvents="none">
            <View style={styles.counterPill}>
              <Ionicons name="copy-outline" size={s(11)} color={COLORS.white} />
            </View>
          </View>
          <View style={styles.dots} pointerEvents="none">
            {media.map((item, dotIndex) => (
              <View key={item.id} style={[styles.dot, dotIndex === index && styles.dotActive]} />
            ))}
          </View>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  empty: { backgroundColor: COLORS.darkCard },
  burst: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  counter: { position: 'absolute', top: s(10), right: s(10) },
  counterPill: { backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: s(10), padding: s(5) },
  dots: { position: 'absolute', bottom: s(10), left: 0, right: 0, flexDirection: 'row', justifyContent: 'center' },
  dot: { width: s(6), height: s(6), borderRadius: s(3), backgroundColor: 'rgba(255,255,255,0.45)', marginHorizontal: s(3) },
  dotActive: { backgroundColor: COLORS.gold },
});
