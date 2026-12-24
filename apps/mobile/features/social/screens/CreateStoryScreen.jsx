import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';
import { HAPTIC_TYPE, triggerHaptic } from '../../../lib/haptics';
import UserAvatar from '../../community/components/UserAvatar';
import { getCommunityErrorMessage } from '../../community/utils/communityErrors';
import { useProfile } from '../../profile/hooks/useProfile';
import DraggableOverlay from '../components/DraggableOverlay';
import { DrawingSurface, DrawingToolbar, DrawingTopBar } from '../components/DrawingCanvas';
import StoryDrawingLayer from '../components/StoryDrawingLayer';
import { MentionPicker, PollComposer, QuestionComposer } from '../components/StoryStickerComposers';
import {
  CaptionComposer,
  CountdownComposer,
  HashtagComposer,
  LinkComposer,
  LocationComposer,
  QuizComposer,
  SliderComposer,
} from '../components/StoryMoreComposers';
import { StoryCaption } from '../components/StoryOverlayLayer';
import StoryCamera from '../components/StoryCamera';
import StoryMediaLayer from '../components/StoryMediaLayer';
import { canUseHeart } from '../components/StoryPhotoSticker';
import StoryEditorToolbar from '../components/StoryEditorToolbar';
import StoryShareSheet from '../components/StoryShareSheet';
import StoryStickerTray from '../components/StoryStickerTray';
import StoryTextEditor from '../components/StoryTextEditor';
import MusicPicker from '../components/MusicPicker';
import { useClipPlayback } from '../services/musicPlayer';
import { createMusicOverlay, nextMusicStyle } from '../utils/music';
import { pickerNeedsBase64, uploadImage } from '../services/mediaUpload';
import { deleteMediaUpload } from '../services/postApi';
import { savePhotoFromView, saveVideo } from '../services/saveStory';
import { canRenderStory, renderStoryMedia } from '../services/storyRender';
import { createStory } from '../services/storyApi';
import { createUploadCache } from '../services/uploadCache';
import { isVideoAsset, MAX_VIDEO_SECONDS, uploadMedia, videoProblem } from '../services/videoUpload';
import {
  MAX_STORY_OVERLAYS,
  PHOTO_SHAPES,
  TEXT_COLORS,
  addOverlay,
  cleanCaption,
  createCountdownOverlay,
  createHashtagOverlay,
  createLinkOverlay,
  createLocationOverlay,
  createQuizOverlay,
  createSliderOverlay,
  createEmojiOverlay,
  createMentionOverlay,
  createPhotoOverlay,
  createShapeOverlay,
  createPollOverlay,
  createQuestionOverlay,
  createTextOverlay,
  createTimeOverlay,
  isOverBin,
  newLayerId,
  nextInList,
  photoSignature,
  photoStickers,
  removeOverlay,
  reusePhotoUploads,
  snapDrag,
  stickerProblem,
  toApiOverlays,
  updateOverlay,
} from '../utils/storyState';
import { undoStroke } from '../utils/drawing';
import { canDraw, canSave, canUseCamera } from '../utils/nativeCapabilities';
import {
  canvasAsset,
  canvasTextColor,
  coverTransform,
  defaultTransform,
  isCanvasAsset,
  needsRender,
  nextGradient,
  transformSignature,
} from '../utils/storyMedia';

const BOTTOM_BAR = sv(66);
const NO_GUIDES = { x: false, y: false };

/**
 * New story (S10, S12): take or pick a photo or video, add text and emoji layers, share for 24 h.
 * S17b: text alignment and stickers (time, @mention, poll, question); tap a sticker to edit it.
 * Layers are stored as data and drawn by the app, so they can be checked as text by the server.
 * S17a: starts in the full-screen story camera when the build has expo-camera (else the picker).
 * S17b-2: freehand drawing (one layer under the others) and saving to the device (needs the
 * native build that ships react-native-svg / view-shot / media-library; hidden in older builds).
 * S22a: layout and handling like the big story apps: the story fills the screen, tools in a column
 * on the right (more behind the chevron), tap the story to write, centre guides with snapping,
 * bin at the bottom while dragging, share via "Deine Story" / "Enge Freunde" or the arrow sheet.
 * Every full-screen panel sits below the status bar (safe area); nothing hides behind the notch.
 * S22f: photos that are not 9:16 are shown whole over a blurred copy and can be moved and zoomed
 * (rendered to 1080×1920 on share); "Erstellen" in the camera starts a text-only story on a
 * gradient; layers come to the front when touched and shrink over the bin.
 * S22g: more fonts and text animations; photo stickers (rounded, circle, polaroid, heart — tap to
 * change), always under every other layer. On photo stories they are drawn into the story picture
 * on share (same image check as the story). On video stories, or without view-shot, each sticker is
 * uploaded as its own image (checked by the server) and shared as a layer with its upload id.
 */
