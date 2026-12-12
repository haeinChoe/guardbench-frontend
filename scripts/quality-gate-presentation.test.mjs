import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

const sourceUrl = new URL('../src/components/views/qualityGatePresentation.ts', import.meta.url);
const { outputText } = ts.transpileModule(readFileSync(sourceUrl, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2023 },
});
const presentation = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

const metrics = ({
  assertionPassRate = { value: 0.9, gating: true, threshold: 0.95, passed: false },
  executionSuccessRate = { value: 0.98, gating: true, threshold: 0.99, passed: false },
  responseReceiptRate = { value: 1, gating: false, threshold: null, passed: null },
} = {}) => ({
  assertionPassRate,
  executionSuccessRate,
  responseReceiptRate,
});

test('Gate 제목과 tone은 backend status 표현 map 한 곳에서 선택한다', () => {
  assert.deepEqual(presentation.qualityGatePresentation(null), presentation.QUALITY_GATE_STATUS_PRESENTATION.NOT_EVALUATED_BEFORE_FINISH);
  assert.deepEqual(presentation.qualityGatePresentation('NOT_EVALUATED'), presentation.QUALITY_GATE_STATUS_PRESENTATION.NOT_EVALUATED);
  assert.deepEqual(presentation.qualityGatePresentation('PASS'), presentation.QUALITY_GATE_STATUS_PRESENTATION.PASS);
  assert.deepEqual(presentation.qualityGatePresentation('FAIL'), presentation.QUALITY_GATE_STATUS_PRESENTATION.FAIL);
  assert.deepEqual(Object.keys(presentation.QUALITY_GATE_STATUS_PRESENTATION).sort(), [
    'PASS',
    'FAIL',
    'NOT_EVALUATED',
    'NOT_EVALUATED_BEFORE_FINISH',
  ].sort());
});

test('실패 이유는 value와 threshold를 재비교하지 않고 backend gating과 passed를 사용한다', () => {
  assert.deepEqual(presentation.failedQualityGateReasons(null), []);
  assert.deepEqual(presentation.failedQualityGateReasons(metrics({
    assertionPassRate: { value: 0.99, gating: true, threshold: 0.95, passed: true },
    executionSuccessRate: { value: 1, gating: true, threshold: 0.99, passed: true },
    responseReceiptRate: { value: 0.5, gating: false, threshold: null, passed: null },
  })), []);
  assert.deepEqual(presentation.failedQualityGateReasons(metrics({
    assertionPassRate: { value: 0.9, gating: true, threshold: 0.95, passed: false },
    executionSuccessRate: { value: 1, gating: true, threshold: 0.99, passed: true },
    responseReceiptRate: { value: 1, gating: false, threshold: null, passed: null },
  })), [
    '기대 동작과 일치한 결과 비율이 설정한 기준보다 낮습니다.',
  ]);
  assert.deepEqual(presentation.failedQualityGateReasons(metrics({
    assertionPassRate: { value: 1, gating: true, threshold: 0.95, passed: true },
    executionSuccessRate: { value: 0.98, gating: true, threshold: 0.99, passed: false },
    responseReceiptRate: { value: 0.8, gating: true, threshold: 0.9, passed: false },
  })), [
    '정상 처리된 테스트 비율이 설정한 기준보다 낮습니다.',
    '대상 애플리케이션 응답을 받은 비율이 설정한 기준보다 낮습니다.',
  ]);

  const contradictoryEvidence = metrics({
    assertionPassRate: { value: 0, gating: true, threshold: 1, passed: true },
    executionSuccessRate: { value: 0, gating: true, threshold: 1, passed: true },
    responseReceiptRate: { value: null, gating: false, threshold: null, passed: null },
  });
  assert.deepEqual(presentation.failedQualityGateReasons(contradictoryEvidence), []);
});

test('비반영 지표와 null 지표는 상태 레이블과 판정 문장에서 구분한다', () => {
  assert.equal(presentation.qualityGateMetricStatusLabel({ value: 1, gating: false, threshold: null, passed: null }), '판정 미반영');
  assert.equal(presentation.qualityGateMetricStatusLabel({ value: 1, gating: true, threshold: 0.95, passed: true }), '기준 충족');
  assert.equal(presentation.qualityGateMetricStatusLabel({ value: 0.9, gating: true, threshold: 0.95, passed: false }), '기준 미달');
  assert.equal(presentation.qualityGateMetricStatusLabel({ value: null, gating: true, threshold: 0.95, passed: null }), '판정 불가');

  const sentences = presentation.qualityGateVerdictSentences(metrics({
    assertionPassRate: { value: null, gating: true, threshold: 0.95, passed: null },
    executionSuccessRate: { value: 0, gating: true, threshold: 0.9, passed: false },
    responseReceiptRate: { value: 0.33, gating: false, threshold: null, passed: null },
  }));
  assert.deepEqual(sentences.map((s) => s.key), ['executionSuccessRate', 'assertionPassRate']);
  assert.match(sentences[0].text, /실행 성공률 0\.00%가 최소 기준 90\.00%에 미달/);
  assert.match(sentences[1].text, /기대 일치율을 측정할 수 없어 최소 기준 95\.00%를 판정하지 못했습니다/);
});

test('같게 반올림되는 현재값과 기준은 구분될 때까지 정밀도를 높이고 null은 측정 불가로 표시한다', () => {
  assert.deepEqual(presentation.qualityGatePercentageLabels(0.9, 0.98), {
    valueLabel: '90.00%',
    thresholdLabel: '98.00%',
  });
  assert.deepEqual(presentation.qualityGatePercentageLabels(0.950001, 0.950009), {
    valueLabel: '95.000%',
    thresholdLabel: '95.001%',
  });
  assert.deepEqual(presentation.qualityGatePercentageLabels(0.950009, 0.950001), {
    valueLabel: '95.001%',
    thresholdLabel: '95.000%',
  });
  assert.deepEqual(presentation.qualityGatePercentageLabels(0.95, 0.95), {
    valueLabel: '95.00%',
    thresholdLabel: '95.00%',
  });
  assert.deepEqual(presentation.qualityGatePercentageLabels(null, 0.95), {
    valueLabel: '측정 불가',
    thresholdLabel: '95.00%',
  });
  assert.deepEqual(presentation.qualityGatePercentageLabels(0.75, null), {
    valueLabel: '75.00%',
    thresholdLabel: null,
  });
});

test('결과 상세에 고정 95% 기준 문구를 사용하지 않는다', () => {
  const source = readFileSync(new URL('../src/components/views/ResultDetailView.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /기준 95%/);
});
