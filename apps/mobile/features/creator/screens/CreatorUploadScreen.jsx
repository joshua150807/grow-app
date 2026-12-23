import { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';

import { COLORS } from '../../../constants/colors';
import { s, sv } from '../../../constants/layout';
import CommunityTopBar from '../../community/components/CommunityTopBar';
import { MAX_VIDEO_SECONDS, uploadVideo, videoProblem } from '../../social/services/videoUpload';
import { creatorStyles as styles } from '../components/creatorStyles';
import { creatorErrorMessage, submitCreatorVideo } from '../services/creatorApi';
import {
  VIDEO_LIMITS,
  formatDuration,
  uploadProgress,
  uploadStepLabel,
  validateVideoDraft,
} from '../utils/creatorForm';

function ProgressBar({ value }) {
  return (
    <View style={{ height: sv(8), borderRadius: sv(4), backgroundColor: COLORS.progressTrack, overflow: 'hidden', marginTop: sv(12) }}>
      <View style={{ width: `${Math.round(value * 100)}%`, height: '100%', backgroundColor: COLORS.gold }} />
    </View>
  );
}

/** Creator-System: pick a video, give it a title, upload, submit for review. Route: /creator/upload */
export default function CreatorUploadScreen() {
  const [asset, setAsset] = useState(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [errors, setErrors] = useState({});
  const [step, setStep] = useState(null);
  const [fraction, setFraction] = useState(0);
  const [error, setError] = useState(null);
  const busyRef = useRef(false);
  const busy = step !== null && step !== 'done';

  const pick = async () => {
    if (busy) return;
    setError(null);
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Kein Zugriff', 'Bitte erlaube Grow den Zugriff auf deine Videos in den Einstellungen.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['videos'],
        videoMaxDuration: MAX_VIDEO_SECONDS.creator,
        allowsMultipleSelection: false,
        quality: 1,
        exif: false,
      });
      if (result.canceled || !result.assets?.[0]) return;
      const next = result.assets[0];
      const problem = videoProblem(next, 'creator');
      if (problem) {
        setAsset(null);
        setError(problem);
        return;
      }
      setAsset(next);
      setErrors((current) => ({ ...current, video: undefined }));
    } catch {
      setError('Die Mediathek konnte nicht geöffnet werden.');
    }
  };

  const submit = async () => {
    if (busyRef.current) return;
    const nextErrors = validateVideoDraft({ title, description, hasVideo: Boolean(asset) });
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;
    busyRef.current = true;
    setError(null);
    setFraction(0);
    try {
      const upload = await uploadVideo(asset, {
        purpose: 'creator',
        onStep: setStep,
        onProgress: setFraction,
      });
      setStep('submit');
      await submitCreatorVideo({ uploadId: upload.id, title, description });
      setStep('done');
      Alert.alert(
        'Video eingereicht',
        'Danke! Unser Team prüft dein Video. Du bekommst eine Push-Nachricht, sobald es live ist.',
        [{ text: 'OK', onPress: () => router.back() }],
      );
    } catch (err) {
      setStep(null);
      setError(creatorErrorMessage(err, 'Das Video konnte nicht hochgeladen werden. Bitte versuch es erneut.'));
    } finally {
      busyRef.current = false;
    }
  };

  const landscape = asset && Number(asset.width) > Number(asset.height);

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <CommunityTopBar backLabel="Zurück" onBack={() => { if (!busy) router.back(); }} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.title}>Video hochladen</Text>
          <Text style={styles.lead}>
            Hochformat, höchstens {MAX_VIDEO_SECONDS.creator} Sekunden und 150 MB. Unser Team prüft jedes Video, bevor es im Feed erscheint.
          </Text>

          <Pressable style={[styles.card, { alignItems: 'center' }]} onPress={pick} disabled={busy} accessibilityRole="button">
            <Ionicons name={asset ? 'checkmark-circle' : 'videocam-outline'} size={s(32)} color={COLORS.gold} />
            <Text style={[styles.cardTitle, { marginTop: sv(8) }]}>{asset ? 'Video ausgewählt' : 'Video auswählen'}</Text>
            {asset ? (
              <Text style={styles.muted}>
                {[formatDuration(asset.duration), asset.fileSize ? `${Math.round(asset.fileSize / 1024 / 1024)} MB` : null].filter(Boolean).join(' · ')}
                {' · Tippen zum Ändern'}
              </Text>
            ) : null}
          </Pressable>
          {errors.video ? <Text style={styles.fieldError}>{errors.video}</Text> : null}
          {landscape ? <Text style={styles.muted}>Hinweis: Das Video ist im Querformat. Im Feed wirken Hochformat-Videos am besten.</Text> : null}

          <Text style={styles.label}>Titel</Text>
          <TextInput
            style={styles.input}
            value={title}
            onChangeText={setTitle}
            placeholder="Worum geht es?"
            placeholderTextColor={COLORS.textFaint}
            maxLength={VIDEO_LIMITS.titleMax}
            editable={!busy}
          />
          <Text style={styles.counter}>{title.trim().length}/{VIDEO_LIMITS.titleMax}</Text>
          {errors.title ? <Text style={styles.fieldError}>{errors.title}</Text> : null}

          <Text style={styles.label}>Beschreibung (optional, nur fürs Team)</Text>
          <TextInput
            style={[styles.input, styles.multiline]}
            value={description}
            onChangeText={setDescription}
            placeholder="Was sollen wir zu dem Video wissen?"
            placeholderTextColor={COLORS.textFaint}
            multiline
            maxLength={VIDEO_LIMITS.descriptionMax}
            editable={!busy}
          />
          <Text style={styles.counter}>{description.trim().length}/{VIDEO_LIMITS.descriptionMax}</Text>
          {errors.description ? <Text style={styles.fieldError}>{errors.description}</Text> : null}

          {step ? (
            <View style={{ marginTop: sv(16) }}>
              <Text style={styles.muted}>{uploadStepLabel(step)}</Text>
              <ProgressBar value={uploadProgress(step, fraction)} />
            </View>
          ) : null}
          {error ? <Text style={styles.error}>{error}</Text> : null}

          <Pressable style={[styles.primaryButton, busy && styles.disabled]} onPress={submit} disabled={busy} accessibilityRole="button">
            {busy ? <ActivityIndicator color={COLORS.background} /> : <Text style={styles.primaryButtonText}>Zur Prüfung einreichen</Text>}
          </Pressable>
          <Text style={styles.muted}>Bitte lass die App während des Hochladens geöffnet.</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
