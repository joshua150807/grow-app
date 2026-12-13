import { useCallback, useState } from 'react';
import { ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';

import ToolStateCard from '../../../components/ui/ToolStateCard';
import { useDelayedLoading } from '../../../hooks/useDelayedLoading';
import ChallengeCard from '../components/challenges/ChallengeCard';
import TitleBar from '../components/ui/TitleBar';
import { useMountedRef } from '../hooks/useMountedRef';
import { getChallenges } from '../services/challengeApi';
import { communityStyles } from '../styles/communityStyles';
import { getCommunityErrorMessage } from '../utils/communityErrors';

/** C2: finished challenges (ended, or left before the end). */
export default function ChallengesDoneScreen() {
  const mountedRef = useMountedRef();
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);
  const showLoading = useDelayedLoading(items === null && !error, 300);

  const load = useCallback(async () => {
    try {
      const next = await getChallenges('done');
      if (mountedRef.current) { setItems(next); setError(null); }
    } catch (err) {
      if (mountedRef.current) setError(getCommunityErrorMessage(err, 'Challenges konnten nicht geladen werden.'));
    }
  }, [mountedRef]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  return (
    <SafeAreaView style={communityStyles.screen} edges={['top']}>
      <TitleBar title="Abgeschlossen" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={communityStyles.content} showsVerticalScrollIndicator={false}>
        {error && !items ? (
          <ToolStateCard tone="error" icon="alert-circle-outline" title={error} actionLabel="Erneut versuchen" onAction={load} />
        ) : items === null ? (
          showLoading ? <ToolStateCard loading title="Wird geladen" /> : null
        ) : items.length === 0 ? (
          <ToolStateCard icon="trophy-outline" title="Noch nichts abgeschlossen" subtitle="Beendete Challenges landen hier, mit deinem Ergebnis." />
        ) : (
          items.map((challenge) => (
            <ChallengeCard key={challenge.id} variant="done" challenge={challenge} onPress={() => router.push(`/community/challenge/${challenge.id}`)} />
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
