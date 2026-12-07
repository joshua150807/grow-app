import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';

import ToolStateCard from '../../../components/ui/ToolStateCard';
import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';
import CommunityTopBar from '../../community/components/CommunityTopBar';
import ErrorBanner from '../../community/components/ErrorBanner';
import ReportSheet from '../../community/components/ReportSheet';
import UserAvatar from '../../community/components/UserAvatar';
import { avatarPreviewProps } from '../utils/avatarPreview';
import { useCurrentUserId } from '../../community/hooks/useCurrentUserId';
import { getCommunityErrorMessage } from '../../community/utils/communityErrors';
import { communityStyles } from '../../community/styles/communityStyles';
import MentionSuggestionList from '../components/MentionSuggestionList';
import MentionText from '../components/MentionText';
import { useMentionSuggestions } from '../hooks/useMentionSuggestions';
import { addComment, deleteComment, getComments } from '../services/postApi';
import { formatRelativeTime } from '../services/postNormalizers';
import { MAX_COMMENT_LENGTH, appendUnique } from '../utils/commentList';

function openProfile(userId, currentUserId) {
  if (userId === currentUserId) router.push('/(tabs)/profile');
  else router.push(`/user/${userId}`);
}

/** Comments of one post, oldest first, with a composer at the bottom (S6). Long press for options. */
export default function CommentsScreen() {
  const { postId } = useLocalSearchParams();
  const currentUserId = useCurrentUserId();
  const [comments, setComments] = useState([]);
  const [cursor, setCursor] = useState(null);
  const [enabled, setEnabled] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [draft, setDraft] = useState('');
  const [selection, setSelection] = useState(undefined);
  // Only forced right after a suggestion was picked; a controlled selection makes typing jumpy.
  const [forcedSelection, setForcedSelection] = useState(undefined);
  const mention = useMentionSuggestions(draft, selection);
  const [sending, setSending] = useState(false);
  const [reportTarget, setReportTarget] = useState(null);
  const listRef = useRef(null);

  const load = useCallback(async (nextCursor = null) => {
    setLoading(true);
    setError(null);
    try {
      const page = await getComments(String(postId), nextCursor);
      setComments((current) => (nextCursor ? appendUnique(current, page.comments) : page.comments));
      setCursor(page.nextCursor);
      setEnabled(page.commentsEnabled);
    } catch (err) {
      setError(getCommunityErrorMessage(err, 'Kommentare konnten nicht geladen werden.'));
    } finally {
      setLoading(false);
    }
  }, [postId]);

  useEffect(() => { void load(); }, [load]);

  const send = useCallback(async () => {
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    setError(null);
    try {
      const comment = await addComment(String(postId), body);
      setDraft('');
      // Only append when all pages are loaded, otherwise the new comment would sit in the middle.
      if (!cursor) {
        setComments((current) => appendUnique(current, [comment]));
        setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 50);
      }
      if (comment.status === 'pending_review') {
        Alert.alert('Kommentar wird geprüft', 'Dein Kommentar ist nur für dich sichtbar, bis die Prüfung abgeschlossen ist.');
      }
    } catch (err) {
      if (err?.code === 'FORBIDDEN') setEnabled(false);
      setError(getCommunityErrorMessage(err, 'Der Kommentar konnte nicht gesendet werden.'));
    } finally {
      setSending(false);
    }
  }, [cursor, draft, postId, sending]);

  const remove = useCallback((comment) => {
    Alert.alert('Kommentar löschen?', undefined, [
      { text: 'Abbrechen', style: 'cancel' },
      {
        text: 'Löschen',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteComment(comment.id);
            setComments((current) => current.filter((item) => item.id !== comment.id));
          } catch (err) {
            setError(getCommunityErrorMessage(err, 'Der Kommentar konnte nicht gelöscht werden.'));
          }
        },
      },
    ]);
  }, []);

  const openOptions = useCallback((comment) => {
    const buttons = [];
    if (comment.canDelete) buttons.push({ text: 'Löschen', style: 'destructive', onPress: () => remove(comment) });
    if (comment.author.id !== currentUserId) {
      buttons.push({
        text: 'Melden',
        style: 'destructive',
        onPress: () => setReportTarget({ type: 'comment', id: comment.id, userId: comment.author.id, username: comment.author.username }),
      });
    }
    if (buttons.length === 0) return;
    Alert.alert('Kommentar', undefined, [...buttons, { text: 'Abbrechen', style: 'cancel' }]);
  }, [currentUserId, remove]);

  const renderItem = useCallback(({ item }) => (
    <Pressable onLongPress={() => openOptions(item)} delayLongPress={350} style={styles.comment}>
      <Pressable onPress={() => openProfile(item.author.id, currentUserId)} {...avatarPreviewProps(item.author.avatarUrl, item.author.username)} hitSlop={s(4)}>
        <UserAvatar uri={item.author.avatarUrl} username={item.author.username} size={s(34)} />
      </Pressable>
      <View style={styles.commentText}>
        <Text style={styles.body}>
          <Text style={styles.name} onPress={() => openProfile(item.author.id, currentUserId)}>{item.author.username} </Text>
          <MentionText text={item.body} />
        </Text>
        <Text style={styles.meta}>
          {formatRelativeTime(item.createdAt)}
          {item.status === 'pending_review' ? ' · wird geprüft' : ''}
        </Text>
      </View>
      <Pressable onPress={() => openOptions(item)} hitSlop={s(8)} accessibilityRole="button" accessibilityLabel="Optionen">
        <Ionicons name="ellipsis-horizontal" size={s(16)} color={COLORS.textFaint} />
      </Pressable>
    </Pressable>
  ), [currentUserId, openOptions]);

  return (
    <SafeAreaView style={communityStyles.screen} edges={['top', 'bottom']}>
      <CommunityTopBar backLabel="Zurück" onBack={() => router.back()} right={<Text style={styles.title}>Kommentare</Text>} />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ErrorBanner message={error} />
        <FlatList
          ref={listRef}
          data={comments}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={styles.list}
          onEndReached={() => { if (cursor && !loading) void load(cursor); }}
          onEndReachedThreshold={0.3}
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={!loading && !error ? (
            <ToolStateCard icon="chatbubble-outline" title="Noch keine Kommentare" subtitle={enabled ? 'Schreib den ersten.' : undefined} />
          ) : null}
          ListFooterComponent={loading ? <ActivityIndicator color={COLORS.softGold} style={styles.loader} /> : null}
        />
        {enabled ? <MentionSuggestionList suggestions={mention.suggestions} onPick={(user) => {
          const next = mention.pick(user);
          setDraft(next.text);
          setSelection({ start: next.cursor, end: next.cursor });
          setForcedSelection({ start: next.cursor, end: next.cursor });
        }} /> : null}
        {enabled ? (
          <View style={styles.composer}>
            <TextInput
              value={draft}
              onChangeText={setDraft}
              selection={forcedSelection}
              onSelectionChange={(event) => { setSelection(event.nativeEvent.selection); setForcedSelection(undefined); }}
              placeholder="Kommentar hinzufügen …"
              placeholderTextColor={COLORS.textFaint}
              style={styles.input}
              multiline
              maxLength={MAX_COMMENT_LENGTH}
              editable={!sending}
            />
            <Pressable onPress={send} disabled={!draft.trim() || sending} hitSlop={s(8)} accessibilityRole="button" accessibilityLabel="Senden">
              {sending ? (
                <ActivityIndicator color={COLORS.softGold} />
              ) : (
                <Text style={[styles.post, !draft.trim() && styles.postDisabled]}>Posten</Text>
              )}
            </Pressable>
          </View>
        ) : (
          <Text style={styles.disabled}>Kommentare sind für diesen Beitrag deaktiviert.</Text>
        )}
      </KeyboardAvoidingView>
      <ReportSheet target={reportTarget} onClose={() => setReportTarget(null)} onBlocked={() => load()} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  title: { color: COLORS.textPrimary, fontSize: sf(16), fontWeight: '800', marginRight: s(8) },
  list: { paddingHorizontal: s(14), paddingBottom: sv(20), flexGrow: 1 },
  comment: { flexDirection: 'row', alignItems: 'flex-start', paddingVertical: sv(10) },
  commentText: { flex: 1, marginLeft: s(10), marginRight: s(8) },
  body: { color: COLORS.textSecondary, fontSize: sf(14), lineHeight: sf(20) },
  name: { color: COLORS.textPrimary, fontWeight: '800' },
  meta: { color: COLORS.textFaint, fontSize: sf(11), marginTop: sv(3) },
  loader: { marginVertical: sv(16) },
  composer: {
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: s(14), paddingVertical: sv(8),
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: COLORS.borderSubtle,
  },
  input: { flex: 1, color: COLORS.white, fontSize: sf(15), maxHeight: sv(110), paddingVertical: sv(8), marginRight: s(10) },
  post: { color: COLORS.gold, fontSize: sf(15), fontWeight: '800' },
  postDisabled: { color: COLORS.textFaint },
  disabled: { color: COLORS.textDim, fontSize: sf(13), textAlign: 'center', paddingVertical: sv(14) },
});
