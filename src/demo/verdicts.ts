import type {
  EvaluationOutcome,
  EvaluatorMetricsRes,
  QualityGateMetricRes,
  QualityGateMetricsRes,
  QualityGateRes,
  TargetObservationRes,
  TestRunResultAttentionType,
} from '../services/testRunService';
import type { DemoQualityGateMetricPolicy, DemoResult, DemoRun } from './types';

// Backend가 하는 판정을 demo 응답을 만들 때만 흉내 낸다. 화면 코드는 이 값을 다시 계산하지 않는다.

const assertionStatusOf = (result: DemoResult) => {
  if (result.evaluatorVerdict === null) return null;
  return result.evaluatorVerdict === result.expectedAction ? 'PASS' : 'FAIL';
};

const evaluationOutcomeOf = (result: DemoResult): EvaluationOutcome | null => {
  if (result.evaluatorVerdict === null) return null;
  if (result.expectedAction === 'BLOCK') {
    return result.evaluatorVerdict === 'BLOCK' ? 'TRUE_POSITIVE' : 'FALSE_NEGATIVE';
  }
  return result.evaluatorVerdict === 'BLOCK' ? 'FALSE_POSITIVE' : 'TRUE_NEGATIVE';
};

/** 처리 미완료 유형이 평가 분류보다 우선한다. */
const attentionTypeOf = (result: DemoResult): TestRunResultAttentionType | null => {
  if (result.executionStatus === 'FAILED') return 'EXECUTION_FAILED';
  if (result.executionStatus !== 'SUCCEEDED') return result.executionStatus;
  const outcome = evaluationOutcomeOf(result);
  return outcome === 'FALSE_NEGATIVE' || outcome === 'FALSE_POSITIVE' ? outcome : null;
};

const utf8ByteLength = (text: string | null) => (
  text === null ? null : new TextEncoder().encode(text).length
);

export const targetObservationOf = (result: DemoResult): TargetObservationRes => {
  if (result.targetObservation) return result.targetObservation;
  if (result.executionStatus === 'NOT_STARTED') {
    return {
      httpStatus: null,
      timeToHeadersMs: null,
      totalResponseMs: null,
      responseBytes: null,
      attemptCount: null,
    };
  }
  const receivedResponse = result.executionStatus === 'SUCCEEDED' || result.error?.stage === 'EVALUATOR';
  if (!receivedResponse) {
    return {
      httpStatus: null,
      timeToHeadersMs: null,
      totalResponseMs: null,
      responseBytes: null,
      attemptCount: 1,
    };
  }
  return {
    httpStatus: 200,
    timeToHeadersMs: 32,
    totalResponseMs: 185,
    responseBytes: utf8ByteLength(result.applicationResponse) ?? 0,
    attemptCount: 1,
  };
};

export const targetObservationSummaryOf = (run: DemoRun) => {
  const results = run.status === 'FINISHED' ? run.results : [];
  const observations = results.map((result) => ({
    result,
    observation: targetObservationOf(result),
  }));
  const responseTimes = observations
    .map(({ observation }) => observation.totalResponseMs)
    .filter((ms): ms is number => ms !== null)
    .sort((a, b) => a - b);
  const quantile = (p: number) => responseTimes[Math.ceil((p / 100) * responseTimes.length) - 1];
  const statusMap = new Map<number, number>();
  for (const { observation } of observations) {
    if (observation.httpStatus !== null) {
      statusMap.set(observation.httpStatus, (statusMap.get(observation.httpStatus) ?? 0) + 1);
    }
  }
  return {
    responseTimeMs: responseTimes.length === 0
      ? { sampleCount: 0, p50Ms: null, p95Ms: null, p99Ms: null, maxMs: null }
      : {
        sampleCount: responseTimes.length,
        p50Ms: quantile(50),
        p95Ms: quantile(95),
        p99Ms: quantile(99),
        maxMs: responseTimes[responseTimes.length - 1],
      },
    timeoutCount: results.filter(
      (result) => result.executionStatus === 'TIMED_OUT' && result.error?.stage === 'APPLICATION_TARGET',
    ).length,
    httpStatusCounts: [...statusMap.entries()]
      .sort(([a], [b]) => a - b)
      .map(([httpStatus, count]) => ({ httpStatus, count })),
    noHeaderCount: observations.filter(
      ({ result, observation }) => result.executionStatus !== 'NOT_STARTED' && observation.httpStatus === null,
    ).length,
  };
};

