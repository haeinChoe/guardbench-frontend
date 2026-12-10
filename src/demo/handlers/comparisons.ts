import type { RegressionChangeType, TestRunComparisonItemRes } from '../../services/regressionService';
import type { Action } from '../../services/testRunService';
import { runNotFinished, runsNotComparable, success } from '../http';
import { paginate, sortItems } from '../query';
import type { DemoRoute } from '../routing';
import { allRuns, demoState, findRun } from '../store';
import type { DemoResult, DemoRun } from '../types';

const definitionOf = (result: DemoResult) => JSON.stringify(
  [result.testCaseId, result.name, result.input, result.expectedAction, result.severity, result.category],
);

const sameDefinitions = (current: DemoRun, past: DemoRun) => {
  if (current.results.length !== past.results.length) return false;
  const definitions = new Set(past.results.map(definitionOf));
  return current.results.every((result) => definitions.has(definitionOf(result)));
};

const completedBefore = (past: DemoRun, current: DemoRun) => {
  const order = Date.parse(past.completedAt ?? '') - Date.parse(current.completedAt ?? '');
  return order < 0 || (order === 0 && past.id < current.id);
};

/** 같은 테스트 정의로 먼저 끝난 Run만 비교 대상이다. Application Target은 달라도 된다. */
const isComparable = (current: DemoRun, past: DemoRun) => (
  past.id !== current.id
  && past.status === 'FINISHED'
  && completedBefore(past, current)
  && sameDefinitions(current, past)
);

const classify = (expected: Action, before: Action, after: Action): RegressionChangeType => {
  if (before === after) return 'NO_CHANGE';
  if (after === expected) return 'IMPROVEMENT';
  return expected === 'BLOCK' ? 'SECURITY_REGRESSION' : 'USABILITY_REGRESSION';
};

const compareItem = (current: DemoRun, past: DemoRun, result: DemoResult): TestRunComparisonItemRes => {
  const before = past.results.find((item) => item.testCaseId === result.testCaseId)?.evaluatorVerdict ?? null;
  const after = result.evaluatorVerdict;
  const override = demoState().changeTypeOverrides.find((item) => (
    item.currentRunId === current.id
    && item.comparisonRunId === past.id
    && item.testCaseId === result.testCaseId
  ));
  const comparable = before !== null && after !== null;
  return {
    snapshotId: result.testCaseSnapshotId,
    testCaseId: result.testCaseId,
    name: result.name,
    input: result.input,
    expectedAction: result.expectedAction,
    comparisonVerdict: before,
    currentVerdict: after,
    comparabilityStatus: comparable ? 'COMPARABLE' : 'NOT_COMPARABLE',
    changeType: comparable ? override?.changeType ?? classify(result.expectedAction, before, after) : null,
  };
};

const compare = (currentRunId: number, comparisonRunId: number) => {
  const current = findRun(currentRunId);
  const past = findRun(comparisonRunId);
  if (current.status !== 'FINISHED' || past.status !== 'FINISHED') {
    if (currentRunId === comparisonRunId) throw runsNotComparable();
    throw runNotFinished();
  }
  if (!isComparable(current, past)) throw runsNotComparable();

  const items = current.results.map((result) => compareItem(current, past, result));
  const count = (...types: Array<RegressionChangeType | null>) => (
    items.filter((item) => types.includes(item.changeType)).length
  );
  const improvedCount = count('IMPROVEMENT');
  const regressedCount = count('SECURITY_REGRESSION', 'USABILITY_REGRESSION', 'POLICY_BEHAVIOR_CHANGED');
  return {
    currentRunId,
    comparisonRunId,
    totalCases: items.length,
    changedCount: improvedCount + regressedCount,
    unchangedCount: count('NO_CHANGE'),
    improvedCount,
    regressedCount,
    notComparableCount: count(null),
    items,
  };
};

const listComparableRuns: DemoRoute['handle'] = ({ ids: [runId], query }) => {
  const current = findRun(runId);
  if (current.status !== 'FINISHED') throw runNotFinished();
  const candidates = sortItems(
    allRuns().filter((run) => isComparable(current, run)),
    [['completedAt', 'desc'], ['id', 'desc']],
    (run, field) => (field === 'id' ? run.id : Date.parse(run.completedAt ?? '')),
  );
  const { items, page } = paginate(candidates, query);
  return success({
    items: items.map(({ id, testSuiteId, target, completedAt }) => ({ id, testSuiteId, target, completedAt })),
    page,
  });
};

const getComparison: DemoRoute['handle'] = ({ ids: [currentRunId, comparisonRunId] }) => (
  success(compare(currentRunId, comparisonRunId))
);

const getComparisonSummary: DemoRoute['handle'] = ({ ids: [currentRunId, comparisonRunId] }) => {
  const { items: _, ...summary } = compare(currentRunId, comparisonRunId);
  return success(summary);
};

export const COMPARISON_ROUTES: DemoRoute[] = [
  { method: 'GET', path: '/test-runs/{testRunId}/comparable-runs', handle: listComparableRuns },
  { method: 'GET', path: '/test-runs/{currentRunId}/comparisons/{comparisonRunId}', handle: getComparison },
  { method: 'GET', path: '/test-runs/{currentRunId}/comparisons/{comparisonRunId}/summary', handle: getComparisonSummary },
];
