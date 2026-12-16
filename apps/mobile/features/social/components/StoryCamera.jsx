import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Linking, PanResponder, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';
import { pickerNeedsBase64 } from '../services/mediaUpload';
import { MAX_VIDEO_SECONDS } from '../services/videoUpload';
import {
  HOLD_TO_RECORD_MS,
  MIN_VIDEO_MS,
  MODE_SWITCH_TIMEOUT_MS,
  cameraPhotoAsset,
  cameraVideoAsset,
  formatRecordingTime,
  isDoubleTap,
  nextFlash,
  pinchZoom,
  recordingPlan,
  recordingProgress,
  touchDistance,
  zoomFromDrag,
} from '../utils/cameraControls';
import { loadCamera, loadSvg } from '../utils/nativeCapabilities';

const FLASH_ICONS = { off: 'flash-off', auto: 'flash-outline', on: 'flash' };
const FLASH_LABELS = { off: 'Blitz aus', auto: 'Blitz automatisch', on: 'Blitz an' };
const SHUTTER = s(78);
const RING_STROKE = s(5);

/**
 * S17a: full-screen story camera. Tap = photo, hold = video (up to the story limit, ring shows the
 * time), slide up while holding = zoom, pinch = zoom, double tap = switch camera.
 * Only rendered when expo-camera exists in the build (see canUseCamera).
 *
 * onCapture(asset) gets an expo-image-picker-like asset, onPickLibrary opens the system picker
 * (no photo read permission needed), onSwitchToPost opens the post flow.
 * S22f: onCreate (optional) adds "Erstellen" on the left: a story without photo, only text on a
 * gradient. The usage hint fades after a few seconds instead of covering the preview all the time.
 */
const HINT_MS = 4000;

