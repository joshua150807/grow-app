import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import ChatActionSheet from '../components/ChatActionSheet';
import ChatComposer from '../components/ChatComposer';
import ChatImageViewer from '../components/ChatImageViewer';
import EmojiPicker from '../components/EmojiPicker';
import ForwardSheet from '../components/ForwardSheet';
import ErrorBanner from '../components/ErrorBanner';
import GroupAvatar from '../components/GroupAvatar';
import MessageActionSheet from '../components/MessageActionSheet';
import MessageBubble from '../components/MessageBubble';
import MessageRequestBar from '../components/MessageRequestBar';
import PinnedBar from '../components/PinnedBar';
import ChallengeChatBar from '../components/challenges/ChallengeChatBar';
import ReactionsSheet from '../components/ReactionsSheet';
import ReportSheet from '../components/ReportSheet';
import ScheduledMessagesBar from '../components/ScheduledMessagesBar';
import SwipeToReply from '../components/SwipeToReply';
import TypingIndicator from '../components/TypingIndicator';
import { RingedAvatar } from '../components/ConversationRow';
import { useChat } from '../hooks/useChat';
import { useConversationStatus } from '../hooks/useConversationStatus';
import { useTypingChannel } from '../hooks/useTypingChannel';
import { useCurrentUserId } from '../hooks/useCurrentUserId';
import { useScheduledMessages } from '../hooks/useScheduledMessages';
import useGifsEnabled from '../hooks/useGifsEnabled';
import { clearActiveConversationId, setActiveConversationId } from '../push/activeConversation';
import { isIncomingRequest } from '../services/conversationNormalizers';
import { setChatState, setConversationMute } from '../services/conversationApi';
import { requestInboxRefresh } from '../services/inboxStore';
import { applyChatState, mutedUntilFor } from '../utils/chatListState';
import { getCommunityErrorMessage } from '../utils/communityErrors';
import { rememberEmoji } from '../services/recentEmojis';
import { communityStyles } from '../styles/communityStyles';
import { formatMessageTime, getConversationTitle, getOwnRequestHint, getSendDisabledReason } from '../utils/chatFormat';
import { viewableImages } from '../utils/chatImages';
import { nextVoiceInRun } from '../utils/chatVoice';
import { stopVoice } from '../services/voicePlayer';
import { formatActivity, messageReceipt, newestOwnMessageId } from '../utils/chatStatus';
import { canCopy, copyText } from '../utils/clipboard';
import {
  buildReplyTo,
  canEdit,
  canForward,
  canInteract,
  canPinIn,
  isPinned,
  myReaction,
  replyPreviewText,
} from '../utils/messageActions';
import { formatDayLabel, runPosition, startsNewDay } from '../utils/messageDays';
import { formatSystemEvent } from '../utils/systemEvents';
import { useConversationChallenge } from '../hooks/useConversationChallenge';

