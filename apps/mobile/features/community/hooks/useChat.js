import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { logger } from '../../../lib/logger';
import { supabase } from '../../../services/supabaseClient';
import { createClientMessageId } from '../services/clientMessageId';
import {
  deleteMessage as deleteMessageRequest,
  getConversation,
  getMessageChanges,
  editMessage,
  getMessages,
  hideMessageForMe,
  pinMessage,
  unpinMessage,
  markConversationRead,
  removeMessageReaction,
  markVoicePlayed,
  sendGifMessage,
  sendImageMessage,
  sendTextMessage,
  sendVoiceMessage,
  setMessageReaction,
} from '../services/conversationApi';
import { deleteMediaUpload } from '../../social/services/postApi';
import { uploadImage } from '../../social/services/mediaUpload';
import { blockedNotice, localImages, uploadAlbum } from '../utils/chatImages';
import { uploadVoiceRecording } from '../services/chatVoiceUpload';
import { voicePreviewText } from '../utils/chatVoice';
import { gifPreviewText } from '../utils/chatGifs';
import { emitInboxChanged } from '../services/inboxStore';
import { getCommunityErrorMessage } from '../utils/communityErrors';
import {
  applyMessageDeletion,
  createOptimisticMessage,
  markMessageStatus,
  mergeMessages,
  newestConfirmedMessage,
  oldestConfirmedMessage,
} from '../utils/messageMerge';
import { applyEdit, applyMessageChanges, applyReaction, buildReplyTo } from '../utils/messageActions';
import { useMountedRef } from './useMountedRef';

const PAGE_SIZE = 30;
const CATCH_UP_MAX_PAGES = 5;
const REALTIME_DEBOUNCE_MS = 150;
const FALLBACK_POLL_MS = 20_000;
const MARK_READ_DEBOUNCE_MS = 1_000;
const CHANGES_MAX_PAGES = 3;
const FIND_MAX_PAGES = 5;
const CONVERSATION_REFRESH_CODES = new Set(['NOT_FRIENDS', 'USER_BLOCKED', 'CONVERSATION_NOT_FOUND']);
const IMAGE_REFRESH_MIN_MS = 30_000;

/**
 * Chat state for one conversation. Realtime is only a hint: every change is loaded
 * through the backend (catch-up after the newest cursor), so nothing is missed on reconnect.
 */
