'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { assets, bundle } = require('./bundle.cjs');
const root = path.resolve(__dirname, '..');
const source = path.join(root, 'extension');
const out = path.join(root, 'dist');
const stage = fs.mkdtempSync(path.join(root, '.stage-'));
try {
  for (const entry of [...assets, 'icons', '_locales']) {
    fs.cpSync(path.join(source, entry), path.join(stage, entry), {recursive: true});
  }
  for (const file of bundle(stage).outputs) fs.writeFileSync(file.path, file.contents);
  fs.rmSync(out, {recursive: true, force: true});
  fs.renameSync(stage, out);
} finally {
  fs.rmSync(stage, {recursive: true, force: true});
}
