import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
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
  submitCreatorApplication,
  withdrawCreatorVideo,
} from '../services/creatorApi';
import {
  APPLICATION_LIMITS,
  formatDate,
  formatDuration,
  validateApplication,
  videoStatusInfo,
} from '../utils/creatorForm';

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

function Field({ label, value, onChangeText, max, multiline = false, placeholder, error, autoCapitalize }) {
  return (
    <>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={[styles.input, multiline && styles.multiline]}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={COLORS.textFaint}
        multiline={multiline}
        maxLength={max}
        autoCapitalize={autoCapitalize}
      />
      {max ? <Text style={styles.counter}>{value.trim().length}/{max}</Text> : null}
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

function ApplicationForm({ termsVersion, onSubmitted }) {
  const [motivation, setMotivation] = useState('');
  const [experience, setExperience] = useState('');
  const [contentFocus, setContentFocus] = useState('');
  const [links, setLinks] = useState(['']);
  const [confirmedAdult, setConfirmedAdult] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [showTerms, setShowTerms] = useState(false);
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState(null);
  const [busy, setBusy] = useState(false);

  const updateLink = (index, value) => setLinks((current) => current.map((link, i) => (i === index ? value : link)));

  const submit = async () => {
    if (busy) return;
    const nextErrors = validateApplication({ motivation, experience, contentFocus, links, confirmedAdult, acceptedTerms });
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;
    setBusy(true);
    setSubmitError(null);
    try {
      await submitCreatorApplication({ motivation, experience, contentFocus, socialLinks: links, termsVersion: termsVersion || CREATOR_TERMS_VERSION });
      onSubmitted();
    } catch (error) {
      setSubmitError(creatorErrorMessage(error, 'Dein Antrag konnte nicht gesendet werden.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View>
      <Field
        label="Warum möchtest du Creator bei Grow werden?"
        value={motivation}
        onChangeText={setMotivation}
        max={APPLICATION_LIMITS.motivationMax}
        multiline
        placeholder="Erzähl uns, was du zeigen möchtest und warum es andere motiviert."
        error={errors.motivation}
      />
      <Field
        label="Erfahrung mit Videos (optional)"
        value={experience}
        onChangeText={setExperience}
        max={APPLICATION_LIMITS.experienceMax}
        multiline
        placeholder="Z. B. seit 2 Jahren Reels zu Training und Disziplin"
        error={errors.experience}
      />
      <Field
        label="Deine Themen (optional)"
        value={contentFocus}
        onChangeText={setContentFocus}
        max={APPLICATION_LIMITS.contentFocusMax}
        placeholder="Z. B. Mindset, Fitness, Lernen"
        error={errors.contentFocus}
      />
      <Text style={styles.label}>Links zu deinen Kanälen (optional, bis zu {APPLICATION_LIMITS.links})</Text>
      {links.map((link, index) => (
        <TextInput
          key={index}
          style={[styles.input, index > 0 && { marginTop: sv(8) }]}
          value={link}
          onChangeText={(value) => updateLink(index, value)}
          placeholder="https://instagram.com/deinname"
          placeholderTextColor={COLORS.textFaint}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          maxLength={APPLICATION_LIMITS.linkMax}
        />
      ))}
      {links.length < APPLICATION_LIMITS.links ? (
        <Pressable onPress={() => setLinks((current) => [...current, ''])} accessibilityRole="button">
          <Text style={[styles.link, { marginTop: sv(8) }]}>+ Weiteren Link hinzufügen</Text>
        </Pressable>
      ) : null}
      {errors.links ? <Text style={styles.fieldError}>{errors.links}</Text> : null}

      <Checkbox checked={confirmedAdult} onToggle={() => setConfirmedAdult((value) => !value)} error={errors.confirmedAdult}>
        Ich bin mindestens 18 Jahre alt.
      </Checkbox>
      <Checkbox checked={acceptedTerms} onToggle={() => setAcceptedTerms((value) => !value)} error={errors.acceptedTerms}>
        Ich habe die <Text style={styles.link} onPress={() => setShowTerms(true)}>Creator-Regeln</Text> gelesen und stimme ihnen zu.
      </Checkbox>

      {submitError ? <Text style={styles.error}>{submitError}</Text> : null}
      <Pressable style={[styles.primaryButton, busy && styles.disabled]} onPress={submit} disabled={busy} accessibilityRole="button">
        {busy ? <ActivityIndicator color={COLORS.background} /> : <Text style={styles.primaryButtonText}>Antrag senden</Text>}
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

/** Creator-System: apply, follow the application, upload and manage own videos. Route: /creator */
export default function CreatorHubScreen() {
  const { me, available, loading, error, reload } = useCreatorMe();
  const [justApplied, setJustApplied] = useState(false);

  const status = me?.status;
  const canApply = status === CREATOR_STATUS.NONE || (status === CREATOR_STATUS.REJECTED && !me?.canReapplyAt);
  const left = me?.limits.videosLeftToday;

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <CommunityTopBar backLabel="Zurück" onBack={() => router.back()} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.title}>{status === CREATOR_STATUS.APPROVED ? 'Creator-Studio' : 'Creator werden'}</Text>

          {loading && !me ? <ActivityIndicator color={COLORS.softGold} style={{ marginTop: sv(32) }} /> : null}
          {error ? <Pressable onPress={reload}><Text style={styles.error}>{error} Tippen zum Wiederholen.</Text></Pressable> : null}
          {available === false ? (
            <StatusCard icon="time-outline" title="Bald verfügbar" text="Das Creator-Programm ist gerade nicht geöffnet. Schau bald wieder vorbei." />
          ) : null}

          {me && canApply && !justApplied ? (
            <>
              <Text style={styles.lead}>
                Du machst motivierende Videos? Bewirb dich als Creator. Nach unserer Freigabe kannst du Videos hochladen, die wir
                prüfen und dann im Feed von Grow zeigen.
              </Text>
              {status === CREATOR_STATUS.REJECTED && me.application?.rejectionReason ? (
                <StatusCard icon="information-circle-outline" title="Dein letzter Antrag" text={`Begründung: ${me.application.rejectionReason}`} />
              ) : null}
              <ApplicationForm termsVersion={me.termsVersion} onSubmitted={() => { setJustApplied(true); void reload(); }} />
            </>
          ) : null}

          {me && (status === CREATOR_STATUS.PENDING || (justApplied && status !== CREATOR_STATUS.APPROVED)) ? (
            <StatusCard
              icon="hourglass-outline"
              title="Dein Antrag wird geprüft"
              text="Wir schauen uns deinen Antrag an und melden uns per Push-Nachricht. Das dauert meist ein paar Tage."
            />
          ) : null}

          {me && status === CREATOR_STATUS.REJECTED && me.canReapplyAt ? (
            <StatusCard
              icon="close-circle-outline"
              title="Dein Antrag wurde abgelehnt"
              text={[
                me.application?.rejectionReason ? `Begründung: ${me.application.rejectionReason}` : null,
                `Ab dem ${formatDate(me.canReapplyAt)} kannst du einen neuen Antrag stellen.`,
              ].filter(Boolean).join('\n\n')}
            />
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
                Lade motivierende Videos hoch (bis {me.limits.maxVideoSeconds} Sekunden). Jedes Video prüft unser Team, bevor es im Feed erscheint.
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
              <Text style={styles.muted}>
                {left === 0
                  ? `Du hast heute schon ${me.limits.videosPerDay} Videos eingereicht. Morgen geht es weiter.`
                  : `Heute noch ${left ?? me.limits.videosPerDay} von ${me.limits.videosPerDay} Videos möglich.`}
              </Text>
              <MyVideos />
            </>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
