import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';

import ToolStateCard from '../../../../components/ui/ToolStateCard';
import { COLORS } from '../../../../constants/colors';
import { s, sv, sf } from '../../../../constants/layout';
import { useDelayedLoading } from '../../../../hooks/useDelayedLoading';
import ErrorBanner from '../ErrorBanner';
import GoldButton from '../ui/GoldButton';
import SectionHeader from '../ui/SectionHeader';
import { useChallengeLists } from '../../hooks/useChallengeLists';
import { declineChallenge, joinChallenge } from '../../services/challengeApi';
import { challengeListsEmpty } from '../../utils/challengeFormat';
import { getCommunityErrorMessage } from '../../utils/communityErrors';
import ChallengeCard from './ChallengeCard';

const openChallenge = (id) => router.push(`/community/challenge/${id}`);
const openCreate = () => router.push('/community/challenge-create');

/** C2: third tab of the community home: invitations, own challenges, Grow challenges. */
export default function ChallengesTab() {
  const lists = useChallengeLists();
  const [busyId, setBusyId] = useState(null);
  const showLoading = useDelayedLoading(lists.loading && !lists.loaded);

  useFocusEffect(
    useCallback(() => {
      void lists.reload({ silent: lists.loaded });
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])
  );

  const run = useCallback(async (id, action, fallback) => {
    setBusyId(id);
    try {
      await action(id);
      lists.removeInvite(id);
      await lists.reload({ silent: true });
      return true;
    } catch (err) {
      lists.setError(getCommunityErrorMessage(err, fallback));
      return false;
    } finally {
      setBusyId(null);
    }
  }, [lists]);

  const join = async (id) => {
    if (await run(id, joinChallenge, 'Beitreten hat nicht geklappt.')) openChallenge(id);
  };

  if (lists.unavailable) {
    return (
      <ToolStateCard
        icon="trophy-outline"
        title="Challenges kommen bald"
        subtitle="Mit Freunden Schritte, Deep Work und Training vergleichen. Schau bald wieder vorbei."
      />
    );
  }
  if (showLoading) return <ToolStateCard loading title="Challenges werden geladen" />;
  if (!lists.loaded && lists.error) {
    return (
      <ToolStateCard
        tone="error"
        icon="alert-circle-outline"
        title="Challenges konnten nicht geladen werden"
        subtitle={lists.error}
        actionLabel="Erneut versuchen"
        onAction={() => lists.reload()}
      />
    );
  }
  if (!lists.loaded) return null;

  const empty = challengeListsEmpty(lists);
  return (
    <View>
      <ErrorBanner message={lists.error} onDismiss={() => lists.setError(null)} />

      {lists.invites.length > 0 ? (
        <>
          <SectionHeader title="Einladungen" count={lists.invites.length} />
          {lists.invites.map((challenge) => (
            <ChallengeCard
              key={challenge.id}
              variant="invite"
              challenge={challenge}
              busy={busyId === challenge.id}
              onPress={() => openChallenge(challenge.id)}
              onAccept={() => { void join(challenge.id); }}
              onDecline={() => { void run(challenge.id, declineChallenge, 'Ablehnen hat nicht geklappt.'); }}
            />
          ))}
        </>
      ) : null}

      <SectionHeader title="Laufend" actionLabel="Abgeschlossen" onAction={() => router.push('/community/challenges-done')} />
      {lists.active.length > 0 ? (
        lists.active.map((challenge) => (
          <ChallengeCard key={challenge.id} challenge={challenge} onPress={() => openChallenge(challenge.id)} />
        ))
      ) : (
        <View style={styles.emptyActive}>
          <Text style={styles.emptyTitle}>{empty ? 'Starte deine erste Challenge' : 'Gerade keine laufende Challenge'}</Text>
          <Text style={styles.emptyText}>Fordere Freunde heraus: Schritte, Deep Work oder Training, 3 bis 30 Tage. Der Fortschritt zählt automatisch.</Text>
        </View>
      )}
      <GoldButton label="Challenge erstellen" icon="add" onPress={openCreate} style={styles.create} />

      {lists.discover.length > 0 ? (
        <>
          <SectionHeader title="Grow-Challenges" style={styles.discoverHeader} />
          {lists.discover.map((challenge) => (
            <ChallengeCard
              key={challenge.id}
              variant="discover"
              challenge={challenge}
              busy={busyId === challenge.id}
              onPress={() => openChallenge(challenge.id)}
              onJoin={() => { void join(challenge.id); }}
            />
          ))}
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  emptyActive: {
    borderRadius: s(18), borderWidth: 1, borderStyle: 'dashed', borderColor: COLORS.goldBorder,
    paddingVertical: sv(18), paddingHorizontal: s(16), marginBottom: sv(12),
  },
  emptyTitle: { color: COLORS.textPrimary, fontSize: sf(15.5), fontWeight: '800', textAlign: 'center' },
  emptyText: { color: COLORS.textDim, fontSize: sf(13), lineHeight: sf(19), textAlign: 'center', marginTop: sv(6) },
  create: { marginBottom: sv(8) },
  discoverHeader: { marginTop: sv(14) },
});
