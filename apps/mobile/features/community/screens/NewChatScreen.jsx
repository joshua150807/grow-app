import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import ToolStateCard from '../../../components/ui/ToolStateCard';
import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import { RingedAvatar } from '../components/ConversationRow';
import ErrorBanner from '../components/ErrorBanner';
import GlowCard from '../components/ui/GlowCard';
import { ListGroup, ListRow } from '../components/ui/ListGroup';
import SearchPill from '../components/ui/SearchPill';
import SectionHeader from '../components/ui/SectionHeader';
import TitleBar from '../components/ui/TitleBar';
import { useFriendList } from '../hooks/useFriendList';
import { useMountedRef } from '../hooks/useMountedRef';
import { useUserSearch } from '../hooks/useUserSearch';
import { openDirectConversation } from '../services/conversationApi';
import { emitInboxChanged } from '../services/inboxStore';
import { getCommunityErrorMessage } from '../utils/communityErrors';
import { filterSuggestions, newChatSubtitle, sortNewChatResults } from '../utils/newChat';

function PersonRow({ user, subtitle, disabled, busy, onPress }) {
  return (
    <GlowCard
      onPress={disabled ? undefined : onPress}
      seed={user.id}
      variant="plain"
      style={[styles.rowCard, disabled && styles.rowDisabled]}
      contentStyle={styles.rowContent}
      accessibilityLabel={disabled ? `${user.username}: ${subtitle}` : `Chat mit ${user.username}`}
    >
      <RingedAvatar uri={user.avatarUrl} username={user.username} size={s(46)} />
      <View style={styles.rowText}>
        <Text style={styles.rowTitle} numberOfLines={1}>{user.username}</Text>
        <Text style={styles.rowSubtitle} numberOfLines={1}>{subtitle ?? `@${user.username}`}</Text>
      </View>
      {busy ? (
        <ActivityIndicator color={COLORS.gold} />
      ) : disabled ? null : (
        <Ionicons name="chatbubble-ellipses-outline" size={s(20)} color={COLORS.softGold} />
      )}
    </GlowCard>
  );
}

/**
 * B8 "Neue Nachricht" (like Instagram): friends as suggestions, and a search over everybody.
 * Friends and people who follow-back open their chat; everybody else gets a message request,
 * as far as their "Wer darf mir schreiben" allows (the backend decides, `can_message`).
 */
export default function NewChatScreen() {
  const mountedRef = useMountedRef();
  const search = useUserSearch();
  const { friends, loading, error: friendsError, reload } = useFriendList();
  const [openingId, setOpeningId] = useState(null);
  const [error, setError] = useState(null);

  // Short input (1–2 characters) filters the suggestions; from 3 characters on everybody is searched.
  const typed = search.query.trim();
  const searching = typed.length > 0 && !search.hint;
  const results = useMemo(() => sortNewChatResults(search.results), [search.results]);
  const suggestions = useMemo(() => filterSuggestions(friends, typed), [friends, typed]);

  const openChat = useCallback(async (user) => {
    if (openingId) return;
    setOpeningId(user.id);
    setError(null);
    try {
      const conversation = await openDirectConversation(user.id);
      emitInboxChanged();
      if (mountedRef.current) {
        // Same as "Neue Gruppe": close this screen, then open the chat on top of the tab.
        if (router.canGoBack()) router.back();
        router.push(`/chat/${conversation.id}`);
      }
    } catch (err) {
      if (mountedRef.current) setError(getCommunityErrorMessage(err, 'Chat konnte nicht geöffnet werden.'));
    } finally {
      if (mountedRef.current) setOpeningId(null);
    }
  }, [mountedRef, openingId]);

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <TitleBar title="Neue Nachricht" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        <SearchPill
          value={search.query}
          onChangeText={search.setQuery}
          placeholder="An: Namen oder @Nutzername"
          loading={search.loading}
          maxLength={31}
          autoFocus
        />
        <ErrorBanner message={error || search.error} onDismiss={error ? () => setError(null) : undefined} />

        {searching ? (
          <View>
            {search.searchedQuery && !search.loading && results.length === 0 && !search.error ? (
              <ToolStateCard icon="search-outline" title="Niemand gefunden" subtitle={`Kein Benutzername beginnt mit „${search.searchedQuery}“.`} />
            ) : null}
            {results.map((user) => (
              <PersonRow
                key={user.id}
                user={user}
                subtitle={newChatSubtitle(user)}
                disabled={!user.canMessage}
                busy={openingId === user.id}
                onPress={() => { void openChat(user); }}
              />
            ))}
          </View>
        ) : (
          <View>
            {!typed ? (
              <ListGroup style={styles.group}>
                <ListRow
                  icon="people-outline"
                  label="Neue Gruppe"
                  subtitle="Mit bis zu 19 Freunden"
                  onPress={() => { router.replace('/community/group-create'); }}
                />
              </ListGroup>
            ) : null}
            <SectionHeader title="Vorschläge" count={suggestions.length || undefined} />
            {loading ? (
              <ToolStateCard loading title="Freunde werden geladen" />
            ) : friendsError ? (
              <ToolStateCard tone="error" icon="alert-circle-outline" title={friendsError} actionLabel="Erneut versuchen" onAction={reload} />
            ) : suggestions.length === 0 ? (
              <Text style={styles.hint}>
                {typed ? 'Gib mindestens 3 Zeichen ein, um alle Benutzernamen zu durchsuchen.' : 'Such oben nach einem Benutzernamen. Wer nicht mit dir befreundet ist, bekommt eine Nachrichtenanfrage.'}
              </Text>
            ) : (
              suggestions.map((friend) => (
                <PersonRow
                  key={friend.id}
                  user={friend}
                  subtitle="Befreundet"
                  busy={openingId === friend.id}
                  onPress={() => { void openChat(friend); }}
                />
              ))
            )}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background },
  content: { paddingHorizontal: s(16), paddingBottom: sv(48) },
  group: { marginTop: sv(14), marginBottom: sv(6) },
  rowCard: { marginBottom: sv(10) },
  rowDisabled: { opacity: 0.55 },
  rowContent: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: s(14), paddingVertical: sv(11) },
  rowText: { flex: 1, marginLeft: s(14), marginRight: s(8) },
  rowTitle: { color: COLORS.white, fontSize: sf(17), fontWeight: '700' },
  rowSubtitle: { color: '#BDB6C2', fontSize: sf(13.5), marginTop: sv(2) },
  hint: { color: '#A39CA8', fontSize: sf(14), marginTop: sv(10), marginBottom: sv(14), marginLeft: s(4), lineHeight: sf(20) },
});
