import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';

import ToolStateCard from '../../../components/ui/ToolStateCard';
import { useDelayedLoading } from '../../../hooks/useDelayedLoading';
import CommunityTopBar from '../../community/components/CommunityTopBar';
import ErrorBanner from '../../community/components/ErrorBanner';
import PillButton from '../../community/components/PillButton';
import UserRow from '../../community/components/UserRow';
import { getCommunityErrorMessage } from '../../community/utils/communityErrors';
import { communityStyles as styles } from '../../community/styles/communityStyles';
import { acceptFollowRequest, declineFollowRequest, getFollowRequests } from '../services/socialApi';

export default function FollowRequestsScreen() {
  const [users, setUsers] = useState([]);
  const [cursor, setCursor] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [busyIds, setBusyIds] = useState(() => new Set());
  const busyRef = useRef(new Set());
  const showLoading = useDelayedLoading(loading && users.length === 0, 300);

  const load = useCallback(async (nextCursor = null) => {
    setLoading(true);
    setError(null);
    try {
      const page = await getFollowRequests(nextCursor);
      setUsers((current) => {
        if (!nextCursor) return page.users;
        const seen = new Set(current.map((user) => user.id));
        return [...current, ...page.users.filter((user) => !seen.has(user.id))];
      });
      setCursor(page.nextCursor);
    } catch (err) {
      setError(getCommunityErrorMessage(err, 'Anfragen konnten nicht geladen werden.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const respond = useCallback(async (user, accept) => {
    if (busyRef.current.has(user.id)) return;
    busyRef.current.add(user.id);
    setBusyIds(new Set(busyRef.current));
    setError(null);
    try {
      if (accept) await acceptFollowRequest(user.id); else await declineFollowRequest(user.id);
      setUsers((current) => current.filter((item) => item.id !== user.id));
    } catch (err) {
      setError(getCommunityErrorMessage(err, 'Das hat nicht geklappt. Bitte versuch es erneut.'));
      if (err?.code === 'FOLLOW_REQUEST_NOT_FOUND') setUsers((current) => current.filter((item) => item.id !== user.id));
    } finally {
      busyRef.current.delete(user.id);
      setBusyIds(new Set(busyRef.current));
    }
  }, []);

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <CommunityTopBar backLabel="Zurück" onBack={() => router.back()} />
      <FlatList
        data={users}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.contentNoTabBar}
        onEndReached={() => { if (cursor && !loading) void load(cursor); }}
        onEndReachedThreshold={0.4}
        renderItem={({ item }) => (
          <UserRow
            user={item}
            onPress={() => router.push(`/user/${item.id}`)}
            right={(
              <View style={styles.row}>
                <PillButton label="Bestätigen" busy={busyIds.has(item.id)} onPress={() => respond(item, true)} />
                <PillButton label="Löschen" variant="secondary" disabled={busyIds.has(item.id)} onPress={() => respond(item, false)} />
              </View>
            )}
          />
        )}
        ListHeaderComponent={(
          <View>
            <View style={styles.header}>
              <Text style={styles.title}>FOLLOW-ANFRAGEN</Text>
              <Text style={styles.subtitle}>Wer bestätigt wird, sieht deine Beiträge und Stories.</Text>
            </View>
            <ErrorBanner message={error} onDismiss={() => setError(null)} />
            {showLoading ? <ToolStateCard loading title="Wird geladen" /> : null}
            {!loading && !error && users.length === 0 ? <ToolStateCard icon="checkmark-done-outline" title="Keine offenen Anfragen" /> : null}
          </View>
        )}
      />
    </SafeAreaView>
  );
}
