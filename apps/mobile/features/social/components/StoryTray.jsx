import { forwardRef, useCallback, useImperativeHandle, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';
import { getStoryTray } from '../services/storyApi';
import { setStoryQueue, trayQueue } from '../utils/storyQueue';
import StoryRing from './StoryRing';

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
        <StoryRing
          uri={own?.author.avatarUrl ?? me?.avatarUrl ?? null}
          username={own?.author.username ?? me?.username ?? ''}
          state={own ? (own.hasUnseen ? 'unseen' : 'seen') : 'none'}
          closeFriends={own?.closeFriends === true}
          showAdd={!own}
          onPress={() => (own ? openUser(own.author.id) : router.push('/social/create-story'))}
          onLongPress={() => router.push('/social/create-story')}
          accessibilityLabel={own ? 'Deine Story ansehen' : 'Story erstellen'}
        />
        <Text style={styles.name} numberOfLines={1}>Deine Story</Text>
      </View>
      {others.map((item) => (
        <View key={item.author.id} style={styles.item}>
          <StoryRing
            uri={item.author.avatarUrl}
            username={item.author.username}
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
  row: { paddingVertical: sv(10), gap: s(12) },
  item: { alignItems: 'center', width: s(76) },
  name: { color: COLORS.textSecondary, fontSize: sf(11), marginTop: sv(4), maxWidth: s(76) },
  seen: { color: COLORS.textDim },
});
