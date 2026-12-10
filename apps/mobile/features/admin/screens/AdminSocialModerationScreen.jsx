import { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import { logger } from '../../../lib/logger';
import { getCommunityErrorMessage } from '../../community/utils/communityErrors';
import AdminEmptyState from '../components/AdminEmptyState';
import AdminFilterChip from '../components/AdminFilterChip';
import AdminLoadingState from '../components/AdminLoadingState';
import {
  loadSocialModerationQueue,
  moderationCategoryLabel,
  reviewSocialModerationItem,
} from '../services/adminSocialModeration';
import AdminFloatingBackButton from '../components/AdminFloatingBackButton';

const FILTERS = [
  { key: 'all', label: 'Alle' },
  { key: 'blocked', label: 'Automatisch blockiert' },
  { key: 'pending_review', label: 'Zur Prüfung' },
];

function formatDate(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

function ModerationCard({ item, busy, onApprove, onRemove }) {
  // Previews start blurred; the admin decides when to look.
  const [revealed, setRevealed] = useState(false);
  const isBlocked = item.status === 'blocked';
  const reason = item.categories.length
    ? item.categories.map(moderationCategoryLabel).join(' · ')
    : item.error
      ? 'KI-Prüfung nicht erreichbar – manuell prüfen'
      : 'Ohne Kategorie';

  return (
    <View style={[styles.card, isBlocked && styles.cardBlocked]}>
      <View style={styles.cardHeader}>
        <View style={[styles.badge, isBlocked ? styles.badgeBlocked : styles.badgeReview]}>
          <Text style={[styles.badgeText, isBlocked && styles.badgeTextBlocked]}>
            {isBlocked ? 'Blockiert' : 'Zur Prüfung'}
          </Text>
        </View>
        <Text style={styles.cardMeta}>
          {item.targetType === 'comment' ? 'Kommentar' : item.targetType === 'story_answer' ? 'Antwort auf Story-Frage' : item.targetType === 'post' ? 'Ganzer Beitrag' : item.targetType === 'story' ? 'Story' : item.kind === 'video' ? (item.purpose === 'story' ? 'Story-Video' : 'Video') : item.purpose === 'story' ? 'Story-Bild' : item.purpose === 'chat' ? 'Chat-Foto' : 'Bild'}
          {' · '}{formatDate(item.checkedAt ?? item.createdAt)}
        </Text>
      </View>

      {item.text ? <Text style={styles.itemText}>„{item.text}“</Text> : null}
      {item.targetType === 'comment' || item.targetType === 'story_answer' ? null : (
      <Pressable
        onPress={() => setRevealed((value) => !value)}
        accessibilityRole="button"
        accessibilityLabel={revealed ? 'Vorschau verbergen' : 'Vorschau anzeigen'}
        style={styles.previewBox}
      >
        {item.previewUrl ? (
          <Image
            source={{ uri: item.previewUrl }}
            style={styles.preview}
            resizeMode="contain"
            blurRadius={revealed ? 0 : 40}
          />
        ) : (
          <Feather name="image" size={s(28)} color={COLORS.textDim} />
        )}
        {!revealed && item.previewUrl ? (
          <View style={styles.previewHint}>
            <Feather name="eye" size={s(16)} color={COLORS.white} />
            <Text style={styles.previewHintText}>Tippen zum Anzeigen</Text>
          </View>
        ) : null}
        {item.previewCount > 1 ? <Text style={styles.previewCount}>+{item.previewCount - 1}</Text> : null}
      </Pressable>
      )}

      {item.videoUrls?.length ? (
        <View style={styles.videoLinks}>
          {item.videoUrls.map((url, index) => (
            <Pressable
              key={url}
              onPress={() => { void Linking.openURL(url).catch(() => null); }}
              accessibilityRole="button"
              style={({ pressed }) => [styles.videoButton, pressed && styles.pressed]}
            >
              <Feather name="play-circle" size={s(16)} color={COLORS.softGold} />
              <Text style={styles.videoButtonText}>{item.videoUrls.length > 1 ? `Video ${index + 1} ansehen` : 'Video ansehen'}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      <Text style={styles.reason}>{item.videoUrls?.length && reason === 'Ohne Kategorie' ? 'Video – manuelle Freigabe nötig' : reason}</Text>
      <Text style={styles.owner}>von @{item.owner.username ?? 'unbekannt'}</Text>
      {isBlocked && item.categories.includes('sexual/minors') ? (
        <Text style={styles.warning}>Verdacht auf Missbrauchsdarstellung: Nutzer prüfen und ggf. sperren.</Text>
      ) : null}

      <View style={styles.actions}>
        {busy ? (
          <ActivityIndicator color={COLORS.softGold} />
        ) : (
          <>
            <Pressable
              onPress={() => onApprove(item)}
              accessibilityRole="button"
              style={({ pressed }) => [styles.actionButton, pressed && styles.pressed]}
            >
              <Feather name="check" size={s(15)} color={COLORS.softGold} />
              <Text style={styles.actionText}>Freigeben</Text>
            </Pressable>
            <Pressable
              onPress={() => onRemove(item)}
              accessibilityRole="button"
              style={({ pressed }) => [styles.actionButton, styles.actionDanger, pressed && styles.pressed]}
            >
              <Feather name="trash-2" size={s(15)} color={COLORS.white} />
              <Text style={[styles.actionText, styles.actionTextDanger]}>Entfernen</Text>
            </Pressable>
          </>
        )}
      </View>
    </View>
  );
}

/** Admin queue for social uploads the AI check blocked or could not clear (Social-Profil S2). */
export default function AdminSocialModerationScreen() {
  const [filter, setFilter] = useState('all');
  const [items, setItems] = useState([]);
  const [openCount, setOpenCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorText, setErrorText] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const requestIdRef = useRef(0);

  const load = useCallback(async ({ refreshing = false, status = filter } = {}) => {
    const requestId = ++requestIdRef.current;
    if (refreshing) setIsRefreshing(true);
    else setIsLoading(true);
    setErrorText(null);

    try {
      const result = await loadSocialModerationQueue({ status });
      if (requestId !== requestIdRef.current) return;
      setItems(result.items);
      setOpenCount(result.openCount);
    } catch (error) {
      if (requestId !== requestIdRef.current) return;
      logger.debug('[AdminSocialModeration] Load failed:', error?.code ?? 'UNKNOWN');
      setErrorText(error?.status === 403
        ? 'Kein Zugriff auf die KI-Prüfung.'
        : getCommunityErrorMessage(error, 'Die Prüf-Warteschlange konnte nicht geladen werden.'));
    } finally {
      if (requestId === requestIdRef.current) {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    }
  }, [filter]);

  useFocusEffect(
    useCallback(() => {
      void load();
      return () => {
        requestIdRef.current += 1;
      };
    }, [load]),
  );

  const decide = useCallback(async (item, action) => {
    setBusyId(item.id);
    try {
      await reviewSocialModerationItem(item.id, { action, targetType: item.targetType });
      setItems((current) => current.filter((entry) => entry.id !== item.id));
      setOpenCount((value) => Math.max(0, value - 1));
    } catch (error) {
      if (error?.code === 'MODERATION_ITEM_NOT_FOUND') {
        // Someone else already decided; just drop it from the list.
        setItems((current) => current.filter((entry) => entry.id !== item.id));
      } else {
        Alert.alert('Aktion fehlgeschlagen', getCommunityErrorMessage(error));
      }
    } finally {
      setBusyId(null);
    }
  }, []);

  const confirmApprove = useCallback((item) => {
    Alert.alert('Inhalt freigeben?', 'Der Inhalt kann danach veröffentlicht werden.', [
      { text: 'Abbrechen', style: 'cancel' },
      { text: 'Freigeben', onPress: () => decide(item, 'approve') },
    ]);
  }, [decide]);

  const confirmRemove = useCallback((item) => {
    Alert.alert('Inhalt entfernen?', 'Die Datei wird endgültig gelöscht.', [
      { text: 'Abbrechen', style: 'cancel' },
      { text: 'Entfernen', style: 'destructive', onPress: () => decide(item, 'remove') },
    ]);
  }, [decide]);

  const changeFilter = useCallback((next) => {
    setFilter(next);
    void load({ status: next });
  }, [load]);

  if (isLoading && items.length === 0 && !errorText) {
    return <AdminLoadingState text="KI-Prüfung wird geladen..." />;
  }

  return (
    <View style={styles.screen}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={() => load({ refreshing: true })} tintColor={COLORS.softGold} />}
      >
        <View style={styles.header}>
          <View style={styles.backSpacer} />
          <View style={styles.headerTextBox}>
            <Text style={styles.topLabel}>GROW INTERNAL</Text>
            <Text style={styles.title}>KI-Prüfung</Text>
            <Text style={styles.subtitle}>
              Bilder, die die automatische Prüfung blockiert hat oder nicht freigeben konnte. Sie sind erst nach deiner Freigabe sichtbar.
            </Text>
          </View>
        </View>

        <View style={styles.summaryBox}>
          <Text style={styles.summaryValue}>{openCount}</Text>
          <Text style={styles.summaryLabel}>warten auf Entscheidung</Text>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
          {FILTERS.map((item) => (
            <AdminFilterChip key={item.key} label={item.label} active={filter === item.key} onPress={() => changeFilter(item.key)} />
          ))}
        </ScrollView>

        {errorText ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{errorText}</Text>
            <Pressable onPress={() => load()}>
              <Text style={styles.retryText}>Erneut laden</Text>
            </Pressable>
          </View>
        ) : null}

        {!errorText && items.length === 0 ? (
          <AdminEmptyState icon="shield" title="Alles geprüft" text="Neue auffällige Uploads erscheinen hier." />
        ) : null}

        {!errorText && items.map((item) => (
          <ModerationCard
            key={item.id}
            item={item}
            busy={busyId === item.id}
            onApprove={confirmApprove}
            onRemove={confirmRemove}
          />
        ))}
      </ScrollView>
      <AdminFloatingBackButton />
    </View>
  );
}

const styles = StyleSheet.create({
  // Keeps the header layout; the real back button floats above (AdminFloatingBackButton).
  backSpacer: { width: s(42), height: s(42) },
  itemText: { color: COLORS.textPrimary, fontSize: sf(14), lineHeight: sf(20), marginBottom: sv(10) },
  previewCount: {
    position: 'absolute', top: s(8), right: s(8), color: COLORS.white, fontWeight: '800', fontSize: sf(12),
    backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: s(8), paddingHorizontal: s(6), paddingVertical: sv(2), overflow: 'hidden',
  },
  screen: { flex: 1, backgroundColor: COLORS.background },
  content: { paddingHorizontal: s(20), paddingTop: sv(56), paddingBottom: sv(34) },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: s(14), marginBottom: sv(22) },
  backButton: {
    width: s(42),
    height: s(42),
    borderRadius: s(21),
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: COLORS.goldBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTextBox: { flex: 1 },
  topLabel: { color: COLORS.softGold, fontSize: sf(11), fontWeight: '800', letterSpacing: 1.3, marginBottom: sv(4) },
  title: { color: COLORS.white, fontSize: sf(28), fontWeight: '900' },
  subtitle: { color: COLORS.textSecondary, fontSize: sf(14), lineHeight: sf(20), marginTop: sv(6) },
  summaryBox: {
    borderRadius: s(20),
    backgroundColor: 'rgba(255,255,255,0.045)',
    borderWidth: 1,
    borderColor: COLORS.goldBorder,
    padding: s(18),
    marginBottom: sv(14),
  },
  summaryValue: { color: COLORS.white, fontSize: sf(34), fontWeight: '900' },
  summaryLabel: { color: COLORS.textSecondary, fontSize: sf(14), fontWeight: '700', marginTop: sv(2) },
  filters: { flexDirection: 'row', gap: s(8), marginBottom: sv(16) },
  errorBox: {
    borderRadius: s(16),
    backgroundColor: 'rgba(255,80,80,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,80,80,0.25)',
    padding: s(14),
    marginBottom: sv(18),
  },
  errorText: { color: COLORS.white, fontSize: sf(14), marginBottom: sv(8) },
  retryText: { color: COLORS.softGold, fontSize: sf(14), fontWeight: '800' },
  card: {
    borderRadius: s(18),
    backgroundColor: 'rgba(255,255,255,0.045)',
    borderWidth: 1,
    borderColor: COLORS.goldBorder,
    padding: s(14),
    marginBottom: sv(14),
  },
  cardBlocked: { borderColor: 'rgba(255,80,80,0.45)' },
  cardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: sv(10) },
  badge: { borderRadius: s(999), paddingHorizontal: s(10), paddingVertical: sv(4) },
  badgeBlocked: { backgroundColor: 'rgba(255,80,80,0.18)' },
  badgeReview: { backgroundColor: 'rgba(214,176,92,0.16)' },
  badgeText: { color: COLORS.softGold, fontSize: sf(12), fontWeight: '900' },
  badgeTextBlocked: { color: '#FF8A8A' },
  cardMeta: { color: COLORS.textDim, fontSize: sf(12), fontWeight: '700' },
  previewBox: {
    height: sv(220),
    borderRadius: s(14),
    overflow: 'hidden',
    backgroundColor: COLORS.darkCard,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: sv(10),
  },
  preview: { width: '100%', height: '100%' },
  previewHint: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(6),
    paddingHorizontal: s(12),
    paddingVertical: sv(6),
    borderRadius: s(999),
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  previewHintText: { color: COLORS.white, fontSize: sf(12), fontWeight: '800' },
  reason: { color: COLORS.white, fontSize: sf(14), fontWeight: '800' },
  videoLinks: { gap: sv(6), marginBottom: sv(8) },
  videoButton: {
    flexDirection: 'row', alignItems: 'center', gap: s(8), alignSelf: 'flex-start',
    borderWidth: 1, borderColor: COLORS.goldBorderLight, borderRadius: s(12), paddingHorizontal: s(12), paddingVertical: sv(8),
  },
  videoButtonText: { color: COLORS.softGold, fontSize: sf(13), fontWeight: '800' },
  owner: { color: COLORS.textSecondary, fontSize: sf(13), marginTop: sv(2) },
  warning: { color: '#FF8A8A', fontSize: sf(13), fontWeight: '700', marginTop: sv(6) },
  actions: { flexDirection: 'row', gap: s(10), marginTop: sv(12), minHeight: sv(40), alignItems: 'center' },
  actionButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: s(6),
    minHeight: sv(40),
    borderRadius: s(12),
    borderWidth: 1,
    borderColor: COLORS.goldBorder,
    backgroundColor: COLORS.darkCard,
  },
  actionDanger: { backgroundColor: 'rgba(255,80,80,0.22)', borderColor: 'rgba(255,80,80,0.45)' },
  actionText: { color: COLORS.softGold, fontSize: sf(13), fontWeight: '800' },
  actionTextDanger: { color: COLORS.white },
  pressed: { opacity: 0.72 },
});
