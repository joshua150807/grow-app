import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';

import ToolStateCard from '../../../components/ui/ToolStateCard';
import { COLORS } from '../../../constants/colors';
import { s } from '../../../constants/layout';
import CommunityTopBar from '../../community/components/CommunityTopBar';
import ErrorBanner from '../../community/components/ErrorBanner';
import UserRow from '../../community/components/UserRow';
import { getCommunityErrorMessage } from '../../community/utils/communityErrors';
import { communityStyles as styles } from '../../community/styles/communityStyles';
import { getStoryViewers } from '../services/storyApi';
import { appendUnique } from '../utils/commentList';

/** Who has seen your story (S10) and who liked it (S18a, heart); only the author can open this. */
export default function StoryViewersScreen() {
  const { storyId } = useLocalSearchParams();
  const [viewers, setViewers] = useState([]);
  const [count, setCount] = useState(0);
  const [likeCount, setLikeCount] = useState(0);
  const [cursor, setCursor] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async (nextCursor = null) => {
    setLoading(true);
    setError(null);
    try {
      const page = await getStoryViewers(String(storyId), nextCursor);
      setViewers((current) => (nextCursor ? appendUnique(current, page.viewers) : page.viewers));
      setCount(page.viewCount);
      setLikeCount(page.likeCount);
      setCursor(page.nextCursor);
    } catch (err) {
      setError(getCommunityErrorMessage(err, 'Die Zuschauer konnten nicht geladen werden.'));
    } finally {
      setLoading(false);
    }
  }, [storyId]);

  useEffect(() => { void load(); }, [load]);

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <CommunityTopBar backLabel="Zurück" onBack={() => router.back()} />
      <FlatList
        data={viewers}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.contentNoTabBar}
        ListHeaderComponent={(
          <>
            <Text style={styles.title}>Gesehen von {count}{likeCount ? ` · ${likeCount} ${likeCount === 1 ? 'Like' : 'Likes'}` : ''}</Text>
            <ErrorBanner message={error} />
          </>
        )}
        onEndReached={() => { if (cursor && !loading) void load(cursor); }}
        onEndReachedThreshold={0.4}
        renderItem={({ item }) => (
          <UserRow
            user={item}
            onPress={() => router.push(`/user/${item.id}`)}
            right={item.liked ? <Ionicons name="heart" size={s(20)} color={COLORS.errorLight} accessibilityLabel="Gefällt die Story" /> : null}
          />
        )}
        ListEmptyComponent={!loading && !error ? <ToolStateCard icon="eye-outline" title="Noch niemand hat deine Story gesehen" /> : null}
        ListFooterComponent={loading ? <ActivityIndicator color={COLORS.softGold} style={{ marginVertical: 16 }} /> : null}
      />
    </SafeAreaView>
  );
}
