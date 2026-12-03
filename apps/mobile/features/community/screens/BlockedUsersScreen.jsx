import { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';

import ToolStateCard from '../../../components/ui/ToolStateCard';
import { useDelayedLoading } from '../../../hooks/useDelayedLoading';
import CommunityTopBar from '../components/CommunityTopBar';
import ErrorBanner from '../components/ErrorBanner';
import PillButton from '../components/PillButton';
import UserRow from '../components/UserRow';
import { useMountedRef } from '../hooks/useMountedRef';
import { useRelationshipActions } from '../hooks/useRelationshipActions';
import { getBlockedUsers } from '../services/communityApi';
import { getCommunityErrorMessage } from '../utils/communityErrors';
import { communityStyles as styles } from '../styles/communityStyles';

export default function BlockedUsersScreen() {
  const mountedRef = useMountedRef();
  const requestIdRef = useRef(0);
  const actions = useRelationshipActions();
  const [blocks, setBlocks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const showLoading = useDelayedLoading(loading);

  const load = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setLoading(true);
    setError(null);
    try {
      const next = await getBlockedUsers();
      if (mountedRef.current && requestId === requestIdRef.current) setBlocks(next);
    } catch (err) {
      if (mountedRef.current && requestId === requestIdRef.current) {
        setError(getCommunityErrorMessage(err, 'Blockierte Nutzer konnten nicht geladen werden.'));
      }
    } finally {
      if (mountedRef.current && requestId === requestIdRef.current) setLoading(false);
    }
  }, [mountedRef]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleUnblock = useCallback(async (userId) => {
    const result = await actions.run('unblock', { userId });
    if (result) setBlocks((current) => current.filter((block) => block.user.id !== userId));
  }, [actions]);

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <CommunityTopBar backLabel="Zurück" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <Text style={styles.title}>BLOCKIERT</Text>
          <Text style={styles.subtitle}>
            Blockierte Personen finden dich nicht in der Suche und können dir keine Anfragen oder Nachrichten senden. Sie erfahren nicht, dass du sie blockiert hast.
          </Text>
        </View>

        <ErrorBanner message={error || actions.error} onDismiss={() => { setError(null); actions.setError(null); }} />

        {showLoading ? <ToolStateCard loading title="Wird geladen" /> : null}
        {!loading && !error && blocks.length === 0 ? (
          <ToolStateCard icon="shield-checkmark-outline" title="Niemand blockiert" />
        ) : null}

        {blocks.map((block) => (
          <UserRow
            key={block.user.id}
            user={block.user}
            right={(
              <PillButton
                label="Entblocken"
                variant="secondary"
                busy={actions.busyIds.has(block.user.id)}
                onPress={() => handleUnblock(block.user.id)}
              />
            )}
          />
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}
