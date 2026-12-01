'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { restoreStyle, releaseIfOurs } = require('../lib/restore');

const E = 'C:\\store\\out.css';

// In-memory stand-in for the settings and the generated file.
function makeEnv(opts = {}) {
  const global = 'global' in opts ? opts.global : E;
  const mode = 'workaround';
  const env = { global, mode, removed: false, logs: [] };
  env.deps = {
    expectedPath: E,
    readGlobal: () => env.global,
    setNative: async () => {
      env.mode = 'native';
    },
    unsetStyle: async () => {
      env.global = undefined;
    },
    removeGenerated: () => {
      env.removed = true;
    },
    log: (m) => env.logs.push(m),
  };
  return env;
}

test('restore: value is not ours -> nothing changes', async () => {
  for (const g of ['mine.css', '', undefined]) {
    const env = makeEnv({ global: g });
    assert.equal(await restoreStyle(env.deps), 'not-owned');
    assert.equal(env.mode, 'workaround');
    assert.equal(env.global, g);
    assert.equal(env.removed, false);
  }
});

test('restore: ours -> native, unset, generated files removed', async () => {
  const env = makeEnv();
  assert.equal(await restoreStyle(env.deps), 'restored');
  assert.equal(env.mode, 'native');
  assert.equal(env.global, undefined);
  assert.equal(env.removed, true);
});

test('restore: value changed while waiting is not unset', async () => {
  const env = makeEnv();
  env.deps.setNative = async () => {
    env.mode = 'native';
    env.global = 'typed-meanwhile.css';
  };
  assert.equal(await restoreStyle(env.deps), 'changed');
  assert.equal(env.global, 'typed-meanwhile.css');
  assert.equal(env.removed, false);
});

test('restore: empty string typed while waiting is not unset', async () => {
  const env = makeEnv();
  env.deps.setNative = async () => {
    env.global = '';
  };
  assert.equal(await restoreStyle(env.deps), 'changed');
  assert.equal(env.global, '');
});

test('restore: mode write failure keeps state; retry completes', async () => {
  const env = makeEnv();
  const ok = env.deps.setNative;
  env.deps.setNative = async () => {
    throw new Error('write failed');
  };
  assert.equal(await restoreStyle(env.deps), 'failed');
  assert.equal(env.global, E);
  assert.equal(env.removed, false);
  env.deps.setNative = ok;
  assert.equal(await restoreStyle(env.deps), 'restored');
  assert.equal(env.global, undefined);
});

test('restore: unset failure keeps the value; retry completes', async () => {
  const env = makeEnv();
  const ok = env.deps.unsetStyle;
  env.deps.unsetStyle = async () => {
    throw new Error('write failed');
  };
  assert.equal(await restoreStyle(env.deps), 'failed');
  assert.equal(env.mode, 'native');
  assert.equal(env.global, E);
  assert.equal(env.removed, false);
  env.deps.unsetStyle = ok;
  assert.equal(await restoreStyle(env.deps), 'restored');
  assert.equal(env.global, undefined);
});

test('restore: file removal failure is harmless after release', async () => {
  const env = makeEnv();
  env.deps.removeGenerated = () => {
    throw new Error('locked');
  };
  assert.equal(await restoreStyle(env.deps), 'restored');
  assert.equal(env.global, undefined);
  assert.ok(env.logs.some((m) => /locked/.test(m)));
});

test('native release: only when the freshly read value is ours', async () => {
  const env = makeEnv({ global: 'mine.css' });
  assert.equal(await releaseIfOurs(env.deps), 'not-owned');
  assert.equal(env.global, 'mine.css');
  assert.equal(env.removed, false);

  const env2 = makeEnv();
  assert.equal(await releaseIfOurs(env2.deps), 'released');
  assert.equal(env2.global, undefined);
  assert.equal(env2.removed, true);
});

test('native release: value changed after the decision is not unset', async () => {
  const env = makeEnv();
  let reads = 0;
  env.deps.readGlobal = () => {
    reads += 1;
    return reads === 1 ? 'changed.css' : env.global;
  };
  assert.equal(await releaseIfOurs(env.deps), 'not-owned');
  assert.equal(env.global, E);
});
