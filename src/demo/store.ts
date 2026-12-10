import type { BulkCreateTestCasesResponse } from '../services/testCaseService';
import { createDemoSeed } from './fixtures';
import { DemoHttpError, runNotFound, suiteNotFound, testCaseNotFound } from './http';
import { resolveRun } from './timeline';
import type { DemoFault, DemoFaultOperation, DemoSeed } from './types';

// 세션 메모리 상태. 같은 탭에서는 쓰기 결과가 남고, 새로고침하면 fixture로 돌아간다.

export interface DemoState extends DemoSeed {
  /** suite·TestCase·Run이 함께 쓰는 id. 삭제한 id를 다시 쓰지 않는다. */
  lastId: number;
  runKeys: Map<string, { fingerprint: string; runId: number }>;
  bulkKeys: Map<string, { fingerprint: string; response: BulkCreateTestCasesResponse }>;
  /** 오류가 연결된 요청이 지금까지 온 횟수. */
  faultRequests: Map<DemoFault, number>;
}

const createState = (): DemoState => {
  const seed = createDemoSeed();
  const ids = [...seed.suites, ...seed.testCases, ...seed.runs].map((item) => item.id);
  return {
    ...seed,
    lastId: Math.max(0, ...ids),
    runKeys: new Map(),
    bulkKeys: new Map(),
    faultRequests: new Map(),
  };
};

let state: DemoState | null = null;

export const demoState = (): DemoState => {
  state ??= createState();
  return state;
};

export const resetDemoState = () => { state = null; };

export const nextId = () => {
  demoState().lastId += 1;
  return demoState().lastId;
};

export const findSuite = (id: number) => {
  const suite = demoState().suites.find((item) => item.id === id);
  if (!suite) throw suiteNotFound();
  return suite;
};

export const findTestCase = (id: number) => {
  const testCase = demoState().testCases.find((item) => item.id === id);
  if (!testCase) throw testCaseNotFound();
  return testCase;
};

export const casesOf = (suiteId: number) => demoState().testCases.filter((item) => item.testSuiteId === suiteId);

/** 지금 시각의 Run 상태. */
export const findRun = (id: number) => {
  const run = demoState().runs.find((item) => item.id === id);
  if (!run) throw runNotFound();
  return resolveRun(run);
};

export const allRuns = () => demoState().runs.map((run) => resolveRun(run));

/** 이 요청에 연결된 의도적 오류가 남아 있으면 던진다. 네트워크 오류는 fetch처럼 TypeError다. */
export const throwFault = (operation: DemoFaultOperation, targetId: number) => {
  const fault = demoState().faults.find((item) => item.operation === operation && item.targetId === targetId);
  if (!fault) return;
  const earlier = demoState().faultRequests.get(fault) ?? 0;
  demoState().faultRequests.set(fault, earlier + 1);
  const after = fault.after ?? 0;
  if (earlier < after || (fault.times !== undefined && earlier >= after + fault.times)) return;
  if (fault.kind === 'network') throw new TypeError('demo 네트워크 오류: Failed to fetch');
  throw new DemoHttpError(fault.status, fault.code, fault.message, fault.fieldErrors);
};
