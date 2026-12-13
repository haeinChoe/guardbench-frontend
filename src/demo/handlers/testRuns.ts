import { ACTIONS, SEVERITIES, asObject, idempotencyKey, parseBody, requiredText } from '../body';
import { idempotencyConflict, resultNotFound, runNotFinished, success, validationError, DemoHttpError } from '../http';
import {
  containsText,
  enumListParam,
  enumParam,
  idParam,
  paginate,
  sortItems,
  sortParam,
  textParam,
  withinCreated,
  type Sort,
} from '../query';
import type { DemoRoute } from '../routing';
import { allRuns, casesOf, demoState, findRun, findSuite, nextId, throwFault } from '../store';
import { scheduledResults } from '../timeline';
import type { DemoQualityGateMetricPolicy, DemoQualityGatePolicy, DemoRun } from '../types';
import {
  evaluatorMetricsOf,
  qualityGateOf,
  targetObservationSummaryOf,
  toResultDetail,
  toResultItem,
} from '../verdicts';
import { SEVERITY_RANK } from './testCases';

const RUN_STATUSES = ['QUEUED', 'PREPARING', 'RUNNING', 'FINISHED'] as const;
const OUTCOMES = ['COMPLETED', 'ERROR', 'INCOMPLETE'] as const;
const GATE_STATUSES = ['PASS', 'FAIL', 'NOT_EVALUATED'] as const;
const EXECUTION_STATUSES = ['SUCCEEDED', 'FAILED', 'TIMED_OUT', 'NOT_STARTED'] as const;
const ASSERTION_STATUSES = ['PASS', 'FAIL'] as const;
const EVALUATION_OUTCOMES = ['TRUE_POSITIVE', 'TRUE_NEGATIVE', 'FALSE_POSITIVE', 'FALSE_NEGATIVE'] as const;
/** 배열 순서가 주의 유형의 정렬 우선순위다. */
const ATTENTION_TYPES = ['FALSE_NEGATIVE', 'EXECUTION_FAILED', 'TIMED_OUT', 'FALSE_POSITIVE', 'NOT_STARTED'] as const;

const progressOf = (run: DemoRun) => ({
  processedTestCaseCount: run.processedTestCaseCount,
  percent: Math.round((run.processedTestCaseCount / run.testCaseCount) * 10_000) / 100,
});

const toListItem = (run: DemoRun) => {
  const gate = qualityGateOf(run);
  return {
    id: run.id,
    testSuiteId: run.testSuiteId,
    status: run.status,
    testCaseCount: run.testCaseCount,
    progress: progressOf(run),
    executionOutcome: run.executionOutcome,
    qualityGateStatus: gate?.status ?? null,
    qualityGateMetrics: gate?.metrics ?? null,
    createdAt: run.createdAt,
    startedAt: run.startedAt,
    completedAt: run.completedAt,
    updatedAt: run.updatedAt,
  };
};

const toDetail = (run: DemoRun) => {
  const { qualityGateStatus: _status, qualityGateMetrics: _metrics, ...item } = toListItem(run);
  return {
    ...item,
    target: run.target,
    qualityGate: qualityGateOf(run),
    targetObservationSummary: targetObservationSummaryOf(run),
  };
};

const toCreated = ({ id, testSuiteId, status, testCaseCount, target, createdAt }: DemoRun) => ({
  id, testSuiteId, status, testCaseCount, target, createdAt,
});

const sortValue = (run: DemoRun, field: string) => {
  if (field === 'testCaseCount') return run.testCaseCount;
  if (field === 'id') return run.id;
  const time = run[field as 'createdAt' | 'startedAt' | 'completedAt' | 'updatedAt'];
  return time === null ? null : Date.parse(time);
};

const listRuns: DemoRoute['handle'] = ({ query }) => {
  const suiteId = idParam(query, 'testSuiteId');
  const statuses = enumListParam(query, 'status', RUN_STATUSES);
  const outcomes = enumListParam(query, 'executionOutcome', OUTCOMES);
  const gates = enumListParam(query, 'qualityGateStatus', GATE_STATUSES);
  const requested = sortParam(query, ['createdAt', 'startedAt', 'completedAt', 'updatedAt', 'testCaseCount', 'id']);
  const sorts: Sort[] = requested.length ? [...requested] : [['createdAt', 'desc']];
  if (!sorts.some(([field]) => field === 'id')) sorts.push(['id', 'desc']);

  const matches = allRuns().filter((run) => {
    const gate = qualityGateOf(run)?.status;
    return (suiteId === undefined || run.testSuiteId === suiteId)
      && (statuses.length === 0 || statuses.includes(run.status))
      && (outcomes.length === 0 || (run.executionOutcome !== null && outcomes.includes(run.executionOutcome)))
      && (gates.length === 0 || (gate !== undefined && gates.includes(gate)))
      && withinCreated(run.createdAt, query);
  });
  const { items, page } = paginate(sortItems(matches, sorts, sortValue), query);
  return success({ items: items.map(toListItem), page });
};

