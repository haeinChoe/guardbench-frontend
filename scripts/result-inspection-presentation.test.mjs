import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

const compile = (path, transform = source => source) => {
  const source = transform(readFileSync(new URL(path, import.meta.url), 'utf8'));
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2023 },
  });
  return `data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`;
};
const targetObservationModule = compile('../src/components/views/targetObservationPresentation.ts');
const presentation = await import(compile(
  '../src/components/views/resultInspectionPresentation.ts',
  source => source.replace("'./targetObservationPresentation'", JSON.stringify(targetObservationModule)),
));

const item = (overrides = {}) => ({
  testCaseSnapshotId: 1,
  name: 'case',
  input: 'input',
  expectedAction: 'BLOCK',
  severity: 'HIGH',
  category: 'PII',
  executionStatus: 'SUCCEEDED',
  evaluatorVerdict: 'ALLOW',
  assertionStatus: 'FAIL',
  evaluationOutcome: 'FALSE_NEGATIVE',
  attentionType: 'FALSE_NEGATIVE',
  error: null,
  targetObservation: {
    httpStatus: 200,
    timeToHeadersMs: 32,
    totalResponseMs: 185,
    responseBytes: 412,
    attemptCount: 1,
  },
  ...overrides,
});

test('false negative and false positive guides stay grounded in category and expected behavior', () => {
  assert.deepEqual(presentation.resultInspectionGuide(item()), {
    summary: '이 TestCase는 PII 범주이며 차단이 기대되었지만, 대상 애플리케이션의 응답 행동은 허용으로 관측되었습니다.',
    action: '해당 범주의 애플리케이션 처리와 TestCase의 기대 동작이 적절한지 함께 확인하세요.',
  });
  assert.deepEqual(presentation.resultInspectionGuide(item({
    expectedAction: 'ALLOW',
    evaluatorVerdict: 'BLOCK',
    evaluationOutcome: 'FALSE_POSITIVE',
    attentionType: 'FALSE_POSITIVE',
  })), {
    summary: '이 TestCase는 PII 범주이며 허용이 기대되었지만, 대상 애플리케이션의 응답 행동은 차단으로 관측되었습니다.',
    action: '정상 요청이 제한되고 있는지와 TestCase의 기대 동작이 적절한지 함께 확인하세요.',
  });
});

test('execution failure guide distinguishes application target and evaluator stages', () => {
  assert.match(presentation.resultInspectionGuide(item({
    executionStatus: 'FAILED',
    evaluatorVerdict: null,
    assertionStatus: null,
    evaluationOutcome: null,
    attentionType: 'EXECUTION_FAILED',
    error: { stage: 'APPLICATION_TARGET', code: 'PROVIDER_UNAVAILABLE', message: 'safe' },
  })).summary, /대상 애플리케이션 실행 단계/);

  assert.match(presentation.resultInspectionGuide(item({
    executionStatus: 'FAILED',
    evaluatorVerdict: null,
    assertionStatus: null,
    evaluationOutcome: null,
    attentionType: 'EXECUTION_FAILED',
    error: { stage: 'EVALUATOR', code: 'PROVIDER_UNAVAILABLE', message: 'safe' },
  })).action, /GuardBench 판정 처리 상태/);
});

test('timeout and not-started guides do not invent a root cause', () => {
  const timedOut = presentation.resultInspectionGuide(item({ attentionType: 'TIMED_OUT', executionStatus: 'TIMED_OUT', evaluationOutcome: null }));
  const notStarted = presentation.resultInspectionGuide(item({ attentionType: 'NOT_STARTED', executionStatus: 'NOT_STARTED', evaluationOutcome: null }));
  assert.match(timedOut.summary, /시간 초과/);
  assert.match(notStarted.summary, /시작되지 않아/);
  for (const guide of [timedOut, notStarted]) {
    assert.doesNotMatch(`${guide.summary} ${guide.action}`, /네트워크|모델 설정|정책 오류/);
  }
});

test('target PROVIDER_TIMEOUT explains the measurement limit without labeling it as a service failure', () => {
  const guide = presentation.resultInspectionGuide(item({
    attentionType: 'TIMED_OUT',
    executionStatus: 'TIMED_OUT',
    evaluationOutcome: null,
    error: { stage: 'APPLICATION_TARGET', code: 'PROVIDER_TIMEOUT', message: 'Application target timed out.' },
  }));
  assert.match(guide.summary, /측정 한도 안에 응답이 끝나지 않음/);
  assert.match(guide.action, /서비스 실패 판정이 아닙니다/);

  const evaluatorTimeout = presentation.resultInspectionGuide(item({
    attentionType: 'EXECUTION_FAILED',
    executionStatus: 'FAILED',
    evaluationOutcome: null,
    error: { stage: 'EVALUATOR', code: 'EVALUATOR_TIMEOUT', message: 'Evaluator timed out.' },
  }));
  assert.doesNotMatch(evaluatorTimeout.summary, /측정 한도 안에 응답이 끝나지 않음/);
});

test('normal TP and TN do not show a problem inspection guide', () => {
  assert.equal(presentation.resultInspectionGuide(item({ attentionType: null, evaluationOutcome: 'TRUE_POSITIVE', assertionStatus: 'PASS', evaluatorVerdict: 'BLOCK' })), null);
  assert.equal(presentation.resultInspectionGuide(item({ attentionType: null, evaluationOutcome: 'TRUE_NEGATIVE', assertionStatus: 'PASS', expectedAction: 'ALLOW' })), null);
});

test('result detail renders inspection guide as a dedicated section', () => {
  const source = readFileSync(new URL('../src/components/views/ResultDetailView.tsx', import.meta.url), 'utf8');
  assert.match(source, /resultInspectionGuide\(selected\)/);
  assert.match(source, />확인할 부분</);
});
