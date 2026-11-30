'use strict';

const vscode = require('vscode');
const path = require('node:path');
const { resolveDefaultStyle } = require('./lib/styles');
const { runSync } = require('./lib/sync');
const { restoreStyle, releaseIfOurs } = require('./lib/restore');
const { generate, removeGenerated, OUTPUT_FILE_NAME } = require('./lib/generate');

const ASCIIDOCTOR_ID = 'asciidoctor.asciidoctor-vscode';
const STYLE_SECTION = 'asciidoc.preview';
const KEY_NOTICE = 'noticeShown';
const KEY_APPLIED = 'applied';

let output;

function log(message) {
  output.appendLine(`[${new Date().toISOString()}] ${message}`);
}

function readMode() {
  const mode = vscode.workspace.getConfiguration('asciidocPreviewLight2026').get('mode');
  return mode === 'native' ? 'native' : 'workaround';
}

// Uses inspect().globalValue (the explicit user-level value), never the merged
// effective value, so defaults and workspace values are not mistaken for it.
function collectStyleState() {
  const cfg = vscode.workspace.getConfiguration(STYLE_SECTION);
  const inspected = cfg.inspect('style') || {};
  const workspaceValues = [inspected.workspaceValue];
  for (const folder of vscode.workspace.workspaceFolders || []) {
    const fi = vscode.workspace.getConfiguration(STYLE_SECTION, folder.uri).inspect('style') || {};
    workspaceValues.push(fi.workspaceFolderValue);
  }
  return { globalValue: inspected.globalValue, workspaceValues };
}

function setGlobalStyle(value) {
  return vscode.workspace
    .getConfiguration(STYLE_SECTION)
    .update('style', value, vscode.ConfigurationTarget.Global);
}

function notifyOnce(context, kind, message) {
  const shown = context.globalState.get(KEY_NOTICE) || {};
  if (shown[kind]) return;
  context.globalState.update(KEY_NOTICE, { ...shown, [kind]: true });
  vscode.window.showInformationMessage(message);
}

function storageDir(context) {
  return context.globalStorageUri.fsPath;
}

function expectedPathFor(context) {
  return path.normalize(path.join(storageDir(context), OUTPUT_FILE_NAME));
}

function regenerate(context) {
  const ext = vscode.extensions.getExtension(ASCIIDOCTOR_ID);
  if (!ext) {
    throw new Error('Asciidoctor VS Code extension is not installed');
  }
  // Always use the user-level (Global) values so every window generates the
  // same file; folder/workspace values are intentionally ignored.
  const cfg = vscode.workspace.getConfiguration(STYLE_SECTION);
  const style = resolveDefaultStyle({
    defaultStyle: (cfg.inspect('defaultStyle') || {}).globalValue,
    useEditorStyle: (cfg.inspect('useEditorStyle') || {}).globalValue,
  });
  const result = generate({
    mediaDir: path.join(ext.extensionPath, 'media'),
    outDir: storageDir(context),
    ownCssPath: path.join(context.extensionPath, 'style.css'),
    style,
  });
  log(`Generated CSS for "${style}" (changed: ${result.changed}, fonts copied: ${result.fontsCopied})`);
}

function releaseDeps(context) {
  const expectedPath = expectedPathFor(context);
  return {
    // Re-read on every call so the decision uses the current value.
    readGlobal: () => collectStyleState().globalValue,
    expectedPath,
    unsetStyle: () => setGlobalStyle(undefined),
    removeGenerated: () => removeGenerated({ outDir: storageDir(context) }),
    log,
  };
}

function sync(context, force = false) {
  return runSync(
    {
      readMode,
      readSnapshot: collectStyleState,
      expectedPath: expectedPathFor(context),
      getApplied: () => context.globalState.get(KEY_APPLIED) === true,
      setApplied: () => context.globalState.update(KEY_APPLIED, true),
      regenerate: () => regenerate(context),
      setStyle: setGlobalStyle,
      releaseDeps: releaseDeps(context),
      notify: {
        info: (m) => vscode.window.showInformationMessage(m),
        error: (m) => vscode.window.showErrorMessage(m),
        once: (kind, m) => notifyOnce(context, kind, m),
      },
      log,
    },
    force
  );
}

async function restore(context) {
  const status = await restoreStyle({
    ...releaseDeps(context),
    setNative: () =>
      vscode.workspace
        .getConfiguration('asciidocPreviewLight2026')
        .update('mode', 'native', vscode.ConfigurationTarget.Global),
  });
  if (status === 'not-owned') {
    vscode.window.showInformationMessage(
      'AsciiDoc Preview Light 2026: nothing to restore. The user setting "asciidoc.preview.style" does not point to the generated stylesheet.'
    );
  } else if (status === 'failed') {
    vscode.window.showErrorMessage(
      'AsciiDoc Preview Light 2026: restore failed. Run Restore again. See the output channel for details.'
    );
  } else if (status === 'changed') {
    vscode.window.showInformationMessage(
      'AsciiDoc Preview Light 2026: "asciidoc.preview.style" was changed in the meantime and was left as is. The mode is now "native".'
    );
  } else {
    vscode.window.showInformationMessage(
      'AsciiDoc Preview Light 2026: restored. "asciidoc.preview.style" was unset and the mode is now "native".'
    );
  }
}

function activate(context) {
  output = vscode.window.createOutputChannel('AsciiDoc Preview Light 2026');
  context.subscriptions.push(output);

  // Serialize runs so overlapping events do not race on settings or files.
  let chain = Promise.resolve();
  const run = (label, fn) => {
    chain = chain
      .then(() => fn(context))
      .catch((err) => {
        log(`${label} failed: ${err && err.stack ? err.stack : err}`);
        vscode.window.showErrorMessage(
          `AsciiDoc Preview Light 2026: ${label} failed. See the output channel for details.`
        );
      });
    return chain;
  };

  context.subscriptions.push(
    vscode.commands.registerCommand('asciidocPreviewLight2026.apply', () => {
      if (readMode() === 'native') {
        vscode.window.showInformationMessage(
          'AsciiDoc Preview Light 2026: mode is "native", so no compatibility setting is applied. Set "asciidocPreviewLight2026.mode" to "workaround" to apply it.'
        );
        return undefined;
      }
      return run('apply', (ctx) => sync(ctx, true));
    }),
    vscode.commands.registerCommand('asciidocPreviewLight2026.restore', () => run('restore', restore)),
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (
        e.affectsConfiguration('asciidoc.preview.defaultStyle') ||
        e.affectsConfiguration('asciidoc.preview.useEditorStyle') ||
        e.affectsConfiguration('asciidoc.preview.style') ||
        e.affectsConfiguration('asciidocPreviewLight2026.mode')
      ) {
        run('sync', sync);
      }
    }),
    vscode.extensions.onDidChange(() => run('sync', sync))
  );

  return run('sync', sync);
}

function deactivate() {
  // Settings are intentionally left untouched.
}

module.exports = { activate, deactivate };
