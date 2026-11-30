'use strict';

// Standard stylesheets shipped in the Asciidoctor extension's media directory,
// in the order the preview loads them for each default style.
const STYLE_FILES = Object.freeze({
  vscode: ['asciidoctor-editor.css', 'asciidoctor-editor-enhancements.css'],
  asciidoctor: ['asciidoctor-default.css'],
  antora: ['asciidoctor-default.css', 'asciidoctor-antora.css'],
  github: [
    'asciidoctor-default.css',
    'asciidoctor-github-colors.css',
    'asciidoctor-github.css',
  ],
});

/**
 * Resolve the effective default style.
 * An explicit, known defaultStyle wins; otherwise useEditorStyle decides
 * (true or unset -> vscode, false -> asciidoctor).
 */
function resolveDefaultStyle({ defaultStyle, useEditorStyle } = {}) {
  if (typeof defaultStyle === 'string' && Object.hasOwn(STYLE_FILES, defaultStyle)) {
    return defaultStyle;
  }
  return useEditorStyle === false ? 'asciidoctor' : 'vscode';
}

function cssFilesFor(style) {
  const files = STYLE_FILES[style];
  if (!files) {
    throw new Error(`Unknown default style: ${style}`);
  }
  return files.slice();
}

/** Return relative fonts/ references found in url(...) of the given CSS. */
function findFontUrls(css) {
  const found = [];
  const re = /url\(\s*(['"]?)(\.\/)?(fonts\/[^'")\s]+)\1\s*\)/g;
  let m;
  while ((m = re.exec(css)) !== null) {
    found.push(m[3]);
  }
  return found;
}

module.exports = { STYLE_FILES, resolveDefaultStyle, cssFilesFor, findFontUrls };
