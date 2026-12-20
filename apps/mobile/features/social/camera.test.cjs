const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { loadModule } = require('../community/testUtils/loadModule.cjs');

const cam = loadModule(path.resolve(__dirname, './utils/cameraControls.js'));

test('S17a: flash cycles off → auto → on', () => {
  assert.equal(cam.nextFlash('off'), 'auto');
  assert.equal(cam.nextFlash('auto'), 'on');
  assert.equal(cam.nextFlash('on'), 'off');
  assert.equal(cam.nextFlash('weird'), 'off');
});

test('S17a: iOS stays in video mode, Android switches when the hold starts', () => {
  assert.deepEqual(cam.recordingPlan('ios'), { alwaysVideo: true });
  assert.deepEqual(cam.recordingPlan('android'), { alwaysVideo: false });
});

test('S17a: sliding up zooms, never beyond 0..1', () => {
  assert.equal(cam.zoomFromDrag(800, 800, 1000, 0.2), 0.2);
  assert.equal(cam.zoomFromDrag(800, 550, 1000, 0), 0.5);
  assert.equal(cam.zoomFromDrag(800, 0, 1000, 0.5), 1);
  assert.equal(cam.zoomFromDrag(500, 900, 1000, 0.1), 0);
  assert.equal(cam.pinchZoom(100, 300, 0), 0.5);
  assert.equal(cam.pinchZoom(300, 100, 0.2), 0);
  assert.equal(cam.pinchZoom(0, 100, 0.3), 0.3);
  assert.equal(cam.touchDistance([{ pageX: 0, pageY: 0 }, { pageX: 3, pageY: 4 }]), 5);
  assert.equal(cam.touchDistance([{ pageX: 0, pageY: 0 }]), 0);
});

test('S17a: double tap window', () => {
  assert.equal(cam.isDoubleTap(0, 100), false);
  assert.equal(cam.isDoubleTap(1000, 1000 + cam.DOUBLE_TAP_MS), true);
  assert.equal(cam.isDoubleTap(1000, 1001 + cam.DOUBLE_TAP_MS), false);
});

test('S17a: progress ring and timer', () => {
  assert.equal(cam.recordingProgress(15000, 30), 0.5);
  assert.equal(cam.recordingProgress(40000, 30), 1);
  assert.equal(cam.formatRecordingTime(0), '0:00');
  assert.equal(cam.formatRecordingTime(29999), '0:29');
  assert.equal(cam.formatRecordingTime(65000), '1:05');
});

test('S17a: captured files look like picker assets', () => {
  assert.equal(cam.cameraPhotoAsset(null), null);
  assert.deepEqual(cam.cameraPhotoAsset({ uri: 'file://p.jpg', width: 1080, height: 1920, base64: 'abc' }), {
    uri: 'file://p.jpg', width: 1080, height: 1920, type: 'image', mimeType: 'image/jpeg', fileName: 'grow-camera.jpg', base64: 'abc', source: 'camera',
  });
  assert.equal('base64' in cam.cameraPhotoAsset({ uri: 'file://p.jpg' }), false);

  const ios = cam.cameraVideoAsset('file://v.mov', 12345.6, 'ios');
  assert.equal(ios.mimeType, 'video/quicktime');
  assert.equal(ios.duration, 12346);
  assert.equal(ios.type, 'video');
  assert.equal(cam.cameraVideoAsset('file://v.mp4', 1000, 'android').mimeType, 'video/mp4');
  assert.equal(cam.cameraVideoAsset('file://v', 1000, 'ios').mimeType, 'video/quicktime');
  assert.equal(cam.cameraVideoAsset('file://v', 1000, 'android').mimeType, 'video/mp4');
  assert.equal(cam.cameraVideoAsset('', 1000, 'ios'), null);
});

test('S17a: recorded videos pass the story video check', () => {
  const upload = loadModule(path.resolve(__dirname, './services/videoUpload.js'), {
    'react-native': { Platform: { OS: 'android' } },
    expo: { requireOptionalNativeModule: () => null },
    '../../../lib/logger': { logger: { debug: () => {} } },
    './nativeFileUpload': { createNativeFileUploader: () => null },
    './mediaUpload': { MediaUploadError: class extends Error {}, uploadImage: async () => null },
    './postApi': { createMediaUpload: async () => null, completeMediaUpload: async () => null },
  });
  assert.equal(upload.isVideoAsset(cam.cameraVideoAsset('file://v.mp4', 30000, 'android')), true);
  assert.equal(upload.videoProblem(cam.cameraVideoAsset('file://v.mp4', 30000, 'android'), 'story'), null);
  assert.equal(upload.isVideoAsset(cam.cameraPhotoAsset({ uri: 'file://p.jpg' })), false);
});

test('S17a: the camera only shows up when expo-camera is in the build', () => {
  const missing = {};
  Object.defineProperty(missing, 'expo-camera', { enumerable: true, get() { throw new Error('ExpoCamera missing'); } });
  const old = loadModule(path.resolve(__dirname, './utils/nativeCapabilities.js'), missing);
  assert.equal(old.canUseCamera(), false);
  const fresh = loadModule(path.resolve(__dirname, './utils/nativeCapabilities.js'), {
    'expo-camera': { CameraView: () => null, requestCameraPermissionsAsync: async () => ({ granted: true }) },
  });
  assert.equal(fresh.canUseCamera(), true);
});
