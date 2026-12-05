// Lädt ein ESM-Quellmodul per Babel als CommonJS.
// - mocks: exakte Request-Strings → Ersatzmodul.
// - Relative Imports ohne Mock werden rekursiv ebenfalls transformiert
//   (frische Instanz pro loadModule-Aufruf, kein geteilter Zustand).
const path = require('node:path');
const fs = require('node:fs');
const { transformFileSync } = require('@babel/core');
const transformModulesCommonJs = require('@babel/plugin-transform-modules-commonjs');

function resolveSource(fromDir, request) {
  const base = path.resolve(fromDir, request);
  for (const candidate of [base, `${base}.js`, `${base}.jsx`, path.join(base, 'index.js')]) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
  }
  throw new Error(`Cannot resolve ${request} from ${fromDir}`);
}

function loadModule(filename, mocks = {}, cache = new Map()) {
  if (cache.has(filename)) return cache.get(filename).exports;
  const code = transformFileSync(filename, {
    babelrc: false,
    configFile: false,
    plugins: [transformModulesCommonJs],
  }).code;
  const module = { exports: {} };
  cache.set(filename, module);
  const dirname = path.dirname(filename);
  const localRequire = (request) => {
    if (Object.prototype.hasOwnProperty.call(mocks, request)) return mocks[request];
    if (request.startsWith('.')) return loadModule(resolveSource(dirname, request), mocks, cache);
    return require(request);
  };
  new Function('require', 'module', 'exports', '__filename', '__dirname', code)(
    localRequire, module, module.exports, filename, dirname,
  );
  return module.exports;
}

function createMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    async getItem(key) { return map.has(key) ? map.get(key) : null; },
    async setItem(key, value) { map.set(key, value); },
    async removeItem(key) { map.delete(key); },
    async getAllKeys() { return [...map.keys()]; },
    async multiGet(keys) { return keys.map((key) => [key, map.has(key) ? map.get(key) : null]); },
    async multiSet(pairs) { pairs.forEach(([key, value]) => map.set(key, value)); },
    async multiRemove(keys) { keys.forEach((key) => map.delete(key)); },
  };
}

module.exports = { loadModule, createMemoryStorage };
