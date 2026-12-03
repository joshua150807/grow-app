// Test helper: loads an ES module source file with Babel's CommonJS transform (no JSX), with optional mocks.
const path = require('node:path');
const { transformFileSync } = require('@babel/core');
const transformModulesCommonJs = require('@babel/plugin-transform-modules-commonjs');

function loadModule(filename, mocks = {}) {
  const code = transformFileSync(filename, { babelrc: false, configFile: false, plugins: [transformModulesCommonJs] }).code;
  const module = { exports: {} };
  const localRequire = (request) => (Object.prototype.hasOwnProperty.call(mocks, request) ? mocks[request] : require(request));
  new Function('require', 'module', 'exports', '__filename', '__dirname', code)(localRequire, module, module.exports, filename, path.dirname(filename));
  return module.exports;
}

module.exports = { loadModule };
