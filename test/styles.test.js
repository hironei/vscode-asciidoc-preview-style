'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { resolveDefaultStyle, cssFilesFor, findFontUrls } = require('../lib/styles');

test('explicit defaultStyle wins over useEditorStyle', () => {
  for (const s of ['vscode', 'asciidoctor', 'antora', 'github']) {
    assert.equal(resolveDefaultStyle({ defaultStyle: s, useEditorStyle: false }), s);
  }
});

test('empty defaultStyle falls back to useEditorStyle', () => {
  assert.equal(resolveDefaultStyle({ defaultStyle: '', useEditorStyle: true }), 'vscode');
  assert.equal(resolveDefaultStyle({ defaultStyle: '' }), 'vscode');
  assert.equal(resolveDefaultStyle({}), 'vscode');
  assert.equal(resolveDefaultStyle(), 'vscode');
  assert.equal(resolveDefaultStyle({ defaultStyle: '', useEditorStyle: false }), 'asciidoctor');
});

test('unknown defaultStyle falls back like empty', () => {
  assert.equal(resolveDefaultStyle({ defaultStyle: 'bogus', useEditorStyle: false }), 'asciidoctor');
  assert.equal(resolveDefaultStyle({ defaultStyle: 'toString' }), 'vscode');
});

test('css file order per style', () => {
  assert.deepEqual(cssFilesFor('vscode'), ['asciidoctor-editor.css', 'asciidoctor-editor-enhancements.css']);
  assert.deepEqual(cssFilesFor('asciidoctor'), ['asciidoctor-default.css']);
  assert.deepEqual(cssFilesFor('antora'), ['asciidoctor-default.css', 'asciidoctor-antora.css']);
  assert.deepEqual(cssFilesFor('github'), [
    'asciidoctor-default.css',
    'asciidoctor-github-colors.css',
    'asciidoctor-github.css',
  ]);
  assert.throws(() => cssFilesFor('nope'));
});

test('cssFilesFor returns a copy', () => {
  cssFilesFor('vscode').push('x');
  assert.equal(cssFilesFor('vscode').length, 2);
});

test('findFontUrls detects relative fonts references', () => {
  const css = "@font-face{src:url('./fonts/a.woff2') format('woff2'),url(fonts/b.woff),url(\"./fonts/c.ttf\")}";
  assert.deepEqual(findFontUrls(css), ['fonts/a.woff2', 'fonts/b.woff', 'fonts/c.ttf']);
});

test('findFontUrls ignores other urls', () => {
  assert.deepEqual(findFontUrls('a{background:url(img/x.png)} b{src:url(https://x/fonts/a.woff)}'), []);
  assert.deepEqual(findFontUrls('a{color:red}'), []);
});
