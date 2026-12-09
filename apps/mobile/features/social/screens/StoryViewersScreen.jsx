import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';

import ToolStateCard from '../../../components/ui/ToolStateCard';
import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';
import CommunityTopBar from '../../community/components/CommunityTopBar';
import ErrorBanner from '../../community/components/ErrorBanner';
import UserAvatar from '../../community/components/UserAvatar';
import UserRow from '../../community/components/UserRow';
import { getCommunityErrorMessage } from '../../community/utils/communityErrors';
import { communityStyles } from '../../community/styles/communityStyles';
import { deleteQuestionAnswer, getPollVoters, getQuestionAnswers, getStoryViewers } from '../services/storyApi';
import { appendUnique } from '../utils/commentList';
import { parsePollOptions, viewerTabs } from '../utils/storyViewersTabs';
import { pollPercentages } from '../utils/storyState';

const TAB_LABELS = { viewers: 'Zuschauer', poll: 'Umfrage', answers: 'Antworten' };

/**
 * Only the author opens this: who has seen the story (S10) and liked it (S18a, heart), and (S17b)
 * who voted what in the poll and the answers to the question sticker.
 */
export default function StoryViewersScreen() {
  const params = useLocalSearchParams();
  const storyId = String(params.storyId);
  const pollOptions = useMemo(() => parsePollOptions(params.pollOptions), [params.pollOptions]);
  const tabs = useMemo(() => viewerTabs({ hasPoll: pollOptions.length > 0, hasQuestion: params.question === '1' }), [params.question, pollOptions.length]);
  const [tab, setTab] = useState(tabs.includes(params.tab) ? params.tab : 'viewers');

  return (
    <SafeAreaView style={communityStyles.screen} edges={['top']}>
      <CommunityTopBar backLabel="Zurück" onBack={() => router.back()} />
      {tabs.length > 1 ? (
        <View style={styles.tabs} accessibilityRole="tablist">
          {tabs.map((key) => (
            <Pressable
              key={key}
              onPress={() => setTab(key)}
              style={[styles.tab, tab === key && styles.tabActive]}
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === key }}
            >
              <Text style={[styles.tabText, tab === key && styles.tabTextActive]}>{TAB_LABELS[key]}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {tab === 'poll' ? <PollTab storyId={storyId} options={pollOptions} />
        : tab === 'answers' ? <AnswersTab storyId={storyId} />
          : <ViewersTab storyId={storyId} />}
    </SafeAreaView>
  );
}

/** Paged list with load-more and a pull of the first page on mount. */
function usePaged(loader, pick, fallback) {
  const [items, setItems] = useState([]);
  const [meta, setMeta] = useState(null);
  const [cursor, setCursor] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async (nextCursor = null) => {
    setLoading(true);
    setError(null);
    try {
      const page = await loader(nextCursor);
      const list = pick(page);
      setItems((current) => (nextCursor ? appendUnique(current, list) : list));
      setMeta(page);
      setCursor(page.nextCursor);
    } catch (err) {
      setError(getCommunityErrorMessage(err, fallback));
    } finally {
      setLoading(false);
    }
  }, [fallback, loader, pick]);

  useEffect(() => { void load(); }, [load]);
  const more = useCallback(() => { if (cursor && !loading) void load(cursor); }, [cursor, load, loading]);
  return { items, setItems, meta, loading, error, more };
}

function ViewersTab({ storyId }) {
  const loader = useCallback((cursor) => getStoryViewers(storyId, cursor), [storyId]);
  const pick = useCallback((page) => page.viewers, []);
  const { items, meta, loading, error, more } = usePaged(loader, pick, 'Die Zuschauer konnten nicht geladen werden.');
  const count = meta?.viewCount ?? 0;
  const likeCount = meta?.likeCount ?? 0;
  return (
    <FlatList
      data={items}
      keyExtractor={(item) => item.id}
      contentContainerStyle={communityStyles.contentNoTabBar}
      ListHeaderComponent={(
        <>
          <Text style={communityStyles.title}>Gesehen von {count}{likeCount ? ` · ${likeCount} ${likeCount === 1 ? 'Like' : 'Likes'}` : ''}</Text>
          <ErrorBanner message={error} />
        </>
      )}
      onEndReached={more}
      onEndReachedThreshold={0.4}
      renderItem={({ item }) => (
        <UserRow
          user={item}
          onPress={() => router.push(`/user/${item.id}`)}
          right={item.liked ? <Ionicons name="heart" size={s(20)} color={COLORS.errorLight} accessibilityLabel="Gefällt die Story" /> : null}
        />
      )}
      ListEmptyComponent={!loading && !error ? <ToolStateCard icon="eye-outline" title="Noch niemand hat deine Story gesehen" /> : null}
      ListFooterComponent={loading ? <ActivityIndicator color={COLORS.softGold} style={styles.loader} /> : null}
    />
  );
}

function PollTab({ storyId, options }) {
  const loader = useCallback((cursor) => getPollVoters(storyId, cursor), [storyId]);
  const pick = useCallback((page) => page.voters, []);
  const { items, meta, loading, error, more } = usePaged(loader, pick, 'Die Umfrage konnte nicht geladen werden.');
  const counts = options.map((_option, index) => meta?.counts?.[index] ?? 0);
  const percentages = pollPercentages(counts);
  const total = meta?.total ?? 0;
  return (
    <FlatList
      data={items}
      keyExtractor={(item) => item.id}
      contentContainerStyle={communityStyles.contentNoTabBar}
      ListHeaderComponent={(
        <View>
          <Text style={communityStyles.title}>{total === 1 ? '1 Stimme' : `${total} Stimmen`}</Text>
          <Text style={styles.privateHint}>Nur du siehst die Ergebnisse.</Text>
          {options.map((option, index) => (
            <View key={`${index}-${option}`} style={styles.resultRow}>
              <View style={[styles.resultBar, { width: `${percentages[index]}%` }]} />
              <Text style={styles.resultLabel} numberOfLines={1}>{option}</Text>
              <Text style={styles.resultValue}>{percentages[index]}% · {counts[index]}</Text>
            </View>
          ))}
          <ErrorBanner message={error} />
        </View>
      )}
      onEndReached={more}
      onEndReachedThreshold={0.4}
      renderItem={({ item }) => (
        <UserRow
          user={item}
          subtitle={options[item.option] ? `hat „${options[item.option]}“ gewählt` : undefined}
          onPress={() => router.push(`/user/${item.id}`)}
        />
      )}
      ListEmptyComponent={!loading && !error ? <ToolStateCard icon="stats-chart-outline" title="Noch keine Stimmen" /> : null}
      ListFooterComponent={loading ? <ActivityIndicator color={COLORS.softGold} style={styles.loader} /> : null}
    />
  );
}

function AnswersTab({ storyId }) {
  const loader = useCallback((cursor) => getQuestionAnswers(storyId, cursor), [storyId]);
  const pick = useCallback((page) => page.answers, []);
  const { items, setItems, loading, error, more } = usePaged(loader, pick, 'Die Antworten konnten nicht geladen werden.');

  const remove = useCallback((answer) => {
    Alert.alert('Antwort löschen?', 'Die Antwort verschwindet aus deiner Liste.', [
      { text: 'Abbrechen', style: 'cancel' },
      {
        text: 'Löschen',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteQuestionAnswer(storyId, answer.id);
            setItems((current) => current.filter((item) => item.id !== answer.id));
          } catch (err) {
            Alert.alert('Fehler', getCommunityErrorMessage(err, 'Die Antwort konnte nicht gelöscht werden.'));
          }
        },
      },
    ]);
  }, [setItems, storyId]);

  return (
    <FlatList
      data={items}
      keyExtractor={(item) => item.id}
      contentContainerStyle={communityStyles.contentNoTabBar}
      ListHeaderComponent={(
        <View>
          <Text style={communityStyles.title}>Antworten</Text>
          <Text style={styles.privateHint}>Nur du siehst die Antworten. Auffällige Antworten prüft unser Team zuerst.</Text>
          <ErrorBanner message={error} />
        </View>
      )}
      onEndReached={more}
      onEndReachedThreshold={0.4}
      renderItem={({ item }) => (
        <View style={styles.answer}>
          <Pressable onPress={() => router.push(`/user/${item.author.id}`)} accessibilityRole="button" accessibilityLabel={`Profil von @${item.author.username}`}>
            <UserAvatar uri={item.author.avatarUrl} username={item.author.username} size={s(36)} />
          </Pressable>
          <View style={styles.answerBody}>
            <Text style={styles.answerAuthor}>@{item.author.username}</Text>
            <Text style={styles.answerText}>{item.body}</Text>
          </View>
          <Pressable onPress={() => remove(item)} hitSlop={s(10)} accessibilityRole="button" accessibilityLabel="Antwort löschen">
            <Ionicons name="trash-outline" size={s(18)} color={COLORS.textDim} />
          </Pressable>
        </View>
      )}
      ListEmptyComponent={!loading && !error ? <ToolStateCard icon="chatbubble-ellipses-outline" title="Noch keine Antworten" /> : null}
      ListFooterComponent={loading ? <ActivityIndicator color={COLORS.softGold} style={styles.loader} /> : null}
    />
  );
}

