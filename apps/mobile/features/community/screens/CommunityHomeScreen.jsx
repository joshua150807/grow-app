import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import ToolStateCard from '../../../components/ui/ToolStateCard';
import { COLORS } from '../../../constants/colors';
import { s } from '../../../constants/layout';
import { useDelayedLoading } from '../../../hooks/useDelayedLoading';
import CommunityTermsGate from '../components/CommunityTermsGate';
import ConversationRow from '../components/ConversationRow';
import PushPromptCard from '../components/PushPromptCard';
import SegmentedControl from '../components/SegmentedControl';
import ErrorBanner from '../components/ErrorBanner';
import UserRow from '../components/UserRow';
import { useCommunityState } from '../hooks/useCommunityState';
import { useConversations } from '../hooks/useConversations';
import { useCurrentUserId } from '../hooks/useCurrentUserId';
import { useFriendsOverview } from '../hooks/useFriendsOverview';
import { communityStyles as styles } from '../styles/communityStyles';
import FollowingFeed from '../../social/components/FollowingFeed';
import { getActivity, getActivitySeenAt, hasUnseenActivity } from '../../social/services/activityApi';
import { useSocialAvailability } from '../../social/socialAvailability';

const FEED_INSET = s(16);

function formatSuspension(value) {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export default function CommunityHomeScreen() {
  const community = useCommunityState();
  const overview = useFriendsOverview();
  const currentUserId = useCurrentUserId();
  const [segment, setSegment] = useState('chats');
  const socialAvailable = useSocialAvailability() === true;
  const feedRef = useRef(null);
  const [scrollY, setScrollY] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(0);
  const [screenFocused, setScreenFocused] = useState(true);
  const showFeed = socialAvailable && segment === 'feed';
  const termsAccepted = community.state?.termsAccepted === true;
  const chats = useConversations({ enabled: termsAccepted });
  const showCommunityLoading = useDelayedLoading(community.loading && !community.state, 300);
  const showFriendsLoading = useDelayedLoading(overview.loading && !overview.loaded);
  const showChatsLoading = useDelayedLoading(chats.loading && !chats.loaded);

  useFocusEffect(
    useCallback(() => {
      if (!termsAccepted) return;
      void overview.reload({ silent: overview.loaded });
      void chats.reload({ silent: chats.loaded });
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [termsAccepted])
  );

  // Feed (S8): loads when the segment opens and on every focus (refs attach before effects run);
  // videos pause while another screen is on top.
  useFocusEffect(
    useCallback(() => {
      setScreenFocused(true);
      if (showFeed) void feedRef.current?.reload();
      return () => setScreenFocused(false);
    }, [showFeed])
  );

  // Activity dot (S14): something newer than the last visit of the activity list.
  const [activityDot, setActivityDot] = useState(false);
  useFocusEffect(
    useCallback(() => {
      if (!socialAvailable) return undefined;
      let cancelled = false;
      (async () => {
        try {
          const [page, seenAt] = await Promise.all([getActivity(), getActivitySeenAt()]);
          if (!cancelled) setActivityDot(hasUnseenActivity(page.items, seenAt));
        } catch {
          if (!cancelled) setActivityDot(false);
        }
      })();
      return () => { cancelled = true; };
    }, [socialAvailable])
  );

  useEffect(() => {
    if (!socialAvailable && segment === 'feed') setSegment('chats');
  }, [segment, socialAvailable]);

  const handleScroll = useCallback((event) => {
    if (!showFeed) return;
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    setScrollY(contentOffset.y);
    if (contentOffset.y + layoutMeasurement.height > contentSize.height - 600) feedRef.current?.loadMore();
  }, [showFeed]);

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
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        onScroll={handleScroll}
        scrollEventThrottle={120}
        onLayout={(event) => setViewportHeight(event.nativeEvent.layout.height)}
      >
        <View style={[styles.header, styles.row]}>
          <View style={styles.rowText}>
            <Text style={styles.title}>COMMUNITY</Text>
            <Text style={styles.subtitle}>{socialAvailable ? 'Feed, Chats und Freunde auf Grow' : 'Chats und Freunde auf Grow'}</Text>
          </View>
          {socialAvailable ? (
            <Pressable
              onPress={() => { setActivityDot(false); router.push('/social/activity'); }}
              style={[styles.topBarAction, { marginRight: s(8) }]}
              accessibilityLabel={activityDot ? 'Aktivität, neue Einträge' : 'Aktivität'}
              accessibilityRole="button"
            >
              <Ionicons name="heart-outline" size={s(21)} color={COLORS.softGold} />
              {activityDot ? <View style={activityDotStyle} /> : null}
            </Pressable>
          ) : null}
          {socialAvailable ? (
            <Pressable
              onPress={() => Alert.alert('Erstellen', undefined, [
                { text: 'Beitrag', onPress: () => router.push('/social/create-post') },
                { text: 'Story', onPress: () => router.push('/social/create-story') },
                { text: 'Abbrechen', style: 'cancel' },
              ])}
              style={[styles.topBarAction, { marginRight: s(8) }]}
              accessibilityLabel="Beitrag oder Story erstellen"
              accessibilityRole="button"
            >
              <Ionicons name="add-circle-outline" size={s(21)} color={COLORS.softGold} />
            </Pressable>
          ) : null}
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

        {/* Shown right after accepting the guidelines: friend requests already benefit from pushes. */}
        <PushPromptCard hasCommunityActivity />

        <SegmentedControl
          value={segment}
          onChange={setSegment}
          segments={[
            ...(socialAvailable ? [{ key: 'feed', label: 'Feed' }] : []),
            { key: 'chats', label: 'Chats', badge: chats.requestCount > 0 || chats.conversations.some((item) => item.unreadCount > 0) },
            { key: 'friends', label: 'Freunde', badge: incomingCount > 0 },
          ]}
        />

        {showFeed ? (
          <FollowingFeed
            ref={feedRef}
            horizontalInset={FEED_INSET}
            scrollY={scrollY}
            viewportHeight={viewportHeight}
            active={screenFocused}
          />
        ) : segment === 'chats' ? (
          <View>
            <ErrorBanner message={chats.error} onDismiss={() => chats.setError(null)} />
            <Pressable
              onPress={() => router.push('/community/group-create')}
              style={({ pressed }) => [styles.card, pressed && styles.pressed]}
              accessibilityRole="button"
            >
              <View style={styles.row}>
                <Ionicons name="people-outline" size={s(22)} color={COLORS.softGold} />
                <View style={styles.rowText}>
                  <Text style={styles.rowTitle}>Neue Gruppe</Text>
                  <Text style={styles.rowSubtitle}>Bis zu 20 Freunde in einem Chat</Text>
                </View>
                <Ionicons name="add" size={s(20)} color={COLORS.gold} />
              </View>
            </Pressable>
            {chats.requestCount > 0 ? (
              <Pressable
                onPress={() => router.push('/community/message-requests')}
                style={({ pressed }) => [styles.card, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel={`${chats.requestCount} Nachrichtenanfragen`}
              >
                <View style={styles.row}>
                  <Ionicons name="mail-unread-outline" size={s(22)} color={COLORS.softGold} />
                  <View style={styles.rowText}>
                    <Text style={styles.rowTitle}>Nachrichtenanfragen</Text>
                    <Text style={styles.rowSubtitle}>Antworten auf deine Stories von Personen, die nicht deine Freunde sind</Text>
                  </View>
                  <View style={localStyles.countBadge}>
                    <Text style={localStyles.countText}>{chats.requestCount > 99 ? '99+' : chats.requestCount}</Text>
                  </View>
                </View>
              </Pressable>
            ) : null}
            {showChatsLoading ? (
              <ToolStateCard loading title="Chats werden geladen" />
            ) : chats.loaded && chats.conversations.length === 0 ? (
              <ToolStateCard
                icon="chatbubbles-outline"
                title="Noch keine Chats"
                subtitle="Öffne das Profil eines Freundes oder starte eine Gruppe."
                actionLabel="Freunde ansehen"
                onAction={() => setSegment('friends')}
              />
            ) : (
              chats.conversations.map((conversation) => (
                <ConversationRow
                  key={conversation.id}
                  conversation={conversation}
                  currentUserId={currentUserId}
                  onPress={() => router.push(`/chat/${conversation.id}`)}
                />
              ))
            )}
            {chats.hasMore ? (
              <Pressable onPress={chats.loadMore} style={styles.linkRow} accessibilityRole="button">
                <Text style={styles.linkText}>{chats.loadingMore ? 'Lädt …' : 'Ältere Chats laden'}</Text>
              </Pressable>
            ) : null}
          </View>
        ) : (
          <View>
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
            <Pressable onPress={() => router.push('/community-guidelines')} style={styles.linkRow} accessibilityRole="button">
              <Ionicons name="document-text-outline" size={s(15)} color={COLORS.textDim} />
              <Text style={styles.linkText}>Community-Regeln</Text>
            </Pressable>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const activityDotStyle = {
  position: 'absolute', top: s(6), right: s(6), width: s(8), height: s(8), borderRadius: s(4), backgroundColor: COLORS.errorLight,
};

const localStyles = {
  countBadge: {
    minWidth: s(24), height: s(24), borderRadius: s(12), paddingHorizontal: s(6),
    alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.gold,
  },
  countText: { color: COLORS.background, fontSize: s(12), fontWeight: '800' },
};
