const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { loadModule } = require('../testUtils/loadModule.cjs');

const images = loadModule(path.resolve(__dirname, './chatImages.js'));
const actions = loadModule(path.resolve(__dirname, './messageActions.js'), { './chatImages': images });
const format = loadModule(path.resolve(__dirname, './chatFormat.js'), {
  './messageMerge': loadModule(path.resolve(__dirname, './messageMerge.js')),
  './systemEvents': loadModule(path.resolve(__dirname, './systemEvents.js'), { './challengeFormat': loadModule(path.resolve(__dirname, './challengeFormat.js')) }),
  '../../social/utils/storyReactions': loadModule(path.resolve(__dirname, '../../social/utils/storyReactions.js')),
  './chatImages': images,
});
const communityNormalizers = loadModule(path.resolve(__dirname, '../services/communityNormalizers.js'));
const normalizers = loadModule(path.resolve(__dirname, '../services/conversationNormalizers.js'), {
  './communityNormalizers': communityNormalizers,
});

test('preview text: caption with camera, fallback, no double camera', () => {
  assert.equal(images.imagePreviewText('Urlaub  am Meer'), '📷 Urlaub am Meer');
  assert.equal(images.imagePreviewText(null), '📷 Foto');
  assert.equal(images.imagePreviewText('📷 3 Fotos'), '📷 3 Fotos');
  assert.equal(actions.replyPreviewText({ kind: 'image', body: '📷 Foto' }), '📷 Foto');
  assert.equal(actions.pinPreviewText({ kind: 'image', body: 'Gipfel' }), '📷 Gipfel');
  assert.equal(format.getLastMessagePreview({ lastMessage: { id: 'm', kind: 'image', bodyPreview: '📷 2 Fotos', senderId: 'me' } }, 'me'), 'Du: 📷 2 Fotos');
});

test('album layout like WhatsApp: 1, 2, 1+2, 2x2 with +N', () => {
  assert.deepEqual(images.albumLayout(0), { rows: [], extra: 0 });
  assert.deepEqual(images.albumLayout(1), { rows: [[0]], extra: 0 });
  assert.deepEqual(images.albumLayout(2), { rows: [[0, 1]], extra: 0 });
  assert.deepEqual(images.albumLayout(3), { rows: [[0], [1, 2]], extra: 0 });
  assert.deepEqual(images.albumLayout(4), { rows: [[0, 1], [2, 3]], extra: 0 });
  assert.deepEqual(images.albumLayout(7), { rows: [[0, 1], [2, 3]], extra: 3 });
  assert.equal(images.albumLayout(25).extra, 6);
});

test('single photo keeps its aspect ratio inside the box', () => {
  const box = { maxWidth: 240, maxHeight: 320, minHeight: 120 };
  assert.deepEqual(images.singleImageSize(1600, 1200, box), { width: 240, height: 180 });
  assert.deepEqual(images.singleImageSize(1000, 3000, box), { width: 144, height: 320 });
  assert.deepEqual(images.singleImageSize(3000, 500, box), { width: 240, height: 120 });
  assert.deepEqual(images.singleImageSize(null, null, box), { width: 240, height: 180 });
});

test('picked photos: no duplicates, only images, at most 10', () => {
  const asset = (id, type = 'image') => ({ assetId: id, uri: `file:///${id}.jpg`, type });
  const first = images.mergePickedAssets([], [asset('a'), asset('b'), asset('a'), asset('v', 'video')]);
  assert.deepEqual(first.map((item) => item.assetId), ['a', 'b']);
  const many = images.mergePickedAssets(first, Array.from({ length: 12 }, (_, index) => asset(`n${index}`)));
  assert.equal(many.length, 10);
  assert.equal(images.localImages([asset('a')])[0].state, 'visible');
});