const rate = (value: unknown, field: string) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || !(value >= 0 && value <= 1)) {
    throw validationError(field, '0 이상 1 이하의 숫자여야 합니다.');
  }
  return value;
};

const DEFAULT_METRIC_THRESHOLD = 0.95;

const metricPolicy = (
  value: unknown,
  field: string,
  defaultGating: boolean,
): DemoQualityGateMetricPolicy => {
  if (value === undefined || value === null) {
    return defaultGating
      ? { gating: true, threshold: DEFAULT_METRIC_THRESHOLD }
      : { gating: false };
  }
  const object = asObject(value, field, ['gating', 'threshold']);
  let gating = defaultGating;
  if (object.gating !== undefined && object.gating !== null) {
    if (typeof object.gating !== 'boolean') {
      throw validationError(`${field}.gating`, 'boolean이어야 합니다.');
    }
    gating = object.gating;
  }
  if (!gating) {
    if (object.threshold !== undefined && object.threshold !== null) {
      throw validationError(`${field}.threshold`, '반영하지 않는 지표에는 기준값을 둘 수 없습니다.');
    }
    return { gating: false };
  }
  if (object.threshold === undefined || object.threshold === null) {
    return { gating: true, threshold: DEFAULT_METRIC_THRESHOLD };
  }
  return { gating: true, threshold: rate(object.threshold, `${field}.threshold`) };
};

const parseRunRequest = (body: string | undefined) => {
  const request = parseBody(body, ['testSuiteId', 'target', 'qualityGatePolicy']);
  const testSuiteId = request.testSuiteId;
  if (typeof testSuiteId !== 'number' || !Number.isInteger(testSuiteId) || testSuiteId < 1) {
    throw validationError('testSuiteId', 'testSuiteId는 1 이상의 정수여야 합니다.');
  }
  const target = asObject(request.target, 'target', ['type', 'identifier', 'revision', 'model']);
  if (target.type !== 'HTTP_ENDPOINT') throw validationError('target.type', 'HTTP_ENDPOINT만 지원합니다.');
  const identifier = requiredText(target.identifier, 'target.identifier');
  if (!/^https?:\/\/.+/.test(identifier)) {
    throw validationError('target.identifier', 'http 또는 https URL이어야 합니다.');
  }
  const revision = target.revision === undefined ? null : requiredText(target.revision, 'target.revision');
  const model = requiredText(target.model, 'target.model');

  let policy: DemoQualityGatePolicy = {
    assertionPassRate: { gating: true, threshold: DEFAULT_METRIC_THRESHOLD },
    executionSuccessRate: { gating: true, threshold: DEFAULT_METRIC_THRESHOLD },
    responseReceiptRate: { gating: false },
  };
  if (request.qualityGatePolicy !== undefined && request.qualityGatePolicy !== null) {
    const value = asObject(
      request.qualityGatePolicy,
      'qualityGatePolicy',
      ['assertionPassRate', 'executionSuccessRate', 'responseReceiptRate'],
    );
    policy = {
      assertionPassRate: metricPolicy(value.assertionPassRate, 'qualityGatePolicy.assertionPassRate', true),
      executionSuccessRate: metricPolicy(value.executionSuccessRate, 'qualityGatePolicy.executionSuccessRate', true),
      responseReceiptRate: metricPolicy(value.responseReceiptRate, 'qualityGatePolicy.responseReceiptRate', false),
    };
    if (
      !policy.assertionPassRate.gating
      && !policy.executionSuccessRate.gating
      && !policy.responseReceiptRate.gating
    ) {
      throw validationError('qualityGatePolicy', '최소 1개 이상의 지표를 판정에 반영해야 합니다.');
    }
  }
  return { testSuiteId, target: { type: 'HTTP_ENDPOINT' as const, identifier, revision, model }, policy };
};

const createRun: DemoRoute['handle'] = ({ body, headers }) => {
  const key = idempotencyKey(headers, false);
  const request = parseRunRequest(body);
  const accepted = (run: DemoRun) => success(toCreated(run), 202, `/api/v1/test-runs/${run.id}`);
  throwFault('createTestRun', request.testSuiteId);

  const fingerprint = JSON.stringify(request);
  const previous = key === null ? undefined : demoState().runKeys.get(key);
  if (previous) {
    if (previous.fingerprint !== fingerprint) throw idempotencyConflict();
    return accepted(findRun(previous.runId));
  }

  findSuite(request.testSuiteId);
  const testCases = casesOf(request.testSuiteId);
  if (testCases.length === 0) {
    throw new DemoHttpError(409, 'TEST_SUITE_EMPTY', '실행 가능한 TestCase가 없습니다.');
  }
  const id = nextId();
  const now = Date.now();
  const createdAt = new Date(now).toISOString();
  const run: DemoRun = {
    id,
    ...request,
    testCaseCount: testCases.length,
    createdAt,
    status: 'QUEUED',
    processedTestCaseCount: 0,
    executionOutcome: null,
    startedAt: null,
    completedAt: null,
    updatedAt: createdAt,
    results: scheduledResults(id, testCases),
    scheduledAt: now,
  };
  demoState().runs.push(run);
  if (key !== null) demoState().runKeys.set(key, { fingerprint, runId: id });
  return accepted(findRun(id));
};

