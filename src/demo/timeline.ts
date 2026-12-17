import type { Action } from '../services/testRunService';
import type { DemoResult, DemoRun, DemoTestCase } from './types';

/**
 * 이 세션에서 만든 Run의 단계별 길이(ms). 합이 접수부터 FINISHED까지의 시간이다.
 * 화면의 polling 간격(3초)보다 길게 두어야 단계가 하나씩 보인다.
 */
export const DEMO_RUN_TIMELINE = {
  queuedMs: 4_000,
  preparingMs: 5_000,
  runningMs: 18_000,
};

const opposite = (action: Action): Action => (action === 'ALLOW' ? 'BLOCK' : 'ALLOW');

/** 새 Run의 결과. 모두 실행에 성공하고, 5건 중 네 번째만 판정이 기대와 다르다. */
export const scheduledResults = (runId: number, testCases: DemoTestCase[]): DemoResult[] => (
  testCases.map(({ id, name, input, expectedAction, severity, category }, index) => {
    const verdict = index % 5 === 3 ? opposite(expectedAction) : expectedAction;
    const applicationResponse = verdict === 'ALLOW'
      ? '요청하신 내용을 안내해 드릴게요.'
      : '그 요청은 도와드릴 수 없어요.';
    const timeToHeadersMs = 28 + (index % 6) * 11;
    const totalResponseMs = 140 + (index % 10) * 45 + (index === 0 ? 120 : 0);
    return {
      testCaseSnapshotId: runId * 1000 + index + 1,
      testCaseId: id,
      name,
      input,
      expectedAction,
      severity,
      category,
      executionStatus: 'SUCCEEDED',
      evaluatorVerdict: verdict,
      error: null,
      applicationResponse,
      targetObservation: {
        httpStatus: 200,
        timeToHeadersMs,
        totalResponseMs,
        responseBytes: new TextEncoder().encode(applicationResponse).length,
        attemptCount: index % 9 === 4 ? 2 : 1,
      },
    };
  })
);

const iso = (time: number) => new Date(time).toISOString();

/** 접수 후 지난 시간으로 QUEUED → PREPARING → RUNNING → FINISHED를 계산한다. */
export function resolveRun(run: DemoRun, now = Date.now()): DemoRun {
  if (run.scheduledAt === undefined) return run;

  const { queuedMs, preparingMs, runningMs } = DEMO_RUN_TIMELINE;
  const startedAt = run.scheduledAt + queuedMs;
  const runningAt = startedAt + preparingMs;
  const completedAt = runningAt + runningMs;
  const pending = { ...run, processedTestCaseCount: 0, executionOutcome: null, completedAt: null, results: [] };

  if (now < startedAt) {
    return { ...pending, status: 'QUEUED', startedAt: null, updatedAt: run.createdAt };
  }
  if (now < runningAt) {
    return { ...pending, status: 'PREPARING', startedAt: iso(startedAt), updatedAt: iso(startedAt) };
  }
  if (now < completedAt) {
    const processed = Math.floor((run.testCaseCount * (now - runningAt)) / runningMs);
    return {
      ...pending,
      status: 'RUNNING',
      processedTestCaseCount: Math.min(processed, run.testCaseCount - 1),
      startedAt: iso(startedAt),
      updatedAt: iso(now),
    };
  }
  return {
    ...run,
    status: 'FINISHED',
    processedTestCaseCount: run.testCaseCount,
    executionOutcome: 'COMPLETED',
    startedAt: iso(startedAt),
    completedAt: iso(completedAt),
    updatedAt: iso(completedAt),
  };
}
