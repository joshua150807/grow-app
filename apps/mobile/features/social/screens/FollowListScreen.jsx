import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, FlatList, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';

import ToolStateCard from '../../../components/ui/ToolStateCard';
import { useDelayedLoading } from '../../../hooks/useDelayedLoading';
import CommunityTopBar from '../../community/components/CommunityTopBar';
import ErrorBanner from '../../community/components/ErrorBanner';
import PillButton from '../../community/components/PillButton';
import SegmentedControl from '../../community/components/SegmentedControl';
import UserRow from '../../community/components/UserRow';
import { getCommunityErrorMessage } from '../../community/utils/communityErrors';
import { communityStyles as styles } from '../../community/styles/communityStyles';
import { useProfile } from '../../profile/hooks/useProfile';
import { useFollowActions } from '../hooks/useFollowActions';
import { getFollowers, getFollowing, removeFollower } from '../services/socialApi';
import { getFollowAction } from '../utils/followState';

const SEGMENTS = [
  { key: 'followers', label: 'Follower' },
  { key: 'following', label: 'Gefolgt' },
];

const first = (value) => (Array.isArray(value) ? value[0] : value);

export default function FollowListScreen() {
  const params = useLocalSearchParams();
  const userId = first(params.userId);
  const username = first(params.username);
  const [type, setType] = useState(first(params.type) === 'following' ? 'following' : 'followers');
  const { id: myId } = useProfile();
  const isOwn = Boolean(myId) && myId === userId;
  const actions = useFollowActions();
  const [users, setUsers] = useState([]);
  const [cursor, setCursor] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(null);
  const [removingIds, setRemovingIds] = useState(() => new Set());
  const requestIdRef = useRef(0);
  const showLoading = useDelayedLoading(loading && users.length === 0, 300);

  const fetchPage = useCallback((nextCursor) => (
    type === 'following' ? getFollowing(userId, nextCursor) : getFollowers(userId, nextCursor)
  ), [type, userId]);

  const load = useCallback(async () => {
    if (!userId) return;
    const requestId = ++requestIdRef.current;
    setLoading(true);
    setError(null);
    setUsers([]);
    setCursor(null);
    try {
      const page = await fetchPage(null);
      if (requestId !== requestIdRef.current) return;
      setUsers(page.users);
      setCursor(page.nextCursor);
    } catch (err) {
      if (requestId === requestIdRef.current) setError(getCommunityErrorMessage(err, 'Liste konnte nicht geladen werden.'));
    } finally {
      if (requestId === requestIdRef.current) setLoading(false);
    }
  }, [fetchPage, userId]);

  useEffect(() => { void load(); }, [load]);

  const loadMore = useCallback(async () => {
    if (!cursor || loadingMore || loading) return;
    const requestId = requestIdRef.current;
    setLoadingMore(true);
    try {
      const page = await fetchPage(cursor);
      if (requestId !== requestIdRef.current) return;
      setUsers((current) => {
        const seen = new Set(current.map((user) => user.id));
        return [...current, ...page.users.filter((user) => !seen.has(user.id))];
      });
      setCursor(page.nextCursor);
    } catch (err) {
      if (requestId === requestIdRef.current) setError(getCommunityErrorMessage(err, 'Weitere Einträge konnten nicht geladen werden.'));
    } finally {
      setLoadingMore(false);
    }
  }, [cursor, fetchPage, loading, loadingMore]);

  const handleFollow = useCallback(async (user) => {
    const next = await actions.toggle({ id: user.id, username: user.username, followStatus: user.followStatus });
    if (next) setUsers((current) => current.map((item) => (item.id === user.id ? { ...item, followStatus: next } : item)));
  }, [actions]);

  const handleRemove = useCallback((user) => {
    Alert.alert('Follower entfernen?', `@${user.username} wird nicht benachrichtigt, dass du die Person entfernt hast.`, [
      { text: 'Abbrechen', style: 'cancel' },
      {
        text: 'Entfernen',
        style: 'destructive',
        onPress: async () => {
          setRemovingIds((current) => new Set(current).add(user.id));
          try {
            await removeFollower(user.id);
            setUsers((current) => current.filter((item) => item.id !== user.id));
          } catch (err) {
            setError(getCommunityErrorMessage(err, 'Follower konnte nicht entfernt werden.'));
          } finally {
            setRemovingIds((current) => {
              const next = new Set(current);
              next.delete(user.id);
              return next;
            });
          }
        },
      },
    ]);
  }, []);

  const renderItem = useCallback(({ item }) => {
    let right = null;
    if (isOwn && type === 'followers') {
      right = <PillButton label="Entfernen" variant="secondary" busy={removingIds.has(item.id)} onPress={() => handleRemove(item)} />;
    } else if (item.followStatus) {
      const action = getFollowAction(item.followStatus);
      right = (
        <PillButton
          label={action.label}
          icon={action.icon}
          variant={action.variant}
          busy={actions.busyIds.has(item.id)}
          onPress={() => handleFollow(item)}
        />
      );
    }
    return <UserRow user={item} onPress={() => router.push(`/user/${item.id}`)} right={right} />;
  }, [actions.busyIds, handleFollow, handleRemove, isOwn, removingIds, type]);

  const emptyTitle = type === 'followers' ? 'Noch keine Follower' : 'Folgt noch niemandem';

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <CommunityTopBar backLabel="Zurück" onBack={() => router.back()} />
      <FlatList
        data={users}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        contentContainerStyle={styles.contentNoTabBar}
        onEndReached={loadMore}
        onEndReachedThreshold={0.4}
        ListHeaderComponent={(
          <View>
            <View style={styles.header}>
              <Text style={styles.title}>{username ? `@${username}` : 'PROFIL'}</Text>
            </View>
            <SegmentedControl segments={SEGMENTS} value={type} onChange={setType} />
            <ErrorBanner message={error || actions.error} onDismiss={() => { setError(null); actions.setError(null); }} />
            {showLoading ? <ToolStateCard loading title="Wird geladen" /> : null}
            {!loading && !error && users.length === 0 ? <ToolStateCard icon="people-outline" title={emptyTitle} /> : null}
          </View>
        )}
        ListFooterComponent={loadingMore ? <ToolStateCard loading title="Mehr wird geladen" /> : null}
      />
    </SafeAreaView>
  );
}
