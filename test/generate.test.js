'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { generate, removeGenerated, OUTPUT_FILE_NAME } = require('../lib/generate');

let root;
let media;
let out;
let own;

test.beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'adoc-light2026-test-'));
  media = path.join(root, 'media');
  out = path.join(root, 'storage');
  own = path.join(root, 'style.css');
  fs.mkdirSync(media);
  fs.writeFileSync(own, '/*OWN*/');
  const files = {
    'asciidoctor-editor.css': '/*EDITOR*/',
    'asciidoctor-editor-enhancements.css': '/*ENH*/',
    'asciidoctor-default.css': "@font-face{src:url('./fonts/a.woff2')}/*DEFAULT*/",
    'asciidoctor-antora.css': '/*ANTORA*/',
    'asciidoctor-github-colors.css': '/*COLORS*/',
    'asciidoctor-github.css': '/*GITHUB*/',
  };
  for (const [n, c] of Object.entries(files)) fs.writeFileSync(path.join(media, n), c);
  fs.mkdirSync(path.join(media, 'fonts'));
  fs.writeFileSync(path.join(media, 'fonts', 'a.woff2'), 'font');
});

test.afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

const gen = (style) => generate({ mediaDir: media, outDir: out, ownCssPath: own, style });

test('concatenates standard CSS in order with own CSS last', () => {
  const r = gen('github');
  const text = fs.readFileSync(r.outPath, 'utf8');
  const idx = ['DEFAULT', 'COLORS', 'GITHUB', 'OWN'].map((k) => text.indexOf(`/*${k}*/`));
  assert.ok(idx.every((i) => i >= 0));
  assert.deepEqual([...idx].sort((a, b) => a - b), idx);
  assert.ok(text.endsWith('/*OWN*/'));
  assert.equal(path.basename(r.outPath), OUTPUT_FILE_NAME);
});

test('vscode style order and no fonts copy', () => {
  const r = gen('vscode');
  const text = fs.readFileSync(r.outPath, 'utf8');
  assert.ok(text.indexOf('/*EDITOR*/') < text.indexOf('/*ENH*/'));
  assert.ok(text.endsWith('/*OWN*/'));
  assert.equal(r.fontsCopied, false);
  assert.equal(fs.existsSync(path.join(out, 'fonts')), false);
});

test('fonts are copied for non-vscode styles that reference them, once', () => {
  const r = gen('asciidoctor');
  assert.equal(r.fontsCopied, true);
  assert.equal(fs.readFileSync(path.join(out, 'fonts', 'a.woff2'), 'utf8'), 'font');
  assert.equal(gen('asciidoctor').fontsCopied, false);
});

test('fonts are not copied when CSS has no fonts reference', () => {
  fs.writeFileSync(path.join(media, 'asciidoctor-default.css'), '/*DEFAULT*/');
  assert.equal(gen('asciidoctor').fontsCopied, false);
  assert.equal(fs.existsSync(path.join(out, 'fonts')), false);
});

test('missing fonts directory is an error', () => {
  fs.rmSync(path.join(media, 'fonts'), { recursive: true });
  assert.throws(() => gen('asciidoctor'), /a\.woff2/);
});

test('does not rewrite when content is unchanged', () => {
  const r1 = gen('vscode');
  assert.equal(r1.changed, true);
  const past = new Date(Date.now() - 100000);
  fs.utimesSync(r1.outPath, past, past);
  const before = fs.statSync(r1.outPath).mtimeMs;
  const r2 = gen('vscode');
  assert.equal(r2.changed, false);
  assert.equal(fs.statSync(r1.outPath).mtimeMs, before);
});

test('rewrites when content changes', () => {
  gen('vscode');
  fs.writeFileSync(own, '/*OWN2*/');
  const r = gen('vscode');
  assert.equal(r.changed, true);
  assert.ok(fs.readFileSync(r.outPath, 'utf8').endsWith('/*OWN2*/'));
});

test('missing standard CSS throws and writes nothing', () => {
  fs.rmSync(path.join(media, 'asciidoctor-editor-enhancements.css'));
  assert.throws(() => gen('vscode'), /asciidoctor-editor-enhancements\.css/);
  assert.equal(fs.existsSync(path.join(out, OUTPUT_FILE_NAME)), false);
});

test('missing own CSS throws', () => {
  fs.rmSync(own);
  assert.throws(() => gen('vscode'), /extension stylesheet/);
});

test('injected fs is used', () => {
  const calls = [];
  const fake = {
    readFileSync: (f) => {
      if (f.endsWith(OUTPUT_FILE_NAME)) throw new Error('ENOENT');
      return 'x';
    },
    mkdirSync: () => {},
    writeFileSync: (f, c) => calls.push(['w', c]),
    renameSync: (a, b) => calls.push(['r', b]),
    existsSync: () => true,
    copyFileSync: () => {},
  };
  const r = generate({ mediaDir: 'm', outDir: 'o', ownCssPath: 'own', style: 'asciidoctor', fs: fake });
  assert.equal(r.changed, true);
  assert.deepEqual(calls[0], ['w', 'x\nx']);
  assert.equal(calls[1][0], 'r');
});

