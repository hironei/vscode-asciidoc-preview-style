'use strict';

/**
 * Unset the setting only if its freshly re-read value equals expectedPath, then
 * delete generated files. The settings API cannot write conditionally, so a
 * very small window remains between the re-read and the write.
 * Returns 'released', 'not-owned', or throws if unsetting fails.
 */
async function releaseIfOurs({ readGlobal, expectedPath, unsetStyle, removeGenerated, log = () => {} }) {
  if (readGlobal() !== expectedPath) return 'not-owned';
  await unsetStyle();
  try {
    removeGenerated();
  } catch (err) {
    // The setting is already released, so a leftover file is harmless.
    log(`Could not delete generated files: ${err && err.stack ? err.stack : err}`);
  }
  return 'released';
}

/**
 * Restore: write mode=native first (abort and keep state on failure), then
 * release if the value is still ours. Returns one of:
 *   not-owned  the value is not ours at the start; nothing changed
 *   failed     a step failed; Restore can be retried
 *   changed    the value changed meanwhile; left untouched (mode is native)
 *   restored   the setting was unset and generated files removed
 */
async function restoreStyle({ setNative, log = () => {}, ...release }) {
  if (release.readGlobal() !== release.expectedPath) return 'not-owned';
  try {
    await setNative();
  } catch (err) {
    log(`Restore failed while switching mode: ${err && err.stack ? err.stack : err}`);
    return 'failed';
  }
  try {
    const r = await releaseIfOurs({ ...release, log });
    return r === 'released' ? 'restored' : 'changed';
  } catch (err) {
    log(`Restore failed while unsetting the setting: ${err && err.stack ? err.stack : err}`);
    return 'failed';
  }
}

module.exports = { restoreStyle, releaseIfOurs };
