import { forwardRef, useCallback, useImperativeHandle, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';
import { getStoryTray } from '../services/storyApi';
import { setStoryQueue, trayQueue } from '../utils/storyQueue';
import StoryRing from './StoryRing';
import StarField from '../../community/components/ui/StarField';

const AVATAR = s(62);
const RING = AVATAR + s(8);

// "Dein Moment" without an own story: starry circle with a gold "+" (community redesign).
function AddMomentCircle({ onPress, onLongPress }) {
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      hitSlop={s(4)}
      accessibilityRole="button"
      accessibilityLabel="Moment erstellen"
      style={({ pressed }) => [styles.addCircle, pressed && { opacity: 0.8 }]}
    >
      <StarField width={RING} height={RING} seed="moment" density={1.4} />
      <Ionicons name="add" size={s(38)} color={COLORS.gold} />
    </Pressable>
  );
}

/**
 * Story row above the feed (S10): your own story first (or "+" to post one), then accounts you
 * follow, unseen first. Loads on `ref.reload()` together with the feed.
 */
function StoryTray({ me, horizontalInset = 0, bleed = true }, ref) {
  const [items, setItems] = useState([]);

  const load = useCallback(async () => {
    try {
      setItems(await getStoryTray());
    } catch {
      // The feed shows its own error; an empty row is fine here.
    }
  }, []);

  useImperativeHandle(ref, () => ({ reload: load }), [load]);

  const own = items.find((item) => item.isOwn);
  const others = items.filter((item) => !item.isOwn);
  // S17e: the viewer swipes through the row in this order.
  const openUser = (userId) => {
    const queue = setStoryQueue(trayQueue(items));
    router.push({ pathname: '/social/stories/[userId]', params: { userId, queue } });
  };

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={bleed ? { marginHorizontal: -horizontalInset } : null}
      contentContainerStyle={[styles.row, { paddingHorizontal: horizontalInset }]}
    >
      <View style={styles.item}>
        {own ? (
          <StoryRing
            uri={own.author.avatarUrl ?? me?.avatarUrl ?? null}
            username={own.author.username ?? me?.username ?? ''}
            size={AVATAR}
            state={own.hasUnseen ? 'unseen' : 'seen'}
            closeFriends={own.closeFriends === true}
            onPress={() => openUser(own.author.id)}
            onLongPress={() => router.push('/social/create-story')}
            accessibilityLabel="Deinen Moment ansehen"
          />
        ) : (
          <AddMomentCircle
            onPress={() => router.push('/social/create-story')}
            onLongPress={() => router.push('/social/create-story')}
          />
        )}
        <Text style={styles.name} numberOfLines={1}>Dein Moment</Text>
      </View>
      {others.map((item) => (
        <View key={item.author.id} style={styles.item}>
          <StoryRing
            uri={item.author.avatarUrl}
            username={item.author.username}
            size={AVATAR}
            state={item.hasUnseen ? 'unseen' : 'seen'}
            closeFriends={item.closeFriends}
            onPress={() => openUser(item.author.id)}
            preview
            accessibilityLabel={`Story von ${item.author.username}`}
          />
          <Text style={[styles.name, !item.hasUnseen && styles.seen]} numberOfLines={1}>{item.author.username}</Text>
        </View>
      ))}
    </ScrollView>
  );
}

export default forwardRef(StoryTray);

const styles = StyleSheet.create({
  row: { paddingVertical: sv(8), gap: s(10) },
  item: { alignItems: 'center', width: s(82) },
  name: { color: '#EDE7F0', fontSize: sf(13), marginTop: sv(8), maxWidth: s(82) },
  seen: { color: '#A39CA8' },
  addCircle: {
    width: RING,
    height: RING,
    borderRadius: RING / 2,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: 'rgba(231,201,138,0.7)',
  },
});
