// (e) 의도적 오류의 status·code, 그리고 apiRequest() 경계에서 api·demo mode가 갈리는지.
import assert from 'node:assert/strict';
import test, { after, beforeEach } from 'node:test';
import { loadDemo, runRequest } from './support/demo.mjs';

const demo = await loadDemo();
const { apiRequest, ApiError } = await demo.importModule('/src/services/apiClient.ts');
const { setRuntimeConfig } = await demo.importModule('/src/config/runtimeConfig.ts');
after(() => demo.close());
beforeEach(() => {
  demo.reset();
  setRuntimeConfig({ dataMode: 'demo', allowedModes: ['demo'], apiBaseUrl: '/api/v1', environment: 'test' });
});

const apiError = (httpStatus, code) => (error) => {
  assert.ok(error instanceof ApiError, String(error));
  assert.deepEqual([error.httpStatus, error.code], [httpStatus, code]);
  return true;
};
const createRun = (suiteId) => apiRequest('/test-runs', { method: 'POST', body: JSON.stringify(runRequest(suiteId)) });

for (const [label, suiteId, status, code] of [
  ['an empty suite', 9001, 409, 'TEST_SUITE_EMPTY'],
  ['the suite that lists a case but is rejected as empty', 9002, 409, 'TEST_SUITE_EMPTY'],
  ['the validation error suite', 9003, 400, 'VALIDATION_ERROR'],
  ['the key conflict suite', 9004, 409, 'IDEMPOTENCY_KEY_CONFLICT'],
  ['the server error suite', 9005, 500, 'INTERNAL_SERVER_ERROR'],
]) {
  test(`creating a run for ${label} fails with ${status} ${code}`, async () => {
    await assert.rejects(createRun(suiteId), apiError(status, code));
  });
}

test('the suite that is rejected as empty still lists a test case', async () => {
  assert.equal((await apiRequest('/test-suites/9002')).testCaseCount, 1);
});

test('a validation error carries field errors', async () => {
  await assert.rejects(createRun(9003), (error) => error.fieldErrors[0].field === 'target.model');
});

test('qualityGatePolicy validation rejects zero effective gating metrics, non-gating thresholds, and out-of-range values', async () => {
  const sendPolicy = (qualityGatePolicy) => apiRequest('/test-runs', {
    method: 'POST',
    body: JSON.stringify(runRequest(101, { qualityGatePolicy })),
  });
  await assert.rejects(sendPolicy({
    assertionPassRate: { gating: false },
    executionSuccessRate: { gating: false },
    responseReceiptRate: { gating: false },
  }), apiError(400, 'VALIDATION_ERROR'));
  // responseReceiptRate 기본 반영 여부가 false이므로 반영 0개로 거부된다.
  await assert.rejects(sendPolicy({
    assertionPassRate: { gating: false },
    executionSuccessRate: { gating: false },
  }), apiError(400, 'VALIDATION_ERROR'));
  await assert.rejects(sendPolicy({
    responseReceiptRate: { threshold: 0.9 },
  }), apiError(400, 'VALIDATION_ERROR'));
  await assert.rejects(sendPolicy({
    assertionPassRate: { gating: false, threshold: 0.9 },
    executionSuccessRate: { gating: true, threshold: 0.9 },
    responseReceiptRate: { gating: false },
  }), apiError(400, 'VALIDATION_ERROR'));
  await assert.rejects(sendPolicy({
    executionSuccessRate: { threshold: 1.1 },
  }), apiError(400, 'VALIDATION_ERROR'));
});

test('an unknown id is 404', async () => {
  await assert.rejects(apiRequest('/test-runs/999999'), apiError(404, 'TEST_RUN_NOT_FOUND'));
  await assert.rejects(apiRequest('/test-suites/999999'), apiError(404, 'TEST_SUITE_NOT_FOUND'));
});

test('the network error suite fails every time like a broken connection', async () => {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await assert.rejects(apiRequest('/test-suites/9006/test-cases'), apiError(0, 'NETWORK_ERROR'));
  }
});

const transientCycle = async () => {
  assert.equal((await apiRequest('/test-runs/9102')).status, 'PREPARING');
  await assert.rejects(apiRequest('/test-runs/9102'), apiError(500, 'INTERNAL_SERVER_ERROR'));
  await assert.rejects(apiRequest('/test-runs/9102'), apiError(500, 'INTERNAL_SERVER_ERROR'));
  assert.equal((await apiRequest('/test-runs/9102')).status, 'PREPARING');
  assert.equal((await apiRequest('/test-runs/9102')).status, 'PREPARING');
};

test('the transient error run succeeds once, fails twice, then recovers', transientCycle);

test('an aborted request does not count toward the transient failure', async () => {
  await assert.rejects(apiRequest('/test-runs/9102', { signal: AbortSignal.abort() }), apiError(0, 'NETWORK_ERROR'));
  await transientCycle();
});

test('a request the adapter does not know is an explicit demo error, not a 404', async () => {
  for (const [method, endpoint] of [['GET', '/unknown'], ['PUT', '/test-suites/101'], ['DELETE', '/test-runs/301']]) {
    await assert.rejects(apiRequest(endpoint, { method }), (error) => {
      assert.match(error.message, /demo adapter에 없는 요청/);
      return apiError(501, 'DEMO_UNSUPPORTED_REQUEST')(error);
    });
  }
});

test('demo mode never calls fetch', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => { throw new Error('fetch called'); });
  assert.ok((await apiRequest('/test-suites')).items.length > 0);
  assert.equal(await apiRequest('/test-suites/9001', { method: 'DELETE' }), undefined);
  assert.equal(fetchMock.mock.callCount(), 0);
});

test('api mode calls fetch and never turns a failure into demo data', async (t) => {
  setRuntimeConfig({ dataMode: 'api', allowedModes: ['api'], apiBaseUrl: '/api/v1', environment: 'test' });
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => { throw new TypeError('Failed to fetch'); });
  await assert.rejects(apiRequest('/test-suites'), apiError(0, 'NETWORK_ERROR'));
  assert.equal(fetchMock.mock.calls[0].arguments[0], '/api/v1/test-suites');
  assert.equal(fetchMock.mock.calls[0].arguments[1].headers.Accept, 'application/json');
});
