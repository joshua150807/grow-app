import { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';

import ToolStateCard from '../../../components/ui/ToolStateCard';
import { COLORS } from '../../../constants/colors';
import { sv, sf } from '../../../constants/layout';
import ErrorBanner from '../components/ErrorBanner';
import FriendPicker from '../components/FriendPicker';
import GoldButton from '../components/ui/GoldButton';
import TitleBar from '../components/ui/TitleBar';
import { useFriendList } from '../hooks/useFriendList';
import { useMountedRef } from '../hooks/useMountedRef';
import { getChallenge, inviteToChallenge } from '../services/challengeApi';
import { communityStyles } from '../styles/communityStyles';
import { MAX_CHALLENGE_PEOPLE } from '../utils/challengeFormat';
import { getCommunityErrorMessage } from '../utils/communityErrors';

/** C2: the creator invites more friends to a running or upcoming private challenge. */
export default function ChallengeInviteScreen() {
  const { id } = useLocalSearchParams();
  const challengeId = Array.isArray(id) ? id[0] : id;
  const mountedRef = useMountedRef();
  const { friends, loading, error: loadError, reload } = useFriendList();
  const [challenge, setChallenge] = useState(null);
  const [selected, setSelected] = useState(() => new Set());
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    getChallenge(challengeId)
      .then((next) => { if (mountedRef.current) setChallenge(next); })
      .catch((err) => { if (mountedRef.current) setError(getCommunityErrorMessage(err, 'Challenge konnte nicht geladen werden.')); });
  }, [challengeId, mountedRef]);

  const memberIds = challenge ? challenge.participants.map((entry) => entry.user.id) : [];
  const free = Math.max(0, MAX_CHALLENGE_PEOPLE - (challenge?.participantCount ?? 1));

  const toggle = useCallback((userId) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(userId)) next.delete(userId);
      else if (next.size < free) next.add(userId);
      return next;
    });
  }, [free]);

  const send = useCallback(async () => {
    if (selected.size === 0 || sending) return;
    setSending(true);
    setError(null);
    try {
      await inviteToChallenge(challengeId, [...selected]);
      if (mountedRef.current) router.back();
    } catch (err) {
      if (mountedRef.current) setError(getCommunityErrorMessage(err, 'Einladen hat nicht geklappt.'));
    } finally {
      if (mountedRef.current) setSending(false);
    }
  }, [challengeId, mountedRef, selected, sending]);

  return (
    <SafeAreaView style={communityStyles.screen} edges={['top']}>
      <TitleBar title="Freunde einladen" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={communityStyles.content} showsVerticalScrollIndicator={false}>
        {challenge ? <Text style={styles.intro} numberOfLines={2}>„{challenge.title}“ · noch {free} {free === 1 ? 'Platz' : 'Plätze'} frei</Text> : null}
        <ErrorBanner message={error} onDismiss={() => setError(null)} />
        {loading || !challenge ? (
          <ToolStateCard loading title="Wird geladen" />
        ) : loadError ? (
          <ToolStateCard tone="error" icon="alert-circle-outline" title={loadError} actionLabel="Erneut versuchen" onAction={reload} />
        ) : (
          <FriendPicker friends={friends} selectedIds={selected} onToggle={toggle} max={free} excludeIds={memberIds} />
        )}
        <GoldButton
          label={selected.size > 0 ? `${selected.size} einladen` : 'Einladen'}
          onPress={send}
          disabled={selected.size === 0}
          busy={sending}
          style={styles.send}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  intro: { color: COLORS.textSecondary, fontSize: sf(15), textAlign: 'center', marginBottom: sv(14) },
  send: { marginTop: sv(18) },
});
