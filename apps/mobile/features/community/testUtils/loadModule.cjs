const path = require('node:path');
const { transformFileSync } = require('@babel/core');
const transformModulesCommonJs = require('@babel/plugin-transform-modules-commonjs');

/** Transpiles an ESM source file and evaluates it with optional require mocks. */
function loadModule(absolutePath, mocks = {}) {
  const code = transformFileSync(absolutePath, {
    babelrc: false,
    configFile: false,
    plugins: [transformModulesCommonJs],
  }).code;
  const module = { exports: {} };
  const localRequire = (request) => {
    if (Object.prototype.hasOwnProperty.call(mocks, request)) return mocks[request];
    return require(request);
  };

  new Function('require', 'module', 'exports', '__filename', '__dirname', code)(
    localRequire,
    module,
    module.exports,
    absolutePath,
    path.dirname(absolutePath),
  );

  return module.exports;
}

module.exports = { loadModule };
