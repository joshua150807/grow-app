import { useCallback } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import ToolStateCard from '../../../components/ui/ToolStateCard';
import { COLORS } from '../../../constants/colors';
import { s } from '../../../constants/layout';
import { useDelayedLoading } from '../../../hooks/useDelayedLoading';
import CommunityTermsGate from '../components/CommunityTermsGate';
import ErrorBanner from '../components/ErrorBanner';
import UserRow from '../components/UserRow';
import { useCommunityState } from '../hooks/useCommunityState';
import { useFriendsOverview } from '../hooks/useFriendsOverview';
import { communityStyles as styles } from '../styles/communityStyles';

function formatSuspension(value) {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export default function CommunityHomeScreen() {
  const community = useCommunityState();
  const overview = useFriendsOverview();
  const termsAccepted = community.state?.termsAccepted === true;
  const showCommunityLoading = useDelayedLoading(community.loading && !community.state, 300);
  const showFriendsLoading = useDelayedLoading(overview.loading && !overview.loaded);

  useFocusEffect(
    useCallback(() => {
      if (termsAccepted) void overview.reload({ silent: overview.loaded });
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [termsAccepted])
  );

  if (!community.state) {
    return (
      <SafeAreaView style={styles.screen} edges={['top']}>
        <View style={styles.content}>
          <View style={styles.header}>
            <Text style={styles.title}>COMMUNITY</Text>
          </View>
          {community.unavailable ? (
            <ToolStateCard
              icon="cloud-offline-outline"
              title="Community ist gerade nicht verfügbar"
              subtitle="Bitte versuch es später noch einmal."
              actionLabel="Erneut versuchen"
              onAction={community.reload}
            />
          ) : community.error ? (
            <ToolStateCard
              tone="error"
              icon="alert-circle-outline"
              title="Community konnte nicht geladen werden"
              subtitle={community.error}
              actionLabel="Erneut versuchen"
              onAction={community.reload}
            />
          ) : showCommunityLoading ? (
            <ToolStateCard loading title="Community wird geladen" />
          ) : null}
        </View>
      </SafeAreaView>
    );
  }

  if (!termsAccepted) {
    return (
      <SafeAreaView style={styles.screen} edges={['top']}>
        <CommunityTermsGate
          onAccept={community.accept}
          accepting={community.accepting}
          error={community.error}
        />
      </SafeAreaView>
    );
  }

  const incomingCount = overview.requests.incoming.length;
  const outgoingCount = overview.requests.outgoing.length;
  const suspendedUntil = formatSuspension(community.state.suspendedUntil);

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={[styles.header, styles.row]}>
          <View style={styles.rowText}>
            <Text style={styles.title}>COMMUNITY</Text>
            <Text style={styles.subtitle}>Deine Freunde auf Grow</Text>
          </View>
          <Pressable
            onPress={() => router.push('/community/search')}
            style={styles.topBarAction}
            accessibilityLabel="Freunde suchen"
            accessibilityRole="button"
          >
            <Ionicons name="person-add-outline" size={s(20)} color={COLORS.softGold} />
          </Pressable>
        </View>

        {suspendedUntil ? (
          <ErrorBanner message={`Dein Community-Zugang ist bis ${suspendedUntil} gesperrt.`} />
        ) : null}
        <ErrorBanner message={overview.error} onDismiss={() => overview.setError(null)} />

        <Pressable
          onPress={() => router.push('/community/requests')}
          style={({ pressed }) => [styles.card, pressed && styles.pressed]}
          accessibilityRole="button"
        >
          <View style={styles.row}>
            <Ionicons name="mail-unread-outline" size={s(22)} color={COLORS.softGold} />
            <View style={styles.rowText}>
              <Text style={styles.rowTitle}>Freundschaftsanfragen</Text>
              <Text style={styles.rowSubtitle}>
                {incomingCount ? `${incomingCount} neu` : 'Keine neuen Anfragen'}
                {outgoingCount ? ` · ${outgoingCount} gesendet` : ''}
              </Text>
            </View>
            {incomingCount ? (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{incomingCount > 99 ? '99+' : incomingCount}</Text>
              </View>
            ) : null}
            <Ionicons name="chevron-forward" size={s(18)} color={COLORS.textDim} />
          </View>
        </Pressable>

        <Text style={styles.sectionTitle}>
          FREUNDE{overview.friends.length ? ` (${overview.friends.length})` : ''}
        </Text>

        {showFriendsLoading ? (
          <ToolStateCard loading title="Freunde werden geladen" />
        ) : overview.loaded && overview.friends.length === 0 ? (
          <ToolStateCard
            icon="people-outline"
            title="Noch keine Freunde"
            subtitle="Suche nach Grow-Benutzernamen und schick deine erste Anfrage."
            actionLabel="Freunde finden"
            onAction={() => router.push('/community/search')}
          />
        ) : (
          overview.friends.map((friend) => (
            <UserRow
              key={friend.id}
              user={friend}
              onPress={() => router.push(`/user/${friend.id}`)}
              right={<Ionicons name="chevron-forward" size={s(18)} color={COLORS.textDim} />}
            />
          ))
        )}

        <Pressable onPress={() => router.push('/community/blocked')} style={styles.linkRow} accessibilityRole="button">
          <Ionicons name="ban-outline" size={s(15)} color={COLORS.textDim} />
          <Text style={styles.linkText}>Blockierte Nutzer</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}
