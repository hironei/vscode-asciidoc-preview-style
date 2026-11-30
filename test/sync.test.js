'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { runSync } = require('../lib/sync');
const { decide } = require('../lib/ownership');

const E = 'C:\\store\\out.css';

// In-memory settings, flag and notifications standing in for vscode.
function makeEnv(start = {}) {
  const env = {
    mode: 'workaround',
    global: undefined,
    workspace: [],
    applied: false,
    regenerated: 0,
    writes: [],
    infos: [],
    errors: [],
    onSetApplied: null,
    failWrite: false,
    ...start,
  };
  env.deps = {
    readMode: () => env.mode,
    readSnapshot: () => ({ globalValue: env.global, workspaceValues: env.workspace }),
    expectedPath: E,
    getApplied: () => env.applied,
    setApplied: async () => {
      await Promise.resolve();
      if (env.onSetApplied) env.onSetApplied(env);
      env.applied = true;
    },
    regenerate: () => {
      env.regenerated += 1;
    },
    setStyle: async (v) => {
      if (env.failWrite) throw new Error('write failed');
      env.writes.push(v);
      env.global = v;
    },
    releaseDeps: {
      readGlobal: () => env.global,
      expectedPath: E,
      unsetStyle: async () => {
        env.global = undefined;
      },
      removeGenerated: () => {},
    },
    notify: {
      info: (m) => env.infos.push(m),
      error: (m) => env.errors.push(m),
      once: (k, m) => env.infos.push(`${k}:${m}`),
    },
    log: () => {},
  };
  return env;
}

test('first run sets the path and saves the flag', async () => {
  const env = makeEnv();
  await runSync(env.deps);
  assert.equal(env.global, E);
  assert.equal(env.applied, true);
});

test('user value typed while the flag is being saved is not overwritten', async () => {
  const env = makeEnv({ onSetApplied: (e) => { e.global = 'mine.css'; } });
  await runSync(env.deps);
  assert.equal(env.global, 'mine.css');
  assert.deepEqual(env.writes, []);
});

test('empty string typed while the flag is being saved is not overwritten', async () => {
  const env = makeEnv({ onSetApplied: (e) => { e.global = ''; } });
  await runSync(env.deps);
  assert.equal(env.global, '');
  assert.deepEqual(env.writes, []);
});

test('same while Apply is running (force)', async () => {
  const env = makeEnv({ applied: true });
  env.deps.regenerate = () => { env.global = 'mine.css'; };
  await runSync(env.deps, true);
  assert.equal(env.global, 'mine.css');
  assert.deepEqual(env.writes, []);
});

test('mode switched to native while waiting: no write', async () => {
  const env = makeEnv({ onSetApplied: (e) => { e.mode = 'native'; } });
  await runSync(env.deps);
  assert.deepEqual(env.writes, []);
  assert.equal(env.global, undefined);
});

test('workspace value appearing while waiting: no write on automatic run', async () => {
  const env = makeEnv({ onSetApplied: (e) => { e.workspace = ['ws.css']; } });
  await runSync(env.deps);
  assert.deepEqual(env.writes, []);
});

test('null global value is a user value: first run and Apply leave it', async () => {
  const env = makeEnv({ global: null });
  await runSync(env.deps);
  assert.equal(env.global, null);
  assert.equal(env.applied, true);
  await runSync(env.deps, true);
  assert.equal(env.global, null);
  assert.deepEqual(env.writes, []);
  assert.ok(env.infos.some((m) => /delete that value manually/.test(m)));
});

test('write failure keeps the flag, leaves the value, reports; Apply retries', async () => {
  const env = makeEnv({ failWrite: true });
  await runSync(env.deps);
  assert.equal(env.applied, true);
  assert.equal(env.global, undefined);
  assert.equal(env.errors.length, 1);
  await runSync(env.deps);
  assert.equal(env.global, undefined);
  env.failWrite = false;
  await runSync(env.deps, true);
  assert.equal(env.global, E);
});

test('flag save failure rejects and writes nothing', async () => {
  const env = makeEnv();
  env.deps.setApplied = async () => {
    throw new Error('state failed');
  };
  await assert.rejects(runSync(env.deps), /state failed/);
  assert.deepEqual(env.writes, []);
});

test('generation failure notifies and writes nothing', async () => {
  const env = makeEnv();
  env.deps.regenerate = () => {
    throw new Error('css missing');
  };
  await runSync(env.deps);
  assert.deepEqual(env.writes, []);
  assert.match(env.errors[0], /css missing/);
});

test('regenerates when the value is already the generated path', async () => {
  const env = makeEnv({ global: E, applied: true });
  await runSync(env.deps);
  assert.equal(env.regenerated, 1);
  assert.deepEqual(env.writes, []);
});

test('native mode releases only a value equal to the generated path', async () => {
  const env = makeEnv({ mode: 'native', global: E, applied: true });
  await runSync(env.deps);
  assert.equal(env.global, undefined);
  const env2 = makeEnv({ mode: 'native', global: 'mine.css', applied: true });
  await runSync(env2.deps);
  assert.equal(env2.global, 'mine.css');
});

test('decide: null is a user value, undefined is unset', () => {
  const base = { applied: false, workspaceValues: [], mode: 'workaround', expectedPath: E };
  assert.equal(decide({ ...base, globalValue: null }).action, 'user-override');
  assert.equal(decide({ ...base, globalValue: null, force: true }).action, 'user-override');
  assert.equal(decide({ ...base, globalValue: undefined }).action, 'set');
  assert.equal(decide({ ...base, globalValue: undefined, applied: true, force: true }).action, 'set');
});
