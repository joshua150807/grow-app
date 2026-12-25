// Every requestApiV1/requestProfileV1 call must use a /v1/ path: buildApiPath rejects anything
// else before sending, and service tests that mock the request function would not notice.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const SKIP = new Set(['node_modules', 'ios', 'android', '.expo', 'targets']);

function sourceFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) return SKIP.has(entry.name) ? [] : sourceFiles(file);
    return /\.(js|jsx)$/.test(entry.name) && !/\.test\./.test(entry.name) ? [file] : [];
  });
}

test('API calls with a literal path start with /v1/', () => {
  const bad = [];
  for (const dir of ['app', 'features', 'services', 'lib', 'hooks']) {
    const full = path.join(root, dir);
    if (!fs.existsSync(full)) continue;
    for (const file of sourceFiles(full)) {
      const source = fs.readFileSync(file, 'utf8');
      for (const match of source.matchAll(/request(?:Api|Profile)V1\(\s*(['`])(\/[^'`$]*)/g)) {
        if (!match[2].startsWith('/v1/')) bad.push(`${path.relative(root, file)}: ${match[2]}`);
      }
    }
  }
  assert.deepEqual(bad, []);
});
