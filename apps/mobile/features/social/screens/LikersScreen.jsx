import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';

import ToolStateCard from '../../../components/ui/ToolStateCard';
import { COLORS } from '../../../constants/colors';
import CommunityTopBar from '../../community/components/CommunityTopBar';
import ErrorBanner from '../../community/components/ErrorBanner';
import UserRow from '../../community/components/UserRow';
import { useCurrentUserId } from '../../community/hooks/useCurrentUserId';
import { getCommunityErrorMessage } from '../../community/utils/communityErrors';
import { communityStyles as styles } from '../../community/styles/communityStyles';
import { getPostLikers } from '../services/postApi';
import { appendUnique } from '../utils/commentList';

/** Who liked a post (S6). */
export default function LikersScreen() {
  const { postId } = useLocalSearchParams();
  const currentUserId = useCurrentUserId();
  const [users, setUsers] = useState([]);
  const [cursor, setCursor] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async (nextCursor = null) => {
    setLoading(true);
    setError(null);
    try {
      const page = await getPostLikers(String(postId), nextCursor);
      setUsers((current) => (nextCursor ? appendUnique(current, page.users) : page.users));
      setCursor(page.nextCursor);
    } catch (err) {
      setError(getCommunityErrorMessage(err, '„Gefällt mir“-Angaben konnten nicht geladen werden.'));
    } finally {
      setLoading(false);
    }
  }, [postId]);

  useEffect(() => { void load(); }, [load]);

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <CommunityTopBar backLabel="Zurück" onBack={() => router.back()} />
      <FlatList
        data={users}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.contentNoTabBar}
        ListHeaderComponent={(
          <>
            <Text style={styles.title}>„Gefällt mir“</Text>
            <ErrorBanner message={error} />
          </>
        )}
        onEndReached={() => { if (cursor && !loading) void load(cursor); }}
        onEndReachedThreshold={0.4}
        renderItem={({ item }) => (
          <UserRow
            user={item}
            onPress={() => (item.id === currentUserId ? router.push('/(tabs)/profile') : router.push(`/user/${item.id}`))}
          />
        )}
        ListEmptyComponent={!loading && !error ? <ToolStateCard icon="heart-outline" title="Noch keine „Gefällt mir“-Angaben" /> : null}
        ListFooterComponent={loading ? <ActivityIndicator color={COLORS.softGold} style={{ marginVertical: 16 }} /> : null}
      />
    </SafeAreaView>
  );
}
