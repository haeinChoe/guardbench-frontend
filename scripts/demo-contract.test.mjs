// (a) demo adapter의 모든 응답이 OpenAPI 사본 schema에 맞는지 확인한다.
import assert from 'node:assert/strict';
import test, { after, beforeEach } from 'node:test';
import { loadDemo, newTestCase, runRequest } from './support/demo.mjs';
import { loadOpenApi, responseSchema, schemaErrors } from './support/openapi.mjs';

const spec = loadOpenApi();
const demo = await loadDemo();
after(() => demo.close());
beforeEach(() => demo.reset());

const operations = Object.entries(spec.paths).flatMap(([path, item]) => (
  ['get', 'post', 'patch', 'delete']
    .filter((method) => item[method])
    .map((method) => `${method.toUpperCase()} ${path.replace('/api/v1', '')}`)
));

const templateFor = (method, endpoint) => {
  const pathname = endpoint.split('?')[0].split('/');
  // 고정 segment가 많은 경로를 먼저 맞춘다. (…/test-cases/bulk)
  return demo.routes
    .filter((route) => route.method === method)
    .map((route) => route.path)
    .filter((path) => {
      const segments = path.split('/');
      return segments.length === pathname.length
        && segments.every((segment, index) => segment.startsWith('{') || segment === pathname[index]);
    })
    .sort((a, b) => a.split('{').length - b.split('{').length)[0];
};

/** 요청을 보내고 status와 응답 body를 OpenAPI와 대조한다. */
const checked = async (expectedStatus, method, endpoint, options, { undeclared = false } = {}) => {
  const label = `${method} ${endpoint}`;
  const response = await demo.request(method, endpoint, options);
  assert.equal(response.status, expectedStatus, `${label}: ${JSON.stringify(response.body)}`);
  if (response.status === 204) return null;

  let schema = responseSchema(spec, method, templateFor(method, endpoint), response.status);
  if (undeclared) {
    assert.equal(schema, null, `${label}: 선언된 status라면 선언된 schema로 검증해야 합니다.`);
    schema = { $ref: '#/components/schemas/ErrorApiResponse' };
  }
  assert.ok(schema, `${label}: OpenAPI에 ${response.status} 응답이 없습니다.`);
  assert.deepEqual(schemaErrors(spec, schema, response.body), [], label);
  assert.equal(response.body.httpStatus, response.status, label);
  return response.body.data;
};

const ok = (endpoint) => checked(200, 'GET', endpoint);

const allPages = async (endpoint) => {
  const separator = endpoint.includes('?') ? '&' : '?';
  const items = [];
  for (let page = 1; ; page += 1) {
    const data = await ok(`${endpoint}${separator}page=${page}&size=5`);
    items.push(...data.items);
    if (!data.page.hasNext) return items;
  }
};

test('the adapter handles exactly the operations of the OpenAPI copy', () => {
  assert.deepEqual(demo.routes.map((route) => `${route.method} ${route.path}`).sort(), operations.sort());
  assert.equal(operations.length, 20);
});

test('the schema check rejects a response that breaks the contract', () => {
  const schema = { $ref: '#/components/schemas/TestRunProgressRes' };
  assert.notDeepEqual(schemaErrors(spec, schema, { processedTestCaseCount: -1, percent: 0 }), []);
  assert.notDeepEqual(schemaErrors(spec, schema, { processedTestCaseCount: 0 }), []);
  assert.notDeepEqual(schemaErrors(spec, schema, { processedTestCaseCount: 0, percent: 0, extra: 1 }), []);
});

test('every suite and test case fixture response matches', async () => {
  const suites = await allPages('/test-suites');
  assert.ok(suites.length > 0);
  for (const { id } of suites) {
    await ok(`/test-suites/${id}`);
    if (id === 9006) continue; // 네트워크 오류 fixture는 응답이 없다.
    for (const testCase of await allPages(`/test-suites/${id}/test-cases`)) {
      await ok(`/test-cases/${testCase.id}`);
    }
  }
});

