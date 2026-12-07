import { useCallback, useRef, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';

import ToolStateCard from '../../../components/ui/ToolStateCard';
import { useDelayedLoading } from '../../../hooks/useDelayedLoading';
import CommunityTopBar from '../components/CommunityTopBar';
import ConversationRow from '../components/ConversationRow';
import ErrorBanner from '../components/ErrorBanner';
import { useCurrentUserId } from '../hooks/useCurrentUserId';
import { useMountedRef } from '../hooks/useMountedRef';
import { getMessageRequests } from '../services/conversationApi';
import { getCommunityErrorMessage } from '../utils/communityErrors';
import { communityStyles as styles } from '../styles/communityStyles';

/** Story replies from people who are not friends (S18b); opening one shows Accept / Delete / Block. */
export default function MessageRequestsScreen() {
  const mountedRef = useMountedRef();
  const requestIdRef = useRef(0);
  const currentUserId = useCurrentUserId();
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const showLoading = useDelayedLoading(loading && requests.length === 0);

  const load = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setLoading(true);
    setError(null);
    try {
      const result = await getMessageRequests();
      if (mountedRef.current && requestId === requestIdRef.current) setRequests(result.conversations);
    } catch (err) {
      if (mountedRef.current && requestId === requestIdRef.current) {
        setError(getCommunityErrorMessage(err, 'Anfragen konnten nicht geladen werden.'));
      }
    } finally {
      if (mountedRef.current && requestId === requestIdRef.current) setLoading(false);
    }
  }, [mountedRef]);

  // Reload when coming back from a request that was accepted or deleted.
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <CommunityTopBar backLabel="Zurück" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <Text style={styles.title}>ANFRAGEN</Text>
          <Text style={styles.subtitle}>
            Antworten auf deine Stories von Personen, die nicht deine Freunde sind. Erst wenn du annimmst, könnt ihr chatten. Wer dir antworten darf, stellst du in den Einstellungen unter „Story-Antworten“ ein.
          </Text>
        </View>
        <ErrorBanner message={error} onDismiss={() => setError(null)} />
        {showLoading ? (
          <ToolStateCard loading title="Anfragen werden geladen" />
        ) : !loading && requests.length === 0 && !error ? (
          <ToolStateCard icon="mail-open-outline" title="Keine Anfragen" subtitle="Hier landen Story-Antworten von Personen, die nicht deine Freunde sind." />
        ) : (
          requests.map((conversation) => (
            <ConversationRow
              key={conversation.id}
              conversation={conversation}
              currentUserId={currentUserId}
              onPress={() => router.push(`/chat/${conversation.id}`)}
            />
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
