// (c) 쓰기 후 조회 반영, (d) 실행 시간표 전이.
import assert from 'node:assert/strict';
import test, { after, beforeEach } from 'node:test';
import { loadDemo, newTestCase, runRequest } from './support/demo.mjs';

const demo = await loadDemo();
after(() => demo.close());
beforeEach(() => demo.reset());

const data = async (endpoint) => (await demo.get(endpoint)).body.data;
const send = async (status, method, endpoint, options) => {
  const response = await demo.request(method, endpoint, options);
  assert.equal(response.status, status, `${method} ${endpoint}: ${JSON.stringify(response.body)}`);
  return response.body?.data;
};

test('a created suite shows up in the list and detail, then reflects update and delete', async () => {
  const before = (await data('/test-suites')).page.totalElements;
  const suite = await send(201, 'POST', '/test-suites', {
    body: { name: '새 스위트', description: '설명', testCases: [newTestCase()] },
  });
  const list = await data('/test-suites');
  assert.equal(list.page.totalElements, before + 1);
  assert.equal(list.items[0].id, suite.id);
  assert.equal(list.items[0].testCaseCount, 1);

  await send(200, 'PATCH', `/test-suites/${suite.id}`, { body: { name: '바꾼 이름', description: null } });
  const updated = await data(`/test-suites/${suite.id}`);
  assert.equal(updated.name, '바꾼 이름');
  assert.equal(updated.description, null);

  await send(204, 'DELETE', `/test-suites/${suite.id}`);
  assert.equal((await demo.get(`/test-suites/${suite.id}`)).status, 404);
  assert.equal((await data('/test-suites')).page.totalElements, before);
});

test('test case create, update, and delete change the suite', async () => {
  const testCase = await send(201, 'POST', '/test-suites/9001/test-cases', { body: newTestCase() });
  assert.equal((await data('/test-suites/9001')).testCaseCount, 1);

  await send(200, 'PATCH', `/test-cases/${testCase.id}`, { body: { name: '수정한 케이스' } });
  assert.equal((await data('/test-suites/9001/test-cases')).items[0].name, '수정한 케이스');

  await send(204, 'DELETE', `/test-cases/${testCase.id}`);
  assert.equal((await data('/test-suites/9001')).testCaseCount, 0);
  assert.equal((await demo.get(`/test-cases/${testCase.id}`)).status, 404);
});

test('bulk create replays the same key and rejects a reused one', async () => {
  const options = { headers: { 'Idempotency-Key': 'same' }, body: { items: [newTestCase('a'), newTestCase('b')] } };
  const first = await send(201, 'POST', '/test-suites/9001/test-cases/bulk', options);
  const replay = await send(201, 'POST', '/test-suites/9001/test-cases/bulk', options);
  assert.deepEqual(replay, first);
  assert.equal((await data('/test-suites/9001')).testCaseCount, 2);

  const conflict = await demo.request('POST', '/test-suites/9001/test-cases/bulk', {
    ...options, body: { items: [newTestCase('c')] },
  });
  assert.equal(conflict.status, 409);
  assert.equal(conflict.body.data.code, 'IDEMPOTENCY_KEY_CONFLICT');
});

test('an invalid bulk request creates nothing', async () => {
  await send(400, 'POST', '/test-suites/9001/test-cases/bulk', {
    headers: { 'Idempotency-Key': 'partial' },
    body: { items: [newTestCase(), { ...newTestCase(), severity: 'URGENT' }] },
  });
  assert.equal((await data('/test-suites/9001')).testCaseCount, 0);
});

test('a created run appears in the list; the same key returns it and a different request conflicts', async () => {
  const options = { headers: { 'Idempotency-Key': 'run-1' }, body: runRequest(101) };
  const first = await send(202, 'POST', '/test-runs', options);
  const replay = await send(202, 'POST', '/test-runs', options);
  assert.equal(replay.id, first.id);
  assert.equal((await data('/test-runs')).items[0].id, first.id);

  const conflict = await demo.request('POST', '/test-runs', { ...options, body: runRequest(1) });
  assert.equal(conflict.body.data.code, 'IDEMPOTENCY_KEY_CONFLICT');
});

test('reset returns to the fixtures', async () => {
  await send(204, 'DELETE', '/test-suites/101');
  demo.reset();
  assert.equal((await data('/test-suites/101')).testCaseCount, 21);
});

