import { useCallback, useState } from 'react';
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
import { Feather } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import {
  creatorErrorMessage,
  decideCreatorApplication,
  decideCreatorVideo,
  getCreatorApplications,
  getCreators,
  getCreatorVideos,
  getCreatorVideoQueue,
  setCreatorSuspended,
} from '../../creator/services/creatorApi';
import { formatDuration } from '../../creator/utils/creatorForm';
import AdminEmptyState from '../components/AdminEmptyState';
import AdminFilterChip from '../components/AdminFilterChip';
import AdminFloatingBackButton from '../components/AdminFloatingBackButton';
import AdminReasonSheet from '../components/AdminReasonSheet';
import AdminVideoPlayerModal from '../components/AdminVideoPlayerModal';

const SECTIONS = [
  { key: 'videos', label: 'Videos' },
  { key: 'applications', label: 'Anträge' },
  { key: 'creators', label: 'Creator' },
];

function formatDate(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });
}

function ActionButton({ icon, label, onPress, danger = false }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [styles.actionButton, danger && styles.actionDanger, pressed && styles.pressed]}
    >
      <Feather name={icon} size={s(15)} color={danger ? COLORS.white : COLORS.softGold} />
      <Text style={[styles.actionText, danger && styles.actionTextDanger]}>{label}</Text>
    </Pressable>
  );
}

function VideoCard({ item, busy, onPlay, onApprove, onReject, onNeedsReview }) {
  return (
    <View style={[styles.card, item.posterBlocked && styles.cardBlocked]}>
      <View style={styles.cardHeader}>
        <View style={[styles.badge, item.posterBlocked ? styles.badgeBlocked : styles.badgeReview]}>
          <Text style={[styles.badgeText, item.posterBlocked && styles.badgeTextBlocked]}>
            {item.posterBlocked ? 'Vorschaubild blockiert' : item.status === 'needs_review' ? 'Zweite Meinung' : 'Neu'}
          </Text>
        </View>
        <Text style={styles.cardMeta}>{formatDate(item.createdAt)}</Text>
      </View>
      <View style={styles.videoRow}>
        <Pressable onPress={() => onPlay(item)} style={styles.poster} accessibilityRole="button" accessibilityLabel="Video abspielen">
          {item.posterUrl ? <Image source={{ uri: item.posterUrl }} style={styles.posterImage} blurRadius={item.posterBlocked ? 30 : 0} /> : null}
          <View style={styles.playBadge}><Feather name="play" size={s(18)} color={COLORS.white} /></View>
        </Pressable>
        <View style={styles.videoInfo}>
          <Text style={styles.cardTitle} numberOfLines={3}>{item.title}</Text>
          <Text style={styles.owner}>
            @{item.creator.username ?? 'unbekannt'} · {item.creator.approvedVideos} live
          </Text>
          <Text style={styles.cardMeta}>
            {[formatDuration(item.durationMs), item.byteSize ? `${Math.round(item.byteSize / 1024 / 1024)} MB` : null,
              item.width && item.height ? `${item.width}×${item.height}` : null].filter(Boolean).join(' · ')}
          </Text>
          {item.creator.status === 'suspended' ? <Text style={styles.warning}>Creator ist gesperrt.</Text> : null}
        </View>
      </View>
      {item.description ? <Text style={styles.itemText}>{item.description}</Text> : null}
      {item.reviewNote ? <Text style={styles.note}>Notiz: {item.reviewNote}</Text> : null}
      <View style={styles.actions}>
        {busy ? <ActivityIndicator color={COLORS.softGold} /> : (
          <>
            <ActionButton icon="check" label="Freigeben" onPress={() => onApprove(item)} />
            {item.status !== 'needs_review' ? <ActionButton icon="help-circle" label="Später" onPress={() => onNeedsReview(item)} /> : null}
            <ActionButton icon="x" label="Ablehnen" danger onPress={() => onReject(item)} />
          </>
        )}
      </View>
    </View>
  );
}