const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', marginHorizontal: s(16), marginBottom: sv(6), borderRadius: s(12), backgroundColor: 'rgba(255,255,255,0.06)', padding: s(3) },
  tab: { flex: 1, alignItems: 'center', paddingVertical: sv(8), borderRadius: s(10) },
  tabActive: { backgroundColor: COLORS.gold },
  tabText: { color: COLORS.textSecondary, fontSize: sf(13), fontWeight: '800' },
  tabTextActive: { color: COLORS.background },
  loader: { marginVertical: 16 },
  privateHint: { color: COLORS.textDim, fontSize: sf(12), marginTop: sv(-4), marginBottom: sv(12) },
  resultRow: {
    flexDirection: 'row', alignItems: 'center', borderRadius: s(10), overflow: 'hidden', marginBottom: sv(8),
    paddingHorizontal: s(12), paddingVertical: sv(10), backgroundColor: 'rgba(255,255,255,0.06)',
  },
  resultBar: { position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: 'rgba(231,201,138,0.35)' },
  resultLabel: { flex: 1, color: COLORS.white, fontSize: sf(14), fontWeight: '800' },
  resultValue: { color: COLORS.softGold, fontSize: sf(13), fontWeight: '800' },
  answer: { flexDirection: 'row', alignItems: 'flex-start', gap: s(10), paddingVertical: sv(10), borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(255,255,255,0.08)' },
  answerBody: { flex: 1 },
  answerAuthor: { color: COLORS.softGold, fontSize: sf(13), fontWeight: '800' },
  answerText: { color: COLORS.white, fontSize: sf(15), marginTop: sv(2) },
});