test('uploadAlbum: drops blocked photos, keeps order, retries only what is missing', async () => {
  const calls = [];
  let fail = true;
  const uploadOne = async (asset) => {
    calls.push(asset.uri);
    if (asset.uri === 'bad') throw Object.assign(new Error('blocked'), { code: 'MEDIA_BLOCKED' });
    if (asset.uri === 'flaky' && fail) throw Object.assign(new Error('net'), { code: 'MEDIA_UPLOAD_FAILED' });
    return { id: `up-${asset.uri}` };
  };
  const assets = [{ uri: 'a' }, { uri: 'bad' }, { uri: 'flaky' }, { uri: 'd' }];
  const done = new Map();
  const blocked = new Set();
  const progress = [];
  await assert.rejects(
    images.uploadAlbum(assets, { uploadOne, done, blocked, concurrency: 1, onProgress: (value) => progress.push(value) }),
    { code: 'MEDIA_UPLOAD_FAILED' },
  );
  assert.deepEqual([...done.values()], ['up-a']);
  assert.ok(blocked.has(1));
  fail = false;
  calls.length = 0;
  const result = await images.uploadAlbum(assets, { uploadOne, done, blocked });
  assert.deepEqual(calls.sort(), ['d', 'flaky']);
  assert.deepEqual(result.uploadIds, ['up-a', 'up-flaky', 'up-d']);
  assert.deepEqual(result.keptIndexes, [0, 2, 3]);
  assert.equal(result.blockedCount, 1);
  assert.deepEqual(progress[0], { done: 0, total: 4 });
});

test('blocked notices', () => {
  assert.equal(images.blockedNotice(0, 3), null);
  assert.match(images.blockedNotice(1, 1), /Dieses Foto/);
  assert.match(images.blockedNotice(3, 3), /Diese Fotos/);
  assert.match(images.blockedNotice(2, 5), /^2 Fotos/);
});

test('normalizes photo messages: states, caption, removed photos without links', () => {
  const message = normalizers.normalizeMessage({
    id: 'm1',
    created_at: '2026-12-10 10:00:00+00',
    kind: 'image',
    body: 'Gipfel',
    caption: 'Gipfel',
    images: [
      { id: 'i1', url: 'https://r2/d1', thumb_url: 'https://r2/t1', width: 800, height: 600, state: 'visible' },
      { id: 'i2', url: 'https://r2/d2', thumb_url: null, width: 0, height: null, state: 'sensitive' },
      { id: 'i3', url: 'https://r2/d3', thumb_url: 'https://r2/t3', state: 'removed' },
      { id: 'i4', url: 'https://r2/d4', state: 'weird' },
      { url: 'no-id' },
    ],
  });
  assert.equal(message.kind, 'image');
  assert.equal(message.caption, 'Gipfel');
  assert.deepEqual(message.images.map((image) => image.state), ['visible', 'sensitive', 'removed', 'sensitive']);
  assert.equal(message.images[1].thumbUrl, 'https://r2/d2');
  assert.equal(message.images[1].width, null);
  assert.equal(message.images[2].url, null);
  assert.equal(images.viewableImages(message.images).length, 3);

  const deleted = normalizers.normalizeMessage({ id: 'm2', created_at: 't', kind: 'image', deleted: true, images: [{ id: 'x', state: 'visible' }] });
  assert.deepEqual(deleted.images, []);
  const text = normalizers.normalizeMessage({ id: 'm3', created_at: 't', kind: 'text', body: 'Hi', images: [{ id: 'x' }] });
  assert.deepEqual(text.images, []);
  assert.equal(text.caption, null);
});

test('photo messages can be forwarded and their caption edited by the sender', () => {
  const now = Date.parse('2026-12-10T10:05:00Z');
  const photo = { id: 'm', kind: 'image', status: 'sent', deleted: false, sender: { id: 'me' }, createdAt: '2026-12-10T10:00:00Z', images: [{ id: 'i', state: 'visible' }] };
  assert.equal(actions.canForward(photo), true);
  assert.equal(actions.canForward({ ...photo, images: [{ id: 'i', state: 'removed' }] }), false);
  assert.equal(actions.canEdit(photo, 'me', now), true);
  assert.equal(actions.canEdit(photo, 'other', now), false);
  const [edited] = actions.applyEdit([photo], 'm', 'Neu');
  assert.equal(edited.caption, 'Neu');
  assert.equal(edited.edited, true);
});
