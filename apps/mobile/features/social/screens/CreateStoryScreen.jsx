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
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';
import { getCommunityErrorMessage } from '../../community/utils/communityErrors';
import DraggableOverlay from '../components/DraggableOverlay';
import { DrawingSurface, DrawingToolbar, DrawingTopBar } from '../components/DrawingCanvas';
import StoryDrawingLayer from '../components/StoryDrawingLayer';
import { MentionPicker, PollComposer, QuestionComposer } from '../components/StoryStickerComposers';
import PostVideo from '../components/PostVideo';
import StoryCamera from '../components/StoryCamera';
import { overlayTextStyle } from '../components/StoryOverlayLayer';
import { pickerNeedsBase64 } from '../services/mediaUpload';
import { deleteMediaUpload } from '../services/postApi';
import { savePhotoFromView, saveVideo } from '../services/saveStory';
import { createStory } from '../services/storyApi';
import { isVideoAsset, MAX_VIDEO_SECONDS, uploadMedia, videoProblem } from '../services/videoUpload';
import {
  MAX_OVERLAY_TEXT,
  MAX_STORY_OVERLAYS,
  STORY_EMOJIS,
  TEXT_ALIGNS,
  TEXT_BACKGROUNDS,
  TEXT_COLORS,
  TEXT_FONTS,
  addOverlay,
  createEmojiOverlay,
  createMentionOverlay,
  createPollOverlay,
  createQuestionOverlay,
  createTextOverlay,
  createTimeOverlay,
  removeOverlay,
  stickerProblem,
  toApiOverlays,
  updateOverlay,
} from '../utils/storyState';
import { undoStroke } from '../utils/drawing';
import { canDraw, canSave, canUseCamera } from '../utils/nativeCapabilities';

const FONT_LABELS = { classic: 'Klassisch', bold: 'Fett', serif: 'Serif', mono: 'Mono' };
const BACKGROUND_ICONS = { none: 'text-outline', solid: 'square', soft: 'square-outline' };
const ALIGN_ICONS = { center: 'format-align-center', left: 'format-align-left', right: 'format-align-right' };
// S17b: the sticker tray above the emoji grid.
const STICKERS = [
  { type: 'time', label: 'Uhrzeit', icon: 'time-outline' },
  { type: 'mention', label: '@Erwähnung', icon: 'at' },
  { type: 'poll', label: 'Umfrage', icon: 'stats-chart-outline' },
  { type: 'question', label: 'Frage', icon: 'help-circle-outline' },
];

/**
 * New story (S10, S12): take or pick a photo or video, add text and emoji layers, share for 24 h.
 * S17b: text alignment and stickers (time, @mention, poll, question); tap a sticker to edit it.
 * Layers are stored as data and drawn by the app, so they can be checked as text by the server.
 * S17a: starts in the full-screen story camera when the build has expo-camera (else the picker).
 * S17b-2: freehand drawing (one layer under the others) and saving to the device (needs the
 * native build that ships react-native-svg / view-shot / media-library; hidden in older builds).
 */
// Share buttons and the hint line below the picture.
const STORY_BOTTOM_AREA = sv(118);

