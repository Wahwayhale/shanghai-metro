const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { PA_DATA } = require('../parts/61_pa_manifest.js');

function audioFiles(manifest = PA_DATA) {
  const files = new Set();
  for (const stations of Object.values(manifest)) {
    for (const kinds of Object.values(stations)) {
      for (const entries of Object.values(kinds)) {
        for (const entry of entries) {
          const relative = entry[0];
          if (typeof relative !== 'string' || path.isAbsolute(relative) || relative.split(/[\\/]/).includes('..')) {
            throw new Error('非法音频路径');
          }
          files.add(relative);
        }
      }
    }
  }
  return [...files];
}

function validateAudio(directory, files = audioFiles(), source) {
  for (const relative of files) {
    const target = path.join(directory, relative);
    if (!fs.existsSync(target) || !fs.statSync(target).isFile() || fs.statSync(target).size === 0) {
      throw new Error('缺少或损坏的原声音频：' + target);
    }
    if (source) {
      const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
      if (hash(target) !== hash(path.join(source, relative))) throw new Error('部署音频不同步：' + relative);
    }
  }
  return files.length;
}

function syncAudio(source, destination, options = {}) {
  const files = audioFiles(options.manifest);
  validateAudio(source, files);
  if (fs.existsSync(destination)) {
    if (fs.lstatSync(destination).isSymbolicLink()) {
      const rp = p => (process.platform === 'win32' ? fs.realpathSync(p).toLowerCase() : fs.realpathSync(p));
      if (rp(destination) !== rp(source)) throw new Error('音频链接指向错误目录：' + destination);
    } else {
      fs.cpSync(source, destination, { recursive: true, force: true });
    }
  } else if (options.link !== false) {
    try { fs.symlinkSync(source, destination, 'junction'); }
    catch (error) { fs.cpSync(source, destination, { recursive: true, force: true }); }
  } else {
    fs.cpSync(source, destination, { recursive: true, force: true });
  }
  return validateAudio(destination, files, source);
}

module.exports = { audioFiles, validateAudio, syncAudio };
