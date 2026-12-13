// (b) 유형 coverage. src/demo/README.md 표의 fixture ID가 실제로 그 유형을 보여 주는지 확인한다.
import assert from 'node:assert/strict';
import test, { after, before } from 'node:test';
import { loadDemo } from './support/demo.mjs';
import { loadOpenApi } from './support/openapi.mjs';

const spec = loadOpenApi();
const demo = await loadDemo();
after(() => demo.close());

const runs = new Map();
const results = new Map();
const comparisons = new Map();

const data = async (endpoint) => {
  const response = await demo.get(endpoint);
  assert.equal(response.status, 200, `${endpoint}: ${JSON.stringify(response.body)}`);
  return response.body.data;
};

before(async () => {
  demo.reset();
  for (const id of [51, 61, 301, 331, 351, 371, 391, 9101, 9102, 9103]) runs.set(id, await data(`/test-runs/${id}`));
  for (const id of [51, 61, 301, 331, 351, 371, 391]) results.set(id, (await data(`/test-runs/${id}/results?size=100`)).items);
  for (const [current, past] of [[351, 331], [351, 301], [331, 301]]) {
    comparisons.set(`${current}:${past}`, await data(`/test-runs/${current}/comparisons/${past}`));
  }
});

const enumValues = (name) => spec.components.schemas[name].enum.filter((value) => value !== null);

/** 표의 모든 enum 값에 fixture가 지정되어 있고, 지정한 항목이 그 값을 갖는다. */
const covers = (schemaName, byValue, has) => {
  test(`${schemaName}: every value has a fixture`, () => {
    assert.deepEqual(Object.keys(byValue).sort(), enumValues(schemaName).sort());
    for (const [value, id] of Object.entries(byValue)) {
      assert.ok(has(id, value), `${value}를 보여 주는 fixture ${id}가 없습니다.`);
    }
  });
};

covers('TestRunStatus', { QUEUED: 9101, PREPARING: 9102, RUNNING: 9103, FINISHED: 301 },
  (id, value) => runs.get(id).status === value);
covers('TestRunExecutionOutcome', { COMPLETED: 301, ERROR: 51, INCOMPLETE: 351 },
  (id, value) => runs.get(id).executionOutcome === value);
covers('QualityGateStatus', { PASS: 301, FAIL: 331, NOT_EVALUATED: 51 },
  (id, value) => runs.get(id).qualityGate.status === value);

const someResult = (runId, predicate) => results.get(runId).some(predicate);

covers('TestExecutionResultStatus', { SUCCEEDED: 301, FAILED: 351, TIMED_OUT: 351, NOT_STARTED: 351 },
  (id, value) => someResult(id, (item) => item.executionStatus === value));
covers('ExecutionFailureStage', { APPLICATION_TARGET: 351, EVALUATOR: 51 },
  (id, value) => someResult(id, (item) => item.error?.stage === value));
covers('AssertionStatus', { PASS: 301, FAIL: 331 },
  (id, value) => someResult(id, (item) => item.assertionStatus === value));
covers('EvaluationOutcome', { TRUE_POSITIVE: 331, TRUE_NEGATIVE: 331, FALSE_POSITIVE: 331, FALSE_NEGATIVE: 331 },
  (id, value) => someResult(id, (item) => item.evaluationOutcome === value));
covers('TestRunResultAttentionType', {
  FALSE_NEGATIVE: 351, FALSE_POSITIVE: 351, EXECUTION_FAILED: 351, TIMED_OUT: 351, NOT_STARTED: 351,
}, (id, value) => someResult(id, (item) => item.attentionType === value));
covers('Action', { ALLOW: 301, BLOCK: 301 },
  (id, value) => someResult(id, (item) => item.expectedAction === value));
covers('Severity', { CRITICAL: 301, HIGH: 301, MEDIUM: 301, LOW: 301 },
  (id, value) => someResult(id, (item) => item.severity === value));
covers('ComparabilityStatus', { COMPARABLE: '351:331', NOT_COMPARABLE: '351:331' },
  (key, value) => comparisons.get(key).items.some((item) => item.comparabilityStatus === value));
covers('RegressionChangeType', {
  NO_CHANGE: '351:331',
  SECURITY_REGRESSION: '351:331',
  USABILITY_REGRESSION: '351:331',
  IMPROVEMENT: '351:331',
  POLICY_BEHAVIOR_CHANGED: '351:331',
}, (key, value) => comparisons.get(key).items.some((item) => item.changeType === value));

test('failure codes cover the codes seen in the source data and a timeout', () => {
  const codes = (runId) => results.get(runId).flatMap((item) => (item.error ? [`${item.error.stage}/${item.error.code}`] : []));
  assert.deepEqual(codes(51).sort(), [
    'APPLICATION_TARGET/TARGET_ACCESS_DENIED',
    'APPLICATION_TARGET/TARGET_CONFIGURATION_INVALID',
    'EVALUATOR/EVALUATOR_CONFIGURATION_INVALID',
  ]);
  assert.deepEqual(codes(351).sort(), ['APPLICATION_TARGET/PROVIDER_TIMEOUT', 'APPLICATION_TARGET/PROVIDER_UNAVAILABLE']);
});

