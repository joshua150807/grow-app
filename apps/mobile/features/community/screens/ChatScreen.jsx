import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import ToolStateCard from '../../../components/ui/ToolStateCard';
import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import { useDelayedLoading } from '../../../hooks/useDelayedLoading';
import ChatComposer from '../components/ChatComposer';
import ErrorBanner from '../components/ErrorBanner';
import GroupAvatar from '../components/GroupAvatar';
import MessageBubble from '../components/MessageBubble';
import MessageRequestBar from '../components/MessageRequestBar';
import ReportSheet from '../components/ReportSheet';
import ScheduledMessagesBar from '../components/ScheduledMessagesBar';
import UserAvatar from '../components/UserAvatar';
import { useChat } from '../hooks/useChat';
import { useCurrentUserId } from '../hooks/useCurrentUserId';
import { useScheduledMessages } from '../hooks/useScheduledMessages';
import { clearActiveConversationId, setActiveConversationId } from '../push/activeConversation';
import { isIncomingRequest } from '../services/conversationNormalizers';
import { communityStyles } from '../styles/communityStyles';
import { getConversationTitle, getSendDisabledReason } from '../utils/chatFormat';
import { formatSystemEvent } from '../utils/systemEvents';

export default function ChatScreen() {
  const { conversationId: rawId } = useLocalSearchParams();
  const conversationId = Array.isArray(rawId) ? rawId[0] : rawId;
  const currentUserId = useCurrentUserId();
  const [focused, setFocused] = useState(true);
  const [reportTarget, setReportTarget] = useState(null);

  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      setActiveConversationId(conversationId);
      return () => {
        setFocused(false);
        clearActiveConversationId(conversationId);
      };
    }, [conversationId])
  );

  const chat = useChat(conversationId, { currentUserId, active: focused });
  const showLoading = useDelayedLoading(chat.loading && !chat.conversation, 300);
  const conversation = chat.conversation;
  const isGroup = conversation?.type === 'group';
  const disabledReason = conversation?.removed
    ? 'Du bist nicht mehr Mitglied dieses Chats.'
    : getSendDisabledReason(conversation);

  // Scheduled messages: refreshed on focus; one that already arrived in the chat is hidden at once.
  const scheduled = useScheduledMessages(conversationId, Boolean(conversation) && !conversation?.removed);
  const reloadScheduled = scheduled.reload;
  useEffect(() => {
    if (focused) void reloadScheduled();
  }, [focused, reloadScheduled]);
  const pendingScheduled = useMemo(() => {
    const delivered = new Set(chat.messages.map((message) => message.clientMessageId).filter(Boolean));
    return scheduled.items.filter((item) => !delivered.has(item.clientMessageId));
  }, [chat.messages, scheduled.items]);

  const openHeader = useCallback(() => {
    if (!conversation) return;
    if (conversation.type === 'direct' && conversation.peer?.id) {
      router.push(`/user/${conversation.peer.id}`);
    } else if (conversation.type === 'group' && !conversation.removed) {
      router.push(`/group-settings/${conversation.id}`);
    }
  }, [conversation]);

  const handleLongPress = useCallback((message) => {
    if (message.deleted || message.status !== 'sent' || message.kind === 'system') return;

    if (message.sender?.id === currentUserId) {
      Alert.alert('Nachricht löschen?', 'Die Nachricht wird für alle im Chat entfernt.', [
        { text: 'Abbrechen', style: 'cancel' },
        { text: 'Löschen', style: 'destructive', onPress: () => chat.remove(message) },
      ]);
      return;
    }

    Alert.alert('Nachricht', undefined, [
      { text: 'Abbrechen', style: 'cancel' },
      {
        text: 'Melden',
        style: 'destructive',
        onPress: () => setReportTarget({
          type: 'message',
          id: message.id,
          userId: message.sender?.id ?? null,
          username: message.sender?.username ?? null,
        }),
      },
    ]);
  }, [chat, currentUserId]);

  const handleFailedPress = useCallback((message) => {
    Alert.alert('Nachricht nicht gesendet', undefined, [
      { text: 'Verwerfen', style: 'destructive', onPress: () => chat.discard(message) },
      { text: 'Abbrechen', style: 'cancel' },
      { text: 'Erneut senden', onPress: () => chat.retry(message) },
    ]);
  }, [chat]);

  const handleVideoPress = useCallback((message) => {
    if (message.video?.id) router.push(`/video/${message.video.id}`);
  }, []);

  const handlePostPress = useCallback((message) => {
    if (message.post?.id) router.push({ pathname: '/social/post/[postId]', params: { postId: message.post.id } });
  }, []);

  // Story replies (S18a): open the author's stories while the story still runs.
  const handleStoryPress = useCallback((message) => {
    const authorId = message.story?.preview?.authorId;
    if (authorId) router.push({ pathname: '/social/stories/[userId]', params: { userId: authorId } });
  }, []);

  const renderItem = useCallback(({ item }) => {
    const mine = item.status !== 'sent' || (currentUserId && item.sender?.id === currentUserId);
    return (
      <MessageBubble
        message={item}
        mine={Boolean(mine)}
        showSender={isGroup}
        systemText={item.kind === 'system' ? formatSystemEvent(item.systemEvent, currentUserId) : null}
        onLongPress={handleLongPress}
        onPressFailed={handleFailedPress}
        onPressVideo={handleVideoPress}
        onPressPost={handlePostPress}
        onPressStory={handleStoryPress}
      />
    );
  }, [currentUserId, handleFailedPress, handleLongPress, handlePostPress, handleStoryPress, handleVideoPress, isGroup]);

  return (
    <SafeAreaView style={communityStyles.screen} edges={['top', 'bottom']}>
      <Stack.Screen options={{ animation: 'slide_from_right', gestureEnabled: true }} />
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={s(10)} style={styles.backButton} accessibilityLabel="Zurück">
          <Ionicons name="chevron-back" size={s(26)} color={COLORS.softGold} />
        </Pressable>
        {conversation ? (
          <Pressable onPress={openHeader} style={styles.headerInfo} accessibilityRole="button">
            {isGroup ? (
              <GroupAvatar uri={conversation.groupAvatarUrl} title={getConversationTitle(conversation)} size={s(36)} preview onPress={openHeader} />
            ) : (
              <UserAvatar uri={conversation.peer?.avatarUrl} username={conversation.peer?.username} size={s(36)} />
            )}
            <View style={styles.headerText}>
              <Text style={styles.headerTitle} numberOfLines={1}>{getConversationTitle(conversation)}</Text>
              {isGroup ? <Text style={styles.headerSubtitle}>{conversation.memberCount} Mitglieder</Text> : null}
            </View>
          </Pressable>
        ) : <View style={styles.headerInfo} />}
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {!conversation && chat.loadError ? (
          <View style={communityStyles.contentNoTabBar}>
            <ToolStateCard
              tone="error"
              icon="chatbubbles-outline"
              title="Chat nicht verfügbar"
              subtitle={chat.loadError}
              actionLabel="Erneut versuchen"
              onAction={chat.reload}
            />
          </View>
        ) : showLoading ? (
          <View style={communityStyles.contentNoTabBar}>
            <ToolStateCard loading title="Chat wird geladen" />
          </View>
        ) : (
          <FlatList
            inverted
            data={chat.messages}
            keyExtractor={(item) => item.id}
            renderItem={renderItem}
            onEndReached={chat.loadOlder}
            onEndReachedThreshold={0.3}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            contentContainerStyle={styles.listContent}
            ListFooterComponent={chat.loadingOlder ? <ActivityIndicator color={COLORS.gold} style={styles.olderSpinner} /> : null}
            ListEmptyComponent={conversation && !chat.loading ? (
              <View style={styles.emptyWrap}>
                <Text style={styles.emptyText}>Schreib die erste Nachricht.</Text>
              </View>
            ) : null}
          />
        )}

        {chat.actionError ? (
          <View style={styles.bannerWrap}>
            <ErrorBanner message={chat.actionError} onDismiss={() => chat.setActionError(null)} />
          </View>
        ) : null}

        {conversation && isIncomingRequest(conversation) && !conversation.removed ? (
          <MessageRequestBar
            conversation={conversation}
            onAccepted={() => chat.reload()}
            onGone={() => router.back()}
            onReport={() => setReportTarget({
              type: 'conversation',
              id: conversation.id,
              userId: conversation.peer?.id ?? null,
              username: conversation.peer?.username ?? null,
            })}
          />
        ) : conversation ? (
          <>
            {!disabledReason ? <ScheduledMessagesBar items={pendingScheduled} onCancel={scheduled.cancel} /> : null}
            <ChatComposer onSend={chat.send} onSchedule={scheduled.schedule} disabledReason={disabledReason} />
          </>
        ) : null}
      </KeyboardAvoidingView>
      <ReportSheet target={reportTarget} onClose={() => setReportTarget(null)} onBlocked={() => chat.reload()} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: s(8),
    paddingVertical: sv(8),
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderDeep,
  },
  backButton: {
    padding: s(4),
  },
  headerInfo: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: s(4),
  },
  headerText: {
    flex: 1,
    marginLeft: s(10),
  },
  headerTitle: {
    color: COLORS.textPrimary,
    fontSize: sf(16),
    fontWeight: '800',
  },
  headerSubtitle: {
    color: COLORS.textDim,
    fontSize: sf(12),
  },
  groupIcon: {
    width: s(36),
    height: s(36),
    borderRadius: s(18),
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(231,201,138,0.10)',
    borderWidth: 1,
    borderColor: COLORS.goldBorder,
  },
  listContent: {
    paddingVertical: sv(10),
    flexGrow: 1,
  },
  olderSpinner: {
    marginVertical: sv(12),
  },
  emptyWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: sv(40),
    transform: [{ scaleY: -1 }],
  },
  emptyText: {
    color: COLORS.textDim,
    fontSize: sf(14),
  },
  bannerWrap: {
    paddingHorizontal: s(12),
  },
});
