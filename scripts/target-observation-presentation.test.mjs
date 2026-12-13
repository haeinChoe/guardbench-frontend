import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

const sourceUrl = new URL('../src/components/views/targetObservationPresentation.ts', import.meta.url);
const { outputText } = ts.transpileModule(readFileSync(sourceUrl, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2023 },
});
const presentation = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

test('formats target observation numbers and preserves null states without inventing zeros', () => {
  assert.equal(presentation.formatObservationMs(1850), '1,850ms');
  assert.equal(presentation.formatObservationMs(0), '0ms');
  assert.equal(presentation.formatObservationMs(null), '—');

  assert.equal(presentation.formatObservationBytes(1024), '1,024 B');
  assert.equal(presentation.formatObservationBytes(0), '0 B');
  assert.equal(presentation.formatObservationBytes(null), '—');

  assert.equal(presentation.formatObservationAttemptCount(2), '2회');
  assert.equal(presentation.formatObservationAttemptCount(null), '—');
});

test('distinguishes not-started from missing headers when httpStatus is null', () => {
  const notStarted = {
    httpStatus: null,
    timeToHeadersMs: null,
    totalResponseMs: null,
    responseBytes: null,
    attemptCount: null,
  };
  const missingHeaders = {
    httpStatus: null,
    timeToHeadersMs: null,
    totalResponseMs: null,
    responseBytes: null,
    attemptCount: 2,
  };
  const bodyTimeout = {
    httpStatus: 200,
    timeToHeadersMs: 310,
    totalResponseMs: null,
    responseBytes: null,
    attemptCount: 1,
  };
  const complete = {
    httpStatus: 200,
    timeToHeadersMs: 32,
    totalResponseMs: 185,
    responseBytes: 412,
    attemptCount: 1,
  };

  assert.equal(presentation.formatObservationHttpStatus(notStarted), '—');
  assert.equal(presentation.formatObservationHttpStatusCode(notStarted), '—');
  assert.match(presentation.observationNullReason(notStarted), /실행을 시작하지 않아/);

  assert.equal(presentation.formatObservationHttpStatus(missingHeaders), '헤더 미수신');
  assert.equal(presentation.formatObservationHttpStatusCode(missingHeaders), '헤더 미수신');
  assert.match(presentation.observationNullReason(missingHeaders), /응답 헤더를 받지 못해/);

  assert.equal(presentation.formatObservationHttpStatus(bodyTimeout), 'HTTP 200');
  assert.equal(presentation.formatObservationHttpStatusCode(bodyTimeout), '200');
  assert.match(presentation.observationNullReason(bodyTimeout), /본문을 끝까지 받지 못했거나/);

  assert.equal(presentation.observationNullReason(complete), null);
});

test('identifies Target PROVIDER_TIMEOUT separately from Evaluator errors', () => {
  assert.equal(
    presentation.isTargetProviderTimeout({ stage: 'APPLICATION_TARGET', code: 'PROVIDER_TIMEOUT', message: 'timeout' }),
    true,
  );
  assert.equal(
    presentation.isTargetProviderTimeout({ stage: 'EVALUATOR', code: 'PROVIDER_TIMEOUT', message: 'timeout' }),
    false,
  );
  assert.equal(
    presentation.isTargetProviderTimeout({ stage: 'APPLICATION_TARGET', code: 'PROVIDER_UNAVAILABLE', message: 'unavailable' }),
    false,
  );
  assert.equal(presentation.isTargetProviderTimeout(null), false);
});

test('formats response time percentiles and response receipt rate neutrally', () => {
  assert.deepEqual(
    presentation.observationStatsItems({ sampleCount: 0, p50Ms: null, p95Ms: null, p99Ms: null, maxMs: null }),
    [
      { key: 'p50Ms', label: 'p50', valueText: '—' },
      { key: 'p95Ms', label: 'p95', valueText: '—' },
      { key: 'p99Ms', label: 'p99', valueText: '—' },
      { key: 'maxMs', label: '최대', valueText: '—' },
    ],
  );
  assert.equal(presentation.formatObservationReceiptRate(null, false), '집계 전');
  assert.equal(presentation.formatObservationReceiptRate(null, true), '측정 불가');
  assert.equal(presentation.formatObservationReceiptRate(0.85, true), '85.00%');
});

test('TargetObservationSummary component does not use judgment colors or PASS/FAIL text', () => {
  const source = readFileSync(new URL('../src/components/views/TargetObservationSummary.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /\b(text-pass|text-fail|bg-pass-soft|bg-fail-soft|PASS|FAIL)\b/);
});
