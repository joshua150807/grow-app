import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';
import CommunityTopBar from '../../community/components/CommunityTopBar';
import ErrorBanner from '../../community/components/ErrorBanner';
import PillButton from '../../community/components/PillButton';
import { getCommunityErrorMessage } from '../../community/utils/communityErrors';
import { communityStyles } from '../../community/styles/communityStyles';
import { getManipulator, pickerNeedsBase64 } from '../services/mediaUpload';
import { makePreview, processPhoto } from '../services/photoProcess';
import PostEditStep from '../components/PostEditStep';
import { canFilter } from '../utils/nativeCapabilities';
import { applyLookToAll, defaultEdit, editSignature, resolveAspect } from '../utils/photoEdit';
import { isVideoAsset, MAX_VIDEO_SECONDS, uploadMedia, videoProblem } from '../services/videoUpload';
import MentionSuggestionList from '../components/MentionSuggestionList';
import TagPeopleSheet from '../components/TagPeopleSheet';
import PostLocationRow from '../components/PostLocationRow';
import PostMusicRow from '../components/PostMusicRow';
import ZoomableImageModal from '../../../components/ZoomableImageModal';
import { useMentionSuggestions } from '../hooks/useMentionSuggestions';
import { createPost, deleteMediaUpload } from '../services/postApi';
import { createUploadCache } from '../services/uploadCache';
import { tagSummary, toApiTags } from '../utils/postTags';
import { MAX_CAPTION_LENGTH, MAX_POST_IMAGES, assetKey, captionRemaining, mergeSelection, moveItem } from '../utils/postDraft';

/**
 * New post (S5, videos S11): pick up to 10 images or videos, order them, write a caption, share. Finished uploads are remembered so a retry does not upload twice,
 * and uploads that never became a post are deleted when the screen closes.
 *
 * S22d: two steps like the familiar flow. "edit": format for the whole post, crop per photo (drag/pinch),
 * filters + adjustments (with Skia). "Weiter" renders the edited photos once (cached per edit), then
 * "details": caption, tags on the rendered photos, comments. Uploads are cached per photo and edit,
 * so going back and changing one photo only uploads that photo again.
 * S22h: uploads start in the background as soon as the caption step opens and run side by side,
 * so "Teilen" mostly only waits for the post itself.
 */
const CROP_AVAILABLE = Boolean(getManipulator());
const FILTERS_AVAILABLE = CROP_AVAILABLE && canFilter();

/** Only the crop part of an edit; tags are placed on the cropped photo and must go when it changes. */
function cropSignature(asset, aspect, edit) {
  return editSignature(asset, aspect, edit, { canFilter: false });
}

