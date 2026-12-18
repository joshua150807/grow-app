const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const source = fs.readFileSync(path.join(__dirname, 'useAdminAccess.js'), 'utf8');

// A request that never answers left the CEO dashboard on "Admin-Zugriff wird geprüft..."
// forever; the check now gives up after a fixed time and offers "Erneut prüfen".
test('the admin check has a time limit and turns a hang into a retryable error', () => {
  assert.match(source, /export const ADMIN_ACCESS_TIMEOUT_MS = 15000;/);
  assert.match(source, /await withTimeout\(loadRole\(\), ADMIN_ACCESS_TIMEOUT_MS\)/);
  assert.match(source, /Promise\.race\(\[promise, timeout\]\)\.finally\(\(\) => clearTimeout\(timer\)\)/);
  assert.match(source, /error\?\.code === 'ADMIN_ACCESS_TIMEOUT'/);
  assert.match(source, /setIsCheckingAccess\(false\);/);
});
