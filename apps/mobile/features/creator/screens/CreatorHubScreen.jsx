import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';

import { COLORS } from '../../../constants/colors';
import { s, sv } from '../../../constants/layout';
import CommunityTopBar from '../../community/components/CommunityTopBar';
import { CREATOR_TERMS, CREATOR_TERMS_VERSION } from '../creatorTerms';
import { creatorStyles as styles, STATUS_TONES } from '../components/creatorStyles';
import { useCreatorMe } from '../hooks/useCreatorMe';
import {
  CREATOR_STATUS,
  creatorErrorMessage,
  getMyCreatorVideos,
  joinCreator,
  withdrawCreatorVideo,
} from '../services/creatorApi';
import { formatDate, formatDuration, videoStatusInfo } from '../utils/creatorForm';

function Checkbox({ checked, onToggle, children, error }) {
  return (
    <>
      <Pressable style={styles.checkRow} onPress={onToggle} accessibilityRole="checkbox" accessibilityState={{ checked }}>
        <Ionicons name={checked ? 'checkbox' : 'square-outline'} size={s(22)} color={checked ? COLORS.gold : COLORS.textDim} />
        <Text style={styles.checkText}>{children}</Text>
      </Pressable>
      {error ? <Text style={styles.fieldError}>{error}</Text> : null}
    </>
  );
}

