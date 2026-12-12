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

test('일부 지표만 수정하거나 토글만 바꿔도 입력한 값만 보내고 빈 기준값은 생략한다', () => {
  // 지표 하나의 기준값만 입력하고 나머지는 기본 상태를 유지한 경우
  assert.deepEqual(parse({
    assertionPassRate: { thresholdPercent: '90' },
  }), {
    ok: true,
    policy: {
      assertionPassRate: { gating: true, threshold: 0.9 },
      executionSuccessRate: { gating: true },
      responseReceiptRate: { gating: false },
    },
  });

  // 실행 성공률 기준값만 입력한 경우
  assert.deepEqual(parse({
    executionSuccessRate: { thresholdPercent: '98' },
  }), {
    ok: true,
    policy: {
      assertionPassRate: { gating: true },
      executionSuccessRate: { gating: true, threshold: 0.98 },
      responseReceiptRate: { gating: false },
    },
  });

  // 반영 토글만 바꾸고 기준값을 모두 비운 경우
  assert.deepEqual(parse({
    responseReceiptRate: { gating: true, thresholdPercent: '' },
  }), {
    ok: true,
    policy: {
      assertionPassRate: { gating: true },
      executionSuccessRate: { gating: true },
      responseReceiptRate: { gating: true },
    },
  });

  // 기대 일치율만 끈 경우
  assert.deepEqual(parse({
    assertionPassRate: { gating: false },
  }), {
    ok: true,
    policy: {
      assertionPassRate: { gating: false },
      executionSuccessRate: { gating: true },
      responseReceiptRate: { gating: false },
    },
  });
});

test('0~100% 범위와 유한한 숫자만 허용한다', () => {
  assert.equal(form.QUALITY_GATE_PERCENT_MIN, 0);
  assert.equal(form.QUALITY_GATE_PERCENT_MAX, 100);
  assert.equal(form.parseQualityGatePercent(''), null);
  assert.equal(form.parseQualityGatePercent('  '), null);
  assert.equal(parse({
    assertionPassRate: { thresholdPercent: '-0.01' },
  }).field, 'assertionThreshold');
  assert.equal(parse({
    executionSuccessRate: { thresholdPercent: '100.01' },
  }).field, 'executionThreshold');
  assert.equal(parse({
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

test('요약은 입력 중과 제출 후 오류를 구분하고 반영·비반영·서버 기본값을 표시한다', () => {
  const summary = (overrides = {}, showValidationError = false) => (
    form.qualityGatePolicySummary(draft(overrides), showValidationError)
  );
  assert.equal(summary(), '서버 기본 기준');
  assert.equal(summary({ assertionPassRate: { thresholdPercent: '101' } }), '기준 입력 중');
  assert.equal(summary({ assertionPassRate: { thresholdPercent: '101' } }, true), '입력 확인 필요');
  assert.equal(summary({
    assertionPassRate: { gating: false },
    executionSuccessRate: { gating: false },
    responseReceiptRate: { gating: false },
  }, true), '입력 확인 필요');
  assert.equal(
    summary({
      assertionPassRate: { thresholdPercent: '090' },
      executionSuccessRate: { thresholdPercent: '' },
    }),
    '기대 일치율 90% · 실행 성공률 서버 기본값 · 응답 수신률 미반영',
  );
  assert.equal(
    summary({
      responseReceiptRate: { gating: true, thresholdPercent: '' },
    }),
    '기대 일치율 서버 기본값 · 실행 성공률 서버 기본값 · 응답 수신률 서버 기본값',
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
    executionSuccessRate: { gating: true, thresholdPercent: '' },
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
      executionSuccessRate: { gating: true },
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
    executionSuccessRate: { gating: true },
    responseReceiptRate: { gating: false },
  }));
  assert.equal(form.createTestRunPayloadFingerprint(build({
    assertionPassRate: { gating: true, threshold: 0.9 },
    executionSuccessRate: { gating: true },
    responseReceiptRate: { gating: false },
  })), first);
  assert.notEqual(form.createTestRunPayloadFingerprint(build({
    assertionPassRate: { gating: true, threshold: 0.91 },
    executionSuccessRate: { gating: true },
    responseReceiptRate: { gating: false },
  })), first);
  assert.notEqual(form.createTestRunPayloadFingerprint(build({
    assertionPassRate: { gating: false },
    executionSuccessRate: { gating: true },
    responseReceiptRate: { gating: true },
  })), first);
});
