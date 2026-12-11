import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

const sourceUrl = new URL('../src/components/views/newRunForm.ts', import.meta.url);
const { outputText } = ts.transpileModule(readFileSync(sourceUrl, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2023 },
});
const form = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

const draft = (overrides = {}) => ({
  assertionPassRate: { gating: true, thresholdPercent: '', ...overrides.assertionPassRate },
  executionSuccessRate: { gating: true, thresholdPercent: '', ...overrides.executionSuccessRate },
  responseReceiptRate: { gating: false, thresholdPercent: '', ...overrides.responseReceiptRate },
});

const parse = (overrides = {}) => form.parseQualityGatePolicy(draft(overrides));

test('기본 반영 설정을 유지하고 기준값을 비우면 backend 기본 정책을 사용한다', () => {
  assert.deepEqual(parse(), { ok: true, policy: null });
  assert.deepEqual(parse({
    assertionPassRate: { thresholdPercent: '  ' },
    executionSuccessRate: { thresholdPercent: '  ' },
    responseReceiptRate: { gating: false, thresholdPercent: '90' },
  }), { ok: true, policy: null });
});

test('모든 지표의 판정 반영을 해제하면 최소 1개 반영 오류를 반환한다', () => {
  assert.deepEqual(parse({
    assertionPassRate: { gating: false },
    executionSuccessRate: { gating: false },
    responseReceiptRate: { gating: false },
  }), {
    ok: false,
    field: 'gating',
    message: '최소 1개 이상의 지표를 판정에 반영해야 합니다.',
  });
});

test('반영하는 지표가 하나라도 비어 있으면 해당 지표 입력을 요청한다', () => {
  assert.deepEqual(parse({
    executionSuccessRate: { thresholdPercent: '98' },
  }), {
    ok: false,
    field: 'assertionThreshold',
    message: '기대 일치율 최소 기준을 입력하거나 기본 설정을 유지해 주세요.',
  });
  assert.deepEqual(parse({
    assertionPassRate: { thresholdPercent: '90' },
  }), {
    ok: false,
    field: 'executionThreshold',
    message: '실행 성공률 최소 기준을 입력하거나 기본 설정을 유지해 주세요.',
  });
  assert.deepEqual(parse({
    assertionPassRate: { gating: false },
    executionSuccessRate: { gating: false },
    responseReceiptRate: { gating: true, thresholdPercent: '' },
  }), {
    ok: false,
    field: 'responseReceiptThreshold',
    message: '응답 수신률 최소 기준을 입력하거나 기본 설정을 유지해 주세요.',
  });
});

test('0~100% 범위와 유한한 숫자만 허용한다', () => {
  assert.equal(form.QUALITY_GATE_PERCENT_MIN, 0);
  assert.equal(form.QUALITY_GATE_PERCENT_MAX, 100);
  assert.equal(form.parseQualityGatePercent(''), null);
  assert.equal(form.parseQualityGatePercent('  '), null);
  assert.equal(parse({
    assertionPassRate: { thresholdPercent: '-0.01' },
    executionSuccessRate: { thresholdPercent: '95' },
  }).field, 'assertionThreshold');
  assert.equal(parse({
    assertionPassRate: { thresholdPercent: '95' },
    executionSuccessRate: { thresholdPercent: '100.01' },
  }).field, 'executionThreshold');
  assert.equal(parse({
    assertionPassRate: { gating: false },
    executionSuccessRate: { gating: false },
    responseReceiptRate: { gating: true, thresholdPercent: 'not-a-number' },
  }).field, 'responseReceiptThreshold');
  assert.deepEqual(parse({
    assertionPassRate: { gating: true, thresholdPercent: '0' },
    executionSuccessRate: { gating: true, thresholdPercent: '100' },
    responseReceiptRate: { gating: true, thresholdPercent: '85.5' },
  }), {
    ok: true,
    policy: {
      assertionPassRate: { gating: true, threshold: 0 },
      executionSuccessRate: { gating: true, threshold: 1 },
      responseReceiptRate: { gating: true, threshold: 0.855 },
    },
  });
});

test('비반영 지표는 threshold를 포함하지 않고 1개만 반영해도 유효한 정책을 만든다', () => {
  assert.deepEqual(parse({
    assertionPassRate: { gating: false, thresholdPercent: '90' },
    executionSuccessRate: { gating: false },
    responseReceiptRate: { gating: true, thresholdPercent: '95' },
  }), {
    ok: true,
    policy: {
      assertionPassRate: { gating: false },
      executionSuccessRate: { gating: false },
      responseReceiptRate: { gating: true, threshold: 0.95 },
    },
  });
});

