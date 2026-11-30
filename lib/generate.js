'use strict';

const nodeFs = require('node:fs');
const nodePath = require('node:path');
const { cssFilesFor, findFontUrls } = require('./styles');

const OUTPUT_FILE_NAME = 'asciidoc-preview-light-2026.css';

function readStandardCss({ fs, path, mediaDir, style }) {
  const parts = [];
  for (const name of cssFilesFor(style)) {
    const file = path.join(mediaDir, name);
    try {
      parts.push(fs.readFileSync(file, 'utf8'));
    } catch (err) {
      throw new Error(`Cannot read standard stylesheet ${name}: ${err.message}`);
    }
  }
  return parts;
}

/** Temporary name unique per call so concurrent windows never collide. */
function tempName(target) {
  return `${target}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
}

/** Write via a unique temp file and rename; only our own temp file is cleaned. */
function publish(fs, target, write) {
  const tmp = tempName(target);
  try {
    write(tmp);
    fs.renameSync(tmp, target);
  } catch (err) {
    try {
      fs.rmSync(tmp, { force: true });
    } catch {
      // best effort
    }
    throw err;
  }
}

function sameFile(fs, a, b) {
  if (!fs.existsSync(b)) return false;
  return Buffer.from(fs.readFileSync(a)).equals(Buffer.from(fs.readFileSync(b)));
}

/** Copy each referenced font that is missing or differs. Returns copy count. */
function syncFonts({ fs, path, mediaDir, outDir, refs }) {
  let copied = 0;
  for (const ref of new Set(refs)) {
    const src = path.join(mediaDir, ref);
    const dest = path.join(outDir, ref);
    if (path.relative(outDir, dest).startsWith('..')) continue;
    if (!fs.existsSync(src)) {
      throw new Error(`Standard stylesheet references ${ref} but the file is missing`);
    }
    if (sameFile(fs, src, dest)) continue;
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    publish(fs, dest, (tmp) => fs.copyFileSync(src, tmp));
    copied += 1;
  }
  return copied;
}

/**
 * Build standard CSS (in upstream order) followed by this extension's CSS and
 * publish it to outDir. Referenced fonts are synced first; the CSS is written
 * to a temporary file and renamed, so a failure keeps the previous output.
 * Skips writing when the content is unchanged.
 * Returns { outPath, changed, fontsCopied }.
 */
function generate({
  mediaDir,
  outDir,
  ownCssPath,
  style,
  fileName = OUTPUT_FILE_NAME,
  fs = nodeFs,
  path = nodePath,
}) {
  const standard = readStandardCss({ fs, path, mediaDir, style });
  let own;
  try {
    own = fs.readFileSync(ownCssPath, 'utf8');
  } catch (err) {
    throw new Error(`Cannot read extension stylesheet: ${err.message}`);
  }
  const content = [...standard, own].join('\n');

  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, fileName);

  let fontsCopied = 0;
  if (style !== 'vscode') {
    fontsCopied = syncFonts({
      fs,
      path,
      mediaDir,
      outDir,
      refs: findFontUrls(standard.join('\n')),
    });
  }

  let changed = true;
  try {
    changed = fs.readFileSync(outPath, 'utf8') !== content;
  } catch {
    changed = true;
  }
  if (changed) {
    publish(fs, outPath, (tmp) => fs.writeFileSync(tmp, content, 'utf8'));
  }

  return { outPath, changed, fontsCopied: fontsCopied > 0 };
}

/** Delete the generated CSS and copied fonts. Missing files are ignored. */
function removeGenerated({ outDir, fileName = OUTPUT_FILE_NAME, fs = nodeFs, path = nodePath }) {
  fs.rmSync(path.join(outDir, fileName), { force: true });
  fs.rmSync(path.join(outDir, 'fonts'), { recursive: true, force: true });
}

module.exports = { generate, removeGenerated, OUTPUT_FILE_NAME };