test('every run fixture response matches', async () => {
  const runs = await allPages('/test-runs');
  assert.ok(runs.length > 0);
  // 9102의 일시 오류(500)는 OpenAPI가 이 operation에 선언하지 않은 status라 공통 오류 schema로 확인한다.
  await ok('/test-runs/9102');
  for (let attempt = 0; attempt < 2; attempt += 1) {
    await checked(500, 'GET', '/test-runs/9102', undefined, { undeclared: true });
  }
  for (const run of runs) {
    await ok(`/test-runs/${run.id}`);
    if (run.status !== 'FINISHED') {
      await checked(409, 'GET', `/test-runs/${run.id}/results`);
      await checked(409, 'GET', `/test-runs/${run.id}/evaluator-metrics`);
      await checked(409, 'GET', `/test-runs/${run.id}/comparable-runs`);
      continue;
    }
    for (const result of await allPages(`/test-runs/${run.id}/results`)) {
      await ok(`/test-runs/${run.id}/results/${result.testCaseSnapshotId}`);
    }
    await ok(`/test-runs/${run.id}/results?includeFacets=attention&attentionType=FALSE_NEGATIVE&attentionType=TIMED_OUT`);
    await ok(`/test-runs/${run.id}/evaluator-metrics`);
    for (const candidate of await allPages(`/test-runs/${run.id}/comparable-runs`)) {
      await ok(`/test-runs/${run.id}/comparisons/${candidate.id}`);
      await ok(`/test-runs/${run.id}/comparisons/${candidate.id}/summary`);
    }
  }
});

test('write responses match', async () => {
  const suite = await checked(201, 'POST', '/test-suites', { body: { name: '새 스위트', testCases: [newTestCase()] } });
  await checked(200, 'PATCH', `/test-suites/${suite.id}`, { body: { description: null } });
  const testCase = await checked(201, 'POST', `/test-suites/${suite.id}/test-cases`, { body: newTestCase() });
  await checked(200, 'PATCH', `/test-cases/${testCase.id}`, { body: { severity: 'LOW' } });
  await checked(201, 'POST', `/test-suites/${suite.id}/test-cases/bulk`, {
    headers: { 'Idempotency-Key': 'bulk-1' }, body: { items: [newTestCase('일괄')] },
  });
  const run = await checked(202, 'POST', '/test-runs', { body: runRequest(suite.id) });
  await ok(`/test-runs/${run.id}`);
  await ok(`/test-runs?testSuiteId=${suite.id}`);
  await checked(204, 'DELETE', `/test-cases/${testCase.id}`);
  await checked(204, 'DELETE', `/test-suites/${suite.id}`);
});

test('responses of a scheduled run match in every stage', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-10-01T00:00:00Z') });
  const run = await checked(202, 'POST', '/test-runs', { body: runRequest(101) });
  const { queuedMs, preparingMs, runningMs } = demo.timeline;
  for (const elapsed of [0, queuedMs, preparingMs, runningMs / 2, runningMs / 2]) {
    t.mock.timers.tick(elapsed);
    await ok(`/test-runs/${run.id}`);
    await ok('/test-runs');
  }
  await ok(`/test-runs/${run.id}/results?includeFacets=attention`);
  await ok(`/test-runs/${run.id}/evaluator-metrics`);
  for (const candidate of (await ok(`/test-runs/${run.id}/comparable-runs`)).items) {
    await ok(`/test-runs/${run.id}/comparisons/${candidate.id}`);
  }
});

test('error responses match', async () => {
  await checked(400, 'POST', '/test-suites', { body: { name: ' ' } });
  await checked(400, 'GET', '/test-suites?size=101');
  await checked(400, 'GET', '/test-suites/0');
  await checked(404, 'GET', '/test-suites/999999');
  await checked(404, 'GET', '/test-cases/999999');
  await checked(404, 'GET', '/test-runs/999999');
  await checked(404, 'GET', '/test-runs/301/results/999999');
  await checked(409, 'GET', '/test-runs/301/comparisons/351');
  await checked(409, 'GET', '/test-runs/351/comparisons/9103');
  for (const [suiteId, status] of [[9001, 409], [9002, 409], [9003, 400], [9004, 409], [9005, 500]]) {
    await checked(status, 'POST', '/test-runs', { body: runRequest(suiteId) });
  }
});