test('요약은 입력 중과 제출 후 오류를 구분하고 반영·미반영을 표시한다', () => {
  const summary = (overrides = {}, showValidationError = false) => (
    form.qualityGatePolicySummary(draft(overrides), showValidationError)
  );
  assert.equal(summary(), '서버 기본 기준');
  assert.equal(summary({ assertionPassRate: { thresholdPercent: '9' } }), '기준 입력 중');
  assert.equal(summary({ assertionPassRate: { thresholdPercent: '9' } }, true), '입력 확인 필요');
  assert.equal(summary({
    assertionPassRate: { gating: false },
    executionSuccessRate: { gating: false },
    responseReceiptRate: { gating: false },
  }, true), '입력 확인 필요');
  assert.equal(
    summary({
      assertionPassRate: { thresholdPercent: '090' },
      executionSuccessRate: { thresholdPercent: '9.50' },
    }),
    '기대 일치율 90% · 실행 성공률 9.5% · 응답 수신률 미반영',
  );
  assert.equal(
    summary({
      assertionPassRate: { gating: false },
      executionSuccessRate: { gating: false },
      responseReceiptRate: { gating: true, thresholdPercent: '95' },
    }),
    '기대 일치율 미반영 · 실행 성공률 미반영 · 응답 수신률 95%',
  );
});

test('퍼센트를 API의 0~1 비율로 변환해 payload에 포함한다', () => {
  const parsed = parse({
    assertionPassRate: { gating: true, thresholdPercent: '90' },
    executionSuccessRate: { gating: true, thresholdPercent: '98' },
    responseReceiptRate: { gating: false },
  });
  assert.equal(parsed.ok, true);
  const payload = form.buildCreateTestRunPayload({
    testSuiteId: 7,
    endpoint: 'https://application.test/v1/chat/completions',
    model: 'app-model',
    revision: 'release-7',
    qualityGatePolicy: parsed.policy,
  });
  assert.deepEqual(payload, {
    testSuiteId: 7,
    target: {
      type: 'HTTP_ENDPOINT',
      identifier: 'https://application.test/v1/chat/completions',
      revision: 'release-7',
      model: 'app-model',
    },
    qualityGatePolicy: {
      assertionPassRate: { gating: true, threshold: 0.9 },
      executionSuccessRate: { gating: true, threshold: 0.98 },
      responseReceiptRate: { gating: false },
    },
  });
});

test('정책을 생략한 payload에는 qualityGatePolicy를 만들지 않는다', () => {
  const payload = form.buildCreateTestRunPayload({
    testSuiteId: 7,
    endpoint: 'https://application.test/v1/chat/completions',
    model: 'app-model',
    revision: '',
    qualityGatePolicy: null,
  });
  assert.equal('qualityGatePolicy' in payload, false);
  assert.equal('revision' in payload.target, false);
});

test('동일 정책은 같은 fingerprint를 유지하고 정책이 바뀌면 fingerprint도 바뀐다', () => {
  const build = (qualityGatePolicy) => form.buildCreateTestRunPayload({
    testSuiteId: 7,
    endpoint: 'https://application.test/v1/chat/completions',
    model: 'app-model',
    revision: '',
    qualityGatePolicy,
  });
  const first = form.createTestRunPayloadFingerprint(build({
    assertionPassRate: { gating: true, threshold: 0.9 },
    executionSuccessRate: { gating: true, threshold: 0.98 },
    responseReceiptRate: { gating: false },
  }));
  assert.equal(form.createTestRunPayloadFingerprint(build({
    assertionPassRate: { gating: true, threshold: 0.9 },
    executionSuccessRate: { gating: true, threshold: 0.98 },
    responseReceiptRate: { gating: false },
  })), first);
  assert.notEqual(form.createTestRunPayloadFingerprint(build({
    assertionPassRate: { gating: true, threshold: 0.91 },
    executionSuccessRate: { gating: true, threshold: 0.98 },
    responseReceiptRate: { gating: false },
  })), first);
  assert.notEqual(form.createTestRunPayloadFingerprint(build({
    assertionPassRate: { gating: false },
    executionSuccessRate: { gating: true, threshold: 0.98 },
    responseReceiptRate: { gating: true, threshold: 0.9 },
  })), first);
});
