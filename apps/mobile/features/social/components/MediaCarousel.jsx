import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Image, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sf } from '../../../constants/layout';
import PostVideo from './PostVideo';
import TagLabel from './TagLabel';
import { toggleMusicMuted, useClipPlayback, useMusicPlayerState } from '../services/musicPlayer';
import { trackLabel } from '../utils/music';

/** Like other platforms: portrait at most 4:5, landscape at most 1.91:1; the first item sets the height. */
export function carouselAspect(media) {
  const first = media?.[0];
  if (!first?.width || !first?.height) return 1;
  return Math.min(1.91, Math.max(0.8, first.width / first.height));
}

const DOUBLE_TAP_MS = 260;

/**
 * Swipeable post media with page dots. A double tap calls onDoubleTap (like), a single tap on a
 * video toggles its sound. S20: with `tags`, a single tap shows or hides the tagged names; a
 * person icon bottom left says that someone is tagged on this photo.
 * S17c: with `music` (and `musicKey`) the song part plays while `active`, the videos stay silent
 * and a chip top left names the song and switches its sound.
 */
export default function MediaCarousel({ media, onDoubleTap, width: fixedWidth, active = true, tags, onTagPress, music = null, musicKey = null }) {
  const window = useWindowDimensions();
  const width = fixedWidth ?? window.width;
  const height = Math.round(width / carouselAspect(media));
  const [index, setIndex] = useState(0);
  const [burst, setBurst] = useState(false);
  const lastTapRef = useRef(0);
  const singleTapRef = useRef(null);
  const [showTags, setShowTags] = useState(false);
  const hasTags = Boolean(tags?.length);
  const hasMusic = Boolean(music?.url && musicKey);
  const musicState = useMusicPlayerState();
  useClipPlayback(hasMusic ? musicKey : null, music, hasMusic && active, 'post');

  useEffect(() => () => clearTimeout(singleTapRef.current), []);

  const onScroll = useCallback((event) => {
    const next = Math.round(event.nativeEvent.contentOffset.x / width);
    if (next !== index) setIndex(next);
  }, [index, width]);

  const handlePress = useCallback(() => {
    const now = Date.now();
    if (now - lastTapRef.current < DOUBLE_TAP_MS) {
      lastTapRef.current = 0;
      clearTimeout(singleTapRef.current);
      onDoubleTap?.();
      setBurst(true);
      setTimeout(() => setBurst(false), 650);
    } else {
      lastTapRef.current = now;
      // A single tap (no second one in time) toggles the tag names.
      if (hasTags) singleTapRef.current = setTimeout(() => setShowTags((value) => !value), DOUBLE_TAP_MS);
    }
  }, [hasTags, onDoubleTap]);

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
        extraData={showTags}
        renderItem={({ item, index: itemIndex }) => (
          <Pressable onPress={handlePress} style={{ width, height }} accessibilityLabel={`Bild ${itemIndex + 1} von ${media.length}`}>
            {item.kind === 'video' ? (
              <PostVideo media={item} width={width} height={height} playing={active && itemIndex === index} silent={hasMusic} />
            ) : (
              <Image source={{ uri: item.url ?? item.thumbUrl }} style={[styles.fullImage, { width, height }]} resizeMode="contain" />
            )}
            {showTags ? tags.filter((tag) => tag.position === itemIndex).map((tag) => (
              <TagLabel
                key={tag.userId}
                username={tag.username}
                x={tag.x}
                y={tag.y}
                boxWidth={width}
                boxHeight={height}
                onPress={() => onTagPress?.(tag)}
              />
            )) : null}
            {hasTags && tags.some((tag) => tag.position === itemIndex) ? (
              <View style={styles.tagBadge} pointerEvents="none">
                <Ionicons name="person" size={s(12)} color={COLORS.white} />
              </View>
            ) : null}
          </Pressable>
        )}
      />
      {hasMusic ? (
        <Pressable
          onPress={() => toggleMusicMuted('post')}
          hitSlop={s(6)}
          style={styles.musicChip}
          accessibilityRole="button"
          accessibilityLabel={`Musik: ${trackLabel(music)}. ${musicState.muted.post ? 'Ton einschalten' : 'Ton ausschalten'}`}
        >
          <Ionicons name="musical-notes" size={s(12)} color={COLORS.white} />
          <Text style={styles.musicText} numberOfLines={1}>{trackLabel(music)}</Text>
          <Ionicons name={musicState.muted.post ? 'volume-mute' : 'volume-high'} size={s(13)} color={COLORS.white} />
        </Pressable>
      ) : null}
      {burst ? (
        <View pointerEvents="none" style={styles.burst}>
          <Ionicons name="heart" size={s(84)} color="rgba(255,255,255,0.92)" />
        </View>
      ) : null}
      {media.length > 1 ? (
        <>
          <View style={styles.counter} pointerEvents="none">
            <View style={styles.counterPill}>
              <Text style={styles.counterText}>{index + 1} / {media.length}</Text>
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
  musicChip: {
    position: 'absolute', top: s(10), left: s(10), maxWidth: '70%', flexDirection: 'row', alignItems: 'center', gap: s(6),
    paddingHorizontal: s(10), paddingVertical: s(5), borderRadius: s(14), backgroundColor: 'rgba(0,0,0,0.55)',
  },
  musicText: { color: COLORS.white, fontSize: sf(12), fontWeight: '600', flexShrink: 1 },
  // Pictures are never cropped: the whole image is shown, the rest is filled black.
  fullImage: { backgroundColor: '#000' },
  empty: { backgroundColor: COLORS.darkCard },
  burst: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  tagBadge: {
    position: 'absolute', left: s(10), bottom: s(10), width: s(24), height: s(24), borderRadius: s(12),
    backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center',
  },
  counter: { position: 'absolute', top: s(12), right: s(12) },
  counterPill: { backgroundColor: 'rgba(10,8,12,0.68)', borderRadius: s(14), paddingHorizontal: s(10), paddingVertical: s(4) },
  counterText: { color: COLORS.white, fontSize: sf(13), fontWeight: '600' },
  dots: { position: 'absolute', bottom: s(10), left: 0, right: 0, flexDirection: 'row', justifyContent: 'center' },
  dot: { width: s(6), height: s(6), borderRadius: s(3), backgroundColor: 'rgba(255,255,255,0.45)', marginHorizontal: s(3) },
  dotActive: { backgroundColor: COLORS.gold },
});
