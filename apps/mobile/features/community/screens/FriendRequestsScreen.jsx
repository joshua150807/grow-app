import { useCallback } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';

import ToolStateCard from '../../../components/ui/ToolStateCard';
import { useDelayedLoading } from '../../../hooks/useDelayedLoading';
import CommunityTopBar from '../components/CommunityTopBar';
import ErrorBanner from '../components/ErrorBanner';
import PillButton from '../components/PillButton';
import UserRow from '../components/UserRow';
import { useFriendsOverview } from '../hooks/useFriendsOverview';
import { useRelationshipActions } from '../hooks/useRelationshipActions';
import { communityStyles as styles } from '../styles/communityStyles';

export default function FriendRequestsScreen() {
  const overview = useFriendsOverview();
  const actions = useRelationshipActions();
  const showLoading = useDelayedLoading(overview.loading && !overview.loaded);

  useFocusEffect(
    useCallback(() => {
      void overview.reload({ silent: overview.loaded });
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])
  );

  const handle = useCallback(async (actionKey, request, direction) => {
    const result = await actions.run(actionKey, { requestId: request.id });
    if (!result) return;
    overview.setRequests((current) => ({
      ...current,
      [direction]: current[direction].filter((item) => item.id !== request.id),
    }));
  }, [actions, overview]);

  const { incoming, outgoing } = overview.requests;
  const empty = overview.loaded && incoming.length === 0 && outgoing.length === 0;

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <CommunityTopBar backLabel="Community" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <Text style={styles.title}>ANFRAGEN</Text>
        </View>

        <ErrorBanner message={overview.error || actions.error} onDismiss={() => { overview.setError(null); actions.setError(null); }} />

        {showLoading ? <ToolStateCard loading title="Anfragen werden geladen" /> : null}
        {empty ? (
          <ToolStateCard
            icon="mail-open-outline"
            title="Keine offenen Anfragen"
            subtitle="Neue Freundschaftsanfragen erscheinen hier."
          />
        ) : null}

        {incoming.length ? <Text style={styles.sectionTitle}>EMPFANGEN</Text> : null}
        {incoming.map((request) => (
          <UserRow
            key={request.id}
            user={request.user}
            subtitle="möchte mit dir befreundet sein"
            onPress={() => router.push(`/user/${request.user.id}`)}
            right={(
              <View style={styles.row}>
                <PillButton
                  label="Ablehnen"
                  variant="secondary"
                  busy={actions.busyIds.has(request.id)}
                  onPress={() => handle('decline', request, 'incoming')}
                />
                <PillButton
                  label="Annehmen"
                  icon="checkmark"
                  busy={actions.busyIds.has(request.id)}
                  onPress={() => handle('accept', request, 'incoming')}
                />
              </View>
            )}
          />
        ))}

        {outgoing.length ? <Text style={styles.sectionTitle}>GESENDET</Text> : null}
        {outgoing.map((request) => (
          <UserRow
            key={request.id}
            user={request.user}
            subtitle="Anfrage gesendet"
            onPress={() => router.push(`/user/${request.user.id}`)}
            right={(
              <PillButton
                label="Zurückziehen"
                variant="secondary"
                busy={actions.busyIds.has(request.id)}
                onPress={() => handle('cancel', request, 'outgoing')}
              />
            )}
          />
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}
