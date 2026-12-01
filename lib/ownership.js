'use strict';

function isEmpty(value) {
  return value === undefined || value === null || (typeof value === 'string' && value.trim() === '');
}

/**
 * Decide what to do with the user-level `asciidoc.preview.style` setting.
 *
 * Only an undefined global value counts as unset (null and "" are user
 * values). Workspace values are ignored when undefined, null or blank.
 *
 * Ownership is stateless: the setting is ours only while its current value
 * equals expectedPath (the generated CSS path). No ownership record is kept.
 *
 * Inputs:
 *   applied   true once an automatic decision was made (or a user value was
 *             seen); afterwards the setting is never set automatically
 *   force     explicit Apply command
 *
 * Actions:
 *   regenerate         the setting already points to the generated CSS
 *   set                set the setting to expectedPath (value was unset)
 *   user-override      a user value (including "") is present; leave it
 *   user-cleared       value is unset after the first decision; leave it
 *   workspace-override a workspace-level value exists; do not set
 *   release            native mode and the value equals expectedPath
 *   none               nothing to do
 *
 * `markApplied` asks the caller to persist the applied flag BEFORE any write.
 * `workspaceOverride` is true when a non-empty workspace-level value exists.
 */
function decide({ globalValue, applied = false, force = false, workspaceValues = [], mode, expectedPath }) {
  const workspaceOverride = workspaceValues.some((v) => !isEmpty(v));
  const result = (action, reason, markApplied = false) => ({ action, reason, workspaceOverride, markApplied });
  const isOurs = globalValue === expectedPath;
  // Only undefined means unset; null and "" are explicit user values.
  const unset = globalValue === undefined;

  if (mode === 'native') {
    return isOurs ? result('release', 'native-mode-ours') : result('none', 'native-mode');
  }

  if (isOurs) return result('regenerate', 'ours', true);

  if (unset) {
    if (force) return result('set', 'forced', true);
    if (workspaceOverride) return result('workspace-override', 'workspace-value-present');
    if (!applied) return result('set', 'first-run', true);
    return result('user-cleared', 'unset-after-first-decision');
  }

  return result('user-override', 'global-user-value', true);
}

module.exports = { decide, isEmpty };
