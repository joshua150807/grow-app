import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import { createClientMessageId } from '../services/clientMessageId';
import { getFriends } from '../services/communityApi';
import { getConversations } from '../services/conversationApi';
import { emitInboxChanged } from '../services/inboxStore';
import { shareVideo } from '../services/videoShareApi';
import { getCommunityErrorMessage } from '../utils/communityErrors';
import {
  buildShareOptions,
  filterShareOptions,
  MAX_SHARE_TARGETS,
  selectedTargets,
  summarizeShareResult,
  toggleShareSelection,
} from '../utils/shareTargets';
import UserAvatar from './UserAvatar';

const SUCCESS_CLOSE_DELAY_MS = 900;

/**
 * Sends a video (default) or, with `item` and `send` (S7), any other content into chats.
 * `noun` names the content in titles and results.
 */
export default function ShareVideoSheet({ video, item = video, send, noun = 'Video', onClose }) {
  const insets = useSafeAreaInsets();
  const visible = Boolean(item);
  const [options, setOptions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const [query, setQuery] = useState('');
  const [message, setMessage] = useState('');
  const [selection, setSelection] = useState(() => new Set());
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState(null);
  const shareIdRef = useRef(null);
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
      const [conversationPage, friends] = await Promise.all([getConversations({ limit: 50 }), getFriends()]);
      if (mountedRef.current) setOptions(buildShareOptions(conversationPage.conversations, friends));
    } catch (error) {
      if (mountedRef.current) setLoadError(getCommunityErrorMessage(error, 'Freunde konnten nicht geladen werden.'));
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!visible) return;
    setQuery('');
    setMessage('');
    setSelection(new Set());
    setResult(null);
    // One idempotency key per share attempt: retries after network errors are stored once.
    shareIdRef.current = createClientMessageId();
    void load();
  }, [load, visible, item?.id]);

  const filtered = useMemo(() => filterShareOptions(options, query), [options, query]);

  const handleClose = useCallback(() => {
    if (sending) return;
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    onClose?.();
  }, [onClose, sending]);

  const handleSend = useCallback(async () => {
    if (!item || sending || selection.size === 0) return;
    setSending(true);
    setResult(null);
    try {
      const payload = {
        targets: selectedTargets(options, selection),
        body: message.trim() || undefined,
        clientShareId: shareIdRef.current,
      };
      const response = send ? await send(item, payload) : await shareVideo({ videoId: item.id, ...payload });
      if (!mountedRef.current) return;
      const summary = summarizeShareResult(response, noun);
      setResult(summary);
      if (response.sentCount > 0) emitInboxChanged();
      if (summary.tone === 'success') {
        closeTimerRef.current = setTimeout(() => onClose?.(), SUCCESS_CLOSE_DELAY_MS);
      } else {
        shareIdRef.current = createClientMessageId();
      }
    } catch (error) {
      if (mountedRef.current) setResult({ tone: 'error', message: getCommunityErrorMessage(error, `${noun} konnte nicht geteilt werden.`) });
    } finally {
      if (mountedRef.current) setSending(false);
    }
  }, [item, message, noun, onClose, options, selection, send, sending]);

  const renderItem = useCallback(({ item }) => {
    const selected = selection.has(item.key);
    const disabled = !selected && selection.size >= MAX_SHARE_TARGETS;
    return (
      <Pressable
        onPress={() => setSelection((current) => toggleShareSelection(current, item.key))}
        disabled={disabled}
        style={[styles.option, disabled && styles.optionDisabled]}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: selected, disabled }}
      >
        {item.type === 'group' ? (
          <View style={styles.groupAvatar}>
            <Ionicons name="people" size={s(18)} color={COLORS.softGold} />
          </View>
        ) : (
          <UserAvatar uri={item.avatarUrl} username={item.username} size={s(38)} />
        )}
        <Text style={styles.optionLabel} numberOfLines={1}>{item.label}</Text>
        <Ionicons
          name={selected ? 'checkmark-circle' : 'ellipse-outline'}
          size={s(22)}
          color={selected ? COLORS.gold : COLORS.textFaint}
        />
      </Pressable>
    );
  }, [selection]);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={handleClose}>
      <Pressable style={styles.backdrop} onPress={handleClose} accessibilityLabel="Schließen" />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.sheetWrap} pointerEvents="box-none">
        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, sv(12)) }]}>
          <View style={styles.handle} />
          <View style={styles.headerRow}>
            <Text style={styles.title}>{noun} teilen</Text>
            <Pressable onPress={handleClose} hitSlop={s(10)} accessibilityLabel="Schließen">
              <Ionicons name="close" size={s(22)} color={COLORS.textDim} />
            </Pressable>
          </View>

          <View style={styles.searchWrap}>
            <Ionicons name="search" size={s(16)} color={COLORS.textDim} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Freunde oder Gruppen suchen"
              placeholderTextColor={COLORS.textFaint}
              autoCapitalize="none"
              autoCorrect={false}
              style={styles.searchInput}
            />
          </View>

          <View style={styles.listWrap}>
            {loading ? (
              <ActivityIndicator color={COLORS.gold} style={styles.spinner} />
            ) : loadError ? (
              <Pressable onPress={load} style={styles.stateBox}>
                <Text style={styles.stateText}>{loadError}</Text>
                <Text style={styles.retryText}>Erneut versuchen</Text>
              </Pressable>
            ) : options.length === 0 ? (
              <View style={styles.stateBox}>
                <Text style={styles.stateText}>Füge zuerst Freunde in der Community hinzu, um Inhalte zu teilen.</Text>
              </View>
            ) : (
              <FlatList
                data={filtered}
                keyExtractor={(item) => item.key}
                renderItem={renderItem}
                keyboardShouldPersistTaps="handled"
              />
            )}
          </View>

          <TextInput
            value={message}
            onChangeText={setMessage}
            placeholder="Nachricht hinzufügen (optional)"
            placeholderTextColor={COLORS.textFaint}
            maxLength={2000}
            style={styles.messageInput}
          />

          {result ? (
            <Text style={[styles.result, result.tone === 'error' && styles.resultError]}>{result.message}</Text>
          ) : null}

          <Pressable
            onPress={handleSend}
            disabled={sending || selection.size === 0}
            style={[styles.sendButton, (sending || selection.size === 0) && styles.sendButtonDisabled]}
            accessibilityRole="button"
          >
            {sending ? (
              <ActivityIndicator color={COLORS.background} />
            ) : (
              <Text style={styles.sendText}>
                {selection.size ? `Senden an ${selection.size}` : 'Empfänger auswählen'}
              </Text>
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  sheetWrap: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '82%',
    backgroundColor: COLORS.backgroundDeep,
    borderTopLeftRadius: s(22),
    borderTopRightRadius: s(22),
    borderWidth: 1,
    borderColor: COLORS.goldBorder,
    paddingHorizontal: s(16),
    paddingTop: sv(8),
  },
  handle: {
    alignSelf: 'center',
    width: s(40),
    height: sv(4),
    borderRadius: 999,
    backgroundColor: COLORS.borderMid,
    marginBottom: sv(10),
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    color: COLORS.textPrimary,
    fontSize: sf(18),
    fontWeight: '900',
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: s(12),
    borderWidth: 1,
    borderColor: COLORS.toolsCardBorder,
    backgroundColor: COLORS.toolsCardSoft,
    paddingHorizontal: s(10),
    marginTop: sv(12),
  },
  searchInput: {
    flex: 1,
    color: COLORS.white,
    fontSize: sf(14),
    paddingVertical: sv(9),
    marginLeft: s(6),
  },
  listWrap: {
    height: sv(260),
    marginTop: sv(8),
  },
  spinner: {
    marginTop: sv(30),
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: sv(8),
  },
  optionDisabled: {
    opacity: 0.45,
  },
  optionLabel: {
    flex: 1,
    color: COLORS.white,
    fontSize: sf(15),
    fontWeight: '600',
    marginLeft: s(12),
  },
  groupAvatar: {
    width: s(38),
    height: s(38),
    borderRadius: s(19),
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(231,201,138,0.10)',
    borderWidth: 1,
    borderColor: COLORS.goldBorder,
  },
  stateBox: {
    alignItems: 'center',
    paddingVertical: sv(30),
    paddingHorizontal: s(16),
  },
  stateText: {
    color: COLORS.textDim,
    fontSize: sf(14),
    textAlign: 'center',
  },
  retryText: {
    color: COLORS.gold,
    fontSize: sf(14),
    fontWeight: '700',
    marginTop: sv(8),
  },
  messageInput: {
    color: COLORS.white,
    fontSize: sf(14),
    borderRadius: s(12),
    borderWidth: 1,
    borderColor: COLORS.toolsCardBorder,
    backgroundColor: COLORS.toolsCardSoft,
    paddingHorizontal: s(12),
    paddingVertical: sv(10),
    marginTop: sv(8),
  },
  result: {
    color: COLORS.softGold,
    fontSize: sf(13),
    textAlign: 'center',
    marginTop: sv(8),
  },
  resultError: {
    color: COLORS.errorLight,
  },
  sendButton: {
    minHeight: sv(46),
    borderRadius: s(14),
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.gold,
    marginTop: sv(10),
  },
  sendButtonDisabled: {
    opacity: 0.45,
  },
  sendText: {
    color: COLORS.background,
    fontSize: sf(15),
    fontWeight: '800',
  },
});