export default function CreateStoryScreen() {
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const [asset, setAsset] = useState(null);
  const [overlays, setOverlays] = useState([]);
  const [editing, setEditing] = useState(null);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [composer, setComposer] = useState(null);
  const [dragging, setDragging] = useState(null);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(null);
  const [strokes, setStrokes] = useState([]);
  const [brush, setBrush] = useState(null);
  const [saving, setSaving] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [drawAvailable] = useState(() => canDraw());
  const [cameraAvailable] = useState(() => canUseCamera());
  const insets = useSafeAreaInsets();
  const boxRef = useRef(null);
  const uploadRef = useRef(null);
  const postedRef = useRef(false);
  // Guards for sharing: a second tap (e.g. "Teilen" right after "Enge Freunde") must not start a
  // second upload, and nothing may touch state once the screen is gone after posting.
  const sharingRef = useRef(false);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  // 9:16 box that fits the screen; the viewer uses the same box, so layers land in the same place.
  // The 9:16 picture uses all height between the safe areas except the share buttons below;
  // the tool bar floats over its top edge (like Instagram) instead of taking space. It used
  // to subtract a fixed amount, so on some phones the picture grew over the tool bar.
  const boxWidth = Math.min(
    screenWidth,
    Math.max(0, screenHeight - insets.top - insets.bottom - STORY_BOTTOM_AREA) * (9 / 16),
  );
  const boxHeight = boxWidth * (16 / 9);

  useEffect(() => () => {
    if (!postedRef.current && uploadRef.current) void deleteMediaUpload(uploadRef.current.id).catch(() => null);
  }, []);

  const dropUpload = useCallback(() => {
    if (!uploadRef.current) return;
    void deleteMediaUpload(uploadRef.current.id).catch(() => null);
    uploadRef.current = null;
  }, []);

  /** From the picker or the story camera (S17a). */
  const accept = useCallback((picked) => {
    if (!picked) return;
    if (isVideoAsset(picked)) {
      const problem = videoProblem(picked, 'story');
      if (problem) { Alert.alert('Video nicht möglich', problem); return; }
    }
    dropUpload();
    setAsset(picked);
  }, [dropUpload]);

  /** Back to the camera with an empty editor (S17a). */
  const backToCamera = useCallback(() => {
    dropUpload();
    setAsset(null);
    setOverlays([]);
    setStrokes([]);
    setBrush(null);
    setEditing(null);
    setComposer(null);
    setEmojiOpen(false);
  }, [dropUpload]);

  const choose = useCallback(async (source) => {
    try {
      const permission = source === 'camera'
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Berechtigung nötig', source === 'camera'
          ? 'Bitte erlaube Grow den Zugriff auf deine Kamera, um eine Story aufzunehmen.'
          : 'Bitte erlaube Grow den Zugriff auf deine Fotos, um eine Story zu teilen.');
        return;
      }
      const options = {
        mediaTypes: ['images', 'videos'],
        videoMaxDuration: MAX_VIDEO_SECONDS.story,
        quality: 1,
        base64: pickerNeedsBase64(),
        exif: false,
      };
      const result = source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
      if (result.canceled || !result.assets?.[0]) return;
      accept(result.assets[0]);
    } catch (err) {
      Alert.alert('Fehler', getCommunityErrorMessage(err, 'Kamera oder Fotos konnten nicht geöffnet werden.'));
    }
  }, [accept]);

  const layerCount = overlays.length + (strokes.length > 0 ? 1 : 0);
  const allOverlays = useCallback(() => (strokes.length ? [...overlays, { id: 'drawing', type: 'drawing', strokes }] : overlays), [overlays, strokes]);

  const startDrawing = useCallback(() => {
    if (!strokes.length && overlays.length >= MAX_STORY_OVERLAYS) return;
    setBrush((current) => current ?? { tool: 'pen', color: '#FFFFFF', width: 0.016 });
  }, [overlays.length, strokes.length]);

  const saveToDevice = useCallback(async () => {
    if (!asset || saving) return;
    setSaving(true);
    try {
      if (isVideoAsset(asset)) {
        await saveVideo(asset.uri);
      } else {
        setCapturing(true);
        await new Promise((resolve) => setTimeout(resolve, 60));
        await savePhotoFromView(boxRef);
      }
      Alert.alert('Gespeichert', isVideoAsset(asset) ? 'Das Video ist in deinen Fotos (ohne Ebenen).' : 'In deinen Fotos gespeichert.');
    } catch (err) {
      Alert.alert('Nicht gespeichert', err?.code ? err.message : 'Die Story konnte nicht gespeichert werden.');
    } finally {
      setCapturing(false);
      setSaving(false);
    }
  }, [asset, saving]);

  const change = useCallback((id, patch) => setOverlays((list) => updateOverlay(list, id, patch)), []);

  const dragState = useCallback((id, active) => {
    setDragging(active ? id : null);
    if (active) return;
    // Dropped on the bin at the bottom edge: remove the layer.
    setOverlays((list) => {
      const item = list.find((overlay) => overlay.id === id);
      return item && item.y >= 0.94 ? removeOverlay(list, id) : list;
    });
  }, []);

  const openTextEditor = useCallback((overlay = null) => {
    setEditing(overlay
      ? { align: 'center', ...overlay }
      : { id: null, type: 'text', text: '', color: '#FFFFFF', font: 'classic', background: 'none', align: 'center' });
  }, []);

  const addSticker = useCallback((type) => {
    const problem = stickerProblem(overlays, type);
    setEmojiOpen(false);
    if (problem) { Alert.alert('Geht gerade nicht', problem); return; }
    if (type === 'time') setOverlays((list) => addOverlay(list, createTimeOverlay()));
    else if (type === 'mention') setComposer({ type: 'mention' });
    else if (type === 'poll') setComposer({ type: 'poll', id: null, question: '', options: ['Ja', 'Nein'] });
    else if (type === 'question') setComposer({ type: 'question', id: null, prompt: 'Stell mir eine Frage' });
  }, [overlays]);

  const tapOverlay = useCallback((overlay) => {
    if (overlay.type === 'text') openTextEditor(overlay);
    else if (overlay.type === 'time') change(overlay.id, { style: overlay.style === 'pill' ? 'digital' : 'pill' });
    else if (overlay.type === 'poll') setComposer({ type: 'poll', id: overlay.id, question: overlay.question, options: [...overlay.options] });
    else if (overlay.type === 'question') setComposer({ type: 'question', id: overlay.id, prompt: overlay.prompt });
  }, [change, openTextEditor]);

  const finishComposer = useCallback(() => {
    if (!composer) return;
    const made = composer.type === 'poll'
      ? createPollOverlay(composer.question, composer.options)
      : composer.type === 'question' ? createQuestionOverlay(composer.prompt) : null;
    if (!made) return;
    if (composer.id) {
      const patch = made.type === 'poll' ? { question: made.question, options: made.options } : { prompt: made.prompt };
      setOverlays((list) => updateOverlay(list, composer.id, patch));
    } else {
      setOverlays((list) => addOverlay(list, made));
    }
    setComposer(null);
  }, [composer]);

  const pickMention = useCallback((user) => {
    const problem = stickerProblem(overlays, 'mention', user.id);
    if (problem) { Alert.alert('Geht gerade nicht', problem); return; }
    setOverlays((list) => addOverlay(list, createMentionOverlay(user)));
    setComposer(null);
  }, [overlays]);

  const finishText = useCallback(() => {
    if (!editing) return;
    const value = editing.text.trim();
    if (editing.id) {
      setOverlays((list) => (value
        ? updateOverlay(list, editing.id, { text: value, color: editing.color, font: editing.font, background: editing.background, align: editing.align })
        : removeOverlay(list, editing.id)));
    } else if (value) {
      setOverlays((list) => addOverlay(list, createTextOverlay(value, editing)));
    }
    setEditing(null);
  }, [editing]);

  const share = useCallback(async (audience = 'everyone') => {
    if (!asset || busy || sharingRef.current) return;
    sharingRef.current = true;
    setBusy(true);
    try {
      if (!uploadRef.current) {
        setStep('upload');
        uploadRef.current = await uploadMedia(asset, {
          purpose: 'story',
          onStep: (value) => { if (mountedRef.current) setStep(value); },
        });
      }
      if (mountedRef.current) setStep('publish');
      const story = await createStory({ uploadId: uploadRef.current.id, overlays: toApiOverlays(allOverlays()), audience });
      postedRef.current = true;
      const pendingMessage = story?.status === 'pending_review'
        ? (isVideoAsset(asset)
          ? 'Videos prüft unser Team, bevor andere sie sehen. Deine Story läuft ab der Freigabe 24 Stunden.'
          : 'Deine Story erscheint, sobald die Prüfung abgeschlossen ist. Sie läuft ab der Freigabe 24 Stunden.')
        : null;
      // Leave first, then show the hint: an alert presented on a screen that is closing at the
      // same moment can take the app down on iOS.
      router.back();
      if (pendingMessage) setTimeout(() => Alert.alert('Story wird geprüft', pendingMessage), 450);
      return;
    } catch (err) {
      if (!mountedRef.current) return;
      if (err?.code === 'MEDIA_BLOCKED') {
        uploadRef.current = null;
        setAsset(null);
        setOverlays([]);
        setStrokes([]);
      }
      Alert.alert('Story nicht geteilt', getCommunityErrorMessage(err, 'Die Story konnte nicht geteilt werden. Bitte versuch es erneut.'));
    } finally {
      sharingRef.current = false;
      if (mountedRef.current) {
        setBusy(false);
        setStep(null);
      }
    }
  }, [allOverlays, asset, busy]);

  const close = useCallback(() => {
    if (busy) return;
    if (!asset) { router.back(); return; }
    const leave = cameraAvailable ? backToCamera : () => router.back();
    if (!overlays.length && !strokes.length) { leave(); return; }
    Alert.alert('Story verwerfen?', 'Deine Auswahl und alle Ebenen gehen verloren.', [
      { text: 'Weiter bearbeiten', style: 'cancel' },
      { text: 'Verwerfen', style: 'destructive', onPress: leave },
    ]);
  }, [asset, backToCamera, busy, cameraAvailable, overlays.length, strokes.length]);

  if (!asset && cameraAvailable) {
    return (
      <StoryCamera
        onCapture={accept}
        onPickLibrary={() => { void choose('library'); }}
        onClose={() => router.back()}
        onSwitchToPost={() => router.replace('/social/create-post')}
      />
    );
  }

  if (!asset) {
    return (
      <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
        <View style={styles.topRow}>
          <Pressable onPress={close} hitSlop={s(10)} accessibilityRole="button" accessibilityLabel="Schließen">
            <Ionicons name="close" size={s(28)} color={COLORS.white} />
          </Pressable>
        </View>
        <View style={styles.pickCenter}>
          <Text style={styles.pickTitle}>Neue Story</Text>
          <Text style={styles.pickHint}>Sichtbar für 24 Stunden. Fotos oder Videos bis {MAX_VIDEO_SECONDS.story} Sekunden.</Text>
          <Pressable style={styles.pickButton} onPress={() => choose('camera')} accessibilityRole="button">
            <Ionicons name="camera" size={s(22)} color={COLORS.background} />
            <Text style={styles.pickButtonText}>Kamera</Text>
          </Pressable>
          <Pressable style={[styles.pickButton, styles.pickButtonAlt]} onPress={() => choose('library')} accessibilityRole="button">
            <Ionicons name="images" size={s(22)} color={COLORS.softGold} />
            <Text style={[styles.pickButtonText, styles.pickButtonTextAlt]}>Aus der Galerie</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const video = isVideoAsset(asset);

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <View style={styles.center}>
        <View style={{ width: boxWidth, height: boxHeight }}>
        <View ref={boxRef} collapsable={false} style={[styles.box, { width: boxWidth, height: boxHeight }]}>
          {video ? (
            <PostVideo media={{ url: asset.uri, thumbUrl: null }} width={boxWidth} height={boxHeight} playing={!busy} />
          ) : (
            <Image source={{ uri: asset.uri }} style={[styles.fullImage, { width: boxWidth, height: boxHeight }]} resizeMode="contain" />
          )}
          {strokes.length ? <StoryDrawingLayer strokes={strokes} width={boxWidth} height={boxHeight} /> : null}
          {overlays.map((overlay) => (
            <DraggableOverlay
              key={overlay.id}
              overlay={overlay}
              width={boxWidth}
              height={boxHeight}
              onChange={(patch) => change(overlay.id, patch)}
              onTap={() => tapOverlay(overlay)}
              onDragState={(active) => dragState(overlay.id, active)}
            />
          ))}
          {brush ? <DrawingSurface width={boxWidth} height={boxHeight} strokes={strokes} brush={brush} onChange={setStrokes} /> : null}
          {dragging && !capturing ? (
            <View pointerEvents="none" style={styles.bin}>
              <Ionicons name="trash" size={s(22)} color={COLORS.white} />
              <Text style={styles.binText}>Zum Löschen hierher ziehen</Text>
            </View>
          ) : null}
        </View>
        {/* Tool bar over the picture (not part of the captured story image). */}
        {!brush && !dragging ? (
        <View style={styles.topRowOverlay}>
          <Pressable onPress={close} hitSlop={s(10)} accessibilityRole="button" accessibilityLabel={cameraAvailable ? 'Zurück zur Kamera' : 'Schließen'}>
            <Ionicons name="close" size={s(28)} color={COLORS.white} />
          </Pressable>
          <View style={styles.tools}>
            <Pressable
              onPress={() => openTextEditor()}
              disabled={busy || layerCount >= MAX_STORY_OVERLAYS}
              style={styles.tool}
              accessibilityRole="button"
              accessibilityLabel="Text hinzufügen"
            >
              <Text style={styles.toolText}>Aa</Text>
            </Pressable>
            <Pressable
              onPress={() => setEmojiOpen(true)}
              disabled={busy || layerCount >= MAX_STORY_OVERLAYS}
              style={styles.tool}
              accessibilityRole="button"
              accessibilityLabel="Sticker oder Emoji hinzufügen"
            >
              <Ionicons name="happy-outline" size={s(22)} color={COLORS.white} />
            </Pressable>
            {drawAvailable ? (
              <Pressable
                onPress={startDrawing}
                disabled={busy || (!strokes.length && layerCount >= MAX_STORY_OVERLAYS)}
                style={styles.tool}
                accessibilityRole="button"
                accessibilityLabel="Zeichnen"
              >
                <Ionicons name="brush-outline" size={s(21)} color={COLORS.white} />
              </Pressable>
            ) : null}
            {canSave(video ? 'video' : 'image') ? (
              <Pressable onPress={saveToDevice} disabled={busy || saving} style={styles.tool} accessibilityRole="button" accessibilityLabel="Auf dem Gerät speichern">
                {saving ? <ActivityIndicator color={COLORS.white} /> : <Ionicons name="download-outline" size={s(21)} color={COLORS.white} />}
              </Pressable>
            ) : null}
            <Pressable onPress={() => choose('library')} disabled={busy} style={styles.tool} accessibilityRole="button" accessibilityLabel="Anderes Medium wählen">
              <Ionicons name="swap-horizontal" size={s(22)} color={COLORS.white} />
            </Pressable>
          </View>
        </View>
        ) : null}
        </View>
      </View>

      {/* S17d: share to everyone or only to close friends. */}
      <View style={styles.bottomRow}>
        <Pressable onPress={() => share('everyone')} disabled={busy} style={[styles.shareButton, busy && styles.disabled]} accessibilityRole="button" accessibilityLabel="In deiner Story teilen">
          {busy ? <ActivityIndicator color={COLORS.background} /> : <Text style={styles.shareText}>Deine Story</Text>}
        </Pressable>
        <Pressable
          onPress={() => share('close_friends')}
          onLongPress={() => router.push('/social/close-friends')}
          disabled={busy}
          style={[styles.shareButton, styles.closeFriendsButton, busy && styles.disabled]}
          accessibilityRole="button"
          accessibilityLabel="Nur mit engen Freunden teilen"
          accessibilityHint="Lange drücken, um die Liste zu bearbeiten"
        >
          <Ionicons name="star" size={s(14)} color={COLORS.background} />
          <Text style={styles.shareText}>Enge Freunde</Text>
        </Pressable>
      </View>
      <View style={styles.hintRow}>
        <Text style={styles.bottomHint} numberOfLines={2}>
          {video ? 'Videos prüft unser Team vor der Veröffentlichung.' : 'Text und Bild werden automatisch geprüft.'}
        </Text>
        <Pressable onPress={() => router.push('/social/close-friends')} disabled={busy} hitSlop={s(8)} accessibilityRole="button">
          <Text style={styles.listLink}>Liste bearbeiten</Text>
        </Pressable>
      </View>
      {busy && step ? (
        <Text style={styles.step}>
          {step === 'poster' ? 'Vorschaubild wird erstellt …' : step === 'video' || step === 'upload' ? 'Wird hochgeladen …' : step === 'check' ? 'Wird geprüft …' : 'Story wird geteilt …'}
        </Text>
      ) : null}

      {emojiOpen ? (
        <Pressable style={styles.sheetBackdrop} onPress={() => setEmojiOpen(false)}>
          <View style={styles.emojiSheet}>
            <View style={styles.stickerRow}>
              {STICKERS.map((sticker) => (
                <Pressable
                  key={sticker.type}
                  style={({ pressed }) => [styles.sticker, pressed && styles.stickerPressed]}
                  onPress={() => addSticker(sticker.type)}
                  accessibilityRole="button"
                  accessibilityLabel={`${sticker.label} hinzufügen`}
                >
                  <Ionicons name={sticker.icon} size={s(16)} color={COLORS.gold} />
                  <Text style={styles.stickerText}>{sticker.label}</Text>
                </Pressable>
              ))}
            </View>
            {STORY_EMOJIS.map((emoji) => (
              <Pressable
                key={emoji}
                style={styles.emojiItem}
                onPress={() => { setOverlays((list) => addOverlay(list, createEmojiOverlay(emoji))); setEmojiOpen(false); }}
                accessibilityRole="button"
                accessibilityLabel={`Emoji ${emoji}`}
              >
                <Text style={styles.emoji}>{emoji}</Text>
              </Pressable>
            ))}
          </View>
        </Pressable>
      ) : null}

      {editing ? (
        <KeyboardAvoidingView
          style={[styles.textEditor, { paddingTop: insets.top + sv(12) }]}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={styles.textEditorTop}>
            <Pressable
              onPress={() => setEditing((value) => ({ ...value, font: TEXT_FONTS[(TEXT_FONTS.indexOf(value.font) + 1) % TEXT_FONTS.length] }))}
              style={styles.chip}
              accessibilityRole="button"
              accessibilityLabel="Schrift wechseln"
            >
              <Text style={styles.chipText}>{FONT_LABELS[editing.font]}</Text>
            </Pressable>
            <Pressable
              onPress={() => setEditing((value) => ({ ...value, background: TEXT_BACKGROUNDS[(TEXT_BACKGROUNDS.indexOf(value.background) + 1) % TEXT_BACKGROUNDS.length] }))}
              style={styles.chip}
              accessibilityRole="button"
              accessibilityLabel="Hintergrund wechseln"
            >
              <Ionicons name={BACKGROUND_ICONS[editing.background]} size={s(18)} color={COLORS.white} />
            </Pressable>
            <Pressable
              onPress={() => setEditing((value) => ({ ...value, align: TEXT_ALIGNS[(TEXT_ALIGNS.indexOf(value.align ?? 'center') + 1) % TEXT_ALIGNS.length] }))}
              style={styles.chip}
              accessibilityRole="button"
              accessibilityLabel="Ausrichtung wechseln"
            >
              <MaterialCommunityIcons name={ALIGN_ICONS[editing.align ?? 'center']} size={s(18)} color={COLORS.white} />
            </Pressable>
            <Pressable onPress={finishText} style={[styles.chip, styles.chipDone]} accessibilityRole="button">
              <Text style={[styles.chipText, styles.chipDoneText]}>Fertig</Text>
            </Pressable>
          </View>
          <View style={styles.textInputWrap}>
            <TextInput
              value={editing.text}
              onChangeText={(text) => setEditing((value) => ({ ...value, text }))}
              autoFocus
              multiline
              maxLength={MAX_OVERLAY_TEXT}
              placeholder="Text eingeben …"
              placeholderTextColor="rgba(255,255,255,0.5)"
              style={[overlayTextStyle(editing, boxWidth), styles.textInput]}
            />
          </View>
          <ScrollView horizontal keyboardShouldPersistTaps="always" contentContainerStyle={styles.colors} showsHorizontalScrollIndicator={false}>
            {TEXT_COLORS.map((color) => (
              <Pressable
                key={color}
                onPress={() => setEditing((value) => ({ ...value, color }))}
                style={[styles.swatch, { backgroundColor: color }, editing.color === color && styles.swatchActive]}
                accessibilityRole="button"
                accessibilityLabel={`Farbe ${color}`}
              />
            ))}
          </ScrollView>
        </KeyboardAvoidingView>
      ) : null}

      {brush ? (
        <>
          <View style={[styles.drawTop, { paddingTop: insets.top }]}>
            <DrawingTopBar
              canUndo={strokes.length > 0}
              onUndo={() => setStrokes((list) => undoStroke(list))}
              onClear={() => setStrokes([])}
              onDone={() => setBrush(null)}
            />
          </View>
          <View style={[styles.drawBottom, { paddingBottom: insets.bottom + sv(12) }]}>
            <DrawingToolbar brush={brush} onBrush={setBrush} />
          </View>
        </>
      ) : null}

      {composer?.type === 'poll' ? (
        <PollComposer value={composer} onChange={setComposer} onCancel={() => setComposer(null)} onDone={finishComposer} />
      ) : composer?.type === 'question' ? (
        <QuestionComposer value={composer} onChange={setComposer} onCancel={() => setComposer(null)} onDone={finishComposer} />
      ) : composer?.type === 'mention' ? (
        <MentionPicker onCancel={() => setComposer(null)} onPick={pickMention} />
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  // Pictures are never cropped: the whole image is shown, the rest is filled black.
  fullImage: { backgroundColor: '#000' },
  screen: { flex: 1, backgroundColor: COLORS.black },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: s(14), height: sv(52) },
  topRowOverlay: {
    position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between', paddingHorizontal: s(10), paddingTop: sv(10), paddingBottom: sv(14),
    borderTopLeftRadius: s(14), borderTopRightRadius: s(14), backgroundColor: 'rgba(0,0,0,0.22)',
  },
  tools: { flexDirection: 'row', gap: s(10) },
  tool: { width: s(40), height: s(40), borderRadius: s(20), backgroundColor: 'rgba(0,0,0,0.35)', alignItems: 'center', justifyContent: 'center' },
  toolText: { color: COLORS.white, fontSize: sf(17), fontWeight: '900' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  box: { borderRadius: s(14), overflow: 'hidden', backgroundColor: COLORS.nearBlack },
  drawTop: { position: 'absolute', top: 0, left: 0, right: 0, backgroundColor: 'rgba(0,0,0,0.55)' },
  drawBottom: { position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: 'rgba(0,0,0,0.55)' },
  bin: {
    position: 'absolute', bottom: sv(10), alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: s(6),
    backgroundColor: 'rgba(212,106,106,0.8)', borderRadius: s(18), paddingHorizontal: s(12), paddingVertical: sv(6),
  },
  binText: { color: COLORS.white, fontSize: sf(12), fontWeight: '700' },
  bottomRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: s(16), paddingTop: sv(10), gap: s(10) },
  hintRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: s(16), paddingTop: sv(6), gap: s(12) },
  bottomHint: { flex: 1, color: COLORS.textDim, fontSize: sf(12) },
  listLink: { color: COLORS.closeFriends, fontSize: sf(12), fontWeight: '800' },
  shareButton: {
    flex: 1, flexDirection: 'row', gap: s(6), backgroundColor: COLORS.gold, borderRadius: s(22),
    paddingHorizontal: s(14), height: s(44), alignItems: 'center', justifyContent: 'center',
  },
  closeFriendsButton: { backgroundColor: COLORS.closeFriends },
  shareText: { color: COLORS.background, fontSize: sf(15), fontWeight: '900' },
  disabled: { opacity: 0.7 },
  step: { color: COLORS.softGold, fontSize: sf(12), textAlign: 'center', marginTop: sv(6) },
  pickCenter: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: s(28) },
  pickTitle: { color: COLORS.textPrimary, fontSize: sf(24), fontWeight: '900' },
  pickHint: { color: COLORS.textDim, fontSize: sf(13), textAlign: 'center', marginTop: sv(8), marginBottom: sv(28) },
  pickButton: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: s(10), backgroundColor: COLORS.gold,
    borderRadius: s(16), height: s(52), alignSelf: 'stretch', marginBottom: sv(12),
  },
  pickButtonAlt: { backgroundColor: 'transparent', borderWidth: 1, borderColor: COLORS.goldBorderLight },
  pickButtonText: { color: COLORS.background, fontSize: sf(16), fontWeight: '900' },
  pickButtonTextAlt: { color: COLORS.softGold },
  sheetBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  emojiSheet: {
    flexDirection: 'row', flexWrap: 'wrap', backgroundColor: COLORS.darkCard2, borderTopLeftRadius: s(20), borderTopRightRadius: s(20),
    padding: s(16), paddingBottom: sv(36), justifyContent: 'center',
  },
  emojiItem: { width: '20%', alignItems: 'center', paddingVertical: sv(10) },
  stickerRow: { width: '100%', flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: s(8), marginBottom: sv(10) },
  sticker: {
    flexDirection: 'row', alignItems: 'center', gap: s(5), borderRadius: s(16), borderWidth: 1, borderColor: COLORS.goldBorderLight,
    paddingHorizontal: s(12), paddingVertical: sv(7), backgroundColor: 'rgba(231,201,138,0.08)',
  },
  stickerPressed: { opacity: 0.7 },
  stickerText: { color: COLORS.white, fontSize: sf(13), fontWeight: '800' },
  emoji: { fontSize: sf(32) },
  // paddingTop comes from the safe-area inset (the editor covers the status bar too).
  textEditor: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.72)' },
  textEditorTop: { flexDirection: 'row', justifyContent: 'flex-end', gap: s(10), paddingHorizontal: s(16) },
  chip: { minWidth: s(44), height: s(36), borderRadius: s(18), backgroundColor: 'rgba(255,255,255,0.16)', alignItems: 'center', justifyContent: 'center', paddingHorizontal: s(12) },
  chipText: { color: COLORS.white, fontSize: sf(13), fontWeight: '800' },
  chipDone: { backgroundColor: COLORS.gold },
  chipDoneText: { color: COLORS.background },
  textInputWrap: { flex: 1, justifyContent: 'center', paddingHorizontal: s(20) },
  textInput: { minHeight: sv(60) },
  colors: { paddingHorizontal: s(16), paddingVertical: sv(14), gap: s(12) },
  swatch: { width: s(30), height: s(30), borderRadius: s(15), borderWidth: 2, borderColor: 'rgba(255,255,255,0.4)' },
  swatchActive: { borderColor: COLORS.white, transform: [{ scale: 1.15 }] },
});
