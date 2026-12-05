const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { transformFileSync } = require('@babel/core');
const commonjs = require('@babel/plugin-transform-modules-commonjs');

const { code } = transformFileSync(path.resolve(__dirname, 'videoTitle.js'), { babelrc: false, configFile: false, plugins: [commonjs] });
const mod = { exports: {} };
new Function('module', 'exports', code)(mod, mod.exports);
const { getVideoDisplayTitle } = mod.exports;

test('internal video numbers are removed from displayed titles', () => {
  assert.equal(getVideoDisplayTitle('12'), null);
  assert.equal(getVideoDisplayTitle('Video 12'), null);
  assert.equal(getVideoDisplayTitle('#12'), null);
  assert.equal(getVideoDisplayTitle('Nr. 7'), null);
  assert.equal(getVideoDisplayTitle('12 – Fokus am Morgen'), 'Fokus am Morgen');
  assert.equal(getVideoDisplayTitle('Fokus am Morgen #12'), 'Fokus am Morgen');
  assert.equal(getVideoDisplayTitle('Video 3: Disziplin'), 'Disziplin');
  assert.equal(getVideoDisplayTitle('Fokus (12)'), 'Fokus');
  assert.equal(getVideoDisplayTitle('video1234234'), null);
  assert.equal(getVideoDisplayTitle('video3294'), null);
  assert.equal(getVideoDisplayTitle('video1234234.mp4'), null);
  assert.equal(getVideoDisplayTitle('VID_3294'), null);
});

test('real titles and numbers inside a title stay untouched', () => {
  assert.equal(getVideoDisplayTitle('Fokus am Morgen'), 'Fokus am Morgen');
  assert.equal(getVideoDisplayTitle('5 Regeln für mehr Fokus'), '5 Regeln für mehr Fokus');
  assert.equal(getVideoDisplayTitle('Fokus 2.0 im Alltag'), 'Fokus 2.0 im Alltag');
});

test('missing titles return null', () => {
  assert.equal(getVideoDisplayTitle(null), null);
  assert.equal(getVideoDisplayTitle('   '), null);
});
