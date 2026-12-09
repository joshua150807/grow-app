import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import { createClientMessageId } from '../services/clientMessageId';
import { forwardMessage, getConversations } from '../services/conversationApi';
import { emitInboxChanged } from '../services/inboxStore';
import { getCommunityErrorMessage } from '../utils/communityErrors';
import { MAX_FORWARD_TARGETS, replyPreviewText, buildReplyTo, summarizeForward } from '../utils/messageActions';
import { buildShareOptions, filterShareOptions, toggleShareSelection } from '../utils/shareTargets';
import UserAvatar from './UserAvatar';

const SUCCESS_CLOSE_DELAY_MS = 900;

/**
 * B2b: forward a message into up to 5 of my chats (only chats I can write in).
 * One client id per chat and attempt, so a retry after a network error stores it once.
 */
export default function ForwardSheet({ conversationId, message, onClose }) {
  const visible = Boolean(message);
  const [options, setOptions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const [query, setQuery] = useState('');
  const [selection, setSelection] = useState(() => new Set());
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState(null);
  const clientIdsRef = useRef(new Map());
  const closeTimerRef = useRef(null);
  const mountedRef = useRef(true);

  useEffect(() => () => {
    mountedRef.current = false;
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const page = await getConversations({ limit: 50 });
      if (mountedRef.current) setOptions(buildShareOptions(page.conversations, []));
    } catch (error) {
      if (mountedRef.current) setLoadError(getCommunityErrorMessage(error, 'Chats konnten nicht geladen werden.'));
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!visible) return;
    setQuery('');
    setSelection(new Set());
    setResult(null);
    clientIdsRef.current = new Map();
    void load();
  }, [load, visible, message?.id]);

  const filtered = useMemo(() => filterShareOptions(options, query), [options, query]);

  const close = useCallback(() => {
    if (sending) return;
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    onClose();
  }, [onClose, sending]);

  const send = useCallback(async () => {
    if (!message || sending || selection.size === 0) return;
    const targets = options
      .filter((option) => selection.has(option.key) && option.target.conversation_id)
      .map((option) => {
        const id = option.target.conversation_id;
        if (!clientIdsRef.current.has(id)) clientIdsRef.current.set(id, createClientMessageId());
        return { conversationId: id, clientMessageId: clientIdsRef.current.get(id) };
      });
    setSending(true);
    setResult(null);
    try {
      const results = await forwardMessage(conversationId, message.id, targets);
      if (!mountedRef.current) return;
      const summary = summarizeForward(results);
      setResult(summary.tone === 'error'
        ? { tone: 'error', message: getCommunityErrorMessage({ code: summary.code }, summary.message) }
        : summary);
      if (results.some((item) => item.ok)) emitInboxChanged();
      // Failed chats get a new id for the next attempt; sent ones keep theirs (stored once).
      results.filter((item) => !item.ok).forEach((item) => clientIdsRef.current.delete(item.conversationId));
      if (summary.tone === 'success') closeTimerRef.current = setTimeout(onClose, SUCCESS_CLOSE_DELAY_MS);
    } catch (error) {
      if (mountedRef.current) setResult({ tone: 'error', message: getCommunityErrorMessage(error, 'Nachricht konnte nicht weitergeleitet werden.') });
    } finally {
      if (mountedRef.current) setSending(false);
    }
  }, [conversationId, message, onClose, options, selection, sending]);

  const renderItem = useCallback(({ item }) => {
    const selected = selection.has(item.key);
    const disabled = !selected && selection.size >= MAX_FORWARD_TARGETS;
    return (
      <Pressable
        onPress={() => setSelection((current) => toggleShareSelection(current, item.key, MAX_FORWARD_TARGETS))}
        disabled={disabled}
        style={({ pressed }) => [styles.option, disabled && styles.optionDisabled, pressed && styles.optionPressed]}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: selected, disabled }}
      >
        {item.type === 'group' ? (
          <View style={styles.groupAvatar}>
            <Ionicons name="people" size={s(18)} color={COLORS.softGold} />
          </View>
        ) : (
          <UserAvatar uri={item.avatarUrl} username={item.username} size={s(40)} />
        )}
        <Text style={styles.optionLabel} numberOfLines={1}>{item.label}</Text>
        <Ionicons name={selected ? 'checkmark-circle' : 'ellipse-outline'} size={s(24)} color={selected ? COLORS.gold : '#6F6777'} />
      </Pressable>
    );
  }, [selection]);

  if (!message) return null;

  return (
    <Modal visible transparent animationType="slide" onRequestClose={close}>
      <Pressable style={styles.backdrop} onPress={close} accessibilityLabel="Schließen" />
      <View style={styles.sheet}>
        <View style={styles.handle} />
        <View style={styles.header}>
          <Text style={styles.title}>Weiterleiten</Text>
          <Pressable onPress={close} hitSlop={s(10)} accessibilityRole="button" accessibilityLabel="Schließen">
            <Ionicons name="close" size={s(22)} color="#B8B0BE" />
          </Pressable>
        </View>
        <View style={styles.preview}>
          <Ionicons name="arrow-redo" size={s(14)} color={COLORS.gold} />
          <Text style={styles.previewText} numberOfLines={2}>{replyPreviewText(buildReplyTo(message)) || 'Nachricht'}</Text>
        </View>
        <View style={styles.search}>
          <Ionicons name="search" size={s(16)} color="#9C94A3" />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Chats suchen"
            placeholderTextColor="#9C94A3"
            autoCapitalize="none"
            autoCorrect={false}
            style={styles.searchInput}
          />
        </View>
        <Text style={styles.hint}>Höchstens {MAX_FORWARD_TARGETS} Chats · Empfänger sehen „Weitergeleitet“, aber nicht, von wem.</Text>
        <View style={styles.list}>
          {loading ? (
            <ActivityIndicator color={COLORS.gold} style={styles.status} />
          ) : loadError ? (
            <Pressable onPress={load} style={styles.stateBox}>
              <Text style={styles.stateText}>{loadError}</Text>
              <Text style={styles.retry}>Erneut versuchen</Text>
            </Pressable>
          ) : (
            <FlatList
              data={filtered}
              keyExtractor={(item) => item.key}
              renderItem={renderItem}
              keyboardShouldPersistTaps="handled"
              ListEmptyComponent={<Text style={styles.stateText}>Keine Chats gefunden.</Text>}
            />
          )}
        </View>
        {result ? <Text style={[styles.result, result.tone === 'error' && styles.resultError]}>{result.message}</Text> : null}
        <Pressable
          onPress={send}
          disabled={sending || selection.size === 0}
          style={({ pressed }) => [styles.sendButton, (sending || selection.size === 0) && styles.sendDisabled, pressed && styles.optionPressed]}
          accessibilityRole="button"
        >
          {sending ? <ActivityIndicator color="#1A1206" /> : (
            <Text style={styles.sendText}>{selection.size ? `An ${selection.size} ${selection.size === 1 ? 'Chat' : 'Chats'} senden` : 'Chats auswählen'}</Text>
          )}
        </Pressable>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(4,2,6,0.6)' },
  sheet: {
    maxHeight: '82%',
    backgroundColor: '#150E19',
    borderTopLeftRadius: s(22),
    borderTopRightRadius: s(22),
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: 'rgba(231,201,138,0.32)',
    paddingHorizontal: s(16),
    paddingBottom: sv(20),
  },
  handle: { alignSelf: 'center', width: s(40), height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.18)', marginTop: sv(8) },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: sv(10), paddingBottom: sv(8) },
  title: { color: '#F4EFF6', fontSize: sf(17), fontWeight: '700' },
  preview: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: s(12),
    backgroundColor: 'rgba(255,255,255,0.05)',
    paddingHorizontal: s(12),
    paddingVertical: sv(9),
  },
  previewText: { color: '#E6E0EA', fontSize: sf(14), marginLeft: s(8), flexShrink: 1 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: s(14),
    borderWidth: 1,
    borderColor: 'rgba(196,170,214,0.24)',
    backgroundColor: '#1A1220',
    paddingHorizontal: s(12),
    marginTop: sv(10),
  },
  searchInput: {
    flex: 1,
    color: COLORS.white,
    fontSize: sf(15),
    paddingVertical: sv(9),
    marginLeft: s(8),
    ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : null),
  },
  hint: { color: '#9C94A3', fontSize: sf(12.5), marginTop: sv(8) },
  list: { height: sv(280), marginTop: sv(6) },
  status: { marginTop: sv(30) },
  stateBox: { alignItems: 'center', paddingVertical: sv(30) },
  stateText: { color: '#9C94A3', fontSize: sf(14), textAlign: 'center', marginTop: sv(20) },
  retry: { color: COLORS.gold, fontSize: sf(14), fontWeight: '700', marginTop: sv(8) },
  option: { flexDirection: 'row', alignItems: 'center', paddingVertical: sv(8), paddingHorizontal: s(4), borderRadius: s(12) },
  optionDisabled: { opacity: 0.4 },
  optionPressed: { opacity: 0.8 },
  optionLabel: { flex: 1, color: '#F4EFF6', fontSize: sf(16), fontWeight: '600', marginLeft: s(12) },
  groupAvatar: {
    width: s(40),
    height: s(40),
    borderRadius: s(20),
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(231,201,138,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(231,201,138,0.4)',
  },
  result: { color: COLORS.softGold, fontSize: sf(13.5), textAlign: 'center', marginTop: sv(8) },
  resultError: { color: COLORS.errorLight },
  sendButton: {
    minHeight: sv(48),
    borderRadius: s(24),
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#D9B46C',
    borderWidth: 1,
    borderColor: '#F3D99A',
    marginTop: sv(10),
  },
  sendDisabled: { opacity: 0.4 },
  sendText: { color: '#1A1206', fontSize: sf(16), fontWeight: '800' },
});