export default function CreateStoryScreen() {
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const [asset, setAsset] = useState(null);
  const [overlays, setOverlays] = useState([]);
  const [editing, setEditing] = useState(null);
  const [trayOpen, setTrayOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [guides, setGuides] = useState(NO_GUIDES);
  const [composer, setComposer] = useState(null);
  const [musicOpen, setMusicOpen] = useState(false);
  const [caption, setCaption] = useState('');
  const [dragging, setDragging] = useState(null);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(null);
  const [strokes, setStrokes] = useState([]);
  const [brush, setBrush] = useState(null);
  const [saving, setSaving] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [drawAvailable] = useState(() => canDraw());
  const [cameraAvailable] = useState(() => canUseCamera());
  const [renderAvailable] = useState(() => canRenderStory());
  const [transform, setTransform] = useState(null);
  const [baking, setBaking] = useState(false);
  const [photoShapes] = useState(() => (canUseHeart() ? PHOTO_SHAPES : PHOTO_SHAPES.filter((shape) => shape !== 'heart')));
  const mediaRef = useRef(null);
  const insets = useSafeAreaInsets();
  const { avatarUrl, username } = useProfile();
  const boxRef = useRef(null);
  // S22h: the story file uploads in the background as soon as it is final (videos, camera photos).
  const uploadsRef = useRef(null);
  if (!uploadsRef.current) {
    uploadsRef.current = createUploadCache({ upload: (source) => uploadMedia(source, { purpose: 'story' }), remove: deleteMediaUpload });
  }
  const postedRef = useRef(false);
  // S22g: uploads of photo stickers (video stories): sticker id → { id, uri }; and those a story used.
  const photoUploadsRef = useRef({});
  const usedPhotosRef = useRef(new Set());
  const guidesRef = useRef(NO_GUIDES);
  // Guards for sharing: a second tap (e.g. "Teilen" right after "Enge Freunde") must not start a
  // second upload, and nothing may touch state once the screen is gone after posting.
  const sharingRef = useRef(false);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  // 9:16 box as large as the screen allows below the status bar and above the share bar. Layers are
  // stored relative to the box, so the viewer (its own 9:16 box) shows them in the same place.
  const available = screenHeight - insets.top - insets.bottom - BOTTOM_BAR;
  const boxWidth = Math.min(screenWidth, available * (9 / 16));
  const boxHeight = boxWidth * (16 / 9);

  useEffect(() => () => {
    if (!postedRef.current) uploadsRef.current.dropAll();
    for (const upload of Object.values(photoUploadsRef.current)) {
      if (!usedPhotosRef.current.has(upload.id)) void deleteMediaUpload(upload.id).catch(() => null);
    }
  }, []);

  const dropPhotoUploads = useCallback(() => {
    for (const upload of Object.values(photoUploadsRef.current)) void deleteMediaUpload(upload.id).catch(() => null);
    photoUploadsRef.current = {};
  }, []);

  /** S22g: uploads the photo stickers that have no upload yet; returns { stickerId: uploadId }. */
  const uploadPhotoStickers = useCallback(async (list) => {
    const { keep, drop } = reusePhotoUploads(photoUploadsRef.current, list);
    for (const id of drop) void deleteMediaUpload(id).catch(() => null);
    photoUploadsRef.current = keep;
    for (const sticker of photoStickers(list)) {
      if (photoUploadsRef.current[sticker.id]) continue;
      try {
        const upload = await uploadImage(sticker.source ?? { uri: sticker.uri, type: 'image' }, { purpose: 'story' });
        photoUploadsRef.current = { ...photoUploadsRef.current, [sticker.id]: { id: upload.id, uri: sticker.uri } };
      } catch (err) {
        if (err?.code === 'MEDIA_BLOCKED') {
          setOverlays((current) => removeOverlay(current, sticker.id));
          err.photoSticker = true;
        }
        throw err;
      }
    }
    return Object.fromEntries(Object.entries(photoUploadsRef.current).map(([stickerId, upload]) => [stickerId, upload.id]));
  }, []);

  const dropUpload = useCallback(() => uploadsRef.current.drop('media'), []);

  /** From the picker or the story camera (S17a). */
  const accept = useCallback((picked) => {
    if (!picked) return;
    if (isVideoAsset(picked)) {
      const problem = videoProblem(picked, 'story');
      if (problem) { Alert.alert('Video nicht möglich', problem); return; }
    }
    dropUpload();
    setAsset(picked);
    // Without view-shot the photo cannot be rendered, so it fills the story like before.
    const start = renderAvailable ? defaultTransform(picked) : coverTransform(picked);
    setTransform(start);
    // S22h: shared as it is (video, camera photo): upload right away while the story is edited.
    // Moving the photo or adding photo stickers later needs a render and replaces this upload.
    if (isVideoAsset(picked) || !renderAvailable || !needsRender(start, picked)) uploadsRef.current.start('media', 'raw', picked);
  }, [dropUpload, renderAvailable]);

  /** Back to the camera with an empty editor (S17a). */
  const backToCamera = useCallback(() => {
    dropUpload();
    dropPhotoUploads();
    setAsset(null);
    setTransform(null);
    setOverlays([]);
    setStrokes([]);
    setCaption('');
    setBrush(null);
    setEditing(null);
    setComposer(null);
    setTrayOpen(false);
    setToolsOpen(false);
    setShareOpen(false);
  }, [dropPhotoUploads, dropUpload]);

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

  const layerCount = overlays.length + (strokes.length > 0 ? 1 : 0) + (caption ? 1 : 0);
  const allOverlays = useCallback(() => [
    ...overlays,
    ...(strokes.length ? [{ id: 'drawing', type: 'drawing', strokes }] : []),
    ...(caption ? [{ id: 'caption', type: 'caption', text: caption }] : []),
  ], [caption, overlays, strokes]);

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

  /** Drag, pinch and twist of a layer; moves snap onto the centre lines (with a tick). */
  const moveLayer = useCallback((id, patch) => {
    if (patch.x === undefined && patch.y === undefined) { change(id, patch); return; }
    const { patch: snappedPatch, snapped } = snapDrag(patch);
    const before = guidesRef.current;
    if (before.x !== snapped.x || before.y !== snapped.y) {
      if ((snapped.x && !before.x) || (snapped.y && !before.y)) void triggerHaptic(HAPTIC_TYPE.selection);
      guidesRef.current = snapped;
      setGuides(snapped);
    }
    change(id, snappedPatch);
  }, [change]);

  const dragState = useCallback((id, active) => {
    setDragging(active ? id : null);
    if (active) {
      // The touched layer comes to the front, like in the big story apps.
      setOverlays((list) => {
        const index = list.findIndex((overlay) => overlay.id === id);
        return index < 0 || index === list.length - 1 ? list : [...list.slice(0, index), ...list.slice(index + 1), list[index]];
      });
      return;
    }
    guidesRef.current = NO_GUIDES;
    setGuides(NO_GUIDES);
    // Dropped on the bin at the bottom centre: remove the layer.
    setOverlays((list) => {
      const item = list.find((overlay) => overlay.id === id);
      return item && isOverBin(item) ? removeOverlay(list, id) : list;
    });
  }, []);

  const dragged = dragging ? overlays.find((overlay) => overlay.id === dragging) : null;
  const overBin = isOverBin(dragged);
  useEffect(() => { if (overBin) void triggerHaptic(HAPTIC_TYPE.medium); }, [overBin]);

  const openTextEditor = useCallback((overlay = null, base = asset) => {
    setToolsOpen(false);
    setEditing(overlay
      ? { align: 'center', scale: 1, ...overlay }
      : { id: null, type: 'text', text: '', color: isCanvasAsset(base) ? canvasTextColor(base) : '#FFFFFF', font: 'classic', background: 'none', align: 'center', scale: 1, animation: 'none' });
  }, [asset]);

  /** S22f: "Erstellen" — a story without photo: gradient background, straight into writing. */
  const startCanvas = useCallback(() => {
    const canvas = canvasAsset(0);
    dropUpload();
    setAsset(canvas);
    setTransform(null);
    openTextEditor(null, canvas);
  }, [dropUpload, openTextEditor]);

  /** S17c: the chosen song part becomes a sticker (one per story). */
  const addMusic = useCallback((selection) => {
    setMusicOpen(false);
    if (!selection) return;
    setOverlays((list) => {
      const existing = list.find((overlay) => overlay.type === 'music');
      if (existing) return updateOverlay(list, existing.id, selection);
      return addOverlay(list, createMusicOverlay(selection, newLayerId()));
    });
  }, []);

  // S17c: the chosen part plays in a loop while editing (paused while the picker or a busy step runs).
  const editorMusic = overlays.find((overlay) => overlay.type === 'music') ?? null;
  useClipPlayback('story-editor', editorMusic, Boolean(asset) && !musicOpen && !busy && !capturing, 'editor');

  const addEmoji = useCallback((emoji) => {
    setTrayOpen(false);
    setOverlays((list) => addOverlay(list, createEmojiOverlay(emoji)));
  }, []);

  /** S22g: a photo from the library as a sticker. */
  const pickPhotoSticker = useCallback(async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Berechtigung nötig', 'Bitte erlaube Grow den Zugriff auf deine Fotos, um ein Foto als Sticker einzufügen.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.85, exif: false, base64: pickerNeedsBase64() });
      if (result.canceled || !result.assets?.[0]) return;
      const made = createPhotoOverlay(result.assets[0]);
      if (made) setOverlays((list) => (stickerProblem(list, 'photo') ? list : addOverlay(list, made)));
    } catch (err) {
      Alert.alert('Fehler', getCommunityErrorMessage(err, 'Deine Fotos konnten nicht geöffnet werden.'));
    }
  }, []);

  /** S22h: a shape from the sticker sheet; tap it on the story to change its colour. */
  const addShape = useCallback((shape, style) => {
    setTrayOpen(false);
    setOverlays((list) => addOverlay(list, createShapeOverlay(shape, style)));
  }, []);

  const addSticker = useCallback((type) => {
    const problem = stickerProblem(overlays, type);
    setTrayOpen(false);
    if (problem) { Alert.alert('Geht gerade nicht', problem); return; }
    if (type === 'photo') void pickPhotoSticker();
    // S17c
    else if (type === 'music') setMusicOpen(true);
    else if (type === 'time') setOverlays((list) => addOverlay(list, createTimeOverlay()));
    else if (type === 'mention') setComposer({ type: 'mention' });
    else if (type === 'poll') setComposer({ type: 'poll', id: null, question: '', options: ['Ja', 'Nein'] });
    else if (type === 'question') setComposer({ type: 'question', id: null, prompt: 'Stell mir eine Frage' });
    // S22b
    else if (type === 'hashtag') setComposer({ type: 'hashtag', id: null, tag: '' });
    else if (type === 'location') setComposer({ type: 'location' });
    else if (type === 'link') setComposer({ type: 'link', id: null, url: '', label: '' });
    else if (type === 'quiz') setComposer({ type: 'quiz', id: null, question: '', options: ['', ''], correct: 0 });
    else if (type === 'slider') setComposer({ type: 'slider', id: null, question: '', emoji: '😍' });
    else if (type === 'countdown') {
      const tomorrow = new Date(Date.now() + 86_400_000);
      tomorrow.setMinutes(0, 0, 0);
      setComposer({ type: 'countdown', id: null, title: '', endsAt: tomorrow });
    }
  }, [overlays, pickPhotoSticker]);

  const tapOverlay = useCallback((overlay) => {
    if (overlay.type === 'text') openTextEditor(overlay);
    else if (overlay.type === 'shape') {
      change(overlay.id, { color: nextInList(TEXT_COLORS, overlay.color) });
      void triggerHaptic(HAPTIC_TYPE.selection);
    }
    else if (overlay.type === 'photo') {
      change(overlay.id, { shape: nextInList(photoShapes, overlay.shape) });
      void triggerHaptic(HAPTIC_TYPE.selection);
    }
    else if (overlay.type === 'time') change(overlay.id, { style: overlay.style === 'pill' ? 'digital' : 'pill' });
    // S17c: card → pill → icon → only sound
    else if (overlay.type === 'music') {
      change(overlay.id, { style: nextMusicStyle(overlay.style) });
      void triggerHaptic(HAPTIC_TYPE.selection);
    }
    else if (overlay.type === 'poll') setComposer({ type: 'poll', id: overlay.id, question: overlay.question, options: [...overlay.options] });
    else if (overlay.type === 'question') setComposer({ type: 'question', id: overlay.id, prompt: overlay.prompt });
    else if (overlay.type === 'hashtag') setComposer({ type: 'hashtag', id: overlay.id, tag: overlay.tag });
    else if (overlay.type === 'link') setComposer({ type: 'link', id: overlay.id, url: overlay.url, label: overlay.label });
    else if (overlay.type === 'quiz') setComposer({ type: 'quiz', id: overlay.id, question: overlay.question, options: [...overlay.options], correct: overlay.correct });
    else if (overlay.type === 'slider') setComposer({ type: 'slider', id: overlay.id, question: overlay.question, emoji: overlay.emoji });
    else if (overlay.type === 'countdown') setComposer({ type: 'countdown', id: overlay.id, title: overlay.title, endsAt: new Date(overlay.endsAt) });
  }, [change, openTextEditor, photoShapes]);

  const finishComposer = useCallback(() => {
    if (!composer) return;
    if (composer.type === 'caption') {
      setCaption(cleanCaption(composer.text));
      setComposer(null);
      return;
    }
    const builders = {
      poll: () => createPollOverlay(composer.question, composer.options),
      question: () => createQuestionOverlay(composer.prompt),
      hashtag: () => createHashtagOverlay(composer.tag),
      link: () => createLinkOverlay(composer.url, composer.label),
      quiz: () => createQuizOverlay(composer.question, composer.options, composer.correct),
      slider: () => createSliderOverlay(composer.question, composer.emoji),
      countdown: () => createCountdownOverlay(composer.title, composer.endsAt),
    };
    const made = builders[composer.type]?.() ?? null;
    if (!made) return;
    if (composer.id) {
      // Editing keeps position, size and rotation; only the content changes.
      const { id: _id, x: _x, y: _y, scale: _scale, rotation: _rotation, ...content } = made;
      setOverlays((list) => updateOverlay(list, composer.id, content));
    } else {
      setOverlays((list) => addOverlay(list, made));
    }
    setComposer(null);
  }, [composer]);

  const pickLocation = useCallback((place) => {
    const made = createLocationOverlay(place.name, place.locality);
    if (made) setOverlays((list) => addOverlay(list, made));
    setComposer(null);
  }, []);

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
        ? updateOverlay(list, editing.id, { text: value, color: editing.color, font: editing.font, background: editing.background, align: editing.align, scale: editing.scale, animation: editing.animation ?? 'none' })
        : removeOverlay(list, editing.id)));
    } else if (value) {
      setOverlays((list) => addOverlay(list, createTextOverlay(value, editing)));
    }
    setEditing(null);
  }, [editing]);

  const share = useCallback(async (audience = 'everyone') => {
    if (!asset || busy || sharingRef.current) return;
    sharingRef.current = true;
    setShareOpen(false);
    setToolsOpen(false);
    setBusy(true);
    try {
      // S22f: a moved/zoomed photo or a text-only story is rendered first; the upload is cached per look.
      // S22g: on photo stories photo stickers are drawn into that picture, so they need a render, too;
      // on video stories (or without view-shot) they are uploaded one by one and sent as layers.
      const canvas = isCanvasAsset(asset);
      const bake = !isVideoAsset(asset) && renderAvailable;
      const photos = bake ? photoSignature(overlays) : '';
      const render = canvas || (!isVideoAsset(asset) && renderAvailable && (Boolean(photos) || needsRender(transform, asset)));
      const look = canvas ? `canvas:${asset.gradient}` : render ? transformSignature(transform) : 'raw';
      const signature = photos ? `${look}#${photos}` : look;
      setStep('upload');
      let source = asset;
      if (!uploadsRef.current.has('media', signature)) {
        if (render) {
          if (photos) {
            setBaking(true);
            await new Promise((resolve) => setTimeout(resolve, 120));
          }
          try {
            source = await renderStoryMedia(mediaRef);
          } finally {
            setBaking(false);
          }
        }
      }
      const upload = await uploadsRef.current.get('media', signature, source);
      let photoUploads = null;
      if (!bake && photoStickers(overlays).length > 0) {
        setStep('upload');
        photoUploads = await uploadPhotoStickers(overlays);
      }
      if (mountedRef.current) setStep('publish');
      const story = await createStory({ uploadId: upload.id, overlays: toApiOverlays(allOverlays(), { photoUploads }), audience });
      postedRef.current = true;
      uploadsRef.current.commit(['media']);
      usedPhotosRef.current = new Set(Object.values(photoUploads ?? {}));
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
      if (err?.photoSticker) {
        Alert.alert('Foto-Sticker entfernt', 'Ein Foto verstößt gegen die Community-Regeln und wurde von deiner Story entfernt. Du kannst sie jetzt teilen.');
        return;
      }
      if (err?.code === 'MEDIA_BLOCKED') {
        dropUpload();
        setAsset(null);
        setOverlays([]);
        setStrokes([]);
        setCaption('');
      }
      Alert.alert('Story nicht geteilt', err?.code === 'STORY_RENDER_FAILED'
        ? err.message
        : getCommunityErrorMessage(err, 'Die Story konnte nicht geteilt werden. Bitte versuch es erneut.'));
    } finally {
      sharingRef.current = false;
      if (mountedRef.current) {
        setBusy(false);
        setStep(null);
      }
    }
  }, [allOverlays, asset, busy, dropUpload, overlays, renderAvailable, transform, uploadPhotoStickers]);

  const close = useCallback(() => {
    if (busy) return;
    if (!asset) { router.back(); return; }
    const leave = cameraAvailable ? backToCamera : () => router.back();
    if (!overlays.length && !strokes.length && !caption) { leave(); return; }
    Alert.alert('Story verwerfen?', 'Deine Auswahl und alle Ebenen gehen verloren.', [
      { text: 'Weiter bearbeiten', style: 'cancel' },
      { text: 'Verwerfen', style: 'destructive', onPress: leave },
    ]);
  }, [asset, backToCamera, busy, cameraAvailable, caption, overlays.length, strokes.length]);

  if (!asset && cameraAvailable) {
    return (
      <StoryCamera
        onCapture={accept}
        onPickLibrary={() => { void choose('library'); }}
        onClose={() => router.back()}
        onSwitchToPost={() => router.replace('/social/create-post')}
        onCreate={renderAvailable ? startCanvas : undefined}
      />
    );
  }

  if (!asset) {
    return (
      <SafeAreaView style={styles.pickScreen} edges={['top', 'bottom']}>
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
  const canvas = isCanvasAsset(asset);
  const full = layerCount >= MAX_STORY_OVERLAYS;
  const music = editorMusic;
  // A text-only story needs something on it before it can be shared.
  const shareBlocked = busy || (canvas && layerCount === 0);
  const chrome = !dragging && !brush && !capturing && !busy;
  const runTool = (action) => () => { setToolsOpen(false); action(); };
  const photoLayers = photoStickers(overlays);
  const renderLayer = (overlay) => (
    <DraggableOverlay
      key={overlay.id}
      overlay={overlay}
      width={boxWidth}
      height={boxHeight}
      onChange={(patch) => moveLayer(overlay.id, patch)}
      overBin={dragging === overlay.id && overBin}
      onTap={() => tapOverlay(overlay)}
      onDragState={(active) => dragState(overlay.id, active)}
      still={capturing}
    />
  );
  const tools = [
    { key: 'text', label: 'Text', text: 'Aa', onPress: () => openTextEditor(), disabled: busy || full },
    { key: 'sticker', label: 'Sticker', icon: 'happy-outline', onPress: runTool(() => setTrayOpen(true)), disabled: busy || full },
    canvas ? { key: 'background', label: 'Hintergrund', icon: 'color-palette-outline', onPress: () => { setAsset(nextGradient); void triggerHaptic(HAPTIC_TYPE.selection); }, disabled: busy } : null,
    drawAvailable ? { key: 'draw', label: 'Zeichnen', icon: 'brush-outline', onPress: runTool(startDrawing), disabled: busy || (!strokes.length && full) } : null,
    canSave(video ? 'video' : 'image') ? { key: 'save', label: 'Speichern', icon: 'download-outline', onPress: runTool(saveToDevice), disabled: busy, busy: saving } : null,
    { key: 'media', label: 'Anderes Foto/Video', icon: 'images-outline', onPress: runTool(() => { void choose('library'); }), disabled: busy },
  ].filter(Boolean);
  const stepText = step === 'poster' ? 'Vorschaubild wird erstellt …'
    : step === 'video' || step === 'upload' ? 'Wird hochgeladen …'
      : step === 'check' ? 'Wird geprüft …' : 'Story wird geteilt …';

  return (
    <View style={styles.screen}>
      <View style={{ height: insets.top }} />
      <View style={[styles.stage, { width: boxWidth, height: boxHeight }]}>
        <View ref={boxRef} collapsable={false} style={[styles.box, { width: boxWidth, height: boxHeight }]}>
          {/* Tap on the story (not on a layer) to write; drag/pinch moves and zooms a photo (S22f). */}
          <StoryMediaLayer
            ref={mediaRef}
            asset={asset}
            transform={transform}
            onTransform={setTransform}
            adjustable={renderAvailable && !video && !canvas && !busy && !brush && !capturing}
            width={boxWidth}
            height={boxHeight}
            playing={!busy}
            silent={Boolean(music)}
            onTap={() => openTextEditor()}
            tapDisabled={busy || full || Boolean(brush)}
            placeholder={canvas && layerCount === 0 && !editing && !capturing ? 'Tippen, um zu schreiben' : null}
            photos={video ? null : photoLayers}
            showPhotos={baking}
          />
          {/* S22g: photo stickers lie under the drawing and every other layer, as in the shared picture. */}
          {photoLayers.map(renderLayer)}
          {strokes.length ? <StoryDrawingLayer strokes={strokes} width={boxWidth} height={boxHeight} /> : null}
          {caption && composer?.type !== 'caption' ? <StoryCaption text={caption} boxWidth={boxWidth} /> : null}
          {/* S22b: caption at the bottom ("Bildunterschrift hinzufügen …"); under the layers, so they stay draggable. */}
          {!capturing && !dragging && !brush && !busy ? (
            <Pressable
              onPress={() => setComposer({ type: 'caption', text: caption })}
              disabled={!caption && full}
              style={[styles.captionTap, caption ? styles.captionTapFilled : null]}
              hitSlop={s(6)}
              accessibilityRole="button"
              accessibilityLabel={caption ? 'Bildunterschrift bearbeiten' : 'Bildunterschrift hinzufügen'}
            >
              {caption ? null : <Text style={styles.captionPlaceholder}>Bildunterschrift hinzufügen …</Text>}
            </Pressable>
          ) : null}
          {overlays.filter((overlay) => overlay.type !== 'photo' && overlay.id !== editing?.id).map(renderLayer)}
          {brush ? <DrawingSurface width={boxWidth} height={boxHeight} strokes={strokes} brush={brush} onChange={setStrokes} /> : null}
        </View>

        {/* Editor controls over the story; not part of the saved picture. */}
        <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
          {dragging && guides.x ? <View pointerEvents="none" style={styles.guideVertical} /> : null}
          {dragging && guides.y ? <View pointerEvents="none" style={styles.guideHorizontal} /> : null}
          {dragging && !capturing ? (
            <View pointerEvents="none" style={[styles.bin, overBin && styles.binActive]}>
              <Ionicons name="trash-outline" size={s(overBin ? 28 : 24)} color={overBin ? COLORS.background : COLORS.white} />
            </View>
          ) : null}
          {chrome ? (
            <>
              <Pressable
                onPress={close}
                style={({ pressed }) => [styles.closeButton, pressed && styles.pressed]}
                hitSlop={s(8)}
                accessibilityRole="button"
                accessibilityLabel={cameraAvailable ? 'Zurück zur Kamera' : 'Schließen'}
              >
                <Ionicons name="close" size={s(28)} color={COLORS.white} />
              </Pressable>
              <View pointerEvents="box-none" style={styles.toolbar}>
                <StoryEditorToolbar tools={tools} expanded={toolsOpen} onToggle={() => setToolsOpen((open) => !open)} visible={3} />
              </View>
              {full ? <Text pointerEvents="none" style={styles.fullHint}>Höchstens {MAX_STORY_OVERLAYS} Ebenen pro Story</Text> : null}
            </>
          ) : null}
          {busy ? (
            <View style={styles.progress}>
              <ActivityIndicator color={COLORS.white} size="large" />
              {step ? <Text style={styles.progressText}>{stepText}</Text> : null}
            </View>
          ) : null}
        </View>
      </View>

      {/* S17d: share to everyone or only to close friends; the arrow opens the share sheet. */}
      <View style={[styles.bottomBar, { height: BOTTOM_BAR, marginBottom: insets.bottom }, (dragging || brush) && styles.hidden]}>
        <Pressable
          onPress={() => share('everyone')}
          disabled={shareBlocked}
          style={({ pressed }) => [styles.audience, (pressed || shareBlocked) && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel="In deiner Story teilen"
        >
          <View style={styles.avatarRing}><UserAvatar uri={avatarUrl} username={username} size={s(28)} /></View>
          <Text style={styles.audienceText} numberOfLines={1}>Deine Story</Text>
        </Pressable>
        <Pressable
          onPress={() => share('close_friends')}
          onLongPress={() => router.push('/social/close-friends')}
          disabled={shareBlocked}
          style={({ pressed }) => [styles.audience, (pressed || shareBlocked) && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel="Nur mit engen Freunden teilen"
          accessibilityHint="Lange drücken, um die Liste zu bearbeiten"
        >
          <View style={styles.star}><Ionicons name="star" size={s(15)} color={COLORS.white} /></View>
          <Text style={styles.audienceText} numberOfLines={1}>Enge Freunde</Text>
        </Pressable>
        <Pressable
          onPress={() => setShareOpen(true)}
          disabled={shareBlocked}
          style={({ pressed }) => [styles.send, (pressed || shareBlocked) && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel="Teilen-Optionen"
        >
          {busy ? <ActivityIndicator color={COLORS.background} /> : <Ionicons name="arrow-forward" size={s(26)} color={COLORS.background} />}
        </Pressable>
      </View>

      {trayOpen ? <StoryStickerTray onClose={() => setTrayOpen(false)} onSticker={addSticker} onEmoji={addEmoji} onShape={addShape} photo music /> : null}
      <MusicPicker visible={musicOpen} onClose={() => setMusicOpen(false)} onDone={addMusic} initial={music} />

      {shareOpen ? (
        <StoryShareSheet
          avatarUrl={avatarUrl}
          username={username}
          video={video}
          onClose={() => setShareOpen(false)}
          onShare={(audience) => { void share(audience); }}
          onEditList={() => { setShareOpen(false); router.push('/social/close-friends'); }}
        />
      ) : null}

      {editing ? <StoryTextEditor value={editing} boxWidth={boxWidth} onChange={setEditing} onDone={finishText} onCancel={() => setEditing(null)} /> : null}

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
      ) : composer?.type === 'hashtag' ? (
        <HashtagComposer value={composer} onChange={setComposer} onCancel={() => setComposer(null)} onDone={finishComposer} />
      ) : composer?.type === 'link' ? (
        <LinkComposer value={composer} onChange={setComposer} onCancel={() => setComposer(null)} onDone={finishComposer} />
      ) : composer?.type === 'location' ? (
        <LocationComposer onCancel={() => setComposer(null)} onPick={pickLocation} />
      ) : composer?.type === 'quiz' ? (
        <QuizComposer value={composer} onChange={setComposer} onCancel={() => setComposer(null)} onDone={finishComposer} />
      ) : composer?.type === 'slider' ? (
        <SliderComposer value={composer} onChange={setComposer} onCancel={() => setComposer(null)} onDone={finishComposer} />
      ) : composer?.type === 'countdown' ? (
        <CountdownComposer value={composer} onChange={setComposer} onCancel={() => setComposer(null)} onDone={finishComposer} />
      ) : composer?.type === 'caption' ? (
        <CaptionComposer value={composer} onChange={setComposer} onCancel={() => setComposer(null)} onDone={finishComposer} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.black, alignItems: 'center' },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: s(14), height: sv(52) },
  stage: { position: 'relative' },
  box: { borderRadius: s(16), overflow: 'hidden', backgroundColor: COLORS.nearBlack },
  closeButton: {
    position: 'absolute', top: s(12), left: s(12), width: s(46), height: s(46), borderRadius: s(23),
    backgroundColor: 'rgba(0,0,0,0.42)', alignItems: 'center', justifyContent: 'center',
  },
  toolbar: { position: 'absolute', top: s(12), right: s(12) },
  captionTap: { position: 'absolute', left: s(16), bottom: sv(14), minHeight: s(36), justifyContent: 'center' },
  captionTapFilled: { left: 0, right: 0, bottom: 0, height: '14%' },
  captionPlaceholder: {
    color: COLORS.white, fontSize: sf(15), fontWeight: '800',
    textShadowColor: 'rgba(0,0,0,0.7)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4,
  },
  fullHint: {
    position: 'absolute', top: s(70), alignSelf: 'center', color: COLORS.white, fontSize: sf(12), fontWeight: '700',
    backgroundColor: 'rgba(0,0,0,0.5)', borderRadius: s(12), paddingHorizontal: s(10), paddingVertical: sv(4), overflow: 'hidden',
  },
  guideVertical: { position: 'absolute', top: 0, bottom: 0, left: '50%', width: 1, marginLeft: -0.5, backgroundColor: COLORS.gold },
  guideHorizontal: { position: 'absolute', left: 0, right: 0, top: '50%', height: 1, marginTop: -0.5, backgroundColor: COLORS.gold },
  bin: {
    position: 'absolute', bottom: sv(18), alignSelf: 'center', width: s(52), height: s(52), borderRadius: s(26),
    borderWidth: 2, borderColor: COLORS.white, backgroundColor: 'rgba(0,0,0,0.35)', alignItems: 'center', justifyContent: 'center',
  },
  binActive: { backgroundColor: COLORS.white, transform: [{ scale: 1.25 }] },
  progress: {
    ...StyleSheet.absoluteFillObject, borderRadius: s(16), backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center', justifyContent: 'center', gap: sv(12),
  },
  progressText: { color: COLORS.white, fontSize: sf(14), fontWeight: '800' },
  bottomBar: { alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', paddingHorizontal: s(12), gap: s(8) },
  hidden: { opacity: 0 },
  audience: {
    flex: 1, flexDirection: 'row', alignItems: 'center', gap: s(8), height: s(48), borderRadius: s(24),
    backgroundColor: 'rgba(255,255,255,0.12)', paddingLeft: s(8), paddingRight: s(12),
  },
  avatarRing: { borderRadius: s(16), borderWidth: 1.5, borderColor: COLORS.white, padding: 1 },
  star: { width: s(31), height: s(31), borderRadius: s(16), backgroundColor: COLORS.closeFriends, alignItems: 'center', justifyContent: 'center' },
  audienceText: { flexShrink: 1, color: COLORS.white, fontSize: sf(14), fontWeight: '800' },
  send: { width: s(48), height: s(48), borderRadius: s(24), backgroundColor: COLORS.gold, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.6 },
  drawTop: { position: 'absolute', top: 0, left: 0, right: 0, backgroundColor: 'rgba(0,0,0,0.55)' },
  drawBottom: { position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: 'rgba(0,0,0,0.55)' },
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
  pickScreen: { flex: 1, backgroundColor: COLORS.black },
});
