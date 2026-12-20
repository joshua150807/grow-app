import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';

import ToolStateCard from '../../../components/ui/ToolStateCard';
import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';
import CommunityTopBar from '../../community/components/CommunityTopBar';
import ErrorBanner from '../../community/components/ErrorBanner';
import UserRow from '../../community/components/UserRow';
import { getCommunityErrorMessage } from '../../community/utils/communityErrors';
import { communityStyles } from '../../community/styles/communityStyles';
import { useProfile } from '../../profile/hooks/useProfile';
import { searchTaggablePeople } from '../services/postApi';
import { getFollowers } from '../services/socialApi';
import { addCloseFriend, getCloseFriends, removeCloseFriend } from '../services/storyApi';
import { mergeCloseFriendRows } from '../utils/closeFriends';

const SEARCH_DEBOUNCE_MS = 250;

/**
 * "Enge Freunde" (S17d): your list on top, then your followers (or search results) to add.
 * Only you see the list, nobody is told when you add or remove them.
 */
export default function CloseFriendsScreen() {
  const { id: myId } = useProfile();
  const [friends, setFriends] = useState([]);
  const [max, setMax] = useState(500);
  const [followers, setFollowers] = useState([]);
  const [cursor, setCursor] = useState(null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [pending, setPending] = useState(() => new Set());
  const searchRef = useRef(0);

  const load = useCallback(async () => {
    if (!myId) return;
    setLoading(true);
    setError(null);
    try {
      const [list, page] = await Promise.all([getCloseFriends(), getFollowers(myId, null)]);
      setFriends(list.users);
      setMax(list.max);
      setFollowers(page.users);
      setCursor(page.nextCursor);
    } catch (err) {
      setError(getCommunityErrorMessage(err, 'Die Liste konnte nicht geladen werden.'));
    } finally {
      setLoading(false);
    }
  }, [myId]);

  useEffect(() => { void load(); }, [load]);

  const loadMore = useCallback(async () => {
    if (!cursor || !myId || results) return;
    try {
      const page = await getFollowers(myId, cursor);
      setFollowers((current) => [...current, ...page.users.filter((user) => !current.some((old) => old.id === user.id))]);
      setCursor(page.nextCursor);
    } catch {
      // The next scroll tries again.
    }
  }, [cursor, myId, results]);

  useEffect(() => {
    const requestId = ++searchRef.current;
    const term = query.trim().replace(/^@/, '');
    if (!term) { setResults(null); return undefined; }
    if (!/^[A-Za-z0-9_.]{1,30}$/.test(term)) { setResults([]); return undefined; }
    const timer = setTimeout(() => {
      searchTaggablePeople(term)
        .then((users) => { if (requestId === searchRef.current) setResults(users); })
        .catch(() => { if (requestId === searchRef.current) setResults([]); });
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query]);

  const friendIds = useMemo(() => new Set(friends.map((user) => user.id)), [friends]);

  const toggle = useCallback(async (user) => {
    if (pending.has(user.id)) return;
    const isFriend = friendIds.has(user.id);
    if (!isFriend && friends.length >= max) {
      setError(`Du kannst höchstens ${max} enge Freunde haben.`);
      return;
    }
    setPending((current) => new Set(current).add(user.id));
    setError(null);
    // Optimistic: flip at once, revert if the API says no.
    setFriends((current) => (isFriend ? current.filter((item) => item.id !== user.id) : [{ id: user.id, username: user.username, avatarUrl: user.avatarUrl ?? null }, ...current]));
    try {
      if (isFriend) await removeCloseFriend(user.id);
      else await addCloseFriend(user.id);
    } catch (err) {
      setFriends((current) => (isFriend ? [{ id: user.id, username: user.username, avatarUrl: user.avatarUrl ?? null }, ...current] : current.filter((item) => item.id !== user.id)));
      setError(getCommunityErrorMessage(err, 'Das hat nicht geklappt. Bitte versuch es erneut.'));
    } finally {
      setPending((current) => {
        const next = new Set(current);
        next.delete(user.id);
        return next;
      });
    }
  }, [friendIds, friends.length, max, pending]);

  const rows = results ?? mergeCloseFriendRows(friends, followers);

  const renderItem = useCallback(({ item }) => {
    const active = friendIds.has(item.id);
    return (
      <UserRow
        user={item}
        subtitle={active ? 'Enge Freunde' : undefined}
        right={(
          <Pressable
            onPress={() => toggle(item)}
            disabled={pending.has(item.id)}
            hitSlop={s(10)}
            style={[styles.toggle, active && styles.toggleActive]}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: active, disabled: pending.has(item.id) }}
            accessibilityLabel={active ? `@${item.username} von engen Freunden entfernen` : `@${item.username} zu engen Freunden hinzufügen`}
          >
            {active ? <Ionicons name="checkmark" size={s(16)} color={COLORS.background} /> : null}
          </Pressable>
        )}
      />
    );
  }, [friendIds, pending, toggle]);

  return (
    <SafeAreaView style={communityStyles.screen} edges={['top', 'bottom']}>
      <CommunityTopBar backLabel="Zurück" onBack={() => router.back()} />
      <FlatList
        data={rows}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        contentContainerStyle={communityStyles.content}
        keyboardShouldPersistTaps="handled"
        onEndReached={loadMore}
        onEndReachedThreshold={0.4}
        ListHeaderComponent={(
          <View>
            <View style={communityStyles.header}>
              <Text style={communityStyles.title}>ENGE FREUNDE</Text>
              <Text style={communityStyles.subtitle}>
                Teile Stories nur mit diesen Personen. Niemand erfährt, ob er auf deiner Liste ist. {friends.length}/{max}
              </Text>
            </View>
            <View style={styles.search}>
              <Ionicons name="search" size={s(16)} color={COLORS.textDim} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder="Suchen"
                placeholderTextColor={COLORS.textFaint}
                style={styles.searchInput}
                autoCapitalize="none"
                autoCorrect={false}
              />
            </View>
            <ErrorBanner message={error} onDismiss={() => setError(null)} />
            {!results && friends.length === 0 && !loading ? (
              <Text style={styles.hint}>Noch niemand auf der Liste. Unten findest du deine Follower.</Text>
            ) : null}
          </View>
        )}
        ListEmptyComponent={loading ? (
          <ActivityIndicator color={COLORS.softGold} style={styles.loader} />
        ) : (
          <ToolStateCard icon="people-outline" title={results ? 'Niemand gefunden' : 'Noch keine Follower'} />
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  search: {
    flexDirection: 'row', alignItems: 'center', borderRadius: s(12), borderWidth: 1, borderColor: COLORS.goldBorder,
    paddingHorizontal: s(10), backgroundColor: COLORS.toolsCardSoft, marginBottom: sv(12),
  },
  searchInput: { flex: 1, color: COLORS.white, fontSize: sf(15), paddingVertical: sv(9), marginLeft: s(8) },
  hint: { color: COLORS.textDim, fontSize: sf(13), marginBottom: sv(10) },
  loader: { marginVertical: sv(24) },
  toggle: {
    width: s(26), height: s(26), borderRadius: s(13), borderWidth: 1.5, borderColor: COLORS.borderStrong,
    alignItems: 'center', justifyContent: 'center',
  },
  toggleActive: { backgroundColor: COLORS.closeFriends, borderColor: COLORS.closeFriends },
});