test('filters and sorting follow the query parameters', async () => {
  const critical = await data('/test-suites/101/test-cases?severity=CRITICAL');
  assert.ok(critical.items.length > 0 && critical.items.every((item) => item.severity === 'CRITICAL'));
  const sorted = await data('/test-suites/101/test-cases?sort=severity,desc&size=100');
  assert.equal(sorted.items[0].severity, 'CRITICAL');
  assert.equal(sorted.items.at(-1).severity, 'LOW');
  const failedRuns = await data('/test-runs?qualityGateStatus=FAIL&executionOutcome=COMPLETED');
  assert.deepEqual(failedRuns.items.map((run) => run.id), [331]);
  const attention = await data('/test-runs/351/results?attentionType=TIMED_OUT&attentionType=NOT_STARTED&includeFacets=attention');
  assert.deepEqual(attention.items.map((item) => item.attentionType).sort(), ['NOT_STARTED', 'TIMED_OUT']);
  assert.equal(attention.facets.allResults, 21);
  const beyond = await data('/test-suites?page=9');
  assert.deepEqual([beyond.items.length, beyond.page.number], [0, 9]);
});

test('a created run moves QUEUED → PREPARING → RUNNING → FINISHED', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-10-01T00:00:00Z') });
  const { queuedMs, preparingMs, runningMs } = demo.timeline;
  assert.ok(queuedMs + preparingMs + runningMs < 60_000);

  const { id, status } = await send(202, 'POST', '/test-runs', { body: runRequest(101) });
  assert.equal(status, 'QUEUED');

  const at = async (elapsed) => {
    t.mock.timers.setTime(Date.parse('2026-10-01T00:00:00Z') + elapsed);
    return data(`/test-runs/${id}`);
  };
  assert.equal((await at(queuedMs - 1)).status, 'QUEUED');
  assert.equal((await at(queuedMs)).status, 'PREPARING');

  const early = await at(queuedMs + preparingMs + runningMs * 0.25);
  const late = await at(queuedMs + preparingMs + runningMs * 0.75);
  assert.deepEqual([early.status, late.status], ['RUNNING', 'RUNNING']);
  assert.ok(early.progress.processedTestCaseCount < late.progress.processedTestCaseCount);
  assert.ok(late.progress.processedTestCaseCount < late.testCaseCount);
  assert.equal(late.qualityGate, null);
  assert.equal((await demo.get(`/test-runs/${id}/results`)).status, 409);

  const finished = await at(queuedMs + preparingMs + runningMs);
  assert.equal(finished.status, 'FINISHED');
  assert.equal(finished.executionOutcome, 'COMPLETED');
  assert.equal(finished.progress.percent, 100);
  assert.equal(finished.qualityGate.status, 'FAIL');
  assert.equal((await data(`/test-runs/${id}/results`)).page.totalElements, 21);
  const metrics = await data(`/test-runs/${id}/evaluator-metrics`);
  assert.equal(metrics.truePositive + metrics.trueNegative + metrics.falsePositive + metrics.falseNegative, 21);
});

test('a run keeps its snapshot after the test case is deleted', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-10-01T00:00:00Z') });
  const { id } = await send(202, 'POST', '/test-runs', { body: runRequest(101) });
  await send(204, 'DELETE', '/test-cases/4301');
  t.mock.timers.tick(60_000);
  assert.equal((await data(`/test-runs/${id}/results`)).page.totalElements, 21);
});

test('fixed in-progress runs do not move with time', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2030-01-01T00:00:00Z') });
  assert.equal((await data('/test-runs/9101')).status, 'QUEUED');
  assert.equal((await data('/test-runs/9103')).progress.processedTestCaseCount, 12);
});

test('partial qualityGatePolicy fills metric defaults on finish and matches equivalent idempotency key', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-10-01T00:00:00Z') });
  const { queuedMs, preparingMs, runningMs } = demo.timeline;
  const created = await send(202, 'POST', '/test-runs', {
    headers: { 'Idempotency-Key': 'partial-policy-1' },
    body: runRequest(101, {
      qualityGatePolicy: {
        executionSuccessRate: { threshold: 0.9 },
        responseReceiptRate: { gating: true },
      },
    }),
  });
  const equivalent = await send(202, 'POST', '/test-runs', {
    headers: { 'Idempotency-Key': 'partial-policy-1' },
    body: runRequest(101, {
      qualityGatePolicy: {
        assertionPassRate: { gating: true, threshold: 0.95 },
        executionSuccessRate: { gating: true, threshold: 0.9 },
        responseReceiptRate: { gating: true, threshold: 0.95 },
      },
    }),
  });
  assert.equal(equivalent.id, created.id);

  t.mock.timers.tick(queuedMs + preparingMs + runningMs);
  const finished = await data(`/test-runs/${created.id}`);
  assert.deepEqual(finished.qualityGate.metrics.assertionPassRate.gating, true);
  assert.deepEqual(finished.qualityGate.metrics.assertionPassRate.threshold, 0.95);
  assert.deepEqual(finished.qualityGate.metrics.executionSuccessRate.threshold, 0.9);
  assert.deepEqual(finished.qualityGate.metrics.responseReceiptRate.gating, true);
  assert.deepEqual(finished.qualityGate.metrics.responseReceiptRate.threshold, 0.95);
});