function ApplicationCard({ item, busy, onApprove, onReject }) {
  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <Text style={styles.cardTitle}>@{item.username ?? 'unbekannt'}</Text>
        <Text style={styles.cardMeta}>{formatDate(item.createdAt)}</Text>
      </View>
      <Text style={styles.label}>Motivation</Text>
      <Text style={styles.itemText}>{item.motivation}</Text>
      {item.experience ? (<><Text style={styles.label}>Erfahrung</Text><Text style={styles.itemText}>{item.experience}</Text></>) : null}
      {item.contentFocus ? (<><Text style={styles.label}>Themen</Text><Text style={styles.itemText}>{item.contentFocus}</Text></>) : null}
      {item.socialLinks.length ? (
        <View style={styles.links}>
          {item.socialLinks.map((url) => (
            <Pressable key={url} onPress={() => { void Linking.openURL(url).catch(() => null); }} accessibilityRole="link">
              <Text style={styles.linkText} numberOfLines={1}>{url}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {item.status === 'pending' || item.status === 'requested' ? (
        <View style={styles.actions}>
          {busy ? <ActivityIndicator color={COLORS.softGold} /> : (
            <>
              <ActionButton icon="check" label="Annehmen" onPress={() => onApprove(item)} />
              <ActionButton icon="x" label="Ablehnen" danger onPress={() => onReject(item)} />
            </>
          )}
        </View>
      ) : (
        <Text style={styles.owner}>Status: {item.status}{item.rejectionReason ? ` – ${item.rejectionReason}` : ''}</Text>
      )}
    </View>
  );
}

function CreatorCard({ item, busy, onToggle, onPlay, onRemoveVideo }) {
  const suspended = item.status === 'suspended';
  const [liveVideos, setLiveVideos] = useState(null);
  const [loadingVideos, setLoadingVideos] = useState(false);

  const toggleVideos = async () => {
    if (liveVideos) { setLiveVideos(null); return; }
    setLoadingVideos(true);
    try {
      const result = await getCreatorVideos(item.userId);
      setLiveVideos(result.videos);
    } catch (error) {
      Alert.alert('Nicht geladen', creatorErrorMessage(error));
    } finally {
      setLoadingVideos(false);
    }
  };

  return (
    <View style={[styles.card, suspended && styles.cardBlocked]}>
      <View style={styles.cardHeader}>
        <Text style={styles.cardTitle}>@{item.username ?? 'unbekannt'}</Text>
        <View style={[styles.badge, suspended ? styles.badgeBlocked : styles.badgeReview]}>
          <Text style={[styles.badgeText, suspended && styles.badgeTextBlocked]}>{suspended ? 'Gesperrt' : 'Aktiv'}</Text>
        </View>
      </View>
      <Text style={styles.owner}>{item.liveVideos} live · {item.openVideos} in Prüfung · seit {formatDate(item.approvedAt)}</Text>
      {suspended && item.suspensionReason ? <Text style={styles.note}>Grund: {item.suspensionReason}</Text> : null}
      {liveVideos ? (
        <View style={styles.links}>
          {liveVideos.length === 0 ? <Text style={styles.owner}>Keine Videos live.</Text> : null}
          {liveVideos.map((video) => (
            <View key={video.id} style={styles.liveRow}>
              <Pressable style={{ flex: 1 }} onPress={() => onPlay({ id: video.id, title: video.title, videoUrl: video.source })} accessibilityRole="button">
                <Text style={styles.linkText} numberOfLines={1}>▶ {video.title}</Text>
              </Pressable>
              <Pressable
                onPress={() => onRemoveVideo(video, () => setLiveVideos((current) => current?.filter((entry) => entry.id !== video.id) ?? null))}
                accessibilityRole="button"
                hitSlop={s(8)}
              >
                <Feather name="trash-2" size={s(16)} color="#FF8A8A" />
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}
      <View style={styles.actions}>
        {busy || loadingVideos ? <ActivityIndicator color={COLORS.softGold} /> : (
          <>
            {!suspended ? <ActionButton icon="film" label={liveVideos ? 'Videos zu' : 'Live-Videos'} onPress={toggleVideos} /> : null}
            <ActionButton icon={suspended ? 'unlock' : 'lock'} label={suspended ? 'Entsperren' : 'Sperren'} danger={!suspended} onPress={() => onToggle(item)} />
          </>
        )}
      </View>
    </View>
  );
}

/** CEO dashboard: creator videos to review, creator applications, and the creator list. */
export default function AdminCreatorScreen() {
  const [section, setSection] = useState('videos');
  const [videos, setVideos] = useState([]);
  const [counts, setCounts] = useState({ pending: 0, needsReview: 0 });
  const [applications, setApplications] = useState([]);
  const [creators, setCreators] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorText, setErrorText] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [playing, setPlaying] = useState(null);
  const [prompt, setPrompt] = useState(null);

  const load = useCallback(async ({ isRefresh = false } = {}) => {
    if (isRefresh) setRefreshing(true); else setLoading(true);
    setErrorText(null);
    try {
      if (section === 'videos') {
        const result = await getCreatorVideoQueue({ status: 'open', limit: 50 });
        setVideos(result.items);
        setCounts(result.counts);
      } else if (section === 'applications') {
        const result = await getCreatorApplications({ status: 'pending', limit: 50 });
        setApplications(result.applications);
      } else {
        const result = await getCreators({ limit: 100 });
        setCreators(result.creators);
      }
    } catch (error) {
      setErrorText(creatorErrorMessage(error, 'Konnte nicht geladen werden.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [section]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const run = async (id, action, onDone) => {
    setBusyId(id);
    try {
      await action();
      onDone();
    } catch (error) {
      Alert.alert('Aktion fehlgeschlagen', creatorErrorMessage(error));
      if (error?.code === 'CREATOR_VIDEO_ALREADY_DECIDED' || error?.code === 'CREATOR_VIDEO_NOT_FOUND') void load();
    } finally {
      setBusyId(null);
    }
  };

  const dropVideo = (id) => setVideos((current) => current.filter((item) => item.id !== id));

  const approveVideo = (item) => setPrompt({
    title: 'Video freigeben?',
    message: 'Das Video geht sofort in den Feed. Du kannst den Titel für den Feed hier anpassen.',
    placeholder: 'Titel',
    initialValue: item.title,
    maxLength: 80,
    required: true,
    confirmLabel: 'Freigeben',
    onSubmit: (title) => run(item.id, () => decideCreatorVideo(item.id, { decision: 'approved', title: title !== item.title ? title : undefined }), () => dropVideo(item.id)),
  });
  const rejectVideo = (item) => setPrompt({
    title: 'Video ablehnen',
    message: 'Die Begründung sieht der Creator in der App.',
    placeholder: 'Z. B. Passt thematisch nicht zu Grow',
    required: true,
    destructive: true,
    confirmLabel: 'Ablehnen',
    onSubmit: (reason) => run(item.id, () => decideCreatorVideo(item.id, { decision: 'rejected', reason }), () => dropVideo(item.id)),
  });
  const parkVideo = (item) => setPrompt({
    title: 'Später entscheiden',
    message: 'Interne Notiz (optional), z. B. für eine zweite Meinung.',
    placeholder: 'Notiz',
    confirmLabel: 'Speichern',
    onSubmit: (note) => run(item.id, () => decideCreatorVideo(item.id, { decision: 'needs_review', note }), () => load()),
  });

  const approveApplication = (item) => Alert.alert('Antrag annehmen?', `@${item.username ?? 'Person'} kann danach Videos hochladen.`, [
    { text: 'Abbrechen', style: 'cancel' },
    {
      text: 'Annehmen',
      onPress: () => run(item.id, () => decideCreatorApplication(item.id, { decision: 'approved' }),
        () => setApplications((current) => current.filter((entry) => entry.id !== item.id))),
    },
  ]);
  const rejectApplication = (item) => setPrompt({
    title: 'Antrag ablehnen',
    message: 'Die Begründung sieht die Person in der App. Ein neuer Antrag ist nach 30 Tagen möglich.',
    placeholder: 'Begründung',
    required: true,
    destructive: true,
    confirmLabel: 'Ablehnen',
    onSubmit: (reason) => run(item.id, () => decideCreatorApplication(item.id, { decision: 'rejected', reason }),
      () => setApplications((current) => current.filter((entry) => entry.id !== item.id))),
  });

  const toggleCreator = (item) => {
    if (item.status === 'suspended') {
      Alert.alert('Creator entsperren?', 'Freigegebene Videos erscheinen wieder im Feed.', [
        { text: 'Abbrechen', style: 'cancel' },
        { text: 'Entsperren', onPress: () => run(item.userId, () => setCreatorSuspended(item.userId, { suspended: false }), () => load()) },
      ]);
      return;
    }
    setPrompt({
      title: 'Creator sperren',
      message: 'Alle Videos verschwinden aus dem Feed. Uploads sind gesperrt.',
      placeholder: 'Grund (intern)',
      required: true,
      destructive: true,
      confirmLabel: 'Sperren',
      onSubmit: (reason) => run(item.userId, () => setCreatorSuspended(item.userId, { suspended: true, reason }), () => load()),
    });
  };

  const removeLiveVideo = (video, onRemoved) => setPrompt({
    title: 'Video aus dem Feed entfernen',
    message: 'Die Begründung sieht der Creator in der App.',
    placeholder: 'Begründung',
    required: true,
    destructive: true,
    confirmLabel: 'Entfernen',
    onSubmit: (reason) => run(video.creatorVideoId, () => decideCreatorVideo(video.creatorVideoId, { decision: 'removed', reason }), () => { onRemoved(); void load(); }),
  });

  const play = (video) => {
    if (!video.videoUrl) {
      Alert.alert('Kein Video', 'Für dieses Video gibt es keine abspielbare Datei.');
      return;
    }
    setPlaying(video);
  };

  const submitPrompt = (value) => {
    const current = prompt;
    setPrompt(null);
    current?.onSubmit(value);
  };

  const list = section === 'videos' ? videos : section === 'applications' ? applications : creators;

  return (
    <View style={styles.screen}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load({ isRefresh: true })} tintColor={COLORS.softGold} />}
      >
        <View style={styles.header}>
          <View style={styles.backSpacer} />
          <View style={styles.headerTextBox}>
            <Text style={styles.topLabel}>GROW INTERNAL</Text>
            <Text style={styles.title}>Creator</Text>
            <Text style={styles.subtitle}>Jedes Creator-Video geht erst nach deiner Freigabe in den Feed.</Text>
          </View>
        </View>

        {section === 'videos' ? (
          <View style={styles.summaryBox}>
            <Text style={styles.summaryValue}>{counts.pending + counts.needsReview}</Text>
            <Text style={styles.summaryLabel}>Videos warten · {counts.needsReview} zur zweiten Meinung</Text>
          </View>
        ) : null}

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
          {SECTIONS.map((item) => (
            <AdminFilterChip key={item.key} label={item.label} active={section === item.key} onPress={() => setSection(item.key)} />
          ))}
        </ScrollView>

        {errorText ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{errorText}</Text>
            <Pressable onPress={() => load()}><Text style={styles.retryText}>Erneut laden</Text></Pressable>
          </View>
        ) : null}

        {loading && list.length === 0 ? <ActivityIndicator color={COLORS.softGold} style={{ marginTop: sv(24) }} /> : null}

        {!loading && !errorText && list.length === 0 ? (
          <AdminEmptyState
            icon={section === 'creators' ? 'users' : 'check-circle'}
            title={section === 'creators' ? 'Noch keine Creator' : 'Alles erledigt'}
            text={section === 'videos' ? 'Neue Creator-Videos erscheinen hier.' : section === 'applications' ? 'Neue Anträge erscheinen hier.' : 'Angenommene Anträge erscheinen hier.'}
          />
        ) : null}

        {!errorText && section === 'videos' && videos.map((item) => (
          <VideoCard
            key={item.id}
            item={item}
            busy={busyId === item.id}
            onPlay={(video) => play({ id: video.id, title: video.title, videoUrl: video.videoUrl })}
            onApprove={approveVideo}
            onReject={rejectVideo}
            onNeedsReview={parkVideo}
          />
        ))}
        {!errorText && section === 'applications' && applications.map((item) => (
          <ApplicationCard key={item.id} item={item} busy={busyId === item.id} onApprove={approveApplication} onReject={rejectApplication} />
        ))}
        {!errorText && section === 'creators' && creators.map((item) => (
          <CreatorCard key={item.userId} item={item} busy={busyId === item.userId} onToggle={toggleCreator} onPlay={play} onRemoveVideo={removeLiveVideo} />
        ))}
      </ScrollView>
      <AdminFloatingBackButton />
      <AdminVideoPlayerModal video={playing} onClose={() => setPlaying(null)} />
      <AdminReasonSheet request={prompt} onCancel={() => setPrompt(null)} onSubmit={submitPrompt} />
    </View>
  );
}

const styles = StyleSheet.create({
  backSpacer: { width: s(42), height: s(42) },
  screen: { flex: 1, backgroundColor: COLORS.background },
  content: { paddingHorizontal: s(20), paddingTop: sv(56), paddingBottom: sv(34) },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: s(14), marginBottom: sv(22) },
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
  cardTitle: { color: COLORS.white, fontSize: sf(15), fontWeight: '800' },
  badge: { borderRadius: s(999), paddingHorizontal: s(10), paddingVertical: sv(4) },
  badgeBlocked: { backgroundColor: 'rgba(255,80,80,0.18)' },
  badgeReview: { backgroundColor: 'rgba(214,176,92,0.16)' },
  badgeText: { color: COLORS.softGold, fontSize: sf(12), fontWeight: '900' },
  badgeTextBlocked: { color: '#FF8A8A' },
  cardMeta: { color: COLORS.textDim, fontSize: sf(12), fontWeight: '700', marginTop: sv(2) },
  videoRow: { flexDirection: 'row', gap: s(12) },
  poster: {
    width: s(96),
    height: s(160),
    borderRadius: s(12),
    overflow: 'hidden',
    backgroundColor: COLORS.darkCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  posterImage: { ...StyleSheet.absoluteFillObject },
  playBadge: { width: s(36), height: s(36), borderRadius: s(18), backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' },
  videoInfo: { flex: 1 },
  label: { color: COLORS.softGold, fontSize: sf(12), fontWeight: '800', marginTop: sv(8) },
  itemText: { color: COLORS.textPrimary, fontSize: sf(14), lineHeight: sf(20), marginTop: sv(4) },
  note: { color: COLORS.textSecondary, fontSize: sf(13), fontStyle: 'italic', marginTop: sv(6) },
  links: { marginTop: sv(8), gap: sv(4) },
  liveRow: { flexDirection: 'row', alignItems: 'center', gap: s(10), paddingVertical: sv(4) },
  linkText: { color: COLORS.gold, fontSize: sf(13), fontWeight: '700' },
  owner: { color: COLORS.textSecondary, fontSize: sf(13), marginTop: sv(4) },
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