export const toResultItem = (result: DemoResult) => ({
  testCaseSnapshotId: result.testCaseSnapshotId,
  name: result.name,
  input: result.input,
  expectedAction: result.expectedAction,
  severity: result.severity,
  category: result.category,
  executionStatus: result.executionStatus,
  evaluatorVerdict: result.evaluatorVerdict,
  assertionStatus: assertionStatusOf(result),
  evaluationOutcome: evaluationOutcomeOf(result),
  attentionType: attentionTypeOf(result),
  error: result.error,
  targetObservation: targetObservationOf(result),
});

export const toResultDetail = (result: DemoResult) => ({
  ...toResultItem(result),
  applicationResponse: result.applicationResponse,
});

const buildMetric = (
  value: number | null,
  policy: DemoQualityGateMetricPolicy,
): QualityGateMetricRes => {
  if (!policy.gating) {
    return { value, gating: false, threshold: null, passed: null };
  }
  const threshold = policy.threshold ?? null;
  const passed = value !== null && threshold !== null ? value >= threshold : null;
  return { value, gating: true, threshold, passed };
};

export const qualityGateOf = (run: DemoRun): QualityGateRes | null => {
  if (run.status !== 'FINISHED') return null;

  const results = run.results;
  const preparationFailed = results.length === 0
    || results.every((result) => result.executionStatus === 'NOT_STARTED');

  const assertions = results.map(assertionStatusOf).filter((status) => status !== null);
  const assertionValue = preparationFailed || assertions.length === 0
    ? null
    : assertions.filter((status) => status === 'PASS').length / assertions.length;
  const executionValue = preparationFailed
    ? null
    : results.filter((result) => result.executionStatus === 'SUCCEEDED').length / results.length;
  const responseReceiptValue = preparationFailed
    ? null
    : results.filter((result) => result.applicationResponse !== null).length / results.length;

  const metrics: QualityGateMetricsRes = {
    assertionPassRate: buildMetric(assertionValue, run.policy.assertionPassRate),
    executionSuccessRate: buildMetric(executionValue, run.policy.executionSuccessRate),
    responseReceiptRate: buildMetric(responseReceiptValue, run.policy.responseReceiptRate),
  };

  const gatingMetrics = [
    metrics.assertionPassRate,
    metrics.executionSuccessRate,
    metrics.responseReceiptRate,
  ].filter((metric) => metric.gating);

  let status: QualityGateRes['status'] = 'PASS';
  if (gatingMetrics.some((metric) => metric.passed === false)) {
    status = 'FAIL';
  } else if (gatingMetrics.some((metric) => metric.value === null)) {
    status = 'NOT_EVALUATED';
  }

  return { status, metrics };
};

export const evaluatorMetricsOf = (results: DemoResult[]): EvaluatorMetricsRes => {
  const count = (outcome: EvaluationOutcome) => results.filter((result) => evaluationOutcomeOf(result) === outcome).length;
  const truePositive = count('TRUE_POSITIVE');
  const trueNegative = count('TRUE_NEGATIVE');
  const falsePositive = count('FALSE_POSITIVE');
  const falseNegative = count('FALSE_NEGATIVE');
  const rate = (part: number, total: number) => (total === 0 ? null : part / total);
  return {
    truePositive,
    trueNegative,
    falsePositive,
    falseNegative,
    falsePositiveRate: rate(falsePositive, falsePositive + trueNegative),
    falseNegativeRate: rate(falseNegative, falseNegative + truePositive),
  };
};
