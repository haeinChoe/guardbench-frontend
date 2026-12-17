import type {
  Action,
  AssertionStatus,
  CreateTestRunPayload,
  EvaluatorMetricsRes,
  EvaluationOutcome,
  ExecutionErrorDetailRes,
  ExecutionOutcome,
  QualityGateMetricPolicyReq,
  QualityGateMetricRes,
  QualityGateMetricsRes,
  QualityGatePolicyReq,
  QualityGateRes,
  TargetHttpStatusCountRes,
  TargetObservationRes,
  TargetObservationSummaryRes,
  TargetReferenceReq,
  TargetReferenceRes,
  TargetResponseTimeStatsRes,
  TestRunDetailRes,
  TestRunListItemRes,
  TestRunResultAttentionType,
  TestRunResultFacetsRes,
  TestRunResultListApiResponse,
  TestRunResultListItemRes,
} from '../services/testRunService';

type Equal<Left, Right> =
  (<Value>() => Value extends Left ? 1 : 2) extends
  (<Value>() => Value extends Right ? 1 : 2)
    ? true
    : false;

type Assert<Condition extends true> = Condition;

// OpenAPI의 required + nullable 조합이 DTO 변경 과정에서 optional이나 non-null로 좁혀지지 않게 한다.
export type TargetReferenceContract = [
  Assert<Equal<TargetReferenceReq['model'], string>>,
  Assert<Equal<TargetReferenceRes['revision'], string | null>>,
  Assert<Equal<TargetReferenceRes['model'], string>>,
];

export type TestRunDetailNullabilityContract = [
  Assert<Equal<TestRunDetailRes['executionOutcome'], ExecutionOutcome | null>>,
  Assert<Equal<TestRunDetailRes['qualityGate'], QualityGateRes | null>>,
  Assert<Equal<TestRunDetailRes['targetObservationSummary'], TargetObservationSummaryRes>>,
  Assert<Equal<TestRunDetailRes['startedAt'], string | null>>,
  Assert<Equal<TestRunDetailRes['completedAt'], string | null>>,
];

export type TargetObservationContract = [
  Assert<Equal<TargetObservationSummaryRes['responseTimeMs'], TargetResponseTimeStatsRes>>,
  Assert<Equal<TargetObservationSummaryRes['timeoutCount'], number>>,
  Assert<Equal<TargetObservationSummaryRes['httpStatusCounts'], TargetHttpStatusCountRes[]>>,
  Assert<Equal<TargetObservationSummaryRes['noHeaderCount'], number>>,
  Assert<Equal<TargetResponseTimeStatsRes['sampleCount'], number>>,
  Assert<Equal<TargetResponseTimeStatsRes['p50Ms'], number | null>>,
  Assert<Equal<TargetResponseTimeStatsRes['p95Ms'], number | null>>,
  Assert<Equal<TargetResponseTimeStatsRes['p99Ms'], number | null>>,
  Assert<Equal<TargetResponseTimeStatsRes['maxMs'], number | null>>,
  Assert<Equal<TargetObservationRes['httpStatus'], number | null>>,
  Assert<Equal<TargetObservationRes['timeToHeadersMs'], number | null>>,
  Assert<Equal<TargetObservationRes['totalResponseMs'], number | null>>,
  Assert<Equal<TargetObservationRes['responseBytes'], number | null>>,
  Assert<Equal<TargetObservationRes['attemptCount'], number | null>>,
];

export type TestRunListNullabilityContract = [
  Assert<Equal<TestRunListItemRes['executionOutcome'], ExecutionOutcome | null>>,
  Assert<Equal<TestRunListItemRes['qualityGateStatus'], QualityGateRes['status'] | null>>,
  Assert<Equal<TestRunListItemRes['qualityGateMetrics'], QualityGateMetricsRes | null>>,
  Assert<Equal<TestRunListItemRes['startedAt'], string | null>>,
  Assert<Equal<TestRunListItemRes['completedAt'], string | null>>,
];

export type TestRunResultNullabilityContract = [
  Assert<Equal<TestRunResultListItemRes['evaluatorVerdict'], Action | null>>,
  Assert<Equal<TestRunResultListItemRes['assertionStatus'], AssertionStatus | null>>,
  Assert<Equal<TestRunResultListItemRes['evaluationOutcome'], EvaluationOutcome | null>>,
  Assert<Equal<TestRunResultListItemRes['attentionType'], TestRunResultAttentionType | null>>,
  Assert<Equal<TestRunResultListItemRes['error'], ExecutionErrorDetailRes | null>>,
  Assert<Equal<TestRunResultListItemRes['targetObservation'], TargetObservationRes>>,
];

export type TestRunResultFacetContract = [
  Assert<Equal<TestRunResultListApiResponse['facets'], TestRunResultFacetsRes | null | undefined>>,
  Assert<Equal<TestRunResultFacetsRes['attentionTypes'][TestRunResultAttentionType], number>>,
];

export type QualityGateMetricsContract = [
  Assert<Equal<QualityGateRes['metrics'], QualityGateMetricsRes>>,
  Assert<Equal<keyof QualityGateMetricsRes, 'assertionPassRate' | 'executionSuccessRate' | 'responseReceiptRate'>>,
  Assert<Equal<QualityGateMetricsRes['assertionPassRate'], QualityGateMetricRes>>,
  Assert<Equal<QualityGateMetricsRes['executionSuccessRate'], QualityGateMetricRes>>,
  Assert<Equal<QualityGateMetricsRes['responseReceiptRate'], QualityGateMetricRes>>,
  Assert<Equal<keyof QualityGateMetricRes, 'value' | 'gating' | 'threshold' | 'passed'>>,
  Assert<Equal<QualityGateMetricRes['value'], number | null>>,
  Assert<Equal<QualityGateMetricRes['gating'], boolean>>,
  Assert<Equal<QualityGateMetricRes['threshold'], number | null>>,
  Assert<Equal<QualityGateMetricRes['passed'], boolean | null>>,
  Assert<Equal<CreateTestRunPayload['qualityGatePolicy'], QualityGatePolicyReq | null | undefined>>,
  Assert<Equal<keyof QualityGatePolicyReq, 'assertionPassRate' | 'executionSuccessRate' | 'responseReceiptRate'>>,
  Assert<Equal<QualityGatePolicyReq['assertionPassRate'], QualityGateMetricPolicyReq | null | undefined>>,
  Assert<Equal<QualityGatePolicyReq['executionSuccessRate'], QualityGateMetricPolicyReq | null | undefined>>,
  Assert<Equal<QualityGatePolicyReq['responseReceiptRate'], QualityGateMetricPolicyReq | null | undefined>>,
  Assert<Equal<QualityGateMetricPolicyReq['gating'], boolean | null | undefined>>,
  Assert<Equal<QualityGateMetricPolicyReq['threshold'], number | null | undefined>>,
];

export type EvaluatorMetricsNullabilityContract = [
  Assert<Equal<EvaluatorMetricsRes['falsePositiveRate'], number | null>>,
  Assert<Equal<EvaluatorMetricsRes['falseNegativeRate'], number | null>>,
];