export default function StoryCamera({ onCapture, onPickLibrary, onClose, onSwitchToPost, onCreate }) {
  const camera = loadCamera();
  const { height: screenHeight } = useWindowDimensions();
  const plan = useMemo(() => recordingPlan(Platform.OS), []);
  const cameraRef = useRef(null);
  const [permission, setPermission] = useState(null);
  const [micGranted, setMicGranted] = useState(false);
  const [facing, setFacing] = useState('back');
  const [flash, setFlash] = useState('off');
  const [zoom, setZoom] = useState(0);
  const [videoMode, setVideoMode] = useState(plan.alwaysVideo);
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [showHint, setShowHint] = useState(true);
  const live = useRef({});
  const readyWaiters = useRef([]);
  const lastTap = useRef(0);

  live.current = { zoom, recording, busy, facing, screenHeight };

  const askPermissions = useCallback(async () => {
    try {
      const result = await camera.requestCameraPermissionsAsync();
      setPermission(result);
      if (result?.granted) {
        const mic = await camera.requestMicrophonePermissionsAsync().catch(() => null);
        setMicGranted(Boolean(mic?.granted));
      }
    } catch {
      setPermission({ granted: false, canAskAgain: false });
    }
  }, [camera]);

  useEffect(() => { void askPermissions(); }, [askPermissions]);

  useEffect(() => {
    const timer = setTimeout(() => setShowHint(false), HINT_MS);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!recording) return undefined;
    const started = Date.now();
    setElapsed(0);
    const timer = setInterval(() => setElapsed(Date.now() - started), 100);
    return () => clearInterval(timer);
  }, [recording]);

  const onReady = useCallback(() => {
    const waiters = readyWaiters.current;
    readyWaiters.current = [];
    waiters.forEach((resolve) => resolve());
  }, []);

  /** Resolves on the next onCameraReady, or after a timeout (some devices do not report it again). */
  const waitForReady = useCallback(() => new Promise((resolve) => {
    const timer = setTimeout(resolve, MODE_SWITCH_TIMEOUT_MS);
    readyWaiters.current.push(() => { clearTimeout(timer); resolve(); });
  }), []);

  const takePhoto = useCallback(async () => {
    if (!cameraRef.current || live.current.busy) return;
    setBusy(true);
    setError(null);
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.9, base64: pickerNeedsBase64(), exif: false });
      const asset = cameraPhotoAsset(photo);
      if (asset) onCapture(asset);
    } catch {
      setError('Das Foto konnte nicht aufgenommen werden. Bitte versuch es erneut.');
    } finally {
      setBusy(false);
    }
  }, [onCapture]);

  // Shutter: press state lives in a ref so the gesture handlers never go stale.
  const press = useRef({ startY: 0, baseZoom: 0, timer: null, released: false, recordingStarted: false });

  const startRecording = useCallback(async () => {
    const state = press.current;
    if (!cameraRef.current || live.current.busy) return;
    setBusy(true);
    setError(null);
    try {
      if (!plan.alwaysVideo) {
        setVideoMode(true);
        await waitForReady();
      }
      if (state.released || !cameraRef.current) return;
      state.recordingStarted = true;
      state.baseZoom = live.current.zoom;
      setRecording(true);
      const startedAt = Date.now();
      let result = null;
      try {
        result = await cameraRef.current.recordAsync({ maxDuration: MAX_VIDEO_SECONDS.story });
      } catch {
        result = null;
      }
      const duration = Date.now() - startedAt;
      setRecording(false);
      if (result?.uri && duration >= MIN_VIDEO_MS) {
        onCapture(cameraVideoAsset(result.uri, Math.min(duration, MAX_VIDEO_SECONDS.story * 1000), Platform.OS));
      } else if (duration >= MIN_VIDEO_MS) {
        setError('Das Video konnte nicht aufgenommen werden. Bitte versuch es erneut.');
      }
    } finally {
      state.recordingStarted = false;
      setRecording(false);
      if (!plan.alwaysVideo) setVideoMode(false);
      setBusy(false);
    }
  }, [onCapture, plan.alwaysVideo, waitForReady]);

  const shutter = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => !live.current.busy,
    onMoveShouldSetPanResponder: () => false,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (event) => {
      const state = press.current;
      state.startY = event.nativeEvent.pageY;
      state.baseZoom = live.current.zoom;
      state.released = false;
      state.recordingStarted = false;
      clearTimeout(state.timer);
      state.timer = setTimeout(() => { state.timer = null; void startRecording(); }, HOLD_TO_RECORD_MS);
    },
    onPanResponderMove: (event) => {
      const state = press.current;
      if (!state.recordingStarted) return;
      setZoom(zoomFromDrag(state.startY, event.nativeEvent.pageY, live.current.screenHeight, state.baseZoom));
    },
    onPanResponderRelease: () => {
      const state = press.current;
      state.released = true;
      if (state.timer) {
        clearTimeout(state.timer);
        state.timer = null;
        void takePhoto();
      } else if (state.recordingStarted) {
        cameraRef.current?.stopRecording();
      }
    },
    onPanResponderTerminate: () => {
      const state = press.current;
      state.released = true;
      clearTimeout(state.timer);
      state.timer = null;
      if (state.recordingStarted) cameraRef.current?.stopRecording();
    },
  }), [startRecording, takePhoto]);

  const flip = useCallback(() => {
    if (live.current.recording || live.current.busy) return;
    setFacing((value) => (value === 'back' ? 'front' : 'back'));
    setZoom(0);
  }, []);

  // Preview: double tap flips the camera, two fingers pinch to zoom.
  const pinch = useRef({ distance: 0, baseZoom: 0 });
  const preview = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: (event) => event.nativeEvent.touches.length >= 2,
    onPanResponderGrant: (event) => {
      pinch.current = { distance: touchDistance(event.nativeEvent.touches), baseZoom: live.current.zoom };
    },
    onPanResponderMove: (event) => {
      const distance = touchDistance(event.nativeEvent.touches);
      if (!distance) return;
      if (!pinch.current.distance) { pinch.current = { distance, baseZoom: live.current.zoom }; return; }
      setZoom(pinchZoom(pinch.current.distance, distance, pinch.current.baseZoom));
    },
    onPanResponderRelease: (event, gesture) => {
      const wasPinch = pinch.current.distance > 0;
      pinch.current = { distance: 0, baseZoom: 0 };
      if (wasPinch || Math.abs(gesture.dx) > 10 || Math.abs(gesture.dy) > 10) return;
      const now = Date.now();
      if (isDoubleTap(lastTap.current, now)) { lastTap.current = 0; flip(); } else { lastTap.current = now; }
    },
  }), [flip]);

  if (!permission) {
    return <View style={styles.screen}><ActivityIndicator color={COLORS.softGold} style={styles.flex} /></View>;
  }

  if (!permission.granted) {
    return (
      <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
        <View style={styles.topBar}>
          <Pressable onPress={onClose} hitSlop={s(10)} accessibilityRole="button" accessibilityLabel="Schließen">
            <Ionicons name="close" size={s(28)} color={COLORS.white} />
          </Pressable>
        </View>
        <View style={styles.permission}>
          <Ionicons name="camera-outline" size={s(44)} color={COLORS.softGold} />
          <Text style={styles.permissionTitle}>Kamera für Stories</Text>
          <Text style={styles.permissionText}>Erlaube Grow den Zugriff auf deine Kamera, um Fotos und Videos direkt für deine Story aufzunehmen.</Text>
          {permission.canAskAgain !== false ? (
            <Pressable style={styles.primary} onPress={askPermissions} accessibilityRole="button">
              <Text style={styles.primaryText}>Kamera erlauben</Text>
            </Pressable>
          ) : (
            <Pressable style={styles.primary} onPress={() => { void Linking.openSettings(); }} accessibilityRole="button">
              <Text style={styles.primaryText}>Einstellungen öffnen</Text>
            </Pressable>
          )}
          <Pressable style={styles.secondary} onPress={onPickLibrary} accessibilityRole="button">
            <Text style={styles.secondaryText}>Aus der Galerie wählen</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const { CameraView } = camera;
  const progress = recordingProgress(elapsed, MAX_VIDEO_SECONDS.story);
  const torch = recording && flash === 'on' && facing === 'back';

  return (
    <View style={styles.screen}>
      <View style={StyleSheet.absoluteFill} {...preview.panHandlers}>
        <CameraView
          ref={cameraRef}
          style={StyleSheet.absoluteFill}
          facing={facing}
          flash={facing === 'back' ? flash : 'off'}
          enableTorch={torch}
          zoom={zoom}
          mode={videoMode ? 'video' : 'picture'}
          mute={!micGranted}
          mirror={facing === 'front'}
          videoQuality="1080p"
          animateShutter
          onCameraReady={onReady}
          onMountError={() => setError('Die Kamera konnte nicht gestartet werden.')}
        />
      </View>

      <SafeAreaView style={styles.overlay} edges={['top', 'bottom']} pointerEvents="box-none">
        <View style={styles.topBar} pointerEvents="box-none">
          <Pressable onPress={onClose} disabled={recording} hitSlop={s(10)} accessibilityRole="button" accessibilityLabel="Schließen">
            <Ionicons name="close" size={s(30)} color={COLORS.white} />
          </Pressable>
          {recording ? (
            <View style={styles.timer}>
              <View style={styles.recDot} />
              <Text style={styles.timerText}>{formatRecordingTime(elapsed)}</Text>
            </View>
          ) : facing === 'back' ? (
            <Pressable onPress={() => setFlash(nextFlash)} hitSlop={s(10)} accessibilityRole="button" accessibilityLabel={FLASH_LABELS[flash]}>
              <Ionicons name={FLASH_ICONS[flash]} size={s(26)} color={COLORS.white} />
              {flash === 'auto' ? <Text style={styles.flashAuto}>A</Text> : null}
            </Pressable>
          ) : <View style={styles.iconPlaceholder} />}
        </View>

        {onCreate && !recording ? (
          <View style={styles.leftTools} pointerEvents="box-none">
            <Pressable
              onPress={onCreate}
              disabled={busy}
              style={({ pressed }) => [styles.leftTool, pressed && styles.pressed]}
              hitSlop={s(6)}
              accessibilityRole="button"
              accessibilityLabel="Erstellen: Story nur mit Text"
            >
              <View style={styles.leftToolButton}><Text style={styles.leftToolText}>Aa</Text></View>
              <Text style={styles.leftToolLabel}>Erstellen</Text>
            </Pressable>
          </View>
        ) : null}

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <View style={styles.bottom} pointerEvents="box-none">
          <View style={styles.controls} pointerEvents="box-none">
            <Pressable onPress={onPickLibrary} disabled={recording || busy} style={[styles.side, recording && styles.hidden]} accessibilityRole="button" accessibilityLabel="Aus der Galerie wählen">
              <Ionicons name="images" size={s(24)} color={COLORS.white} />
            </Pressable>
            <View
              style={styles.shutterWrap}
              {...shutter.panHandlers}
              accessible
              accessibilityRole="button"
              accessibilityLabel="Auslöser"
              accessibilityHint="Tippen für ein Foto, gedrückt halten für ein Video"
              accessibilityActions={[{ name: 'activate' }]}
              onAccessibilityAction={() => { void takePhoto(); }}
            >
              <ShutterRing progress={progress} recording={recording} />
              <View style={[styles.shutterInner, recording && styles.shutterInnerRecording]}>
                {busy && !recording ? <ActivityIndicator color={COLORS.background} /> : null}
              </View>
            </View>
            <Pressable onPress={flip} disabled={recording || busy} style={[styles.side, recording && styles.hidden]} accessibilityRole="button" accessibilityLabel="Kamera wechseln">
              <Ionicons name="camera-reverse-outline" size={s(28)} color={COLORS.white} />
            </Pressable>
          </View>
          {recording ? (
            <Text style={styles.hint}>Zum Zoomen nach oben schieben</Text>
          ) : (
            <Text style={[styles.hint, !showHint && styles.hidden]}>Tippen für ein Foto · Halten für ein Video (max. {MAX_VIDEO_SECONDS.story} s)</Text>
          )}
          <View style={[styles.modes, recording && styles.hidden]}>
            <Text style={[styles.mode, styles.modeActive]}>STORY</Text>
            <Pressable onPress={onSwitchToPost} disabled={recording || busy} hitSlop={s(8)} accessibilityRole="button" accessibilityLabel="Zum Beitrag wechseln">
              <Text style={styles.mode}>BEITRAG</Text>
            </Pressable>
          </View>
        </View>
      </SafeAreaView>
    </View>
  );
}

/** Ring around the shutter; fills while recording. Falls back to a plain ring without svg. */
function ShutterRing({ progress, recording }) {
  const svg = loadSvg();
  const Svg = svg?.Svg ?? svg?.default;
  const Circle = svg?.Circle;
  const size = SHUTTER + RING_STROKE * 2;
  const radius = (size - RING_STROKE) / 2;
  const circumference = 2 * Math.PI * radius;
  if (!Svg || !Circle) {
    return <View pointerEvents="none" style={[styles.ringFallback, recording && styles.ringFallbackRecording]} />;
  }
  return (
    <Svg width={size} height={size} style={styles.ring} pointerEvents="none">
      <Circle cx={size / 2} cy={size / 2} r={radius} stroke="rgba(255,255,255,0.85)" strokeWidth={RING_STROKE} fill="none" />
      {recording ? (
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={COLORS.gold}
          strokeWidth={RING_STROKE}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${circumference} ${circumference}`}
          strokeDashoffset={circumference * (1 - progress)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      ) : null}
    </Svg>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  screen: { flex: 1, backgroundColor: '#000000' },
  overlay: { ...StyleSheet.absoluteFillObject, justifyContent: 'space-between' },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: s(16), paddingTop: sv(8) },
  iconPlaceholder: { width: s(26) },
  flashAuto: { position: 'absolute', right: -s(6), bottom: -s(2), color: COLORS.white, fontSize: sf(10), fontWeight: '900' },
  timer: { flexDirection: 'row', alignItems: 'center', gap: s(6), backgroundColor: 'rgba(0,0,0,0.45)', borderRadius: s(14), paddingHorizontal: s(10), paddingVertical: sv(4) },
  recDot: { width: s(8), height: s(8), borderRadius: s(4), backgroundColor: COLORS.errorLight },
  timerText: { color: COLORS.white, fontSize: sf(14), fontWeight: '800', fontVariant: ['tabular-nums'] },
  error: { alignSelf: 'center', color: COLORS.white, backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: s(10), paddingHorizontal: s(12), paddingVertical: sv(6), fontSize: sf(13), marginHorizontal: s(24), textAlign: 'center' },
  bottom: { alignItems: 'center', paddingBottom: sv(10) },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', width: '100%', paddingHorizontal: s(34) },
  side: { width: s(46), height: s(46), borderRadius: s(12), backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' },
  hidden: { opacity: 0 },
  pressed: { opacity: 0.6 },
  leftTools: { position: 'absolute', left: s(14), top: '22%' },
  leftTool: { flexDirection: 'row', alignItems: 'center', gap: s(10) },
  leftToolButton: {
    width: s(44), height: s(44), borderRadius: s(22), backgroundColor: 'rgba(0,0,0,0.38)',
    alignItems: 'center', justifyContent: 'center',
  },
  leftToolText: { color: COLORS.white, fontSize: sf(18), fontWeight: '800' },
  leftToolLabel: {
    color: COLORS.white, fontSize: sf(13), fontWeight: '800',
    textShadowColor: 'rgba(0,0,0,0.6)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 3,
  },
  shutterWrap: { width: SHUTTER + RING_STROKE * 2, height: SHUTTER + RING_STROKE * 2, alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute', left: 0, top: 0 },
  ringFallback: { position: 'absolute', width: SHUTTER + RING_STROKE * 2, height: SHUTTER + RING_STROKE * 2, borderRadius: SHUTTER, borderWidth: RING_STROKE, borderColor: 'rgba(255,255,255,0.85)' },
  ringFallbackRecording: { borderColor: COLORS.gold },
  shutterInner: { width: SHUTTER - s(10), height: SHUTTER - s(10), borderRadius: SHUTTER, backgroundColor: COLORS.white, alignItems: 'center', justifyContent: 'center' },
  shutterInnerRecording: { width: SHUTTER - s(26), height: SHUTTER - s(26), backgroundColor: COLORS.errorLight },
  hint: { color: 'rgba(255,255,255,0.8)', fontSize: sf(12), marginTop: sv(10), fontWeight: '600' },
  modes: { flexDirection: 'row', gap: s(22), marginTop: sv(12) },
  mode: { color: 'rgba(255,255,255,0.6)', fontSize: sf(13), fontWeight: '900', letterSpacing: 1 },
  modeActive: { color: COLORS.white },
  permission: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: s(32), gap: sv(12) },
  permissionTitle: { color: COLORS.white, fontSize: sf(20), fontWeight: '900' },
  permissionText: { color: COLORS.textDim, fontSize: sf(14), textAlign: 'center', lineHeight: sf(20) },
  primary: { marginTop: sv(8), backgroundColor: COLORS.gold, borderRadius: s(14), paddingHorizontal: s(22), paddingVertical: sv(12) },
  primaryText: { color: COLORS.background, fontSize: sf(15), fontWeight: '900' },
  secondary: { paddingVertical: sv(8) },
  secondaryText: { color: COLORS.softGold, fontSize: sf(14), fontWeight: '800' },
});
