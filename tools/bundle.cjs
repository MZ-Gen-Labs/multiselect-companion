'use strict';
const path = require('node:path');
const source = path.resolve(__dirname, '../extension');

// Bundle each extension entry independently for Chrome’s default isolated world.
const entries = ['content.js', 'panel.js', 'reload.js'];
const assets = ['manifest.json',
  'panel.html', 'search.html', 'search.js', 'regex.js'];

function compile(options) {
  return require('esbuild').buildSync({
    absWorkingDir:source, bundle:true, format:'iife', platform:'browser',
    charset:'utf8', target:'chrome127', write:false, ...options
  });
}

function bundle(out) {
  const result = compile({entryPoints:entries, outdir:out, metafile:true});
  const inputs = Object.keys(result.metafile.inputs);
  if (inputs.some(file=>path.basename(file)!==file || !file.endsWith('.js'))) {
    throw Error('拡張のソース範囲外の読み込みを検出しました');
  }
  return {inputs, outputs:result.outputFiles};
}

// Test fixtures can also exercise a single module with the production settings.
function script(file, harness) {
  const options = harness ? {stdin:{contents:harness,resolveDir:source}} : {entryPoints:[file]};
  return compile(options).outputFiles[0].text;
}
module.exports = {entries, assets, bundle, script};
