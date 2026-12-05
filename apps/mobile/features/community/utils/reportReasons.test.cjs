const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { loadModule } = require('../testUtils/loadModule.cjs');

const reasons = loadModule(path.resolve(__dirname, './reportReasons.js'));

test('offers exactly the reasons the backend accepts', () => {
  assert.deepEqual(
    reasons.REPORT_REASONS.map((reason) => reason.key).sort(),
    ['harassment', 'hate', 'other', 'self_harm', 'sexual', 'spam', 'violence'],
  );
  assert.equal(reasons.getReportReasonLabel('spam'), 'Spam oder Betrug');
  assert.equal(reasons.getReportReasonLabel('weird'), 'Unbekannt');
});

test('titles depend on the target', () => {
  assert.equal(reasons.getReportTitle('message'), 'Nachricht melden');
  assert.equal(reasons.getReportTitle('conversation'), 'Gruppe melden');
  assert.equal(reasons.getReportTitle('user'), 'Profil melden');
  assert.match(reasons.REPORT_THANKS, /24 Stunden/);
});
