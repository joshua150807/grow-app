const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { loadModule } = require('../community/testUtils/loadModule.cjs');

const form = loadModule(path.resolve(__dirname, './utils/creatorForm.js'));

function loadApi(requestApiV1 = async () => null) {
  return loadModule(path.resolve(__dirname, './services/creatorApi.js'), {
    '../../../services/apiClient': { requestApiV1 },
  });
}

function loadFeedHook() {
  return loadModule(path.resolve(__dirname, './hooks/useFeedCreators.js'), {
    react: { useEffect: () => {}, useRef: (value) => ({ current: value }), useState: (value) => [value, () => {}] },
    '../../../lib/logger': { logger: { warn: () => {} } },
    '../services/creatorApi': { isCreatorUnavailableError: () => false, lookupFeedCreators: async () => [] },
  });
}

const validApplication = {
  motivation: 'Ich mache seit Jahren Videos über Disziplin.',
  links: ['https://instagram.com/grow'],
  confirmedAdult: true,
  acceptedTerms: true,
};

test('application needs motivation, 18+ and the rules', () => {
  assert.deepEqual(form.validateApplication(validApplication), {});
  const errors = form.validateApplication({ motivation: 'kurz' });
  assert.ok(errors.motivation);
  assert.ok(errors.confirmedAdult);
  assert.ok(errors.acceptedTerms);
});

test('application links must be https and at most five', () => {
  assert.ok(form.validateApplication({ ...validApplication, links: ['http://insta.com/x'] }).links);
  assert.ok(form.validateApplication({ ...validApplication, links: ['javascript:alert(1)'] }).links);
  assert.ok(form.validateApplication({ ...validApplication, links: Array(6).fill('https://a.de') }).links);
  assert.deepEqual(form.validateApplication({ ...validApplication, links: ['', '  '] }), {});
  assert.equal(form.isHttpsUrl('https://youtube.com/@grow'), true);
  assert.equal(form.isHttpsUrl('https://localhost'), false);
});

test('video draft needs a video and a title within limits', () => {
  assert.deepEqual(form.validateVideoDraft({ title: 'Morgenroutine', hasVideo: true }), {});
  const errors = form.validateVideoDraft({ title: ' ', description: 'x'.repeat(501) });
  assert.ok(errors.video);
  assert.ok(errors.title);
  assert.ok(errors.description);
  assert.ok(form.validateVideoDraft({ title: 'x'.repeat(81), hasVideo: true }).title);
});

test('status labels, durations and upload progress', () => {
  assert.equal(form.videoStatusInfo('approved').label, 'Live im Feed');
  assert.equal(form.videoStatusInfo('needs_review').label, 'In Prüfung');
  assert.equal(form.videoStatusInfo('weird').label, 'In Prüfung');
  assert.equal(form.formatDuration(65_400), '1:05');
  assert.equal(form.formatDuration(null), '');
  assert.equal(form.uploadProgress('video', 0), 0.05);
  assert.equal(form.uploadProgress('video', 2), 0.9);
  assert.ok(form.uploadProgress('check') > form.uploadProgress('video', 1));
  assert.equal(form.uploadProgress('done'), 1);
});

test('normalizes /creator/me defensively', () => {
  const api = loadApi();
  const me = api.normalizeCreatorMe({
    status: 'rejected',
    application: { id: 'a1', motivation: 'm', social_links: ['https://x.de', 3], status: 'rejected', rejection_reason: 'Zu wenig' },
    can_reapply_at: '2027-01-20T10:00:00.000Z',
    terms_version: '2026-12-v1',
    limits: { max_video_seconds: 90, max_video_bytes: 157286400, videos_per_day: 3, videos_left_today: 2 },
  });
  assert.equal(me.status, 'rejected');
  assert.deepEqual(me.application.socialLinks, ['https://x.de']);
  assert.equal(me.application.rejectionReason, 'Zu wenig');
  assert.equal(me.limits.videosLeftToday, 2);
  assert.equal(api.normalizeCreatorMe({ status: 'hacker' }).status, 'none');
  assert.equal(api.normalizeCreatorMe(null).limits.videosPerDay, 3);
});

