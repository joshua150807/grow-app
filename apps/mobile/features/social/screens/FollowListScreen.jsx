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
import { usePeopleSuggestions } from '../../community/hooks/usePeopleSuggestions';
import { getSuggestionReasonLabel } from '../../community/utils/peopleSuggestions';
import { useFollowActions } from '../hooks/useFollowActions';
import {
  acceptFollowRequest,
  declineFollowRequest,
  getFollowRequests,
  getFollowers,
  getFollowing,
  removeFollower,
} from '../services/socialApi';
import { getFollowAction } from '../utils/followState';

const LIST_SEGMENTS = [
  { key: 'followers', label: 'Follower' },
  { key: 'following', label: 'Gefolgt' },
];
// Profil-Redesign: on your own profile requests and suggestions sit next to the lists.
const OWN_SEGMENTS = [
  ...LIST_SEGMENTS,
  { key: 'requests', label: 'Anfragen' },
  { key: 'suggestions', label: 'Vorschläge' },
];
const TYPES = new Set(OWN_SEGMENTS.map((segment) => segment.key));

const first = (value) => (Array.isArray(value) ? value[0] : value);

export default function FollowListScreen() {
  const params = useLocalSearchParams();
  const userId = first(params.userId);
  const username = first(params.username);
  const { id: myId } = useProfile();
  const isOwn = Boolean(myId) && myId === userId;
  const requestedType = first(params.type);
  const [type, setType] = useState(TYPES.has(requestedType) ? requestedType : 'followers');
  // Someone else's list never shows requests or suggestions.
  const listType = !isOwn && (type === 'requests' || type === 'suggestions') ? 'followers' : type;
  const suggestions = usePeopleSuggestions();
  const reloadSuggestions = suggestions.reload;
  const [respondingIds, setRespondingIds] = useState(() => new Set());
  const actions = useFollowActions();
  const [users, setUsers] = useState([]);
  const [cursor, setCursor] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(null);
  const [removingIds, setRemovingIds] = useState(() => new Set());
  const requestIdRef = useRef(0);
  const showLoading = useDelayedLoading(loading && users.length === 0, 300);

  const fetchPage = useCallback((nextCursor) => {
    if (listType === 'requests') return getFollowRequests(nextCursor);
    if (listType === 'following') return getFollowing(userId, nextCursor);
    return getFollowers(userId, nextCursor);
  }, [listType, userId]);

  const load = useCallback(async () => {
    if (!userId) return;
    if (listType === 'suggestions') {
      requestIdRef.current += 1;
      setUsers([]);
      setCursor(null);
      setError(null);
      setLoading(true);
      await reloadSuggestions();
      setLoading(false);
      return;
    }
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
  }, [fetchPage, listType, reloadSuggestions, userId]);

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

  const respond = useCallback(async (user, accept) => {
    if (respondingIds.has(user.id)) return;
    setRespondingIds((current) => new Set(current).add(user.id));
    setError(null);
    try {
      if (accept) await acceptFollowRequest(user.id); else await declineFollowRequest(user.id);
      setUsers((current) => current.filter((item) => item.id !== user.id));
    } catch (err) {
      setError(getCommunityErrorMessage(err, 'Das hat nicht geklappt. Bitte versuch es erneut.'));
      if (err?.code === 'FOLLOW_REQUEST_NOT_FOUND') setUsers((current) => current.filter((item) => item.id !== user.id));
    } finally {
      setRespondingIds((current) => {
        const next = new Set(current);
        next.delete(user.id);
        return next;
      });
    }
  }, [respondingIds]);

  const handleSuggestionFollow = useCallback(async (suggestion) => {
    const next = await actions.toggle({
      id: suggestion.user.id,
      username: suggestion.user.username,
      followStatus: suggestion.followStatus,
      isPrivate: suggestion.isPrivate,
    });
    if (next) suggestions.setFollowStatus(suggestion.user.id, next);
  }, [actions, suggestions]);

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
    if (listType === 'suggestions') {
      const follow = getFollowAction(item.followStatus, { followsYou: item.reason === 'follows_you' });
      return (
        <UserRow
          user={item.user}
          subtitle={getSuggestionReasonLabel(item)}
          onPress={() => router.push(`/user/${item.user.id}`)}
          right={(
            <View style={styles.row}>
              <PillButton
                label={follow.label}
                icon={follow.icon}
                variant={follow.variant}
                busy={actions.busyIds.has(item.user.id)}
                onPress={() => handleSuggestionFollow(item)}
              />
              <PillButton label="✕" variant="secondary" onPress={() => suggestions.dismiss(item.user.id)} />
            </View>
          )}
        />
      );
    }
    if (listType === 'requests') {
      return (
        <UserRow
          user={item}
          onPress={() => router.push(`/user/${item.id}`)}
          right={(
            <View style={styles.row}>
              <PillButton label="Bestätigen" busy={respondingIds.has(item.id)} onPress={() => respond(item, true)} />
              <PillButton label="Löschen" variant="secondary" disabled={respondingIds.has(item.id)} onPress={() => respond(item, false)} />
            </View>
          )}
        />
      );
    }
    let right = null;
    if (isOwn && listType === 'followers') {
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
  }, [actions.busyIds, handleFollow, handleRemove, handleSuggestionFollow, isOwn, listType, removingIds, respond, respondingIds, suggestions]);

  const EMPTY_TITLES = {
    followers: 'Noch keine Follower',
    following: 'Folgt noch niemandem',
    requests: 'Keine offenen Anfragen',
    suggestions: 'Gerade keine Vorschläge',
  };
  const emptyTitle = EMPTY_TITLES[listType];
  const data = listType === 'suggestions' ? suggestions.suggestions : users;
  const isEmpty = listType === 'suggestions'
    ? suggestions.loaded && !loading && data.length === 0
    : !loading && !error && users.length === 0;

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <CommunityTopBar backLabel="Zurück" onBack={() => router.back()} />
      <FlatList
        data={data}
        keyExtractor={(item) => (listType === 'suggestions' ? item.user.id : item.id)}
        renderItem={renderItem}
        contentContainerStyle={styles.contentNoTabBar}
        onEndReached={listType === 'suggestions' ? undefined : loadMore}
        onEndReachedThreshold={0.4}
        ListHeaderComponent={(
          <View>
            <View style={styles.header}>
              <Text style={styles.title}>{username ? `@${username}` : 'PROFIL'}</Text>
            </View>
            <SegmentedControl segments={isOwn ? OWN_SEGMENTS : LIST_SEGMENTS} value={listType} onChange={setType} size={isOwn ? 'sm' : 'md'} />
            {listType === 'requests' ? <Text style={styles.subtitle}>Wer bestätigt wird, sieht deine Beiträge, Seeds und Stories.</Text> : null}
            <ErrorBanner message={error || actions.error} onDismiss={() => { setError(null); actions.setError(null); }} />
            {showLoading ? <ToolStateCard loading title="Wird geladen" /> : null}
            {isEmpty ? <ToolStateCard icon={listType === 'requests' ? 'checkmark-done-outline' : 'people-outline'} title={emptyTitle} /> : null}
          </View>
        )}
        ListFooterComponent={loadingMore ? <ToolStateCard loading title="Mehr wird geladen" /> : null}
      />
    </SafeAreaView>
  );
}