test('removeGenerated deletes css and fonts, tolerates absence', () => {
  gen('asciidoctor');
  removeGenerated({ outDir: out });
  assert.equal(fs.existsSync(path.join(out, OUTPUT_FILE_NAME)), false);
  assert.equal(fs.existsSync(path.join(out, 'fonts')), false);
  removeGenerated({ outDir: out });
});

test('fonts follow changes of the referenced files', () => {
  gen('asciidoctor');
  fs.writeFileSync(path.join(media, 'fonts', 'b.woff2'), 'fontb');
  fs.writeFileSync(path.join(media, 'asciidoctor-default.css'), "@font-face{src:url('./fonts/b.woff2')}");
  const r = gen('asciidoctor');
  assert.equal(r.fontsCopied, true);
  assert.equal(fs.readFileSync(path.join(out, 'fonts', 'b.woff2'), 'utf8'), 'fontb');
});

test('existing fonts directory does not skip a missing or changed font', () => {
  gen('asciidoctor');
  fs.writeFileSync(path.join(out, 'fonts', 'a.woff2'), 'tr'); // truncated
  const r = gen('asciidoctor');
  assert.equal(r.fontsCopied, true);
  assert.equal(fs.readFileSync(path.join(out, 'fonts', 'a.woff2'), 'utf8'), 'font');
  fs.rmSync(path.join(out, 'fonts', 'a.woff2'));
  assert.equal(gen('asciidoctor').fontsCopied, true);
});

test('partial font copy failure publishes nothing and can be retried', () => {
  fs.writeFileSync(path.join(media, 'fonts', 'b.woff2'), 'fontb');
  fs.writeFileSync(
    path.join(media, 'asciidoctor-default.css'),
    "src:url('./fonts/a.woff2'),url('./fonts/b.woff2')/*DEFAULT*/"
  );
  let n = 0;
  const flaky = {
    ...fs,
    copyFileSync: (...args) => {
      n += 1;
      if (n === 2) throw new Error('disk error');
      return fs.copyFileSync(...args);
    },
  };
  assert.throws(
    () => generate({ mediaDir: media, outDir: out, ownCssPath: own, style: 'asciidoctor', fs: flaky }),
    /disk error/
  );
  assert.equal(fs.existsSync(path.join(out, OUTPUT_FILE_NAME)), false);
  const r = gen('asciidoctor');
  assert.equal(fs.readFileSync(path.join(out, 'fonts', 'b.woff2'), 'utf8'), 'fontb');
  assert.ok(fs.readFileSync(r.outPath, 'utf8').endsWith('/*OWN*/'));
});

test('failure keeps the previous valid CSS', () => {
  const r1 = gen('asciidoctor');
  const before = fs.readFileSync(r1.outPath, 'utf8');
  fs.writeFileSync(path.join(media, 'asciidoctor-default.css'), "src:url('./fonts/missing.woff2')/*NEW*/");
  assert.throws(() => gen('asciidoctor'), /missing.woff2/);
  assert.equal(fs.readFileSync(r1.outPath, 'utf8'), before);
});

test('temp file names are unique per generation', () => {
  const names = [];
  const spy = {
    ...fs,
    renameSync: (from, to) => {
      names.push(from);
      return fs.renameSync(from, to);
    },
  };
  const run = (extra) =>
    generate({ mediaDir: media, outDir: out, ownCssPath: own, style: 'vscode', fs: spy, ...extra });
  run();
  fs.writeFileSync(own, '/*OWN-B*/');
  run();
  assert.equal(names.length, 2);
  assert.notEqual(names[0], names[1]);
  assert.ok(names.every((n) => n.endsWith('.tmp') && n !== path.join(out, OUTPUT_FILE_NAME)));
});

test('crossing generations in one folder end with complete CSS and no ENOENT', () => {
  let nested = false;
  const outer = {
    ...fs,
    renameSync: (from, to) => {
      if (!nested) {
        nested = true;
        gen('asciidoctor'); // another window finishes between our write and rename
      }
      return fs.renameSync(from, to);
    },
  };
  const r = generate({ mediaDir: media, outDir: out, ownCssPath: own, style: 'asciidoctor', fs: outer });
  const text = fs.readFileSync(r.outPath, 'utf8');
  assert.ok(text.includes('/*DEFAULT*/') && text.endsWith('/*OWN*/'));
  assert.equal(fs.readFileSync(path.join(out, 'fonts', 'a.woff2'), 'utf8'), 'font');
  assert.deepEqual(
    fs.readdirSync(out).filter((n) => n.endsWith('.tmp')),
    []
  );
});

test('failure removes only its own temp file', () => {
  fs.mkdirSync(out, { recursive: true });
  const foreign = path.join(out, `${OUTPUT_FILE_NAME}.9999.other.tmp`);
  fs.writeFileSync(foreign, 'other window');
  const failing = {
    ...fs,
    renameSync: () => {
      throw new Error('rename failed');
    },
  };
  assert.throws(
    () => generate({ mediaDir: media, outDir: out, ownCssPath: own, style: 'vscode', fs: failing }),
    /rename failed/
  );
  assert.deepEqual(fs.readdirSync(out), [path.basename(foreign)]);
  assert.equal(fs.readFileSync(foreign, 'utf8'), 'other window');
});
