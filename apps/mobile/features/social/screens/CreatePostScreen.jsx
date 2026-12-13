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
import { pickerNeedsBase64 } from '../services/mediaUpload';
import { isVideoAsset, MAX_VIDEO_SECONDS, uploadMedia, videoProblem } from '../services/videoUpload';
import MentionSuggestionList from '../components/MentionSuggestionList';
import TagPeopleSheet from '../components/TagPeopleSheet';
import ZoomableImageModal from '../../../components/ZoomableImageModal';
import { useMentionSuggestions } from '../hooks/useMentionSuggestions';
import { createPost, deleteMediaUpload } from '../services/postApi';
import { tagSummary, toApiTags } from '../utils/postTags';
import { MAX_CAPTION_LENGTH, MAX_POST_IMAGES, assetKey, captionRemaining, mergeSelection, moveItem } from '../utils/postDraft';

/**
 * New post (S5, videos S11): pick up to 10 images or videos, order them, write a caption, share. Images are
 * uploaded one after another; finished uploads are remembered so a retry does not upload twice,
 * and uploads that never became a post are deleted when the screen closes.
 */
export default function CreatePostScreen() {
  const [assets, setAssets] = useState([]);
  // Tap a picture to check it large (pinch to zoom) before sharing.
  const [zoomUri, setZoomUri] = useState(null);
  const [caption, setCaption] = useState('');
  const [commentsEnabled, setCommentsEnabled] = useState(true);
  // S20: tagged people per photo and @mention suggestions in the caption.
  const [tags, setTags] = useState([]);
  const [tagging, setTagging] = useState(false);
  const [selection, setSelection] = useState(undefined);
  const [forcedSelection, setForcedSelection] = useState(undefined);
  const mention = useMentionSuggestions(caption, selection);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(null);
  const [error, setError] = useState(null);
  const uploadedRef = useRef(new Map());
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
      setError(null);
    } catch (err) {
      setError(getCommunityErrorMessage(err, 'Die Fotos konnten nicht geöffnet werden.'));
    } finally {
      pickingRef.current = false;
    }
  }, [assets.length, busy]);

  useEffect(() => { void pick(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => {
    if (postedRef.current) return;
    for (const upload of uploadedRef.current.values()) void deleteMediaUpload(upload.id).catch(() => null);
  }, []);

  const remove = useCallback((key) => {
    setAssets((current) => current.filter((asset) => assetKey(asset) !== key));
    const upload = uploadedRef.current.get(key);
    if (upload) {
      uploadedRef.current.delete(key);
      void deleteMediaUpload(upload.id).catch(() => null);
    }
  }, []);

  const share = useCallback(async () => {
    if (busy || assets.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const uploadIds = [];
      for (let index = 0; index < assets.length; index += 1) {
        const asset = assets[index];
        const key = assetKey(asset);
        setProgress({ current: index + 1, total: assets.length });
        let upload = uploadedRef.current.get(key);
        if (!upload) {
          try {
            upload = await uploadMedia(asset, { purpose: 'post' });
          } catch (err) {
            if (err?.code === 'MEDIA_BLOCKED') {
              setAssets((current) => current.filter((item) => assetKey(item) !== key));
              Alert.alert('Medium entfernt', `${isVideoAsset(asset) ? 'Video' : 'Bild'} ${index + 1} verstößt gegen die Community-Regeln und wurde aus dem Beitrag entfernt.`);
              return;
            }
            throw err;
          }
          uploadedRef.current.set(key, upload);
        }
        uploadIds.push(upload.id);
      }
      setProgress({ current: assets.length, total: assets.length, finishing: true });
      const post = await createPost({ uploadIds, caption: caption.trim(), commentsEnabled, tags: toApiTags(tags, assets.map(assetKey)) });
      postedRef.current = true;
      uploadedRef.current.clear();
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
  }, [assets, busy, caption, commentsEnabled, tags]);

  const close = useCallback(() => {
    if (busy) return;
    if (assets.length === 0 && !caption.trim()) { router.back(); return; }
    Alert.alert('Beitrag verwerfen?', 'Deine Auswahl und der Text gehen verloren.', [
      { text: 'Weiter bearbeiten', style: 'cancel' },
      { text: 'Verwerfen', style: 'destructive', onPress: () => router.back() },
    ]);
  }, [assets.length, busy, caption]);

  const remaining = captionRemaining(caption);

  return (
    <SafeAreaView style={communityStyles.screen} edges={['top', 'bottom']}>
      <CommunityTopBar
        backLabel="Abbrechen"
        onBack={close}
        right={<PillButton label="Teilen" busy={busy} disabled={assets.length === 0} onPress={share} />}
      />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={communityStyles.title}>Neuer Beitrag</Text>
          {error ? <ErrorBanner message={error} /> : null}

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
            {assets.map((asset, index) => {
              const key = assetKey(asset);
              return (
                <View key={key} style={styles.thumbWrap}>
                  {isVideoAsset(asset) ? (
                    <View style={[styles.thumb, styles.videoTile]}>
                      <Ionicons name="videocam" size={s(26)} color={COLORS.softGold} />
                      {asset.duration ? <Text style={styles.addText}>{Math.round(asset.duration / 1000)} s</Text> : null}
                    </View>
                  ) : (
                    <Pressable
                      onPress={() => setZoomUri(asset.uri)}
                      accessibilityRole="imagebutton"
                      accessibilityLabel={`Bild ${index + 1} groß ansehen`}
                    >
                      <Image source={{ uri: asset.uri }} style={[styles.thumb, styles.thumbImage]} resizeMode="contain" />
                    </Pressable>
                  )}
                  <View style={styles.thumbIndex}><Text style={styles.thumbIndexText}>{index + 1}</Text></View>
                  {!busy ? (
                    <>
                      <Pressable onPress={() => remove(key)} style={styles.thumbRemove} hitSlop={s(6)} accessibilityRole="button" accessibilityLabel="Entfernen">
                        <Ionicons name="close" size={s(14)} color={COLORS.white} />
                      </Pressable>
                      {assets.length > 1 ? (
                        <View style={styles.thumbMove}>
                          <Pressable onPress={() => setAssets((list) => moveItem(list, index, -1))} disabled={index === 0} hitSlop={s(4)} accessibilityLabel="Nach links">
                            <Ionicons name="chevron-back" size={s(16)} color={index === 0 ? COLORS.textFaint : COLORS.white} />
                          </Pressable>
                          <Pressable onPress={() => setAssets((list) => moveItem(list, index, 1))} disabled={index === assets.length - 1} hitSlop={s(4)} accessibilityLabel="Nach rechts">
                            <Ionicons name="chevron-forward" size={s(16)} color={index === assets.length - 1 ? COLORS.textFaint : COLORS.white} />
                          </Pressable>
                        </View>
                      ) : null}
                    </>
                  ) : null}
                </View>
              );
            })}
            {assets.length < MAX_POST_IMAGES && !busy ? (
              <Pressable onPress={pick} style={[styles.thumb, styles.addTile]} accessibilityRole="button" accessibilityLabel="Fotos oder Videos hinzufügen">
                <Ionicons name="add" size={s(28)} color={COLORS.softGold} />
                <Text style={styles.addText}>{assets.length === 0 ? 'Auswählen' : 'Mehr'}</Text>
              </Pressable>
            ) : null}
          </ScrollView>
          <Text style={communityStyles.hint}>{assets.length}/{MAX_POST_IMAGES} Fotos/Videos · Bild antippen zum Vergrößern · Reihenfolge mit den Pfeilen ändern · Videos bis {MAX_VIDEO_SECONDS.post} s</Text>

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
            disabled={busy || assets.length === 0}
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
                {progress.finishing ? 'Beitrag wird erstellt …' : `Datei ${progress.current} von ${progress.total} wird hochgeladen und geprüft …`}
              </Text>
            </View>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
      <ZoomableImageModal visible={Boolean(zoomUri)} uri={zoomUri} onClose={() => setZoomUri(null)} />
      <TagPeopleSheet
        visible={tagging}
        photos={assets.map((asset) => ({ key: assetKey(asset), uri: asset.uri, isVideo: isVideoAsset(asset), width: asset.width, height: asset.height }))}
        tags={tags.filter((tag) => assets.some((asset) => assetKey(asset) === tag.key))}
        onClose={() => setTagging(false)}
        onDone={(next) => { setTags(next); setTagging(false); }}
      />
    </SafeAreaView>
  );
}

const THUMB = s(96);

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { paddingHorizontal: s(16), paddingBottom: sv(40) },
  strip: { paddingVertical: sv(12) },
  thumbWrap: { marginRight: s(8) },
  videoTile: { alignItems: 'center', justifyContent: 'center' },
  thumb: { width: THUMB, height: THUMB * 1.25, borderRadius: s(12), backgroundColor: COLORS.darkCard },
  // Whole photo visible, letterboxed in black (like the published post).
  thumbImage: { backgroundColor: '#000' },
  thumbIndex: {
    position: 'absolute', top: s(6), left: s(6), minWidth: s(20), height: s(20), borderRadius: s(10),
    backgroundColor: COLORS.gold, alignItems: 'center', justifyContent: 'center',
  },
  thumbIndexText: { color: COLORS.background, fontSize: sf(11), fontWeight: '900' },
  thumbRemove: {
    position: 'absolute', top: s(6), right: s(6), width: s(22), height: s(22), borderRadius: s(11),
    backgroundColor: 'rgba(0,0,0,0.65)', alignItems: 'center', justifyContent: 'center',
  },
  thumbMove: {
    position: 'absolute', bottom: s(6), left: s(6), right: s(6), flexDirection: 'row', justifyContent: 'space-between',
    backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: s(10), paddingHorizontal: s(4), paddingVertical: sv(2),
  },
  addTile: { alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderStyle: 'dashed', borderColor: COLORS.goldBorder },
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