test('application request sends 18+ confirmation, terms version and trimmed links', async () => {
  const calls = [];
  const api = loadApi(async (pathName, options, normalize) => {
    calls.push({ pathName, options });
    return normalize({ application: { id: 'a1', motivation: 'm', status: 'pending' } });
  });
  const application = await api.submitCreatorApplication({
    motivation: '  Motivation  ',
    experience: ' ',
    contentFocus: 'Mindset',
    socialLinks: [' https://a.de ', ''],
    termsVersion: '2026-12-v1',
  });
  assert.equal(application.status, 'pending');
  assert.equal(calls[0].pathName, '/v1/creator/applications');
  assert.deepEqual(calls[0].options.body, {
    motivation: 'Motivation',
    confirmed_adult: true,
    terms_version: '2026-12-v1',
    content_focus: 'Mindset',
    social_links: ['https://a.de'],
  });
});

test('public creator videos map to the feed shape and drop entries without a file', async () => {
  const api = loadApi(async (_path, _options, normalize) => normalize({
    is_creator: true,
    videos: [
      { id: 'cv1', video_id: 'v1', title: 'A', video_url: 'https://pub/a.mp4', thumbnail_url: 'https://pub/a.jpg' },
      { id: 'cv2', video_id: 'v2', title: 'B', video_url: null },
    ],
  }));
  const result = await api.getCreatorVideos('u1');
  assert.equal(result.isCreator, true);
  assert.deepEqual(result.videos.map((video) => [video.id, video.creatorVideoId, video.source]), [['v1', 'cv1', 'https://pub/a.mp4']]);
});

test('admin decisions send only the needed fields', async () => {
  const calls = [];
  const api = loadApi(async (pathName, options) => { calls.push({ pathName, options }); return null; });
  await api.decideCreatorVideo('cv1', { decision: 'rejected', reason: ' Unpassend ', note: ' ' });
  await api.decideCreatorApplication('a1', { decision: 'rejected', reason: ' Nein ' });
  await api.decideCreatorApplication('a2', { decision: 'approved' });
  await api.setCreatorSuspended('u1', { suspended: true, reason: ' Spam ' });
  await api.setCreatorSuspended('u1', { suspended: false });
  assert.deepEqual(calls.map((call) => call.options.body), [
    { decision: 'rejected', reason: 'Unpassend' },
    { decision: 'rejected', rejection_reason: 'Nein' },
    { decision: 'approved' },
    { status: 'suspended', reason: 'Spam' },
    { status: 'approved' },
  ]);
  assert.equal(calls[0].pathName, '/v1/admin/creator/videos/cv1');
});

test('error codes become German messages; 404 means switched off', () => {
  const api = loadApi();
  assert.match(api.creatorErrorMessage({ code: 'CREATOR_DAILY_LIMIT' }), /3 Videos/);
  assert.match(api.creatorErrorMessage({ code: 'CREATOR_APPLICATION_COOLDOWN' }), /30 Tagen/);
  assert.equal(api.creatorErrorMessage({ code: 'SOMETHING' }, 'fallback'), 'fallback');
  assert.equal(api.creatorErrorMessage({ name: 'MediaUploadError', message: 'Zu lang' }), 'Zu lang');
  assert.equal(api.isCreatorUnavailableError({ status: 404, code: 'NOT_FOUND' }), true);
  assert.equal(api.isCreatorUnavailableError({ status: 404, code: 'CREATOR_VIDEO_NOT_FOUND' }), false);
});

test('feed lookup asks only for new uuid ids, once each', () => {
  const hook = loadFeedHook();
  const a = '11111111-1111-4111-8111-111111111111';
  const b = '22222222-2222-4222-8222-222222222222';
  const ids = hook.pendingCreatorLookups([{ id: a }, { id: 'legacy-7' }, { id: a }, { id: b }, null], new Set([b]));
  assert.deepEqual(ids, [a]);
});
