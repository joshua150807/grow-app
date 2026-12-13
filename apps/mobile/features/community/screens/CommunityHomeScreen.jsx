import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import ToolStateCard from '../../../components/ui/ToolStateCard';
import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';
import { useDelayedLoading } from '../../../hooks/useDelayedLoading';
import CommunityTermsGate from '../components/CommunityTermsGate';
import ArchivedChatsRow from '../components/ArchivedChatsRow';
import ChatListItems from '../components/ChatListItems';
import ChallengesTab from '../components/challenges/ChallengesTab';
import PushPromptCard from '../components/PushPromptCard';
import SegmentedControl from '../components/SegmentedControl';
import ErrorBanner from '../components/ErrorBanner';
import CommunityHeader from '../components/ui/CommunityHeader';
import SearchPill from '../components/ui/SearchPill';
import SectionHeader from '../components/ui/SectionHeader';
import { useCommunityState } from '../hooks/useCommunityState';
import { useConversations } from '../hooks/useConversations';
import { useCurrentUserId } from '../hooks/useCurrentUserId';
import { useFriendsOverview } from '../hooks/useFriendsOverview';
import { communityStyles as styles } from '../styles/communityStyles';
import FollowingFeed from '../../social/components/FollowingFeed';
import StoryTray from '../../social/components/StoryTray';
import { getConversationTitle } from '../utils/chatFormat';
import { getActivity, getActivitySeenAt, hasUnseenActivity } from '../../social/services/activityApi';
import { useSocialAvailability } from '../../social/socialAvailability';
import { useProfile } from '../../profile/hooks/useProfile';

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
  // 'chats' | 'feed' | 'challenges' (C2)
  const [segment, setSegment] = useState('chats');
  const [chatSearch, setChatSearch] = useState('');
  const trayRef = useRef(null);
  // B7: own avatar in the note sheet and next to the own note.
  const { username: myUsername, avatarUrl: myAvatarUrl } = useProfile();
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
      void trayRef.current?.reload();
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

  const searching = chatSearch.trim().length > 0;
  // The moments row remounts when coming back from the feed tab.
  useEffect(() => {
    if (termsAccepted && segment === 'chats' && !searching) void trayRef.current?.reload();
    // The row also remounts after the chat search is cleared.
  }, [segment, socialAvailable, termsAccepted, searching]);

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
  const requestCount = incomingCount + chats.requestCount;
  const suspendedUntil = formatSuspension(community.state.suspendedUntil);
  const chatQuery = chatSearch.trim().toLowerCase();
  const visibleConversations = chatQuery
    ? chats.conversations.filter((conversation) => getConversationTitle(conversation).toLowerCase().includes(chatQuery.replace(/^@/, '')))
    : chats.conversations;

  const openCompose = () => {
    if (segment === 'challenges') {
      router.push('/community/challenge-create');
      return;
    }
    if (showFeed) {
      Alert.alert('Erstellen', undefined, [
        { text: 'Beitrag', onPress: () => router.push('/social/create-post') },
        { text: 'Story', onPress: () => router.push('/social/create-story') },
        { text: 'Abbrechen', style: 'cancel' },
      ]);
      return;
    }
    Alert.alert('Neu', undefined, [
      { text: 'Neuer Chat', onPress: () => router.push('/community/new-chat') },
      { text: 'Neue Gruppe', onPress: () => router.push('/community/group-create') },
      { text: 'Abbrechen', style: 'cancel' },
    ]);
  };

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        onScroll={handleScroll}
        scrollEventThrottle={120}
        onLayout={(event) => setViewportHeight(event.nativeEvent.layout.height)}
      >
        <CommunityHeader
          onPeople={() => router.push('/community/people')}
          peopleDot={incomingCount > 0}
          onActivity={socialAvailable ? () => { setActivityDot(false); router.push('/social/activity'); } : undefined}
          activityDot={activityDot}
          onCompose={openCompose}
          composeLabel={segment === 'challenges' ? 'Challenge erstellen' : showFeed ? 'Beitrag oder Story erstellen' : 'Neuer Chat oder neue Gruppe'}
        />

        {suspendedUntil ? (
          <ErrorBanner message={`Dein Community-Zugang ist bis ${suspendedUntil} gesperrt.`} />
        ) : null}

        {/* Shown right after accepting the guidelines: friend requests already benefit from pushes. */}
        <PushPromptCard hasCommunityActivity />

        <SegmentedControl
          value={segment}
          onChange={setSegment}
          segments={[
            { key: 'chats', label: 'Chats', badge: chats.requestCount > 0 || chats.conversations.some((item) => item.unreadCount > 0) },
            ...(socialAvailable ? [{ key: 'feed', label: 'Feed' }] : []),
            { key: 'challenges', label: 'Challenges' },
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
        ) : segment === 'challenges' ? (
          <ChallengesTab />
        ) : (
          <View>
            <SearchPill
              value={chatSearch}
              onChangeText={setChatSearch}
              placeholder="Chats und Menschen suchen"
              maxLength={40}
            />
            <ErrorBanner message={chats.error} onDismiss={() => chats.setError(null)} />

            {/* B7: notes of friends live here (chats tab only); stories only with Social. */}
            {!chatQuery ? (
              <View>
                <SectionHeader title="Momente" style={localStyles.momentsHeader} />
                <StoryTray ref={trayRef} horizontalInset={FEED_INSET} showNotes showStories={socialAvailable} me={{ username: myUsername, avatarUrl: myAvatarUrl }} />
              </View>
            ) : null}

            <SectionHeader
              title="Nachrichten"
              actionLabel="Anfragen"
              actionCount={requestCount}
              onAction={() => router.push({ pathname: '/community/people', params: { tab: 'requests' } })}
            />

            {showChatsLoading ? (
              <ToolStateCard loading title="Chats werden geladen" />
            ) : chats.loaded && chats.conversations.length === 0 && chats.archive.count === 0 ? (
              <ToolStateCard
                icon="chatbubbles-outline"
                title="Noch keine Chats"
                subtitle="Öffne das Profil eines Freundes oder starte eine Gruppe."
                actionLabel="Menschen ansehen"
                onAction={() => router.push('/community/people')}
              />
            ) : (
              <>
                {/* B3: archived chats sit behind one row above the list. */}
                {chats.archive.count > 0 && !chatQuery ? (
                  <ArchivedChatsRow archive={chats.archive} onPress={() => router.push('/community/archived')} />
                ) : null}
                <ChatListItems conversations={visibleConversations} chats={chats} currentUserId={currentUserId} />
              </>
            )}

            {chatQuery.replace(/^@/, '').length >= 3 ? (
              <Pressable
                onPress={() => router.push({ pathname: '/community/people', params: { tab: 'discover', q: chatSearch.trim() } })}
                style={localStyles.searchPeople}
                accessibilityRole="button"
              >
                <Ionicons name="person-add-outline" size={s(18)} color={COLORS.gold} />
                <Text style={localStyles.searchPeopleText} numberOfLines={1}>„{chatSearch.trim()}“ bei Menschen suchen</Text>
                <Ionicons name="chevron-forward" size={s(16)} color={COLORS.gold} />
              </Pressable>
            ) : null}

            {chats.hasMore && !chatQuery ? (
              <Pressable onPress={chats.loadMore} style={styles.linkRow} accessibilityRole="button">
                <Text style={styles.linkText}>{chats.loadingMore ? 'Lädt …' : 'Ältere Chats laden'}</Text>
              </Pressable>
            ) : null}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const localStyles = {
  momentsHeader: { marginTop: sv(4), marginBottom: sv(2) },
  searchPeople: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    paddingVertical: sv(14), gap: s(8),
  },
  searchPeopleText: { color: COLORS.gold, fontSize: sf(15), fontWeight: '600', flexShrink: 1 },
};
