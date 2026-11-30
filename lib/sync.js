'use strict';

const { decide } = require('./ownership');
const { releaseIfOurs } = require('./restore');

const WORKSPACE_NOTICE =
  'AsciiDoc Preview Light 2026: a workspace-level "asciidoc.preview.style" takes precedence, so Light 2026 is not applied there.';
const USER_VALUE_NOTICE =
  'AsciiDoc Preview Light 2026: your own "asciidoc.preview.style" value (including an empty string) takes precedence, so Light 2026 is not applied. To use the compatibility setting, delete that value manually and run "AsciiDoc Preview Light 2026: Apply".';

/**
 * One synchronization run with injected dependencies (no vscode import).
 *
 * deps:
 *   readMode()        -> 'workaround' | 'native'
 *   readSnapshot()    -> { globalValue, workspaceValues }  (globalValue is the
 *                        explicit user-level value; undefined means unset)
 *   expectedPath      generated CSS path
 *   getApplied() / setApplied()   persisted "decision made" flag
 *   regenerate()      build the generated CSS (may throw)
 *   setStyle(value)   write the user-level setting
 *   releaseDeps       deps for releaseIfOurs
 *   notify: { info(msg), error(msg), once(kind, msg) }
 *   log(msg)
 */
async function runSync(deps, force = false) {
  const { notify, log } = deps;
  const decideNow = (applied) => {
    const snap = deps.readSnapshot();
    return decide({
      globalValue: snap.globalValue,
      applied,
      force,
      workspaceValues: snap.workspaceValues,
      mode: deps.readMode(),
      expectedPath: deps.expectedPath,
    });
  };

  const appliedAtStart = deps.getApplied() === true;
  const first = decideNow(appliedAtStart);
  log(`sync: action=${first.action} reason=${first.reason}`);

  // Persist the flag before any write: if a later step fails, the user value
  // is untouched and Apply retries.
  if (first.markApplied && !appliedAtStart) {
    await deps.setApplied();
  }

  if (first.action === 'set' || first.action === 'regenerate') {
    try {
      deps.regenerate();
    } catch (err) {
      log(`Generation failed: ${err.stack || err}`);
      notify.error(`AsciiDoc Preview Light 2026: failed to prepare the stylesheet. ${err.message}`);
      return;
    }
    if (first.workspaceOverride) {
      log('A workspace-level asciidoc.preview.style is set; it takes precedence over the user value.');
      notify.once('workspace', WORKSPACE_NOTICE);
    }
    if (first.action === 'regenerate') return;

    // State may have changed while awaiting: decide again right before writing.
    const fresh = decideNow(appliedAtStart);
    if (fresh.action === 'set') {
      try {
        await deps.setStyle(deps.expectedPath);
      } catch (err) {
        log(`Setting asciidoc.preview.style failed: ${err.stack || err}`);
        notify.error(
          'AsciiDoc Preview Light 2026: failed to set "asciidoc.preview.style". Run "AsciiDoc Preview Light 2026: Apply" to retry.'
        );
      }
      return;
    }
    log(`State changed before writing; now action=${fresh.action} reason=${fresh.reason}`);
    await dispatch(fresh);
    return;
  }

  await dispatch(first);

  async function dispatch(decision) {
    switch (decision.action) {
      case 'workspace-override':
        log('A workspace-level asciidoc.preview.style is set; the user setting was left unchanged.');
        notify.once('workspace', WORKSPACE_NOTICE);
        break;
      case 'user-cleared':
        log('The user-level asciidoc.preview.style is unset; not re-applied. Run Apply to re-apply.');
        break;
      case 'user-override':
        log('The user-level asciidoc.preview.style holds a user value; left unchanged.');
        if (force) notify.info(USER_VALUE_NOTICE);
        else notify.once('user', USER_VALUE_NOTICE);
        break;
      case 'release':
        await releaseIfOurs(deps.releaseDeps);
        break;
      default:
        break;
    }
  }
}

module.exports = { runSync };
