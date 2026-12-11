import type {
  EvaluationOutcome,
  EvaluatorMetricsRes,
  QualityGateRes,
  TestRunResultAttentionType,
  TestRunResultDetailRes,
  TestRunResultListItemRes,
} from '../services/testRunService';
import type { DemoResult, DemoRun } from './types';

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

export const toResultItem = (result: DemoResult): TestRunResultListItemRes => ({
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
});

export const toResultDetail = (result: DemoResult): TestRunResultDetailRes => ({
  ...toResultItem(result),
  applicationResponse: result.applicationResponse,
});

export const qualityGateOf = (run: DemoRun): QualityGateRes | null => {
  if (run.status !== 'FINISHED') return null;
  const assertions = run.results.map(assertionStatusOf).filter((status) => status !== null);
  if (assertions.length === 0) return { status: 'NOT_EVALUATED', metrics: null };

  const metric = (value: number, threshold: number) => ({ value, threshold, passed: value >= threshold });
  const assertion = metric(
    assertions.filter((status) => status === 'PASS').length / assertions.length,
    run.policy.assertionPassRate.threshold ?? 0.95,
  );
  const execution = metric(
    run.results.filter((result) => result.executionStatus === 'SUCCEEDED').length / run.results.length,
    run.policy.executionSuccessRate.threshold ?? 0.95,
  );
  return {
    status: assertion.passed && execution.passed ? 'PASS' : 'FAIL',
    metrics: {
      assertionPassRate: assertion.value,
      executionSuccessRate: execution.value,
      assertion,
      execution,
    },
  };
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