function TermsModal({ visible, onClose }) {
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
        <CommunityTopBar backLabel="Schließen" onBack={onClose} />
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={styles.title}>Creator-Regeln</Text>
          <Text style={styles.muted}>Version {CREATOR_TERMS_VERSION}</Text>
          {CREATOR_TERMS.map((section) => (
            <View key={section.title} style={styles.card}>
              <Text style={styles.cardTitle}>{section.title}</Text>
              <Text style={styles.cardText}>{section.text}</Text>
            </View>
          ))}
          <Text style={styles.muted}>Zusätzlich gelten die Community-Regeln von Grow.</Text>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

function JoinCard({ termsVersion, onJoined }) {
  const [accepted, setAccepted] = useState(false);
  const [showTerms, setShowTerms] = useState(false);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const join = async () => {
    if (busy) return;
    if (!accepted) {
      setError('Bitte stimme den Creator-Regeln zu.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const me = await joinCreator(termsVersion || CREATOR_TERMS_VERSION);
      onJoined(me);
    } catch (err) {
      setError(creatorErrorMessage(err, 'Das hat nicht geklappt. Bitte versuch es erneut.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View>
      <Text style={styles.lead}>
        Als Creator kannst du deine eigenen Videos hochladen. Jedes Video schaut sich unser Team an, bevor es im Feed von Grow erscheint.
      </Text>
      <View style={styles.card}>
        <Text style={styles.cardTitle}>So funktioniert es</Text>
        <Text style={styles.cardText}>
          {'1. Creator werden – sofort, ohne Antrag.\n2. Videos hochladen (Hochformat, bis 90 Sekunden).\n3. Wir prüfen jedes Video und geben es frei.\n4. Dein Video ist im Feed, mit deinem Namen.'}
        </Text>
      </View>
      <Checkbox checked={accepted} onToggle={() => { setAccepted((value) => !value); setError(null); }}>
        Ich habe die <Text style={styles.link} onPress={() => setShowTerms(true)}>Creator-Regeln</Text> gelesen und stimme ihnen zu.
      </Checkbox>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Pressable style={[styles.primaryButton, busy && styles.disabled]} onPress={join} disabled={busy} accessibilityRole="button">
        {busy ? <ActivityIndicator color={COLORS.background} /> : <Text style={styles.primaryButtonText}>Creator werden</Text>}
      </Pressable>
      <TermsModal visible={showTerms} onClose={() => setShowTerms(false)} />
    </View>
  );
}

function VideoRow({ video, onWithdraw }) {
  const info = videoStatusInfo(video.status);
  const tone = STATUS_TONES[info.tone];
  return (
    <View style={[styles.card, { flexDirection: 'row' }]}>
      {video.thumbUrl
        ? <Image source={{ uri: video.thumbUrl }} style={{ width: s(64), height: s(96), borderRadius: s(10), backgroundColor: COLORS.backgroundCard }} />
        : <View style={{ width: s(64), height: s(96), borderRadius: s(10), backgroundColor: COLORS.backgroundCard, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="videocam-outline" size={s(22)} color={COLORS.textDim} /></View>}
      <View style={{ flex: 1, marginLeft: s(12) }}>
        <View style={[styles.pill, { backgroundColor: tone.backgroundColor }]}>
          <Text style={[styles.pillText, { color: tone.color }]}>{info.label}</Text>
        </View>
        <Text style={[styles.cardTitle, { marginTop: sv(6) }]} numberOfLines={2}>{video.title}</Text>
        <Text style={styles.muted}>
          {[formatDuration(video.durationMs), formatDate(video.createdAt)].filter(Boolean).join(' · ')}
        </Text>
        {video.status === 'rejected' && video.rejectionReason ? (
          <Text style={styles.cardText}>Begründung: {video.rejectionReason}</Text>
        ) : null}
        {video.status !== 'rejected' ? (
          <Pressable onPress={() => onWithdraw(video)} accessibilityRole="button" hitSlop={s(8)}>
            <Text style={[styles.link, { marginTop: sv(8) }]}>{video.status === 'approved' ? 'Aus dem Feed entfernen' : 'Zurückziehen'}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

function MyVideos() {
  const [videos, setVideos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const page = await getMyCreatorVideos();
      setVideos(page.videos);
    } catch (err) {
      setError(creatorErrorMessage(err, 'Deine Videos konnten nicht geladen werden.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const withdraw = (video) => {
    Alert.alert(
      video.status === 'approved' ? 'Video aus dem Feed entfernen?' : 'Video zurückziehen?',
      'Das Video wird gelöscht und ist danach nicht mehr in Grow zu sehen.',
      [
        { text: 'Abbrechen', style: 'cancel' },
        {
          text: 'Entfernen',
          style: 'destructive',
          onPress: async () => {
            try {
              await withdrawCreatorVideo(video.id);
              setVideos((current) => current.filter((item) => item.id !== video.id));
            } catch (err) {
              Alert.alert('Nicht entfernt', creatorErrorMessage(err));
            }
          },
        },
      ],
    );
  };

  return (
    <View>
      <Text style={styles.sectionTitle}>Meine Videos</Text>
      {loading && videos.length === 0 ? <ActivityIndicator color={COLORS.softGold} style={{ marginTop: sv(16) }} /> : null}
      {error ? <Pressable onPress={load}><Text style={styles.error}>{error} Tippen zum Wiederholen.</Text></Pressable> : null}
      {!loading && !error && videos.length === 0 ? (
        <Text style={styles.muted}>Noch keine Videos. Dein erstes Video wird nach der Prüfung im Feed gezeigt.</Text>
      ) : null}
      {videos.map((video) => <VideoRow key={video.id} video={video} onWithdraw={withdraw} />)}
    </View>
  );
}

function StatusCard({ icon, title, text }) {
  return (
    <View style={styles.card}>
      <Ionicons name={icon} size={s(28)} color={COLORS.gold} />
      <Text style={[styles.cardTitle, { marginTop: sv(8) }]}>{title}</Text>
      {text ? <Text style={styles.cardText}>{text}</Text> : null}
    </View>
  );
}

/** Creator-System: become a creator (no approval), upload and manage own videos. Route: /creator */
export default function CreatorHubScreen() {
  const { me: loadedMe, available, loading, error, reload } = useCreatorMe();
  const [joinedMe, setJoinedMe] = useState(null);
  const me = joinedMe ?? loadedMe;
  const status = me?.status;
  const left = me?.limits.videosLeftToday;

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <CommunityTopBar backLabel="Zurück" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>{status === CREATOR_STATUS.APPROVED ? 'Creator-Studio' : 'Creator werden'}</Text>

        {loading && !me ? <ActivityIndicator color={COLORS.softGold} style={{ marginTop: sv(32) }} /> : null}
        {error && !me ? <Pressable onPress={reload}><Text style={styles.error}>{error} Tippen zum Wiederholen.</Text></Pressable> : null}
        {available === false ? (
          <StatusCard icon="time-outline" title="Bald verfügbar" text="Das Creator-Programm ist gerade nicht geöffnet. Schau bald wieder vorbei." />
        ) : null}

        {me && status === CREATOR_STATUS.NONE ? (
          <JoinCard termsVersion={me.termsVersion} onJoined={(next) => { setJoinedMe(next); void reload(); }} />
        ) : null}

        {me && status === CREATOR_STATUS.SUSPENDED ? (
          <StatusCard
            icon="lock-closed-outline"
            title="Dein Creator-Zugang ist gesperrt"
            text="Deine Videos sind gerade nicht im Feed zu sehen. Bei Fragen schreib uns über Feedback im Profil."
          />
        ) : null}

        {me && status === CREATOR_STATUS.APPROVED ? (
          <>
            <Text style={styles.lead}>
              Lade motivierende Videos hoch (Hochformat, bis {me.limits.maxVideoSeconds} Sekunden). Jedes Video prüft unser Team, bevor es im Feed erscheint.
            </Text>
            <Pressable
              style={[styles.primaryButton, left === 0 && styles.disabled]}
              disabled={left === 0}
              onPress={() => router.push('/creator/upload')}
              accessibilityRole="button"
            >
              <Ionicons name="cloud-upload-outline" size={s(18)} color={COLORS.background} style={{ marginRight: s(8) }} />
              <Text style={styles.primaryButtonText}>Video hochladen</Text>
            </Pressable>
            {left === 0 ? (
              <Text style={styles.muted}>Du hast das Tageslimit von {me.limits.videosPerDay} Videos erreicht. Morgen geht es weiter.</Text>
            ) : null}
            <MyVideos />
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
