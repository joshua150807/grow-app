import { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import ToolStateCard from '../../../components/ui/ToolStateCard';
import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import { useDelayedLoading } from '../../../hooks/useDelayedLoading';
import { RingedAvatar } from '../components/ConversationRow';
import ErrorBanner from '../components/ErrorBanner';
import SegmentedControl from '../components/SegmentedControl';
import GlowCard from '../components/ui/GlowCard';
import GoldButton from '../components/ui/GoldButton';
import SearchPill from '../components/ui/SearchPill';
import SectionHeader from '../components/ui/SectionHeader';
import TitleBar from '../components/ui/TitleBar';
import { useCurrentUserId } from '../hooks/useCurrentUserId';
import { useFriendsOverview } from '../hooks/useFriendsOverview';
import { useMessageRequests } from '../hooks/useMessageRequests';
import { usePeopleSuggestions } from '../hooks/usePeopleSuggestions';
import { useRelationshipActions } from '../hooks/useRelationshipActions';
import { useUserSearch } from '../hooks/useUserSearch';
import { communityStyles } from '../styles/communityStyles';
import { formatConversationTime, getLastMessagePreview } from '../utils/chatFormat';
import { formatMutualCount, getSuggestionReasonLabel } from '../utils/peopleSuggestions';
import { applyRelationshipResult, getRelationshipAction } from '../utils/relationshipActions';
import { useFollowActions } from '../../social/hooks/useFollowActions';
import { getFollowAction } from '../../social/utils/followState';

const TABS = new Set(['friends', 'discover', 'requests']);

function matches(username, query) {
  const needle = query.trim().replace(/^@/, '').toLowerCase();
  return !needle || String(username ?? '').toLowerCase().includes(needle);
}

function PersonRow({ user, subtitle, onPress, right, avatarSize = s(48), subtitleLines = 1 }) {
  return (
    <GlowCard
      onPress={onPress}
      seed={user.id}
      variant="plain"
      style={styles.rowCard}
      contentStyle={styles.rowContent}
      accessibilityLabel={`Profil von ${user.username}`}
    >
      <RingedAvatar uri={user.avatarUrl} username={user.username} size={avatarSize} />
      <View style={styles.rowText}>
        <Text style={styles.rowTitle} numberOfLines={1}>{user.username}</Text>
        <Text style={styles.rowSubtitle} numberOfLines={subtitleLines}>{subtitle ?? `@${user.username}`}</Text>
      </View>
      {right ?? <Ionicons name="chevron-forward" size={s(20)} color="#A39CA8" />}
    </GlowCard>
  );
}

function SuggestionRow({ suggestion, busy, onFollow, onDismiss }) {
  const { user } = suggestion;
  const follow = getFollowAction(suggestion.followStatus, { followsYou: suggestion.reason === 'follows_you' });
  return (
    <PersonRow
      user={user}
      subtitle={getSuggestionReasonLabel(suggestion)}
      avatarSize={s(42)}
      subtitleLines={2}
      onPress={() => router.push(`/user/${user.id}`)}
      right={(
        <View style={styles.inline}>
          <GoldButton
            label={follow.label}
            size="sm"
            variant={follow.key === 'follow' ? 'outline' : 'ghost'}
            busy={busy}
            onPress={onFollow}
          />
          <Pressable
            onPress={onDismiss}
            hitSlop={s(10)}
            style={styles.dismiss}
            accessibilityRole="button"
            accessibilityLabel={`${user.username} nicht mehr vorschlagen`}
          >
            <Ionicons name="close" size={s(18)} color="#A39CA8" />
          </Pressable>
        </View>
      )}
    />
  );
}

function FriendRequestCard({ request, busy, onAccept, onDecline }) {
  const { user } = request;
  return (
    <GlowCard seed={request.id} style={styles.requestCard} contentStyle={styles.requestContent}>
      <Pressable onPress={() => router.push(`/user/${user.id}`)} accessibilityRole="button" accessibilityLabel={`Profil von ${user.username}`}>
        <RingedAvatar uri={user.avatarUrl} username={user.username} size={s(78)} />
      </Pressable>
      <View style={styles.requestBody}>
        <Text style={styles.requestName} numberOfLines={1}>{user.username}</Text>
        <Text style={styles.requestHandle} numberOfLines={1}>möchte mit dir befreundet sein</Text>
        <View style={styles.requestButtons}>
          <GoldButton label="Annehmen" size="sm" busy={busy} onPress={onAccept} style={styles.flexButton} />
          <GoldButton label="Ablehnen" size="sm" variant="outline" disabled={busy} onPress={onDecline} style={styles.flexButton} />
        </View>
      </View>
    </GlowCard>
  );
}

/**
 * "Menschen" (community redesign): friends, people search and all open requests in one place.
 * Reached from the person icon in the community header; `?tab=requests` opens the requests.
 */
export default function PeopleScreen() {
  const params = useLocalSearchParams();
  const initialTab = TABS.has(params.tab) ? params.tab : 'friends';
  const [tab, setTab] = useState(initialTab);
  const [query, setQuery] = useState(typeof params.q === 'string' ? params.q : '');
  const currentUserId = useCurrentUserId();
  const overview = useFriendsOverview();
  const messageRequests = useMessageRequests();
  const actions = useRelationshipActions();
  const search = useUserSearch();
  const people = usePeopleSuggestions();
  const followActions = useFollowActions();
  const showFriendsLoading = useDelayedLoading(overview.loading && !overview.loaded);

  useFocusEffect(
    useCallback(() => {
      void overview.reload({ silent: overview.loaded });
      void messageRequests.reload();
      void people.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])
  );

  // The people search only runs on the "Entdecken" tab; the other tabs filter locally.
  const handleQuery = useCallback((value) => {
    setQuery(value);
    if (tab === 'discover') search.setQuery(value);
  }, [search, tab]);

  const handleTab = useCallback((next) => {
    setTab(next);
    search.setQuery(next === 'discover' ? query : '');
  }, [query, search]);

  const { incoming, outgoing } = overview.requests;
  const friends = useMemo(() => overview.friends.filter((friend) => matches(friend.username, query)), [overview.friends, query]);
  const visibleIncoming = incoming.filter((request) => matches(request.user.username, query));
  const visibleOutgoing = outgoing.filter((request) => matches(request.user.username, query));
  const visibleMessageRequests = messageRequests.requests.filter((item) => matches(item.peer?.username, query));
  const requestCount = incoming.length + messageRequests.requests.length;

  const handleRequest = useCallback(async (actionKey, request, direction) => {
    const result = await actions.run(actionKey, { requestId: request.id });
    if (!result) return;
    overview.setRequests((current) => ({
      ...current,
      [direction]: current[direction].filter((item) => item.id !== request.id),
    }));
    if (actionKey === 'accept') void overview.reload({ silent: true });
  }, [actions, overview]);

  const handleSearchAction = useCallback(async (user) => {
    const action = getRelationshipAction(user.relationship);
    if (action.disabled) return;
    const target = action.key === 'add' ? { userId: user.id } : { requestId: user.friendshipId };
    const result = await actions.run(action.key, target);
    if (result) search.updateResult(user.id, (current) => applyRelationshipResult(current, action.key, result));
  }, [actions, search]);

  const handleSuggestionFollow = useCallback(async (suggestion) => {
    const next = await followActions.toggle({
      id: suggestion.user.id,
      username: suggestion.user.username,
      followStatus: suggestion.followStatus,
      isPrivate: suggestion.isPrivate,
    });
    if (next) people.setFollowStatus(suggestion.user.id, next);
  }, [followActions, people]);

  const error = followActions.error || overview.error || messageRequests.error || actions.error || (tab === 'discover' ? search.error : null);

  return (
    <SafeAreaView style={communityStyles.screen} edges={['top']}>
      <TitleBar
        title="Menschen"
        onBack={() => router.back()}
        rightIcon="settings-outline"
        onRight={() => router.push('/profile-settings')}
        rightLabel="Privatsphäre-Einstellungen"
      />
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
      >
        <SearchPill
          value={query}
          onChangeText={handleQuery}
          placeholder="Namen oder @Nutzername suchen"
          loading={tab === 'discover' && search.loading}
          maxLength={31}
        />
        <SegmentedControl
          value={tab}
          onChange={handleTab}
          segments={[
            { key: 'friends', label: 'Freunde', count: overview.friends.length },
            { key: 'discover', label: 'Entdecken' },
            { key: 'requests', label: 'Anfragen', count: requestCount },
          ]}
        />

        <ErrorBanner
          message={error}
          onDismiss={() => { followActions.setError(null); overview.setError(null); messageRequests.setError(null); actions.setError(null); }}
        />

        {tab === 'friends' ? (
          <View>
            {showFriendsLoading ? (
              <ToolStateCard loading title="Freunde werden geladen" />
            ) : overview.loaded && overview.friends.length === 0 ? (
              <ToolStateCard
                icon="people-outline"
                title="Noch keine Freunde"
                subtitle="Such unter „Entdecken“ nach Benutzernamen und schick deine erste Anfrage."
                actionLabel="Menschen entdecken"
                onAction={() => handleTab('discover')}
              />
            ) : overview.loaded && friends.length === 0 ? (
              <Text style={styles.hint}>Kein Freund passt zu „{query.trim()}“.</Text>
            ) : (
              friends.map((friend) => (
                <PersonRow key={friend.id} user={friend} onPress={() => router.push(`/user/${friend.id}`)} />
              ))
            )}
          </View>
        ) : null}

        {tab === 'discover' ? (
          <View>
            {(query.trim() && (search.hint || !search.searchedQuery)) || (!query.trim() && people.loaded && people.suggestions.length === 0) ? (
              <Text style={styles.hint}>{search.hint || 'Gib mindestens 3 Zeichen eines Benutzernamens ein.'}</Text>
            ) : null}
            {!query.trim() && people.suggestions.length ? (
              <View>
                <SectionHeader title="Vorschläge für dich" />
                {people.suggestions.map((suggestion) => (
                  <SuggestionRow
                    key={suggestion.user.id}
                    suggestion={suggestion}
                    busy={followActions.busyIds.has(suggestion.user.id)}
                    onFollow={() => handleSuggestionFollow(suggestion)}
                    onDismiss={() => people.dismiss(suggestion.user.id)}
                  />
                ))}
              </View>
            ) : null}
            {search.searchedQuery && !search.loading && search.results.length === 0 && !search.error ? (
              <ToolStateCard
                icon="search-outline"
                title="Niemand gefunden"
                subtitle={`Kein Benutzername beginnt mit „${search.searchedQuery}“.`}
              />
            ) : null}
            {search.results.map((user) => {
              const action = getRelationshipAction(user.relationship);
              const busy = actions.busyIds.has(user.id) || (user.friendshipId && actions.busyIds.has(user.friendshipId));
              return (
                <PersonRow
                  key={user.id}
                  user={user}
                  subtitle={formatMutualCount(user.mutualFriendCount) ?? undefined}
                  subtitleLines={2}
                  onPress={() => router.push(`/user/${user.id}`)}
                  right={(
                    <GoldButton
                      label={action.key === 'add' ? 'Verbinden' : action.label}
                      icon={action.key === 'add' ? 'person-add-outline' : action.icon}
                      size="sm"
                      variant={action.key === 'add' || action.key === 'accept' ? 'outline' : 'ghost'}
                      busy={Boolean(busy)}
                      disabled={action.disabled}
                      onPress={() => handleSearchAction(user)}
                    />
                  )}
                />
              );
            })}
          </View>
        ) : null}

        {tab === 'requests' ? (
          <View>
            {showFriendsLoading ? <ToolStateCard loading title="Anfragen werden geladen" /> : null}
            {overview.loaded && messageRequests.loaded && requestCount === 0 && outgoing.length === 0 ? (
              <ToolStateCard
                icon="mail-open-outline"
                title="Keine offenen Anfragen"
                subtitle="Neue Freundschafts- und Nachrichtenanfragen erscheinen hier."
              />
            ) : null}

            {incoming.length ? <SectionHeader title="Freundschaftsanfragen" count={incoming.length} /> : null}
            {visibleIncoming.map((request) => (
              <FriendRequestCard
                key={request.id}
                request={request}
                busy={actions.busyIds.has(request.id)}
                onAccept={() => handleRequest('accept', request, 'incoming')}
                onDecline={() => handleRequest('decline', request, 'incoming')}
              />
            ))}

            {messageRequests.requests.length ? (
              <SectionHeader title="Nachrichtenanfragen" count={messageRequests.requests.length} />
            ) : null}
            {visibleMessageRequests.map((conversation) => (
              <GlowCard
                key={conversation.id}
                seed={conversation.id}
                variant="plain"
                onPress={() => router.push(`/chat/${conversation.id}`)}
                style={styles.rowCard}
                contentStyle={styles.rowContent}
                accessibilityLabel={`Nachrichtenanfrage von ${conversation.peer?.username ?? 'unbekannt'} prüfen`}
              >
                <RingedAvatar uri={conversation.peer?.avatarUrl} username={conversation.peer?.username} size={s(52)} />
                <View style={styles.rowText}>
                  <View style={styles.inline}>
                    <Text style={[styles.rowTitle, styles.flex]} numberOfLines={1}>{conversation.peer?.username ?? 'Unbekannt'}</Text>
                    <Text style={styles.time}>{formatConversationTime(conversation.lastMessage?.createdAt ?? conversation.createdAt)}</Text>
                  </View>
                  <Text style={styles.rowSubtitle} numberOfLines={1}>@{conversation.peer?.username ?? ''}</Text>
                  <View style={styles.inline}>
                    <Text style={[styles.preview, styles.flex]} numberOfLines={1}>{getLastMessagePreview(conversation, currentUserId)}</Text>
                    <GoldButton label="Prüfen" size="sm" onPress={() => router.push(`/chat/${conversation.id}`)} />
                  </View>
                </View>
              </GlowCard>
            ))}
            {messageRequests.requests.length ? <Text style={styles.hint}>Erst annehmen, dann antworten.</Text> : null}

            {outgoing.length ? <SectionHeader title="Gesendet" count={outgoing.length} /> : null}
            {visibleOutgoing.map((request) => (
              <PersonRow
                key={request.id}
                user={request.user}
                subtitle="Anfrage gesendet"
                onPress={() => router.push(`/user/${request.user.id}`)}
                right={(
                  <GoldButton
                    label="Zurückziehen"
                    size="sm"
                    variant="outline"
                    busy={actions.busyIds.has(request.id)}
                    onPress={() => handleRequest('cancel', request, 'outgoing')}
                  />
                )}
              />
            ))}
          </View>
        ) : null}

        <View style={styles.footer}>
          <Pressable onPress={() => router.push('/community/blocked')} style={styles.footerLink} accessibilityRole="button">
            <Ionicons name="ban-outline" size={s(22)} color="#A39CA8" />
            <Text style={styles.footerText}>Blockierte Profile</Text>
            <Ionicons name="chevron-forward" size={s(16)} color="#A39CA8" />
          </Pressable>
          <Pressable onPress={() => router.push('/profile-settings')} style={styles.footerLink} accessibilityRole="button">
            <Ionicons name="shield-outline" size={s(22)} color="#A39CA8" />
            <Text style={styles.footerText}>Privatsphäre</Text>
            <Ionicons name="chevron-forward" size={s(16)} color="#A39CA8" />
          </Pressable>
        </View>
        <Pressable onPress={() => router.push('/community-guidelines')} style={communityStyles.linkRow} accessibilityRole="button">
          <Ionicons name="document-text-outline" size={s(15)} color={COLORS.textDim} />
          <Text style={communityStyles.linkText}>Community-Regeln</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: s(16),
    paddingBottom: sv(48),
  },
  rowCard: { marginBottom: sv(12) },
  rowContent: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: s(14),
    paddingVertical: sv(12),
  },
  rowText: { flex: 1, marginLeft: s(14) },
  rowTitle: { color: COLORS.white, fontSize: sf(18), fontWeight: '700' },
  rowSubtitle: { color: '#BDB6C2', fontSize: sf(14), marginTop: sv(2) },
  preview: { color: '#EDE7F0', fontSize: sf(14), marginTop: sv(4), marginRight: s(8) },
  inline: { flexDirection: 'row', alignItems: 'center' },
  dismiss: { marginLeft: s(8), padding: s(4) },
  flex: { flex: 1 },
  time: { color: '#C9C2CE', fontSize: sf(13), marginLeft: s(8) },
  requestCard: { marginBottom: sv(14) },
  requestContent: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: s(16),
    paddingVertical: sv(18),
  },
  requestBody: { flex: 1, marginLeft: s(16) },
  requestName: { color: COLORS.white, fontSize: sf(21), fontWeight: '700' },
  requestHandle: { color: '#BDB6C2', fontSize: sf(14), marginTop: sv(3) },
  requestButtons: { flexDirection: 'row', gap: s(10), marginTop: sv(14) },
  flexButton: { flex: 1, paddingHorizontal: s(6) },
  hint: { color: '#A39CA8', fontSize: sf(14), marginTop: sv(2), marginBottom: sv(14), marginLeft: s(4) },
  footer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: sv(18),
  },
  footerLink: { flexDirection: 'row', alignItems: 'center', paddingVertical: sv(10) },
  footerText: { color: '#BDB6C2', fontSize: sf(15), marginHorizontal: s(8) },
});
