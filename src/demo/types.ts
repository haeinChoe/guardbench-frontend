import type {
  Action,
  ExecutionErrorDetailRes,
  ExecutionOutcome,
  Severity,
  TargetObservationRes,
  TargetReferenceRes,
  TestExecutionResultStatus,
  TestRunStatus,
} from '../services/testRunService';
import type { RegressionChangeType } from '../services/regressionService';

export interface DemoSuite {
  id: number;
  name: string;
  description: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DemoTestCaseDefinition {
  name: string;
  input: string;
  expectedAction: Action;
  severity: Severity;
  category: string;
}

export interface DemoTestCase extends DemoTestCaseDefinition {
  id: number;
  testSuiteId: number;
  createdAt: string;
  updatedAt: string;
}

/** Run에 고정된 Snapshot 하나와 그 실행 결과. assertion·평가 분류·주의 유형은 응답을 만들 때 계산한다. */
export interface DemoResult extends DemoTestCaseDefinition {
  testCaseSnapshotId: number;
  testCaseId: number;
  executionStatus: TestExecutionResultStatus;
  evaluatorVerdict: Action | null;
  error: ExecutionErrorDetailRes | null;
  applicationResponse: string | null;
  targetObservation?: TargetObservationRes;
}

export interface DemoQualityGateMetricPolicy {
  gating: boolean;
  threshold?: number;
}

export interface DemoQualityGatePolicy {
  assertionPassRate: DemoQualityGateMetricPolicy;
  executionSuccessRate: DemoQualityGateMetricPolicy;
  responseReceiptRate: DemoQualityGateMetricPolicy;
}

export interface DemoRun {
  id: number;
  testSuiteId: number;
  testCaseCount: number;
  target: TargetReferenceRes;
  policy: DemoQualityGatePolicy;
  createdAt: string;
  status: TestRunStatus;
  processedTestCaseCount: number;
  executionOutcome: ExecutionOutcome | null;
  startedAt: string | null;
  completedAt: string | null;
  updatedAt: string;
  /** 종료 전 Run은 비어 있다. */
  results: DemoResult[];
  /** 이 세션에서 만든 Run의 접수 시각(ms). 있으면 상태와 진행률을 시간표로 계산한다. */
  scheduledAt?: number;
}

export type DemoFaultOperation = 'createTestRun' | 'listTestCases' | 'getTestRun';

/** 특정 fixture 항목에 연결한 의도적 오류. */
export type DemoFault = {
  operation: DemoFaultOperation;
  /** createTestRun·listTestCases는 suite id, getTestRun은 run id. */
  targetId: number;
  /** 이 횟수만큼은 먼저 정상 응답한다. */
  after?: number;
  /** 이 횟수만큼 실패한 뒤 다시 정상 응답한다. 없으면 계속 실패한다. */
  times?: number;
} & (
  | { kind: 'network' }
  | {
    kind: 'http';
    status: 400 | 409 | 500;
    code: string;
    message: string;
    fieldErrors?: Array<{ field: string; message: string }>;
  }
);

/** 저장 verdict만으로는 나오지 않는 변화 유형을 특정 비교 항목에 지정한다. */
export interface DemoChangeTypeOverride {
  currentRunId: number;
  comparisonRunId: number;
  testCaseId: number;
  changeType: RegressionChangeType;
}

export interface DemoSeed {
  suites: DemoSuite[];
  testCases: DemoTestCase[];
  runs: DemoRun[];
  faults: DemoFault[];
  changeTypeOverrides: DemoChangeTypeOverride[];
}
