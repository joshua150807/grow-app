const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { loadModule } = require('../../../test-utils/loadModule.cjs');

function loadService(requestApiV1 = async () => null) {
  return loadModule(path.join(__dirname, 'adminAdCampaigns.js'), {
    '../../../services/apiClient': { requestApiV1 },
  });
}

const MEDIA_ID = '6f1c1a8e-0c1d-4c5f-9d2b-1f0d3a2b4c5d';
const form = {
  advertiserName: ' ESN ', title: 'Protein', body: '', ctaLabel: 'Zum Shop', ctaUrl: 'https://www.esn.com/',
  startsAt: '01.02.2027', endsAt: '28.02.2027', priority: '5', maxImpressions: '', mediaUploadId: MEDIA_ID,
};

test('valid form becomes a draft payload', () => {
  const { buildCampaignPayload } = loadService();
  const { payload, error } = buildCampaignPayload(form);
  assert.equal(error, undefined);
  assert.equal(payload.advertiserName, 'ESN');
  assert.equal(payload.status, 'draft');
  assert.equal(payload.body, null);
  assert.equal(payload.maxImpressions, null);
  assert.equal(payload.priority, 5);
  assert.ok(new Date(payload.endsAt) > new Date(payload.startsAt));
});

test('form errors mirror the server rules', () => {
  const { buildCampaignPayload } = loadService();
  const cases = [
    [{ advertiserName: '' }, /Werbepartner/],
    [{ ctaUrl: 'http://esn.com' }, /https/],
    [{ ctaUrl: 'https://user:pw@esn.com' }, /https/],
    [{ ctaUrl: 'javascript:alert(1)' }, /https/],
    [{ mediaUploadId: null }, /Video oder Bild/],
    [{ startsAt: '31.02.2027' }, /TT\.MM\.JJJJ/],
    [{ startsAt: '01.03.2027' }, /Ende/],
    [{ priority: '101' }, /Priorität/],
    [{ maxImpressions: '0' }, /Einblendungen/],
    [{ body: 'x'.repeat(301) }, /zu lang/],
  ];
  for (const [patch, pattern] of cases) {
    const { error, payload } = buildCampaignPayload({ ...form, ...patch });
    assert.match(error ?? '', pattern, JSON.stringify(patch));
    assert.equal(payload, undefined);
  }
});

test('status actions: drafts go live only by an explicit admin step, ended is final', () => {
  const { campaignActions, campaignStatusLabel } = loadService();
  assert.deepEqual(campaignActions('draft').map((a) => a.status), ['active', 'ended']);
  assert.deepEqual(campaignActions('active').map((a) => a.status), ['paused', 'ended']);
  assert.deepEqual(campaignActions('ended'), []);
  assert.equal(campaignStatusLabel('active'), 'Live');
  assert.equal(campaignStatusLabel('weird'), 'Unbekannt');
});

test('normalizes campaigns and drops broken items', () => {
  const { normalizeCampaignList } = loadService();
  const list = normalizeCampaignList({ items: [
    { id: 'c1', advertiserName: 'ESN', title: 'T', status: 'active', impressions: 200, clicks: 5, media: { kind: 'video', url: 'https://x' } },
    { id: 'c2', status: 'hacked' },
    null,
    { title: 'no id' },
  ] });
  assert.equal(list.length, 2);
  assert.equal(list[0].ctr, 0.025);
  assert.equal(list[0].media.kind, 'video');
  assert.equal(list[1].status, 'draft');
  assert.equal(list[1].ctr, 0);
});

test('dates: german format round trip', () => {
  const { parseGermanDate, formatGermanDate } = loadService();
  assert.equal(formatGermanDate(parseGermanDate('05.01.2027')), '05.01.2027');
  assert.equal(parseGermanDate('2027-01-05'), null);
  assert.equal(formatGermanDate('kaputt'), '');
});

test('API helpers use the admin routes', async () => {
  const calls = [];
  const { loadAdCampaigns, updateAdCampaign } = loadService(async (...args) => { calls.push(args); return null; });
  await loadAdCampaigns();
  await updateAdCampaign('c/1', { status: 'paused' });
  assert.equal(calls[0][0], '/v1/admin/ad-campaigns');
  assert.equal(calls[1][0], '/v1/admin/ad-campaigns/c%2F1');
  assert.deepEqual(calls[1][1], { method: 'PATCH', body: { status: 'paused' } });
});