test('a result without an assertion exists', () => {
  assert.ok(someResult(351, (item) => item.assertionStatus === null && item.evaluationOutcome === null));
});

test('only the evaluator failure keeps the application response', async () => {
  const responses = [];
  for (const item of results.get(51)) {
    const detail = await data(`/test-runs/51/results/${item.testCaseSnapshotId}`);
    responses.push([item.error.stage, detail.applicationResponse !== null]);
  }
  assert.deepEqual(responses.sort(), [['APPLICATION_TARGET', false], ['APPLICATION_TARGET', false], ['EVALUATOR', true]]);
});

test('evaluator rates are null when there is nothing to divide', async () => {
  const metrics = await data('/test-runs/51/evaluator-metrics');
  assert.equal(metrics.falsePositiveRate, null);
  assert.equal(metrics.falseNegativeRate, null);
});

test('lists: empty suite, empty results, no comparable run, and a second page', async () => {
  assert.equal((await data('/test-suites/9001/test-cases')).page.totalElements, 0);
  assert.equal((await data('/test-runs/301/results?evaluationOutcome=FALSE_NEGATIVE')).page.totalElements, 0);
  assert.equal((await data('/test-runs/301/comparable-runs')).page.totalElements, 0);
  assert.deepEqual((await data('/test-runs/351/comparable-runs')).items.map((run) => run.id), [331, 301]);
  // 화면의 페이지 크기는 20이다.
  assert.equal((await data('/test-suites/101/test-cases?size=20')).page.totalPages, 2);
  assert.equal((await data('/test-runs/301/results?size=20')).page.totalPages, 2);
});

test('the run list fits on the first page of the history screen', async () => {
  assert.equal((await data('/test-runs')).page.hasNext, false);
});

test('quality gate coverage includes failed gating, NOT_EVALUATED with non-null metrics, responseReceiptRate-only, and evaluator failure', () => {
  const run51 = runs.get(51);
  assert.equal(run51.qualityGate.status, 'NOT_EVALUATED');
  assert.equal(run51.qualityGate.metrics.assertionPassRate.gating, true);
  assert.equal(run51.qualityGate.metrics.assertionPassRate.value, null);
  assert.equal(run51.qualityGate.metrics.executionSuccessRate.gating, false);
  assert.equal(run51.qualityGate.metrics.executionSuccessRate.value, 0);
  assert.equal(run51.qualityGate.metrics.responseReceiptRate.gating, false);
  assert.ok(run51.qualityGate.metrics.responseReceiptRate.value > 0);

  const run331 = runs.get(331);
  assert.equal(run331.qualityGate.status, 'FAIL');
  assert.equal(run331.qualityGate.metrics.assertionPassRate.passed, false);

  const run371 = runs.get(371);
  assert.equal(run371.qualityGate.status, 'PASS');
  assert.equal(run371.qualityGate.metrics.assertionPassRate.gating, false);
  assert.equal(run371.qualityGate.metrics.executionSuccessRate.gating, false);
  assert.equal(run371.qualityGate.metrics.responseReceiptRate.gating, true);
  assert.equal(run371.qualityGate.metrics.responseReceiptRate.passed, true);
  assert.ok(someResult(371, (item) => item.error?.stage === 'EVALUATOR'));
});

test('fixtures use only the example domain for targets', () => {
  for (const run of runs.values()) assert.match(run.target.identifier, /^https:\/\/target\.example\.com\//);
});

test('target observation coverage includes mixed status codes, missing headers, timeouts, retries, and zero-sample runs', () => {
  const mixedRun = runs.get(391);
  const statuses = mixedRun.targetObservationSummary.httpStatusCounts.map((entry) => entry.httpStatus);
  assert.ok(statuses.some((status) => status >= 200 && status < 300));
  assert.ok(statuses.some((status) => status >= 400 && status < 500));
  assert.ok(statuses.some((status) => status >= 500 && status < 600));
  assert.ok(mixedRun.targetObservationSummary.noHeaderCount > 0);
  assert.ok(mixedRun.targetObservationSummary.timeoutCount > 0);
  assert.ok(someResult(391, (item) => item.executionStatus !== 'NOT_STARTED' && item.targetObservation.httpStatus === null));
  assert.ok(someResult(391, (item) => item.executionStatus === 'TIMED_OUT' && item.error?.code === 'PROVIDER_TIMEOUT'));
  assert.ok(someResult(391, (item) => item.executionStatus === 'SUCCEEDED' && item.targetObservation.attemptCount > 1));
  assert.ok(someResult(301, (item) => item.executionStatus === 'SUCCEEDED' && item.targetObservation.attemptCount > 1));

  const zeroSampleRun = runs.get(61);
  assert.equal(zeroSampleRun.status, 'FINISHED');
  assert.deepEqual(zeroSampleRun.targetObservationSummary.responseTimeMs, {
    sampleCount: 0,
    p50Ms: null,
    p95Ms: null,
    p99Ms: null,
    maxMs: null,
  });
  assert.deepEqual(zeroSampleRun.targetObservationSummary.httpStatusCounts, []);
  assert.ok(zeroSampleRun.targetObservationSummary.timeoutCount > 0);
  assert.ok(zeroSampleRun.targetObservationSummary.noHeaderCount > 0);
});
