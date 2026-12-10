import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

const source = readFileSync(new URL('../src/config/runtimeConfig.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2023 },
});
const { RuntimeConfigError, fetchRuntimeConfig, parseRuntimeConfig } = await import(
  `data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`
);

const valid = { dataMode: 'api', allowedModes: ['api', 'demo'], apiBaseUrl: '/api/v1', environment: 'dev' };
const configError = pattern => error => {
  assert.ok(error instanceof RuntimeConfigError);
  assert.match(error.message, pattern);
  return true;
};
const respond = (t, body, init) => t.mock.method(globalThis, 'fetch', async () => new Response(body, init));

test('accepts both data modes as the default', () => {
  assert.deepEqual(parseRuntimeConfig(valid), valid);
  assert.deepEqual(parseRuntimeConfig({ ...valid, dataMode: 'demo' }), { ...valid, dataMode: 'demo' });
});

test('accepts a single allowed mode', () => {
  for (const dataMode of ['api', 'demo']) {
    const config = { ...valid, dataMode, allowedModes: [dataMode] };
    assert.deepEqual(parseRuntimeConfig(config), config);
  }
});

test('accepts an empty apiBaseUrl only when api is not allowed', () => {
  const demoOnly = { ...valid, dataMode: 'demo', allowedModes: ['demo'], apiBaseUrl: '' };
  assert.deepEqual(parseRuntimeConfig(demoOnly), demoOnly);
  for (const dataMode of ['api', 'demo']) {
    for (const apiBaseUrl of ['', '   ']) {
      assert.throws(() => parseRuntimeConfig({ ...valid, dataMode, apiBaseUrl }), configError(/apiBaseUrl/));
    }
  }
});

test('rejects an allowedModes that is not a non-empty list of unique data modes', () => {
  for (const allowedModes of [null, 1, true, {}, 'api', [], ['mock'], ['api', 'mock'], ['API'], ['api', null], ['api', 'api']]) {
    assert.throws(() => parseRuntimeConfig({ ...valid, allowedModes }), configError(/allowedModes/));
  }
});

test('rejects an allowedModes without the default mode', () => {
  assert.throws(() => parseRuntimeConfig({ ...valid, allowedModes: ['demo'] }), configError(/allowedModes.*dataMode/));
  assert.throws(
    () => parseRuntimeConfig({ ...valid, dataMode: 'demo', allowedModes: ['api'] }),
    configError(/allowedModes.*dataMode/),
  );
});

test('ignores unknown keys', () => {
  assert.deepEqual(parseRuntimeConfig({ ...valid, extra: true }), valid);
});

test('the example file satisfies the contract', () => {
  const example = JSON.parse(readFileSync(new URL('../config.example.json', import.meta.url), 'utf8'));
  assert.deepEqual(parseRuntimeConfig(example), example);
});

for (const key of ['dataMode', 'allowedModes', 'apiBaseUrl', 'environment']) {
  test(`rejects a missing ${key}`, () => {
    const incomplete = { ...valid };
    delete incomplete[key];
    assert.throws(() => parseRuntimeConfig(incomplete), configError(new RegExp(key)));
  });
}

for (const key of ['dataMode', 'apiBaseUrl', 'environment']) {
  test(`rejects a ${key} of the wrong type or an empty one`, () => {
    for (const value of [null, 1, true, {}, [], '', '   ']) {
      assert.throws(() => parseRuntimeConfig({ ...valid, [key]: value }), configError(new RegExp(key)));
    }
  });
}

test('rejects a data mode outside api and demo', () => {
  for (const dataMode of ['API', 'Demo', 'mock']) {
    assert.throws(() => parseRuntimeConfig({ ...valid, dataMode }), configError(/dataMode/));
  }
});

test('rejects a top-level value that is not an object', () => {
  for (const value of [null, 'api', 1, [valid]]) {
    assert.throws(() => parseRuntimeConfig(value), configError(/JSON 객체/));
  }
});

test('fetches /config.json without using the HTTP cache', async t => {
  const fetchMock = respond(t, JSON.stringify(valid));
  assert.deepEqual(await fetchRuntimeConfig(), valid);
  assert.equal(fetchMock.mock.callCount(), 1);
  const [url, options] = fetchMock.mock.calls[0].arguments;
  assert.equal(url, '/config.json');
  assert.equal(options.cache, 'no-store');
});

test('reports a missing file', async t => {
  respond(t, 'Not Found', { status: 404 });
  await assert.rejects(fetchRuntimeConfig(), configError(/파일이 없습니다.*404/));
});

test('reports other HTTP failures with the status', async t => {
  respond(t, JSON.stringify(valid), { status: 500 });
  await assert.rejects(fetchRuntimeConfig(), configError(/HTTP 500/));
});

test('reports a network failure', async t => {
  t.mock.method(globalThis, 'fetch', async () => { throw new TypeError('Failed to fetch'); });
  await assert.rejects(fetchRuntimeConfig(), configError(/네트워크 오류/));
});

test('reports a body that is not JSON', async t => {
  respond(t, '<!doctype html>');
  await assert.rejects(fetchRuntimeConfig(), configError(/JSON으로 해석할 수 없습니다/));
});

test('reports a JSON body that breaks the contract', async t => {
  respond(t, JSON.stringify({ ...valid, apiBaseUrl: '' }));
  await assert.rejects(fetchRuntimeConfig(), configError(/apiBaseUrl/));
});