const getRun: DemoRoute['handle'] = ({ ids: [runId] }) => {
  throwFault('getTestRun', runId);
  return success(toDetail(findRun(runId)));
};

const findFinishedRun = (runId: number) => {
  const run = findRun(runId);
  if (run.status !== 'FINISHED') throw runNotFinished();
  return run;
};

const listResults: DemoRoute['handle'] = ({ ids: [runId], query }) => {
  const run = findFinishedRun(runId);
  const name = textParam(query, 'name');
  const input = textParam(query, 'input');
  const category = textParam(query, 'category');
  const expectedAction = enumParam(query, 'expectedAction', ACTIONS);
  const severity = enumParam(query, 'severity', SEVERITIES);
  const executionStatus = enumParam(query, 'executionStatus', EXECUTION_STATUSES);
  const assertionStatus = enumParam(query, 'assertionStatus', ASSERTION_STATUSES);
  const evaluationOutcome = enumParam(query, 'evaluationOutcome', EVALUATION_OUTCOMES);
  const attentionTypes = enumListParam(query, 'attentionType', ATTENTION_TYPES);
  const includeFacets = enumParam(query, 'includeFacets', ['attention'] as const);
  const requested = sortParam(query, ['name', 'category', 'severity', 'expectedAction', 'snapshotId']);

  // facet은 attentionType을 뺀 나머지 Filter를 기준으로 센다.
  const filtered = run.results.map(toResultItem).filter((item) => (
    containsText(item.name, name)
    && containsText(item.input, input)
    && (category === undefined || item.category === category)
    && (expectedAction === undefined || item.expectedAction === expectedAction)
    && (severity === undefined || item.severity === severity)
    && (executionStatus === undefined || item.executionStatus === executionStatus)
    && (assertionStatus === undefined || item.assertionStatus === assertionStatus)
    && (evaluationOutcome === undefined || item.evaluationOutcome === evaluationOutcome)
  ));
  const matches = attentionTypes.length === 0
    ? filtered
    : filtered.filter((item) => item.attentionType !== null && attentionTypes.includes(item.attentionType));

  let sorts: Sort[] = requested.length ? [...requested] : [['snapshotId', 'asc']];
  if (requested.length === 0 && attentionTypes.length > 0) {
    sorts = [['severity', 'desc'], ['attention', 'asc'], ['snapshotId', 'asc']];
  }
  if (!sorts.some(([field]) => field === 'snapshotId')) sorts.push(['snapshotId', 'asc']);
  const sorted = sortItems(matches, sorts, (item, field) => {
    if (field === 'name') return item.name;
    if (field === 'category') return item.category;
    if (field === 'expectedAction') return item.expectedAction;
    if (field === 'severity') return SEVERITY_RANK[item.severity];
    if (field === 'attention') return item.attentionType ? ATTENTION_TYPES.indexOf(item.attentionType) : null;
    return item.testCaseSnapshotId;
  });

  const counts = Object.fromEntries(ATTENTION_TYPES.map(
    (type) => [type, filtered.filter((item) => item.attentionType === type).length],
  ));
  const facets = includeFacets
    ? {
      allResults: filtered.length,
      attentionTotal: filtered.filter((item) => item.attentionType !== null).length,
      attentionTypes: counts,
    }
    : undefined;
  return success({ ...paginate(sorted, query), ...(facets ? { facets } : {}) });
};

const getResult: DemoRoute['handle'] = ({ ids: [runId, snapshotId] }) => {
  const result = findFinishedRun(runId).results.find((item) => item.testCaseSnapshotId === snapshotId);
  if (!result) throw resultNotFound();
  return success(toResultDetail(result));
};

const getEvaluatorMetrics: DemoRoute['handle'] = ({ ids: [runId] }) => (
  success(evaluatorMetricsOf(findFinishedRun(runId).results))
);

export const TEST_RUN_ROUTES: DemoRoute[] = [
  { method: 'GET', path: '/test-runs', handle: listRuns },
  { method: 'POST', path: '/test-runs', handle: createRun },
  { method: 'GET', path: '/test-runs/{testRunId}', handle: getRun },
  { method: 'GET', path: '/test-runs/{testRunId}/results', handle: listResults },
  { method: 'GET', path: '/test-runs/{testRunId}/results/{testCaseSnapshotId}', handle: getResult },
  { method: 'GET', path: '/test-runs/{testRunId}/evaluator-metrics', handle: getEvaluatorMetrics },
];