export default function CreatePostScreen() {
  const [assets, setAssets] = useState([]);
  const [step, setStep] = useState('edit');
  const [aspectId, setAspectId] = useState('original');
  const [edits, setEdits] = useState({});
  const [previews, setPreviews] = useState({});
  const [selectedKey, setSelectedKey] = useState(null);
  const [preparing, setPreparing] = useState(null);
  const [final, setFinal] = useState([]);
  const previewRequestedRef = useRef(new Set());
  const processedRef = useRef(new Map());
  const lastCropRef = useRef({});
  // Tap a picture to check it large (pinch to zoom) before sharing.
  const [zoomUri, setZoomUri] = useState(null);
  const [caption, setCaption] = useState('');
  const [commentsEnabled, setCommentsEnabled] = useState(true);
  // S22e: optional place (name + town).
  const [location, setLocation] = useState(null);
  const [music, setMusic] = useState(null);
  // S20: tagged people per photo and @mention suggestions in the caption.
  const [tags, setTags] = useState([]);
  const [tagging, setTagging] = useState(false);
  const [selection, setSelection] = useState(undefined);
  const [forcedSelection, setForcedSelection] = useState(undefined);
  const mention = useMentionSuggestions(caption, selection);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(null);
  const [error, setError] = useState(null);
  // S22h: uploads start in the background on the caption step and run side by side.
  const uploadsRef = useRef(null);
  if (!uploadsRef.current) {
    uploadsRef.current = createUploadCache({ upload: (item) => uploadMedia(item, { purpose: 'post' }), remove: deleteMediaUpload });
  }
  const postedRef = useRef(false);
  const pickingRef = useRef(false);

  const pick = useCallback(async () => {
    if (pickingRef.current || busy) return;
    pickingRef.current = true;
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Berechtigung nötig', 'Bitte erlaube Grow den Zugriff auf deine Fotos, um einen Beitrag zu erstellen.');
        return;
      }
      const remaining = MAX_POST_IMAGES - assets.length;
      if (remaining <= 0) return;
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images', 'videos'],
        videoMaxDuration: MAX_VIDEO_SECONDS.post,
        allowsMultipleSelection: true,
        selectionLimit: remaining,
        orderedSelection: true,
        quality: 1,
        base64: pickerNeedsBase64(),
        exif: false,
      });
      if (result.canceled) return;
      const problems = [];
      const usable = result.assets.filter((asset) => {
        if (!isVideoAsset(asset)) return true;
        const problem = videoProblem(asset, 'post');
        if (problem) problems.push(problem);
        return !problem;
      });
      if (problems.length > 0) Alert.alert('Video nicht möglich', [...new Set(problems)].join('\n'));
      setAssets((current) => mergeSelection(current, usable));
      if (usable.length > 0) setSelectedKey((current) => current ?? assetKey(usable[0]));
      setError(null);
    } catch (err) {
      setError(getCommunityErrorMessage(err, 'Die Fotos konnten nicht geöffnet werden.'));
    } finally {
      pickingRef.current = false;
    }
  }, [assets.length, busy]);

  useEffect(() => { void pick(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => {
    if (!postedRef.current) uploadsRef.current.dropAll();
  }, []);

  // Upright, smaller copies for the editor preview (made once per photo).
  useEffect(() => {
    if (!CROP_AVAILABLE) return;
    for (const asset of assets) {
      const key = assetKey(asset);
      if (isVideoAsset(asset) || previewRequestedRef.current.has(key)) continue;
      previewRequestedRef.current.add(key);
      void makePreview(asset).then((preview) => setPreviews((current) => ({ ...current, [key]: preview })));
    }
  }, [assets]);

  const forgetUpload = useCallback((key) => uploadsRef.current.drop(key), []);

  const remove = useCallback((key) => {
    setAssets((current) => {
      const next = current.filter((asset) => assetKey(asset) !== key);
      setSelectedKey((selected) => (selected === key ? (next[0] ? assetKey(next[0]) : null) : selected));
      return next;
    });
    setFinal((current) => current.filter((item) => item.key !== key));
    setTags((current) => current.filter((tag) => tag.key !== key));
    processedRef.current.delete(key);
    forgetUpload(key);
  }, [forgetUpload]);

  const aspect = resolveAspect(aspectId, assets[0]);

  const goToDetails = useCallback(async () => {
    if (preparing || assets.length === 0) return;
    setError(null);
    const next = [];
    const crops = {};
    try {
      for (let index = 0; index < assets.length; index += 1) {
        const asset = assets[index];
        const key = assetKey(asset);
        if (isVideoAsset(asset) || !CROP_AVAILABLE) {
          next.push({ ...asset, key, sig: 'raw' });
          continue;
        }
        const edit = edits[key] ?? defaultEdit();
        const sig = editSignature(asset, aspect, edit, { canFilter: FILTERS_AVAILABLE });
        crops[key] = cropSignature(asset, aspect, edit);
        let cached = processedRef.current.get(key);
        if (cached?.sig !== sig) {
          setPreparing({ current: index + 1, total: assets.length });
          cached = { sig, asset: await processPhoto(asset, aspect, edit, { filters: FILTERS_AVAILABLE }) };
          processedRef.current.set(key, cached);
        }
        next.push({ ...cached.asset, key, sig });
      }
    } catch (err) {
      setPreparing(null);
      Alert.alert('Foto nicht bearbeitet', err?.code === 'MEDIA_EDIT_FAILED' ? err.message : 'Ein Foto konnte nicht vorbereitet werden. Bitte versuch es erneut.');
      return;
    }
    setPreparing(null);
    // Tags sit on the cropped photo: a new crop would move them to the wrong place, so they are removed.
    const moved = new Set(Object.keys(crops).filter((key) => key in lastCropRef.current && lastCropRef.current[key] !== crops[key]));
    lastCropRef.current = crops;
    const kept = tags.filter((tag) => !moved.has(tag.key));
    if (kept.length !== tags.length) {
      setTags(kept);
      Alert.alert('Markierungen entfernt', 'Du hast den Zuschnitt geändert. Markiere die Personen auf diesen Fotos bitte neu.');
    }
    setFinal(next);
    setStep('details');
    // S22h: upload while the caption is written; a later edit replaces the upload of that photo.
    uploadsRef.current.dropExcept(next.map((item) => item.key));
    for (const item of next) uploadsRef.current.start(item.key, item.sig, item);
  }, [aspect, assets, edits, preparing, tags]);

  const share = useCallback(async () => {
    if (busy || final.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      // S22h: all files at once (most are already running or done since the caption step).
      let done = 0;
      setProgress({ current: 0, total: final.length });
      const results = await Promise.allSettled(final.map((item) => uploadsRef.current.get(item.key, item.sig, item).then((upload) => {
        done += 1;
        setProgress({ current: done, total: final.length });
        return upload;
      })));
      const blocked = results.findIndex((result) => result.status === 'rejected' && result.reason?.code === 'MEDIA_BLOCKED');
      if (blocked >= 0) {
        remove(final[blocked].key);
        Alert.alert('Medium entfernt', `${isVideoAsset(final[blocked]) ? 'Video' : 'Bild'} ${blocked + 1} verstößt gegen die Community-Regeln und wurde aus dem Beitrag entfernt.`);
        return;
      }
      const failed = results.find((result) => result.status === 'rejected');
      if (failed) throw failed.reason;
      const uploadIds = results.map((result) => result.value.id);
      setProgress({ current: final.length, total: final.length, finishing: true });
      const post = await createPost({ uploadIds, caption: caption.trim(), commentsEnabled, location, music, tags: toApiTags(tags, final.map((item) => item.key)) });
      postedRef.current = true;
      uploadsRef.current.commit(final.map((item) => item.key));
      if (post.status === 'pending_review') {
        Alert.alert('Beitrag wird geprüft', 'Dein Beitrag ist gespeichert und erscheint, sobald die Prüfung abgeschlossen ist.');
      }
      router.replace({ pathname: '/social/post/[postId]', params: { postId: post.id } });
    } catch (err) {
      setError(getCommunityErrorMessage(err, 'Der Beitrag konnte nicht geteilt werden. Bitte versuch es erneut.'));
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }, [busy, caption, commentsEnabled, final, forgetUpload, location, music, remove, tags]);

  const close = useCallback(() => {
    if (busy || preparing) return;
    if (assets.length === 0 && !caption.trim()) { router.back(); return; }
    Alert.alert('Beitrag verwerfen?', 'Deine Auswahl und der Text gehen verloren.', [
      { text: 'Weiter bearbeiten', style: 'cancel' },
      { text: 'Verwerfen', style: 'destructive', onPress: () => router.back() },
    ]);
  }, [assets.length, busy, caption, preparing]);

  const remaining = captionRemaining(caption);

  if (step === 'edit') {
    return (
      <PostEditStep
        assets={assets}
        previews={previews}
        edits={edits}
        aspectId={aspectId}
        aspect={aspect}
        selectedKey={selectedKey}
        cropAvailable={CROP_AVAILABLE}
        filtersAvailable={FILTERS_AVAILABLE}
        preparing={preparing}
        onSelect={setSelectedKey}
        onAspect={setAspectId}
        onEdit={(key, edit) => setEdits((current) => ({ ...current, [key]: edit }))}
        onApplyAll={(key) => setEdits((current) => {
          const all = {};
          for (const asset of assets) if (!isVideoAsset(asset)) all[assetKey(asset)] = current[assetKey(asset)] ?? defaultEdit();
          return { ...current, ...applyLookToAll(all, current[key] ?? defaultEdit()) };
        })}
        onRemove={remove}
        onMove={(key, direction) => setAssets((list) => moveItem(list, list.findIndex((asset) => assetKey(asset) === key), direction))}
        onAdd={pick}
        onClose={close}
        onNext={goToDetails}
      />
    );
  }

  return (
    <SafeAreaView style={communityStyles.screen} edges={['top', 'bottom']}>
      <CommunityTopBar
        backLabel="Zurück"
        onBack={() => { if (!busy) setStep('edit'); }}
        right={<PillButton label="Teilen" busy={busy} disabled={final.length === 0} onPress={share} />}
      />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={communityStyles.title}>Neuer Beitrag</Text>
          {error ? <ErrorBanner message={error} /> : null}

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
            {final.map((item, index) => (
              <View key={item.key} style={styles.thumbWrap}>
                {isVideoAsset(item) ? (
                  <View style={[styles.thumb, styles.videoTile]}>
                    <Ionicons name="videocam" size={s(26)} color={COLORS.softGold} />
                    {item.duration ? <Text style={styles.addText}>{Math.round(item.duration / 1000)} s</Text> : null}
                  </View>
                ) : (
                  <Pressable
                    onPress={() => setZoomUri(item.uri)}
                    accessibilityRole="imagebutton"
                    accessibilityLabel={`Bild ${index + 1} groß ansehen`}
                  >
                    <Image source={{ uri: item.uri }} style={[styles.thumb, { width: Math.round(THUMB_HEIGHT * (item.width / item.height || 1)) }]} />
                  </Pressable>
                )}
                {final.length > 1 ? <View style={styles.thumbIndex}><Text style={styles.thumbIndexText}>{index + 1}</Text></View> : null}
              </View>
            ))}
          </ScrollView>
          <Text style={communityStyles.hint}>Bild antippen zum Vergrößern · Zuschnitt, Filter und Reihenfolge änderst du mit „Zurück“.</Text>

          <View style={styles.captionWrap}>
            <TextInput
              value={caption}
              onChangeText={setCaption}
              selection={forcedSelection}
              onSelectionChange={(event) => { setSelection(event.nativeEvent.selection); setForcedSelection(undefined); }}
              placeholder="Schreibe eine Bildunterschrift …"
              placeholderTextColor={COLORS.textFaint}
              style={styles.caption}
              multiline
              maxLength={MAX_CAPTION_LENGTH}
              editable={!busy}
            />
            <Text style={[styles.counter, remaining < 100 && styles.counterWarn]}>{remaining}</Text>
          </View>
          <MentionSuggestionList
            suggestions={mention.suggestions}
            style={styles.suggestions}
            onPick={(user) => {
              const next = mention.pick(user);
              setCaption(next.text);
              setSelection({ start: next.cursor, end: next.cursor });
              setForcedSelection({ start: next.cursor, end: next.cursor });
            }}
          />

          <Pressable
            onPress={() => setTagging(true)}
            disabled={busy || final.length === 0}
            style={({ pressed }) => [styles.tagRow, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel="Personen markieren"
          >
            <Ionicons name="person-add-outline" size={s(19)} color={COLORS.softGold} />
            <View style={styles.flex}>
              <Text style={styles.switchTitle}>Personen markieren</Text>
              {tags.length ? <Text style={styles.switchHint} numberOfLines={1}>{tagSummary(tags)}</Text> : null}
            </View>
            <Ionicons name="chevron-forward" size={s(16)} color={COLORS.textFaint} />
          </Pressable>

          <PostLocationRow value={location} onChange={setLocation} disabled={busy} />
          <PostMusicRow value={music} onChange={setMusic} disabled={busy} />

          <View style={styles.switchRow}>
            <View style={styles.flex}>
              <Text style={styles.switchTitle}>Kommentare erlauben</Text>
              <Text style={styles.switchHint}>Kannst du später jederzeit ändern.</Text>
            </View>
            <Switch
              value={commentsEnabled}
              onValueChange={setCommentsEnabled}
              disabled={busy}
              trackColor={{ true: COLORS.gold, false: COLORS.borderSubtle }}
            />
          </View>

          <Text style={styles.notice}>
            Bilder und Text werden vor der Veröffentlichung automatisch auf Verstöße gegen die Community-Regeln geprüft.
            Beiträge mit Video prüft zusätzlich unser Team, bevor andere sie sehen.
          </Text>

          {progress ? (
            <View style={styles.progress}>
              <ActivityIndicator color={COLORS.softGold} />
              <Text style={styles.progressText}>
                {progress.finishing ? 'Beitrag wird erstellt …' : (progress.total === 1 ? 'Wird hochgeladen und geprüft …' : `${progress.current} von ${progress.total} Dateien hochgeladen und geprüft …`)}
              </Text>
            </View>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
      <ZoomableImageModal visible={Boolean(zoomUri)} uri={zoomUri} onClose={() => setZoomUri(null)} />
      <TagPeopleSheet
        visible={tagging}
        photos={final.map((item) => ({ key: item.key, uri: item.uri, isVideo: isVideoAsset(item), width: item.width, height: item.height }))}
        tags={tags.filter((tag) => final.some((item) => item.key === tag.key))}
        onClose={() => setTagging(false)}
        onDone={(next) => { setTags(next); setTagging(false); }}
      />
    </SafeAreaView>
  );
}

const THUMB_HEIGHT = s(110);

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { paddingHorizontal: s(16), paddingBottom: sv(40) },
  strip: { paddingVertical: sv(12) },
  thumbWrap: { marginRight: s(8) },
  videoTile: { alignItems: 'center', justifyContent: 'center' },
  thumb: { width: THUMB_HEIGHT * 0.8, height: THUMB_HEIGHT, borderRadius: s(12), backgroundColor: COLORS.darkCard },
  thumbIndex: {
    position: 'absolute', top: s(6), left: s(6), minWidth: s(20), height: s(20), borderRadius: s(10),
    backgroundColor: COLORS.gold, alignItems: 'center', justifyContent: 'center',
  },
  thumbIndexText: { color: COLORS.background, fontSize: sf(11), fontWeight: '900' },
  addText: { color: COLORS.softGold, fontSize: sf(12), fontWeight: '800', marginTop: sv(4) },
  captionWrap: {
    borderRadius: s(14), borderWidth: 1, borderColor: COLORS.goldBorder, backgroundColor: COLORS.toolsCardSoft,
    paddingHorizontal: s(12), paddingTop: sv(10), paddingBottom: sv(6), marginBottom: sv(14),
  },
  caption: { color: COLORS.white, fontSize: sf(15), minHeight: sv(90), textAlignVertical: 'top' },
  counter: { alignSelf: 'flex-end', color: COLORS.textFaint, fontSize: sf(11) },
  counterWarn: { color: COLORS.errorLight },
  suggestions: { marginTop: -sv(8), marginBottom: sv(12), borderRadius: s(12) },
  tagRow: {
    flexDirection: 'row', alignItems: 'center', gap: s(10), paddingVertical: sv(12),
    borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: COLORS.borderSubtle, marginBottom: sv(6),
  },
  pressed: { opacity: 0.7 },
  switchRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: sv(8) },
  switchTitle: { color: COLORS.textPrimary, fontSize: sf(15), fontWeight: '700' },
  switchHint: { color: COLORS.textDim, fontSize: sf(12), marginTop: sv(2) },
  notice: { color: COLORS.textDim, fontSize: sf(12), lineHeight: sf(17), marginTop: sv(12) },
  progress: { flexDirection: 'row', alignItems: 'center', marginTop: sv(18) },
  progressText: { color: COLORS.textSecondary, fontSize: sf(13), marginLeft: s(10), flexShrink: 1 },
});