export default function ChatScreen() {
  const { conversationId: rawId } = useLocalSearchParams();
  const conversationId = Array.isArray(rawId) ? rawId[0] : rawId;
  const currentUserId = useCurrentUserId();
  const [focused, setFocused] = useState(true);
  const [reportTarget, setReportTarget] = useState(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [heldMessage, setHeldMessage] = useState(null);
  // B2a: reply target, emoji picker, "who reacted" sheet and the jump highlight.
  const [replyTarget, setReplyTarget] = useState(null);
  const [pickerMessage, setPickerMessage] = useState(null);
  const [reactionsMessageId, setReactionsMessageId] = useState(null);
  const [highlightId, setHighlightId] = useState(null);
  // B2b: message being edited, message being forwarded.
  const [editTarget, setEditTarget] = useState(null);
  const [forwardTarget, setForwardTarget] = useState(null);
  const listRef = useRef(null);
  const highlightTimerRef = useRef(null);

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

  // B1: the "read" hint goes out over the private channel, which is set up below.
  const notifyReadRef = useRef(null);
  const chat = useChat(conversationId, {
    currentUserId,
    active: focused,
    onMarkedRead: () => notifyReadRef.current?.(),
  });
  const showLoading = useDelayedLoading(chat.loading && !chat.conversation, 300);
  const conversation = chat.conversation;
  const isGroup = conversation?.type === 'group';
  // C3: challenge chats show the challenge under the header.
  const linkedChallenge = useConversationChallenge(conversationId, isGroup && !conversation?.removed);
  const openChallenge = useCallback((challengeId) => router.push(`/community/challenge/${challengeId}`), []);
  // B8: my own open request allows a few text messages; count the ones sent since the last load.
  const ownRequest = conversation?.request?.status === 'pending' && conversation.request.fromMe ? conversation.request : null;
  const [requestSends, setRequestSends] = useState({ request: null, count: 0 });
  const sentIntoRequest = ownRequest && requestSends.request === ownRequest ? requestSends.count : 0;
  const requestRemaining = ownRequest && typeof ownRequest.remaining === 'number'
    ? Math.max(0, ownRequest.remaining - sentIntoRequest)
    : null;
  const disabledReason = conversation?.removed
    ? 'Du bist nicht mehr Mitglied dieses Chats.'
    : getSendDisabledReason(conversation, { requestRemaining });
  const requestHint = !disabledReason ? getOwnRequestHint(conversation, requestRemaining) : null;

  // B1: read receipts, online status and "typing" (docs/community/b1-plan.md).
  const live = Boolean(conversation) && !conversation?.removed;
  const accepted = live && (!conversation.request || conversation.request.status === 'accepted');
  const status = useConversationStatus(conversationId, { active: focused, enabled: live });
  const typing = useTypingChannel(conversationId, {
    enabled: accepted && !disabledReason,
    currentUserId,
    onRead: status.refresh,
  });
  notifyReadRef.current = typing.notifyRead;
  const activity = !isGroup ? formatActivity(status.peerActiveAt ?? conversation?.peerActiveAt, status.now) : { text: null, online: false };
  const readLabelId = !isGroup && status.lastReadByOthersAt ? newestOwnMessageId(chat.messages, currentUserId) : null;

  // A newly arrived message from someone ends their "typing" at once (older ones do not).
  const newestMessage = chat.messages[0];
  const newestIdRef = useRef(null);
  const { clearTypingFor, typingUserIds } = typing;
  useEffect(() => {
    if (!newestMessage || newestMessage.id === newestIdRef.current) return;
    const isFirstLoad = newestIdRef.current === null;
    newestIdRef.current = newestMessage.id;
    if (!isFirstLoad && newestMessage.sender?.id) clearTypingFor(newestMessage.sender.id);
  }, [clearTypingFor, newestMessage]);

  // B2a: replies and reactions only where sending is allowed (not in requests or removed chats).
  const interactive = accepted && !disabledReason;
  const canAct = useCallback((message) => interactive && canInteract(message), [interactive]);

  const handleSend = useCallback((text) => {
    if (editTarget) {
      // Optimistic: the bubble shows the new text at once, the hook puts the old one back on failure.
      void chat.edit(editTarget, text);
      setEditTarget(null);
      return true;
    }
    const sent = chat.send(text, { replyTo: replyTarget });
    if (sent) {
      typing.resetTyping();
      setReplyTarget(null);
      if (ownRequest) {
        setRequestSends((current) => ({ request: ownRequest, count: (current.request === ownRequest ? current.count : 0) + 1 }));
      }
    }
    return sent;
  }, [chat, editTarget, ownRequest, replyTarget, typing]);

  // B4: photos. Unsure photos stay blurred until tapped (per chat visit); the viewer pages the album.
  const [revealedImageIds, setRevealedImageIds] = useState(() => new Set());
  const [viewer, setViewer] = useState(null);
  const handleRevealImage = useCallback((imageId) => {
    setRevealedImageIds((current) => (current.has(imageId) ? current : new Set([...current, imageId])));
  }, []);
  const handleOpenImage = useCallback((message, index) => {
    const all = message.images ?? [];
    const images = viewableImages(all);
    const target = all[index];
    const start = Math.max(0, images.findIndex((image) => image.id === target?.id));
    if (!images.length) return;
    const own = message.sender?.id && message.sender.id === currentUserId;
    setViewer({
      messageId: message.id,
      images,
      index: start,
      title: own ? 'Du' : (message.sender?.username ? `@${message.sender.username}` : null),
      subtitle: formatMessageTime(message.createdAt),
      own: Boolean(own),
    });
  }, [currentUserId]);
  const { refreshImages } = chat;
  const handleImageError = useCallback((message) => { void refreshImages(message); }, [refreshImages]);
  const handleSendImages = useCallback((assets, caption) => chat.sendImages(assets, caption), [chat]);
  // B5: voice messages. One player for the app; the next recording of the same sender follows.
  const handleSendVoice = useCallback((recording) => chat.sendVoice(recording), [chat]);
  // B6: GIFs only when the backend has a GIPHY key (otherwise the menu entry stays hidden).
  const gifsEnabled = useGifsEnabled(interactive);
  const handleSendGif = useCallback((item) => chat.sendGif(item), [chat]);
  const { messagesRef: chatMessagesRef, markPlayed } = chat;
  const voicePlayback = useMemo(() => ({
    getNext: (messageId) => nextVoiceInRun(chatMessagesRef.current, messageId),
    onStart: (message) => { void markPlayed(message); },
  }), [chatMessagesRef, markPlayed]);
  useEffect(() => () => stopVoice(), [conversationId]);
  // Fresh links reach an open viewer too.
  const viewerMessage = viewer ? chat.messages.find((item) => item.id === viewer.messageId) : null;
  useEffect(() => {
    if (!viewer || !viewerMessage) return;
    if (viewerMessage.deleted) {
      setViewer(null);
      return;
    }
    const images = viewableImages(viewerMessage.images);
    const changed = images.length !== viewer.images.length || images.some((image, position) => image.url !== viewer.images[position]?.url);
    if (changed) setViewer((current) => (current ? { ...current, images, index: Math.min(current.index, Math.max(images.length - 1, 0)) } : current));
  }, [viewer, viewerMessage]);

  const startReply = useCallback((message) => {
    if (!canAct(message)) return;
    setEditTarget(null);
    setReplyTarget(message);
  }, [canAct]);

  // B2b: pinning (direct chats: both; groups: owner and admins) and @mentions in groups.
  const mayPin = interactive && canPinIn(conversation);
  const mentionNames = useMemo(() => (isGroup
    ? new Set((conversation?.members ?? []).map((member) => member.username?.toLowerCase()).filter(Boolean))
    : null), [conversation?.members, isGroup]);
  const mentionCandidates = useMemo(() => (isGroup
    ? (conversation?.members ?? []).filter((member) => member.id !== currentUserId && member.username)
    : null), [conversation?.members, currentUserId, isGroup]);

  const replyBar = useMemo(() => {
    if (!replyTarget) return null;
    const quote = buildReplyTo(replyTarget);
    const own = replyTarget.sender?.id && replyTarget.sender.id === currentUserId;
    return {
      id: replyTarget.id,
      name: own ? 'dich' : (replyTarget.sender?.username ? `@${replyTarget.sender.username}` : 'Nachricht'),
      preview: replyPreviewText(quote),
    };
  }, [currentUserId, replyTarget]);

  const react = useCallback((message, emoji) => {
    void chat.react(message, emoji);
  }, [chat]);

  const handleDoubleTap = useCallback((message) => {
    // Double tap sets ❤️; it never takes a reaction back (that is the menu's job).
    if (canAct(message) && myReaction(message.reactions) !== '❤️') react(message, '❤️');
  }, [canAct, react]);

  const handleReactionsPress = useCallback((message) => setReactionsMessageId(message.id), []);
  const reactionsMessage = reactionsMessageId ? chat.messages.find((item) => item.id === reactionsMessageId) ?? null : null;

  // Tap on a quote: scroll to the original (loads older pages if needed) and light it up.
  const jumpToMessage = useCallback(async (replyTo) => {
    const found = await chat.findMessage(replyTo.id);
    if (!found) {
      chat.setActionError('Die Nachricht ist nicht mehr verfügbar.');
      return;
    }
    // Let the list render the loaded page first.
    setTimeout(() => {
      const index = chat.messagesRef.current.findIndex((item) => item.id === replyTo.id);
      if (index < 0) return;
      listRef.current?.scrollToIndex({ index, viewPosition: 0.5, animated: true });
      setHighlightId(replyTo.id);
      if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
      highlightTimerRef.current = setTimeout(() => setHighlightId(null), 1600);
    }, 60);
  }, [chat]);
  useEffect(() => () => {
    if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
  }, []);
  const handleScrollToIndexFailed = useCallback(({ index, averageItemLength }) => {
    listRef.current?.scrollToOffset({ offset: index * averageItemLength, animated: false });
    setTimeout(() => listRef.current?.scrollToIndex({ index, viewPosition: 0.5, animated: true }), 120);
  }, []);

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
    setHeldMessage(message);
  }, []);

  // Actions of the "Nachricht halten" sheet. Bearbeiten, Weiterleiten and Anpinnen follow in B2b.
  const heldMine = Boolean(heldMessage && heldMessage.sender?.id === currentUserId);
  const heldActions = useMemo(() => {
    if (!heldMessage) return [];
    const close = () => setHeldMessage(null);
    const list = [];
    if (canAct(heldMessage)) {
      list.push({ key: 'reply', icon: 'arrow-undo-outline', label: 'Antworten', onPress: () => { close(); setEditTarget(null); setReplyTarget(heldMessage); } });
    }
    if (interactive && canEdit(heldMessage, currentUserId)) {
      list.push({ key: 'edit', icon: 'create-outline', label: 'Bearbeiten', onPress: () => { close(); setReplyTarget(null); setEditTarget(heldMessage); } });
    }
    if (live && canForward(heldMessage)) {
      list.push({ key: 'forward', icon: 'arrow-redo-outline', label: 'Weiterleiten', onPress: () => { close(); setForwardTarget(heldMessage); } });
    }
    if (mayPin && canInteract(heldMessage)) {
      const pinned = isPinned(conversation, heldMessage.id);
      list.push({
        key: 'pin',
        icon: pinned ? 'pin' : 'pin-outline',
        label: pinned ? 'Lösen' : 'Anpinnen',
        onPress: () => { close(); void chat.setPinned(heldMessage.id, !pinned); },
      });
    }
    if (heldMessage.body && !['voice', 'gif'].includes(heldMessage.kind) && canCopy()) {
      list.push({ key: 'copy', icon: 'copy-outline', label: 'Kopieren', onPress: () => { close(); void copyText(heldMessage.body); } });
    }
    if (heldMine) {
      list.push({
        key: 'recall',
        icon: 'return-down-back-outline',
        label: 'Zurückrufen',
        onPress: () => {
          close();
          Alert.alert('Nachricht zurückrufen?', 'Die Nachricht wird für alle im Chat entfernt.', [
            { text: 'Abbrechen', style: 'cancel' },
            { text: 'Zurückrufen', style: 'destructive', onPress: () => chat.remove(heldMessage) },
          ]);
        },
      });
    }
    if (live && !conversation?.removed) {
      list.push({
        key: 'hide',
        icon: 'eye-off-outline',
        label: 'Für mich löschen',
        onPress: () => {
          close();
          Alert.alert('Für dich löschen?', 'Die Nachricht verschwindet nur bei dir. Die anderen sehen sie weiter.', [
            { text: 'Abbrechen', style: 'cancel' },
            {
              text: 'Löschen',
              style: 'destructive',
              onPress: () => {
                if (replyTarget?.id === heldMessage.id) setReplyTarget(null);
                void chat.hide(heldMessage);
              },
            },
          ]);
        },
      });
    }
    return list;
  }, [canAct, chat, conversation, currentUserId, heldMessage, heldMine, interactive, live, mayPin, replyTarget?.id]);
  const heldReaction = heldMessage && canAct(heldMessage) ? {
    selected: myReaction(heldMessage.reactions),
    onReact: (emoji) => {
      const message = heldMessage;
      setHeldMessage(null);
      react(message, emoji);
      void rememberEmoji(emoji);
    },
    onMore: () => {
      setPickerMessage(heldMessage);
      setHeldMessage(null);
    },
  } : null;
  const heldFooter = heldMessage && !heldMine ? {
    key: 'report',
    icon: 'flag-outline',
    label: 'Melden',
    destructive: true,
    onPress: () => {
      const message = heldMessage;
      setHeldMessage(null);
      setReportTarget({
        type: 'message',
        id: message.id,
        userId: message.sender?.id ?? null,
        username: message.sender?.username ?? null,
      });
    },
  } : null;

  // ⋮ menu (B3): info, pin, mute, archive and report in one sheet (Alert allows only 3 buttons on Android).
  const openMenu = useCallback(() => {
    if (conversation) setMenuOpen(true);
  }, [conversation]);

  const menuLeading = conversation && !conversation.removed
    ? [{ key: 'info', icon: isGroup ? 'people-outline' : 'person-circle-outline', label: isGroup ? 'Gruppeninfo' : 'Profil ansehen', onPress: () => { setMenuOpen(false); openHeader(); } }]
    : [];
  const menuReport = conversation && (isGroup || conversation.peer?.id)
    ? {
      key: 'report',
      icon: 'flag-outline',
      label: isGroup ? 'Gruppe melden' : 'Melden',
      destructive: true,
      onPress: () => setReportTarget(isGroup
        ? { type: 'conversation', id: conversation.id }
        : { type: 'user', id: conversation.peer?.id, userId: conversation.peer?.id ?? null, username: conversation.peer?.username ?? null }),
    }
    : null;

  const changeChatState = useCallback(async (change) => {
    if (!conversation) return;
    const before = { pinned: conversation.pinned, archived: conversation.archived, pinnedAt: conversation.pinnedAt };
    const next = applyChatState(conversation, change);
    chat.patchConversation({ pinned: next.pinned, archived: next.archived, pinnedAt: next.pinnedAt });
    try {
      await setChatState(conversation.id, change);
      if (next.archived !== before.archived) requestInboxRefresh();
    } catch (err) {
      chat.patchConversation(before);
      chat.setActionError(getCommunityErrorMessage(err, 'Das hat nicht geklappt. Bitte versuch es noch einmal.'));
    }
  }, [chat, conversation]);

  const muteChat = useCallback(async (optionKey) => {
    if (!conversation) return;
    const before = { muted: conversation.muted, mutedUntil: conversation.mutedUntil, notifyLevel: conversation.notifyLevel };
    const mutedUntil = optionKey ? mutedUntilFor(optionKey) : null;
    chat.patchConversation({ muted: Boolean(mutedUntil), mutedUntil: mutedUntil === 'forever' ? 'infinity' : mutedUntil, notifyLevel: mutedUntil ? 'off' : 'all' });
    try {
      await setConversationMute(conversation.id, mutedUntil);
    } catch (err) {
      chat.patchConversation(before);
      chat.setActionError(getCommunityErrorMessage(err, 'Stummschalten hat nicht geklappt.'));
    }
  }, [chat, conversation]);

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

  // Messages carry no picture; the chat details do (peer and group members).
  const avatarsById = useMemo(() => {
    const map = new Map();
    if (conversation?.peer?.id) map.set(conversation.peer.id, conversation.peer.avatarUrl);
    (conversation?.members ?? []).forEach((member) => map.set(member.id, member.avatarUrl));
    return map;
  }, [conversation]);

  const handleAvatarPress = useCallback((message) => {
    if (message.sender?.id) router.push(`/user/${message.sender.id}`);
  }, []);

  const lastReadByOthersAt = status.lastReadByOthersAt;
  const renderItem = useCallback(({ item, index }) => {
    const mine = item.status !== 'sent' || (currentUserId && item.sender?.id === currentUserId);
    const run = runPosition(chat.messages, index);
    const receipt = mine ? messageReceipt(item, lastReadByOthersAt) : null;
    return (
      <View>
        {startsNewDay(chat.messages, index) ? (
          <View style={styles.dayRow} accessibilityRole="header">
            <View style={styles.dayLine} />
            <Text style={styles.dayText}>{formatDayLabel(item.createdAt)}</Text>
            <View style={styles.dayLine} />
          </View>
        ) : null}
        <SwipeToReply enabled={canAct(item)} onReply={() => startReply(item)}>
        <MessageBubble
          message={item}
          mine={Boolean(mine)}
          showSender={isGroup}
          showName={run.first}
          showAvatar={run.last}
          systemText={item.kind === 'system' ? formatSystemEvent(item.systemEvent, currentUserId) : null}
          onPressChallenge={openChallenge}
          onLongPress={handleLongPress}
          onPressFailed={handleFailedPress}
          onPressVideo={handleVideoPress}
          onPressPost={handlePostPress}
          onPressStory={handleStoryPress}
          onPressAvatar={handleAvatarPress}
          avatarUrl={item.sender?.id ? avatarsById.get(item.sender.id) ?? null : null}
          receipt={receipt}
          readLabel={item.id === readLabelId && receipt === 'read'}
          currentUserId={currentUserId}
          highlighted={item.id === highlightId}
          onPressQuote={jumpToMessage}
          onPressReactions={handleReactionsPress}
          onDoubleTap={canAct(item) ? handleDoubleTap : undefined}
          mentionNames={mentionNames}
          revealedImageIds={revealedImageIds}
          onOpenImage={handleOpenImage}
          onRevealImage={handleRevealImage}
          onImageError={handleImageError}
          voicePlayback={voicePlayback}
        />
        </SwipeToReply>
      </View>
    );
  }, [openChallenge, avatarsById, canAct, chat.messages, currentUserId, handleAvatarPress, handleDoubleTap, handleFailedPress, handleLongPress, handlePostPress, handleReactionsPress, handleStoryPress, handleVideoPress, highlightId, isGroup, jumpToMessage, lastReadByOthersAt, mentionNames, readLabelId, startReply, revealedImageIds, handleOpenImage, handleRevealImage, handleImageError, voicePlayback]);

  // Newest at the bottom of the inverted list: shown as its header.
  const typingUserId = typingUserIds[0] ?? null;
  const typingName = typingUserId
    ? (conversation?.members ?? []).find((member) => member.id === typingUserId)?.username
      ?? (conversation?.peer?.id === typingUserId ? conversation.peer.username : null)
    : null;
  const typingHeader = typingUserId ? (
    <TypingIndicator
      avatarUrl={avatarsById.get(typingUserId) ?? null}
      username={typingName}
      label={typingName ? `${typingName} schreibt …` : 'Schreibt …'}
    />
  ) : null;

  return (
    <SafeAreaView style={communityStyles.screen} edges={['top', 'bottom']}>
      <Stack.Screen options={{ animation: 'slide_from_right', gestureEnabled: true }} />
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={s(10)} style={styles.backButton} accessibilityLabel="Zurück">
          <Ionicons name="chevron-back" size={s(30)} color={COLORS.gold} />
        </Pressable>
        {conversation ? (
          <Pressable onPress={openHeader} style={styles.headerInfo} accessibilityRole="button" accessibilityLabel={isGroup ? 'Gruppeninfo öffnen' : 'Profil öffnen'}>
            <RingedAvatar
              uri={isGroup ? conversation.groupAvatarUrl : conversation.peer?.avatarUrl}
              username={conversation.peer?.username}
              group={isGroup}
              groupTitle={getConversationTitle(conversation)}
              size={s(48)}
              onPress={openHeader}
              online={activity.online}
            />
            <View style={styles.headerText}>
              <Text style={styles.headerTitle} numberOfLines={1}>
                {isGroup ? getConversationTitle(conversation) : (conversation.peer?.username ?? 'Unbekannt')}
              </Text>
              <Text
                style={[styles.headerSubtitle, !isGroup && typingUserId ? styles.headerTyping : !isGroup && activity.online ? styles.headerOnline : null]}
                numberOfLines={1}
              >
                {isGroup
                  ? `${conversation.memberCount} Mitglieder`
                  : typingUserId ? 'schreibt …'
                    : activity.text ?? (conversation.peer?.username ? `@${conversation.peer.username}` : '')}
              </Text>
            </View>
          </Pressable>
        ) : <View style={styles.headerInfo} />}
        {conversation ? (
          <Pressable onPress={openMenu} hitSlop={s(10)} style={styles.menuButton} accessibilityRole="button" accessibilityLabel="Weitere Optionen">
            <Ionicons name="ellipsis-vertical" size={s(24)} color={COLORS.gold} />
          </Pressable>
        ) : null}
      </View>

      {conversation && !conversation.removed ? (
        <PinnedBar
          pins={conversation.pinnedMessages}
          currentUserId={currentUserId}
          onJump={(pin) => { void jumpToMessage({ id: pin.messageId }); }}
          onUnpin={mayPin ? (pin) => { void chat.setPinned(pin.messageId, false); } : null}
        />
      ) : null}
      {linkedChallenge && isGroup && !conversation?.removed ? (
        <ChallengeChatBar challenge={linkedChallenge} onPress={() => openChallenge(linkedChallenge.id)} />
      ) : null}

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
            ref={listRef}
            inverted
            onScrollToIndexFailed={handleScrollToIndexFailed}
            data={chat.messages}
            keyExtractor={(item) => item.id}
            renderItem={renderItem}
            onEndReached={chat.loadOlder}
            onEndReachedThreshold={0.3}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            contentContainerStyle={styles.listContent}
            ListHeaderComponent={typingHeader}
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
            {requestHint ? (
              <View style={styles.requestHint} accessibilityRole="text">
                <Ionicons name="paper-plane-outline" size={s(15)} color={COLORS.softGold} />
                <Text style={styles.requestHintText}>{requestHint}</Text>
              </View>
            ) : null}
            <ChatComposer
              onSend={handleSend}
              onTyping={typing.notifyTyping}
              onSchedule={ownRequest ? null : scheduled.schedule}
              disabledReason={disabledReason}
              placeholder={isGroup ? 'Nachricht an die Gruppe …' : 'Nachricht …'}
              replyTo={replyBar}
              onCancelReply={() => setReplyTarget(null)}
              editing={editTarget ? { id: editTarget.id, text: (editTarget.kind === 'image' ? editTarget.caption : editTarget.body) ?? '' } : null}
              onCancelEdit={() => setEditTarget(null)}
              mentionCandidates={mentionCandidates}
              onSendImages={interactive ? handleSendImages : null}
              onSendVoice={interactive ? handleSendVoice : null}
              onSendGif={interactive && gifsEnabled ? handleSendGif : null}
              recipientLabel={isGroup ? getConversationTitle(conversation) : (conversation.peer?.username ? `@${conversation.peer.username}` : null)}
            />
          </>
        ) : null}
      </KeyboardAvoidingView>
      <MessageActionSheet
        message={heldMessage}
        mine={heldMine}
        actions={heldActions}
        footerAction={heldFooter}
        reaction={heldReaction}
        onClose={() => setHeldMessage(null)}
      />
      <ChatImageViewer
        viewer={viewer}
        revealedIds={viewer?.own ? new Set(viewer.images.map((image) => image.id)) : revealedImageIds}
        onReveal={handleRevealImage}
        onClose={() => setViewer(null)}
        onImageError={viewerMessage ? () => handleImageError(viewerMessage) : undefined}
      />
      <ForwardSheet conversationId={conversationId} message={forwardTarget} onClose={() => setForwardTarget(null)} />
      <EmojiPicker
        visible={Boolean(pickerMessage)}
        selected={pickerMessage ? myReaction(pickerMessage.reactions) : null}
        onSelect={(emoji) => {
          const message = pickerMessage;
          setPickerMessage(null);
          if (message) react(message, emoji);
          void rememberEmoji(emoji);
        }}
        onClose={() => setPickerMessage(null)}
      />
      {reactionsMessage ? (
        <ReactionsSheet
          conversationId={conversationId}
          message={reactionsMessage}
          onRemoveMine={() => {
            const mineEmoji = myReaction(reactionsMessage.reactions);
            if (mineEmoji) react(reactionsMessage, mineEmoji);
          }}
          onClose={() => setReactionsMessageId(null)}
        />
      ) : null}
      {menuOpen ? (
        <ChatActionSheet
          conversation={conversation}
          onClose={() => setMenuOpen(false)}
          onPin={(pinned) => changeChatState({ pinned })}
          onMute={muteChat}
          onArchive={(archived) => changeChatState({ archived })}
          leadingActions={menuLeading}
          footerAction={menuReport}
        />
      ) : null}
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
    paddingHorizontal: s(10),
    paddingTop: sv(4),
    paddingBottom: sv(10),
  },
  backButton: {
    padding: s(4),
  },
  headerInfo: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: s(6),
  },
  headerText: {
    flex: 1,
    marginLeft: s(12),
  },
  headerTitle: {
    color: '#F7F1E8',
    fontSize: sf(21),
    fontWeight: '700',
  },
  headerSubtitle: {
    color: '#B8B0BE',
    fontSize: sf(14),
    marginTop: sv(2),
  },
  headerOnline: {
    color: '#7FE3A8',
  },
  headerTyping: {
    color: COLORS.softGold,
    fontStyle: 'italic',
  },
  menuButton: {
    padding: s(6),
  },
  dayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: s(40),
    marginTop: sv(14),
    marginBottom: sv(4),
  },
  dayLine: {
    flex: 1,
    height: 1,
    backgroundColor: 'rgba(231,201,138,0.22)',
  },
  dayText: {
    color: '#D9D2DE',
    fontSize: sf(14),
    marginHorizontal: s(14),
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
  requestHint: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: s(8),
    marginHorizontal: s(12),
    marginBottom: sv(6),
    paddingHorizontal: s(12),
    paddingVertical: sv(8),
    borderRadius: s(14),
    backgroundColor: 'rgba(212, 175, 55, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.22)',
  },
  requestHintText: {
    flex: 1,
    color: COLORS.textSecondary,
    fontSize: sf(12.5),
    lineHeight: sf(17),
  },
});
