import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

const source = readFileSync(new URL('../src/config/modeSelection.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2023 },
});
const { MODE_STORAGE_KEY, selectDataMode } = await import(
  `data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`
);

const config = (dataMode, allowedModes = ['api', 'demo']) => (
  { dataMode, allowedModes, apiBaseUrl: '/api/v1', environment: 'test' }
);

/** 주소와 저장소만 가진 window. `blocked`이면 저장소 접근이 모두 실패한다. */
const installWindow = (t, { path = '/', stored, blocked = false } = {}) => {
  const items = new Map(stored === undefined ? [] : [[MODE_STORAGE_KEY, stored]]);
  const replaced = [];
  const guard = () => {
    if (blocked) throw new Error('SecurityError');
  };
  globalThis.window = {
    location: { href: `https://app.test${path}` },
    history: { state: null, replaceState: (_state, _title, url) => replaced.push(url) },
    localStorage: {
      getItem: (key) => { guard(); return items.get(key) ?? null; },
      setItem: (key, value) => { guard(); items.set(key, String(value)); },
      removeItem: (key) => { guard(); items.delete(key); },
    },
  };
  t.after(() => { delete globalThis.window; });
  return { stored: () => items.get(MODE_STORAGE_KEY) ?? null, replaced };
};

test('uses the default mode when there is no choice', (t) => {
  const browser = installWindow(t);
  assert.deepEqual(selectDataMode(config('api')), { dataMode: 'api', rejected: false });
  assert.equal(browser.stored(), null);
  assert.deepEqual(browser.replaced, []);
});

test('prefers the stored choice over the default mode', (t) => {
  const browser = installWindow(t, { stored: 'demo' });
  assert.deepEqual(selectDataMode(config('api')), { dataMode: 'demo', rejected: false });
  assert.equal(browser.stored(), 'demo');
});

test('prefers ?mode= over the stored choice, saves it and removes only that parameter', (t) => {
  const browser = installWindow(t, { path: '/runs/301?mode=api&tab=summary#top', stored: 'demo' });
  assert.deepEqual(selectDataMode(config('demo')), { dataMode: 'api', rejected: false });
  assert.equal(browser.stored(), 'api');
  assert.deepEqual(browser.replaced, ['/runs/301?tab=summary#top']);
});

test('replaces a stored choice that is not allowed when ?mode= is allowed', (t) => {
  const browser = installWindow(t, { path: '/?mode=api', stored: 'mock' });
  assert.deepEqual(selectDataMode(config('api')), { dataMode: 'api', rejected: false });
  assert.equal(browser.stored(), 'api');
});

for (const requested of ['mock', 'DEMO', '']) {
  test(`ignores only the request for ?mode=${requested} and keeps the allowed stored choice`, (t) => {
    const browser = installWindow(t, { path: `/?mode=${requested}`, stored: 'demo' });
    assert.deepEqual(selectDataMode(config('api')), { dataMode: 'demo', rejected: true });
    assert.equal(browser.stored(), 'demo');
    assert.deepEqual(browser.replaced, ['/']);
  });
}

test('uses the default mode for a ?mode= that is not allowed when nothing is stored', (t) => {
  const browser = installWindow(t, { path: '/?mode=demo' });
  assert.deepEqual(selectDataMode(config('api', ['api'])), { dataMode: 'api', rejected: true });
  assert.equal(browser.stored(), null);
  assert.deepEqual(browser.replaced, ['/']);
});

test('deletes the stored choice when neither it nor ?mode= is allowed', (t) => {
  const browser = installWindow(t, { path: '/?mode=mock', stored: 'demo' });
  assert.deepEqual(selectDataMode(config('api', ['api'])), { dataMode: 'api', rejected: true });
  assert.equal(browser.stored(), null);
});

test('rejects a stored choice outside the allowed modes and deletes it', (t) => {
  const browser = installWindow(t, { stored: 'demo' });
  assert.deepEqual(selectDataMode(config('api', ['api'])), { dataMode: 'api', rejected: true });
  assert.equal(browser.stored(), null);
});

test('uses the default mode when storage is blocked', (t) => {
  installWindow(t, { blocked: true });
  assert.deepEqual(selectDataMode(config('api')), { dataMode: 'api', rejected: false });
});

test('uses the default mode for ?mode= that cannot be saved, and still removes the parameter', (t) => {
  const browser = installWindow(t, { path: '/?mode=demo', blocked: true });
  assert.deepEqual(selectDataMode(config('api')), { dataMode: 'api', rejected: false });
  assert.deepEqual(browser.replaced, ['/']);
});

test('reports a choice outside the allowed modes even when storage is blocked', (t) => {
  installWindow(t, { path: '/?mode=demo', blocked: true });
  assert.deepEqual(selectDataMode(config('api', ['api'])), { dataMode: 'api', rejected: true });
});