export function useChat(conversationId, { currentUserId, active = true, onMarkedRead } = {}) {
  const mountedRef = useMountedRef();
  const messagesRef = useRef([]);
  const localOrderRef = useRef(0);
  const catchUpRunningRef = useRef(false);
  const catchUpQueuedRef = useRef(false);
  const realtimeTimeoutRef = useRef(null);
  const markReadTimeoutRef = useRef(null);
  const lastReadIdRef = useRef(null);
  const activeRef = useRef(active);
  const changesCursorRef = useRef(null);
  const changesRunningRef = useRef(false);
  const changesTimeoutRef = useRef(null);
  // B4: photo albums being uploaded / sent, by client message id (kept for retries).
  const imageJobsRef = useRef(new Map());
  const imageRefreshRef = useRef(new Map());
  // B5: recordings being uploaded / sent, by client message id (kept for retries).
  const voiceJobsRef = useRef(new Map());
  const onMarkedReadRef = useRef(onMarkedRead);
  onMarkedReadRef.current = onMarkedRead;

  const [conversation, setConversation] = useState(null);
  const [messages, setMessagesState] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [hasOlder, setHasOlder] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);

  activeRef.current = active;

  const setMessages = useCallback((updater) => {
    const next = typeof updater === 'function' ? updater(messagesRef.current) : updater;
    messagesRef.current = next;
    setMessagesState(next);
  }, []);

  const refreshConversation = useCallback(async () => {
    try {
      const next = await getConversation(conversationId);
      if (mountedRef.current) setConversation(next);
      return next;
    } catch (error) {
      if (mountedRef.current && error?.code === 'CONVERSATION_NOT_FOUND') {
        setConversation((current) => (current ? { ...current, canSend: false, removed: true } : current));
      }
      return null;
    }
  }, [conversationId, mountedRef]);

  const loadInitial = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [nextConversation, page] = await Promise.all([
        getConversation(conversationId),
        getMessages(conversationId, { limit: PAGE_SIZE }),
      ]);
      if (!mountedRef.current) return;
      setConversation(nextConversation);
      setMessages((current) => mergeMessages(current, page.messages));
      setHasOlder(Boolean(page.nextCursor));
      changesCursorRef.current = page.changesCursor ?? null;
    } catch (error) {
      if (!mountedRef.current) return;
      logger.debug('[Chat] Initial load failed:', error?.code ?? 'UNKNOWN');
      setLoadError(getCommunityErrorMessage(error, 'Chat konnte nicht geladen werden.'));
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [conversationId, mountedRef, setMessages]);

  const catchUp = useCallback(async () => {
    if (catchUpRunningRef.current) {
      catchUpQueuedRef.current = true;
      return;
    }
    catchUpRunningRef.current = true;

    try {
      do {
        catchUpQueuedRef.current = false;
        const newest = newestConfirmedMessage(messagesRef.current);
        if (!newest) {
          const page = await getMessages(conversationId, { limit: PAGE_SIZE });
          if (!mountedRef.current) return;
          setMessages((current) => mergeMessages(current, page.messages));
          setHasOlder(Boolean(page.nextCursor));
          continue;
        }

        let cursor = newest.cursor;
        for (let pageIndex = 0; pageIndex < CATCH_UP_MAX_PAGES && cursor; pageIndex += 1) {
          const page = await getMessages(conversationId, { after: cursor, limit: PAGE_SIZE });
          if (!mountedRef.current) return;
          if (page.messages.length) setMessages((current) => mergeMessages(current, page.messages));
          cursor = page.nextCursor;
        }
      } while (catchUpQueuedRef.current && mountedRef.current);
    } catch (error) {
      logger.debug('[Chat] Catch-up failed:', error?.code ?? 'UNKNOWN');
      if (CONVERSATION_REFRESH_CODES.has(error?.code)) void refreshConversation();
    } finally {
      catchUpRunningRef.current = false;
    }
  }, [conversationId, mountedRef, refreshConversation, setMessages]);

  // B2a: recalls and reactions on loaded messages (older backends send no cursor: skipped).
  const syncChanges = useCallback(async () => {
    if (!changesCursorRef.current || changesRunningRef.current) return;
    changesRunningRef.current = true;
    try {
      for (let pageIndex = 0; pageIndex < CHANGES_MAX_PAGES; pageIndex += 1) {
        const result = await getMessageChanges(conversationId, changesCursorRef.current);
        if (!mountedRef.current) return;
        if (result.changesCursor) changesCursorRef.current = result.changesCursor;
        if (result.messages.length) setMessages((current) => applyMessageChanges(current, result.messages));
        // B2b: the pin bar comes with every changes page.
        if (result.pinnedMessages) setConversation((current) => (current ? { ...current, pinnedMessages: result.pinnedMessages } : current));
        if (!result.hasMore) break;
      }
    } catch (error) {
      logger.debug('[Chat] Changes failed:', error?.code ?? 'UNKNOWN');
    } finally {
      changesRunningRef.current = false;
    }
  }, [conversationId, mountedRef, setMessages]);

  const scheduleChanges = useCallback(() => {
    if (changesTimeoutRef.current) clearTimeout(changesTimeoutRef.current);
    changesTimeoutRef.current = setTimeout(() => {
      changesTimeoutRef.current = null;
      void syncChanges();
    }, REALTIME_DEBOUNCE_MS);
  }, [syncChanges]);

  const loadOlder = useCallback(async () => {
    if (!hasOlder || loadingOlder) return;
    const oldest = oldestConfirmedMessage(messagesRef.current);
    if (!oldest) return;
    setLoadingOlder(true);
    try {
      const page = await getMessages(conversationId, { before: oldest.cursor, limit: PAGE_SIZE });
      if (!mountedRef.current) return;
      setMessages((current) => mergeMessages(current, page.messages));
      setHasOlder(Boolean(page.nextCursor));
    } catch (error) {
      if (mountedRef.current) setActionError(getCommunityErrorMessage(error, 'Ältere Nachrichten konnten nicht geladen werden.'));
    } finally {
      if (mountedRef.current) setLoadingOlder(false);
    }
  }, [conversationId, hasOlder, loadingOlder, mountedRef, setMessages]);

  const deliver = useCallback(async (clientMessageId, body, replyToId = null) => {
    try {
      const message = await sendTextMessage(conversationId, { clientMessageId, body, replyToId });
      if (!mountedRef.current) return;
      setMessages((current) => mergeMessages(current, [message]));
      emitInboxChanged();
    } catch (error) {
      if (!mountedRef.current) return;
      setMessages((current) => markMessageStatus(current, clientMessageId, 'failed'));
      setActionError(getCommunityErrorMessage(error, 'Nachricht konnte nicht gesendet werden.'));
      if (CONVERSATION_REFRESH_CODES.has(error?.code)) void refreshConversation();
    }
  }, [conversationId, mountedRef, refreshConversation, setMessages]);

  const send = useCallback((text, { replyTo = null } = {}) => {
    const body = typeof text === 'string' ? text.trim() : '';
    if (!body) return false;
    const clientMessageId = createClientMessageId();
    localOrderRef.current += 1;
    const optimistic = createOptimisticMessage({
      clientMessageId,
      body,
      sender: currentUserId ? { id: currentUserId, username: null } : null,
      localOrder: localOrderRef.current,
      replyTo: replyTo ? buildReplyTo(replyTo) : null,
    });
    setActionError(null);
    setMessages((current) => mergeMessages(current, [optimistic]));
    void deliver(clientMessageId, body, replyTo?.id ?? null);
    return true;
  }, [currentUserId, deliver, setMessages]);

  const patchLocal = useCallback((clientMessageId, patch) => {
    if (!mountedRef.current) return;
    setMessages((current) => current.map((item) => (
      item.clientMessageId === clientMessageId && item.status !== 'sent' ? { ...item, ...patch } : item
    )));
  }, [mountedRef, setMessages]);

  // B4: upload (3 at a time, AI check on the server) → send the album. Keeps running when the
  // chat is closed meanwhile, so the photos still arrive.
  const deliverImages = useCallback(async (clientMessageId) => {
    const job = imageJobsRef.current.get(clientMessageId);
    if (!job) return;
    try {
      const result = await uploadAlbum(job.assets, {
        uploadOne: (asset) => uploadImage(asset, { purpose: 'chat' }),
        done: job.done,
        blocked: job.blocked,
        onProgress: (upload) => patchLocal(clientMessageId, { upload }),
      });
      const notice = blockedNotice(result.blockedCount, job.assets.length);
      if (!result.uploadIds.length) {
        imageJobsRef.current.delete(clientMessageId);
        if (mountedRef.current) {
          setMessages((current) => current.filter((item) => item.clientMessageId !== clientMessageId || item.status === 'sent'));
          setActionError(notice);
        }
        return;
      }
      if (result.blockedCount) {
        patchLocal(clientMessageId, { images: localImages(result.keptIndexes.map((index) => job.assets[index])) });
      }
      const message = await sendImageMessage(conversationId, { clientMessageId, uploadIds: result.uploadIds, caption: job.caption });
      imageJobsRef.current.delete(clientMessageId);
      emitInboxChanged();
      if (!mountedRef.current) return;
      setMessages((current) => mergeMessages(current, [message]));
      if (notice) setActionError(notice);
    } catch (error) {
      // A photo that can no longer be used (expired, already sent) is uploaded again on retry.
      if (error?.code === 'CHAT_IMAGE_UNUSABLE') job.done.clear();
      if (!mountedRef.current) return;
      setMessages((current) => markMessageStatus(current, clientMessageId, 'failed'));
      setActionError(getCommunityErrorMessage(error, 'Fotos konnten nicht gesendet werden.'));
      if (CONVERSATION_REFRESH_CODES.has(error?.code)) void refreshConversation();
    }
  }, [conversationId, mountedRef, patchLocal, refreshConversation, setMessages]);

  /** B4: send 1–10 photos as one album message; shown at once with upload progress. */
  const sendImages = useCallback((assets, caption = '') => {
    const list = Array.isArray(assets) ? assets.filter((asset) => asset?.uri).slice(0, 10) : [];
    if (!list.length) return false;
    const clientMessageId = createClientMessageId();
    const text = typeof caption === 'string' ? caption.trim() : '';
    localOrderRef.current += 1;
    const optimistic = {
      ...createOptimisticMessage({
        clientMessageId,
        body: text || null,
        sender: currentUserId ? { id: currentUserId, username: null } : null,
        localOrder: localOrderRef.current,
      }),
      kind: 'image',
      caption: text || null,
      images: localImages(list),
      upload: { done: 0, total: list.length },
    };
    imageJobsRef.current.set(clientMessageId, { assets: list, caption: text, done: new Map(), blocked: new Set() });
    setActionError(null);
    setMessages((current) => mergeMessages(current, [optimistic]));
    void deliverImages(clientMessageId);
    return true;
  }, [currentUserId, deliverImages, setMessages]);

  // B5: upload the recording (unless done) → send. Keeps running when the chat is closed.
  const deliverVoice = useCallback(async (clientMessageId) => {
    const job = voiceJobsRef.current.get(clientMessageId);
    if (!job) return;
    try {
      if (!job.uploadId) {
        const upload = await uploadVoiceRecording(job.uri);
        job.uploadId = upload.id;
      }
      const message = await sendVoiceMessage(conversationId, { clientMessageId, uploadId: job.uploadId, waveform: job.waveform });
      voiceJobsRef.current.delete(clientMessageId);
      emitInboxChanged();
      if (!mountedRef.current) return;
      setMessages((current) => mergeMessages(current, [message]));
    } catch (error) {
      // An upload that can no longer be used (expired, already sent) is uploaded again on retry.
      if (error?.code === 'CHAT_VOICE_UNUSABLE') job.uploadId = null;
      if (!mountedRef.current) return;
      setMessages((current) => markMessageStatus(current, clientMessageId, 'failed'));
      setActionError(getCommunityErrorMessage(error, 'Sprachnachricht konnte nicht gesendet werden.'));
      if (CONVERSATION_REFRESH_CODES.has(error?.code)) void refreshConversation();
    }
  }, [conversationId, mountedRef, refreshConversation, setMessages]);

  /** B5: send a recording { uri, durationMs, waveform }; shown at once and playable locally. */
  const sendVoice = useCallback((recording) => {
    if (!recording?.uri || !(recording.durationMs > 0)) return false;
    const clientMessageId = createClientMessageId();
    const waveform = Array.isArray(recording.waveform) ? recording.waveform : [];
    localOrderRef.current += 1;
    const optimistic = {
      ...createOptimisticMessage({
        clientMessageId,
        body: voicePreviewText(recording.durationMs),
        sender: currentUserId ? { id: currentUserId, username: null } : null,
        localOrder: localOrderRef.current,
      }),
      kind: 'voice',
      voice: { id: null, url: recording.uri, durationMs: recording.durationMs, waveform, played: false },
    };
    voiceJobsRef.current.set(clientMessageId, { uri: recording.uri, waveform, uploadId: null });
    setActionError(null);
    setMessages((current) => mergeMessages(current, [optimistic]));
    void deliverVoice(clientMessageId);
    return true;
  }, [currentUserId, deliverVoice, setMessages]);

  // B6: GIFs need no upload; the backend loads the item from GIPHY by its id.
  const deliverGif = useCallback(async (clientMessageId, gifId) => {
    try {
      const message = await sendGifMessage(conversationId, { clientMessageId, gifId });
      emitInboxChanged();
      if (!mountedRef.current) return;
      setMessages((current) => mergeMessages(current, [message]));
    } catch (error) {
      if (!mountedRef.current) return;
      setMessages((current) => markMessageStatus(current, clientMessageId, 'failed'));
      setActionError(getCommunityErrorMessage(error, 'GIF konnte nicht gesendet werden.'));
      if (CONVERSATION_REFRESH_CODES.has(error?.code)) void refreshConversation();
    }
  }, [conversationId, mountedRef, refreshConversation, setMessages]);

  /** B6: send a GIF or sticker chosen in the picker; shown at once. */
  const sendGif = useCallback((item) => {
    if (!item?.id || !item?.url) return false;
    const clientMessageId = createClientMessageId();
    localOrderRef.current += 1;
    const optimistic = {
      ...createOptimisticMessage({
        clientMessageId,
        body: gifPreviewText(item.type),
        sender: currentUserId ? { id: currentUserId, username: null } : null,
        localOrder: localOrderRef.current,
      }),
      kind: 'gif',
      gif: item,
    };
    setActionError(null);
    setMessages((current) => mergeMessages(current, [optimistic]));
    void deliverGif(clientMessageId, item.id);
    return true;
  }, [currentUserId, deliverGif, setMessages]);

  /** B5: a received voice message started playing ("angehört"); shown at once. */
  const markPlayed = useCallback(async (message) => {
    if (!message?.id || message.status !== 'sent' || message.kind !== 'voice') return;
    if (!currentUserId || message.sender?.id === currentUserId || message.voice?.played) return;
    setMessages((current) => current.map((item) => (
      item.id === message.id && item.voice ? { ...item, voice: { ...item.voice, played: true } } : item
    )));
    try {
      await markVoicePlayed(conversationId, message.id);
    } catch (error) {
      logger.debug('[Chat] Mark played failed:', error?.code ?? 'UNKNOWN');
    }
  }, [conversationId, currentUserId, setMessages]);

  /**
   * B4: photo links live 15 minutes. When one fails to load, the page around the message is
   * loaded again (fresh links); at most every 30 seconds per message.
   */
  const refreshImages = useCallback(async (message) => {
    if (!message?.id || message.status !== 'sent') return;
    const last = imageRefreshRef.current.get(message.id) ?? 0;
    if (Date.now() - last < IMAGE_REFRESH_MIN_MS) return;
    imageRefreshRef.current.set(message.id, Date.now());
    const list = messagesRef.current;
    const index = list.findIndex((item) => item.id === message.id);
    let newer = null;
    for (let position = index - 1; position >= 0; position -= 1) {
      if (list[position].status === 'sent' && list[position].cursor) {
        newer = list[position];
        break;
      }
    }
    try {
      const page = await getMessages(conversationId, newer ? { before: newer.cursor, limit: PAGE_SIZE } : { limit: PAGE_SIZE });
      if (mountedRef.current) setMessages((current) => applyMessageChanges(current, page.messages));
    } catch (error) {
      logger.debug('[Chat] Image refresh failed:', error?.code ?? 'UNKNOWN');
    }
  }, [conversationId, mountedRef, setMessages]);

  const retry = useCallback((message) => {
    if (!message?.clientMessageId || message.status !== 'failed') return;
    setActionError(null);
    setMessages((current) => markMessageStatus(current, message.clientMessageId, 'pending'));
    if (message.kind === 'image') {
      if (imageJobsRef.current.has(message.clientMessageId)) void deliverImages(message.clientMessageId);
      else setMessages((current) => markMessageStatus(current, message.clientMessageId, 'failed'));
      return;
    }
    if (message.kind === 'voice') {
      if (voiceJobsRef.current.has(message.clientMessageId)) void deliverVoice(message.clientMessageId);
      else setMessages((current) => markMessageStatus(current, message.clientMessageId, 'failed'));
      return;
    }
    if (message.kind === 'gif') {
      if (message.gif?.id) void deliverGif(message.clientMessageId, message.gif.id);
      else setMessages((current) => markMessageStatus(current, message.clientMessageId, 'failed'));
      return;
    }
    // Same client id: the backend stores the message at most once.
    void deliver(message.clientMessageId, message.body, message.replyTo?.id ?? null);
  }, [deliver, deliverGif, deliverImages, deliverVoice, setMessages]);

  const discard = useCallback((message) => {
    setMessages((current) => current.filter((item) => item.id !== message.id));
    // B4: uploads of a discarded album are deleted right away (otherwise they expire).
    const job = message?.clientMessageId ? imageJobsRef.current.get(message.clientMessageId) : null;
    if (job) {
      imageJobsRef.current.delete(message.clientMessageId);
      for (const uploadId of job.done.values()) void deleteMediaUpload(uploadId).catch(() => null);
    }
    const voiceJob = message?.clientMessageId ? voiceJobsRef.current.get(message.clientMessageId) : null;
    if (voiceJob) {
      voiceJobsRef.current.delete(message.clientMessageId);
      if (voiceJob.uploadId) void deleteMediaUpload(voiceJob.uploadId).catch(() => null);
    }
  }, [setMessages]);

  const remove = useCallback(async (message) => {
    if (!message?.id || message.status !== 'sent') return;
    try {
      await deleteMessageRequest(conversationId, message.id);
      if (mountedRef.current) setMessages((current) => applyMessageDeletion(current, message.id));
      emitInboxChanged();
    } catch (error) {
      if (mountedRef.current) setActionError(getCommunityErrorMessage(error, 'Nachricht konnte nicht gelöscht werden.'));
    }
  }, [conversationId, mountedRef, setMessages]);

  // B2a: one reaction per person; the same emoji again removes it. Optimistic.
  const react = useCallback(async (message, emoji) => {
    if (!message?.id || !emoji) return;
    // The sheet may hold an older copy; work on the loaded one.
    const loaded = messagesRef.current.find((item) => item.id === message.id) ?? message;
    if (loaded.status !== 'sent' || loaded.deleted) return;
    const previous = loaded.reactions ?? [];
    const next = applyReaction(previous, emoji);
    const patch = (reactions) => setMessages((current) => current.map((item) => (item.id === message.id ? { ...item, reactions } : item)));
    patch(next.reactions);
    try {
      if (next.emoji) await setMessageReaction(conversationId, message.id, next.emoji);
      else await removeMessageReaction(conversationId, message.id);
    } catch (error) {
      if (!mountedRef.current) return;
      patch(previous);
      setActionError(getCommunityErrorMessage(error, 'Reaktion konnte nicht gespeichert werden.'));
    }
  }, [conversationId, mountedRef, setMessages]);

  // B2a: "Für mich löschen". Gone at once; put back when the backend refuses.
  const hide = useCallback(async (message) => {
    if (!message?.id || message.status !== 'sent') return;
    setMessages((current) => current.filter((item) => item.id !== message.id));
    try {
      await hideMessageForMe(conversationId, message.id);
      emitInboxChanged();
    } catch (error) {
      if (!mountedRef.current) return;
      setMessages((current) => mergeMessages(current, [message]));
      setActionError(getCommunityErrorMessage(error, 'Nachricht konnte nicht gelöscht werden.'));
    }
  }, [conversationId, mountedRef, setMessages]);

  // B2b: edit an own text message (15 minutes). Optimistic; the old text comes back on failure.
  const edit = useCallback(async (message, text) => {
    const body = typeof text === 'string' ? text.trim() : '';
    const loaded = messagesRef.current.find((item) => item.id === message?.id);
    // B4: on photos the text is the caption (the body would be "📷 Foto" without one).
    const before = loaded?.kind === 'image' ? (loaded.caption ?? '') : loaded?.body;
    if (!loaded || !body || body === before) return true;
    setMessages((current) => applyEdit(current, loaded.id, body));
    try {
      const saved = await editMessage(conversationId, loaded.id, body);
      if (mountedRef.current) setMessages((current) => applyMessageChanges(current, [saved]));
      emitInboxChanged();
      return true;
    } catch (error) {
      if (!mountedRef.current) return false;
      setMessages((current) => current.map((item) => (item.id === loaded.id ? { ...item, body: loaded.body, caption: loaded.caption ?? null, edited: loaded.edited } : item)));
      setActionError(getCommunityErrorMessage(error, 'Nachricht konnte nicht bearbeitet werden.'));
      return false;
    }
  }, [conversationId, mountedRef, setMessages]);

  // B2b: pin / unpin; the backend answers with the new pin bar.
  const setPinned = useCallback(async (messageId, pinned) => {
    try {
      const pins = pinned ? await pinMessage(conversationId, messageId) : await unpinMessage(conversationId, messageId);
      if (mountedRef.current) setConversation((current) => (current ? { ...current, pinnedMessages: pins } : current));
    } catch (error) {
      if (mountedRef.current) {
        setActionError(getCommunityErrorMessage(error, pinned ? 'Nachricht konnte nicht angepinnt werden.' : 'Nachricht konnte nicht gelöst werden.'));
      }
    }
  }, [conversationId, mountedRef]);

  /** Loads older pages until the message is there (for jumping to a quote). */
  const findMessage = useCallback(async (messageId) => {
    if (messagesRef.current.some((item) => item.id === messageId)) return true;
    for (let pageIndex = 0; pageIndex < FIND_MAX_PAGES; pageIndex += 1) {
      const oldest = oldestConfirmedMessage(messagesRef.current);
      if (!oldest) return false;
      try {
        const page = await getMessages(conversationId, { before: oldest.cursor, limit: PAGE_SIZE });
        if (!mountedRef.current) return false;
        setMessages((current) => mergeMessages(current, page.messages));
        setHasOlder(Boolean(page.nextCursor));
        if (page.messages.some((item) => item.id === messageId)) return true;
        if (!page.nextCursor) return false;
      } catch {
        return false;
      }
    }
    return false;
  }, [conversationId, mountedRef, setMessages]);

  useEffect(() => {
    messagesRef.current = [];
    setMessagesState([]);
    setConversation(null);
    lastReadIdRef.current = null;
    changesCursorRef.current = null;
    void loadInitial();
  }, [loadInitial]);

  // Realtime hint + reconnect catch-up.
  useEffect(() => {
    if (!conversationId) return undefined;
    let hadError = false;
    const filter = `conversation_id=eq.${conversationId}`;

    const scheduleCatchUp = () => {
      if (realtimeTimeoutRef.current) clearTimeout(realtimeTimeoutRef.current);
      realtimeTimeoutRef.current = setTimeout(() => {
        realtimeTimeoutRef.current = null;
        void catchUp();
      }, REALTIME_DEBOUNCE_MS);
    };

    const channel = supabase
      .channel(`community-conversation:${conversationId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter }, (payload) => {
        if (payload?.new?.kind === 'system') void refreshConversation();
        scheduleCatchUp();
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'messages', filter }, (payload) => {
        const row = payload?.new;
        if (row?.id && row.deleted_at) setMessages((current) => applyMessageDeletion(current, row.id));
        // B2a: reactions and recalls move updated_at; the backend has the details.
        scheduleChanges();
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED' && hadError) {
          hadError = false;
          void catchUp();
          void syncChanges();
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          hadError = true;
        }
      });

    const appStateSubscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void catchUp();
        void syncChanges();
      }
    });
    const interval = setInterval(() => {
      if (activeRef.current && AppState.currentState === 'active') {
        void catchUp();
        void syncChanges();
      }
    }, FALLBACK_POLL_MS);

    return () => {
      if (realtimeTimeoutRef.current) clearTimeout(realtimeTimeoutRef.current);
      if (changesTimeoutRef.current) clearTimeout(changesTimeoutRef.current);
      clearInterval(interval);
      appStateSubscription?.remove?.();
      supabase.removeChannel(channel);
    };
  }, [catchUp, conversationId, refreshConversation, scheduleChanges, setMessages, syncChanges]);

  // Read receipts for the newest confirmed message while the chat is visible.
  useEffect(() => {
    if (!active) return undefined;
    const newest = newestConfirmedMessage(messages);
    if (!newest || newest.id === lastReadIdRef.current) return undefined;

    if (markReadTimeoutRef.current) clearTimeout(markReadTimeoutRef.current);
    markReadTimeoutRef.current = setTimeout(async () => {
      try {
        await markConversationRead(conversationId, newest.id);
        lastReadIdRef.current = newest.id;
        emitInboxChanged();
        // B1: live "read" hint for the other side (it reloads the status from the backend).
        onMarkedReadRef.current?.();
      } catch (error) {
        logger.debug('[Chat] Mark read failed:', error?.code ?? 'UNKNOWN');
      }
    }, MARK_READ_DEBOUNCE_MS);

    return () => {
      if (markReadTimeoutRef.current) clearTimeout(markReadTimeoutRef.current);
    };
  }, [active, conversationId, messages]);

  return {
    conversation,
    messages,
    loading,
    loadError,
    actionError,
    setActionError,
    hasOlder,
    loadingOlder,
    reload: loadInitial,
    loadOlder,
    send,
    sendImages,
    sendVoice,
    sendGif,
    markPlayed,
    refreshImages,
    retry,
    discard,
    remove,
    react,
    hide,
    findMessage,
    syncChanges,
    edit,
    setPinned,
    messagesRef,
    // B3: local update after pin / mute / archive from the ⋮ menu.
    patchConversation: (patch) => setConversation((current) => (current ? { ...current, ...patch } : current)),
  };
}
