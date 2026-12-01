'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { decide } = require('../lib/ownership');

const E = 'C:\\store\\out.css';
const base = { globalValue: undefined, applied: false, workspaceValues: [], mode: 'workaround', expectedPath: E };
const d = (o) => decide({ ...base, ...o });

test('unset, first run -> set and mark applied', () => {
  const r = d({});
  assert.equal(r.action, 'set');
  assert.equal(r.markApplied, true);
});

test('unset, first run with workspace value -> workspace-override, not marked', () => {
  const r = d({ workspaceValues: [undefined, 'ws.css'] });
  assert.equal(r.action, 'workspace-override');
  assert.equal(r.workspaceOverride, true);
  assert.equal(r.markApplied, false);
});

test('empty workspace values do not count', () => {
  assert.equal(d({ workspaceValues: ['', undefined, '  '] }).action, 'set');
});

test('value equals expected path -> regenerate', () => {
  const r = d({ globalValue: E });
  assert.equal(r.action, 'regenerate');
  assert.equal(r.markApplied, true);
});

test('regenerate also when a workspace value exists, and flags it', () => {
  const r = d({ globalValue: E, workspaceValues: ['ws.css'] });
  assert.equal(r.action, 'regenerate');
  assert.equal(r.workspaceOverride, true);
});

test('another value (and empty string) -> user-override, marks applied', () => {
  for (const g of ['mine.css', '', '  ']) {
    const r = d({ globalValue: g });
    assert.equal(r.action, 'user-override');
    assert.equal(r.markApplied, true);
  }
});

test('force never overrides a user value, including empty string', () => {
  for (const g of ['mine.css', '']) {
    assert.equal(d({ globalValue: g, applied: true, force: true }).action, 'user-override');
  }
});

test('unset after the first decision -> user-cleared', () => {
  const r = d({ applied: true });
  assert.equal(r.action, 'user-cleared');
  assert.equal(r.markApplied, false);
});

test('force sets an unset value, even with a workspace value', () => {
  assert.equal(d({ applied: true, force: true }).action, 'set');
  assert.equal(d({ force: true, workspaceValues: ['ws.css'] }).action, 'set');
});

test('native mode: release only when the value equals the expected path', () => {
  assert.equal(d({ mode: 'native', globalValue: E }).action, 'release');
  assert.equal(d({ mode: 'native', globalValue: 'mine.css' }).action, 'none');
  assert.equal(d({ mode: 'native', globalValue: '' }).action, 'none');
  assert.equal(d({ mode: 'native' }).action, 'none');
});

// Simulates persisted state across sync runs (applied flag + setting).
function simulate(start) {
  const s = { global: undefined, applied: false, writeFails: false, ...start };
  s.step = (o = {}) => {
    const r = decide({
      globalValue: s.global,
      applied: s.applied,
      workspaceValues: [],
      mode: 'workaround',
      expectedPath: E,
      ...o,
    });
    if (r.markApplied) s.applied = true; // saved before any write
    if (r.action === 'set') {
      if (s.writeFails) return 'write-failed';
      s.global = E;
    }
    return r.action;
  };
  return s;
}

test('flow: first set, user switches to another CSS, never touched again', () => {
  const s = simulate();
  assert.equal(s.step(), 'set');
  assert.equal(s.step(), 'regenerate');
  s.global = 'mine.css';
  assert.equal(s.step(), 'user-override');
  assert.equal(s.step(), 'user-override');
  assert.equal(s.global, 'mine.css');
});

test('flow: user deletes the value, restart does not write back, Apply sets', () => {
  const s = simulate();
  s.step();
  s.global = undefined;
  assert.equal(s.step(), 'user-cleared');
  assert.equal(s.step(), 'user-cleared');
  assert.equal(s.global, undefined);
  assert.equal(s.step({ force: true }), 'set');
  assert.equal(s.global, E);
});

test('flow: existing user CSS respected, deleted later, not auto-set', () => {
  const s = simulate({ global: 'mine.css' });
  assert.equal(s.step(), 'user-override');
  s.global = undefined;
  assert.equal(s.step(), 'user-cleared');
  assert.equal(s.global, undefined);
});

test('flow: explicit empty string is never changed, even by Apply', () => {
  const s = simulate({ global: '' });
  assert.equal(s.step(), 'user-override');
  assert.equal(s.step({ force: true }), 'user-override');
  assert.equal(s.global, '');
});

test('flow: write failure after saving the flag leaves the value; Apply retries', () => {
  const s = simulate({ writeFails: true });
  assert.equal(s.step(), 'write-failed');
  assert.equal(s.applied, true);
  assert.equal(s.global, undefined);
  assert.equal(s.step(), 'user-cleared'); // no automatic retry
  s.writeFails = false;
  assert.equal(s.step({ force: true }), 'set');
  assert.equal(s.global, E);
});

test('flow: native release keeps the applied flag; back to workaround needs Apply', () => {
  const s = simulate();
  s.step();
  assert.equal(s.step({ mode: 'native' }), 'release');
  s.global = undefined; // released
  assert.equal(s.applied, true);
  assert.equal(s.step(), 'user-cleared');
  assert.equal(s.step({ force: true }), 'set');
});
