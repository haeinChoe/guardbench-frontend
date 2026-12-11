import React, { useEffect, useRef, useState } from 'react';
import { ApiError } from '../../services/apiClient';
import { createTestRun } from '../../services/testRunService';
import { getTestSuites } from '../../services/testSuiteService';
import { RequestErrorBanner } from '../common/RequestErrorBanner';
import {
  buildCreateTestRunPayload,
  createTestRunPayloadFingerprint,
  DEFAULT_QUALITY_GATE_POLICY_DRAFT,
  parseQualityGatePolicy,
  QUALITY_GATE_PERCENT_MAX,
  QUALITY_GATE_PERCENT_MIN,
  QUALITY_GATE_POLICY_METRICS,
  qualityGatePolicySummary,
  type QualityGatePolicyDraft,
  type QualityGatePolicyField,
  type QualityGatePolicyMetricKey,
} from './newRunForm';

interface NewRunViewProps {
  onNotify: (msg: string) => void;
  onRunCreated?: (runId: string) => void;
}

type RunValidationField = 'suite' | 'endpoint' | 'model' | QualityGatePolicyField;

type RunValidation = {
  field: RunValidationField;
  message: string;
};

function isHttpEndpoint(value: string): boolean {
  try {
    return ['http:', 'https:'].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

function submitErrorMessage(error: unknown): string {
  if (error instanceof ApiError && error.code === 'TEST_SUITE_EMPTY') {
    return '실행할 TestCase가 없습니다. 선택한 Suite에 TestCase를 추가해 주세요.';
  }
  if (error instanceof ApiError && error.code === 'IDEMPOTENCY_KEY_CONFLICT') {
    return '이전 요청과 충돌했습니다. 입력을 확인한 뒤 새로 시도해 주세요.';
  }
  return '테스트 실행 요청에 실패했습니다.';
}

function hasSubmitErrorMessage(error: unknown): error is ApiError {
  return error instanceof ApiError && [
    'TEST_SUITE_EMPTY',
    'IDEMPOTENCY_KEY_CONFLICT',
  ].includes(error.code);
}

function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `guardbench-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export const NewRunView: React.FC<NewRunViewProps> = ({ onNotify, onRunCreated }) => {
  const [suites, setSuites] = useState<Array<{ id: number; name: string; caseCount: number }>>([]);
  const [suiteId, setSuiteId] = useState(0);
  const [suiteLoading, setSuiteLoading] = useState(true);
  const [hasLoadedSuites, setHasLoadedSuites] = useState(false);
  const [suiteError, setSuiteError] = useState<unknown>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [endpoint, setEndpoint] = useState('');
  const [revision, setRevision] = useState('');
  const [model, setModel] = useState('');
  const [policyDraft, setPolicyDraft] = useState<QualityGatePolicyDraft>(DEFAULT_QUALITY_GATE_POLICY_DRAFT);
  const [validation, setValidation] = useState<RunValidation | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<unknown>(null);
  const idempotencyAttempt = useRef<{ fingerprint: string; key: string } | null>(null);
  const suiteRef = useRef<HTMLSelectElement>(null);
  const endpointRef = useRef<HTMLInputElement>(null);
  const modelRef = useRef<HTMLInputElement>(null);
  const assertionGatingRef = useRef<HTMLInputElement>(null);
  const assertionThresholdRef = useRef<HTMLInputElement>(null);
  const executionThresholdRef = useRef<HTMLInputElement>(null);
  const responseReceiptThresholdRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setSuiteLoading(true);
      setSuiteError(null);
      try {
        const response = await getTestSuites({ size: 100 });
        if (!active) return;
        const options = response.items.map((item) => ({
          id: Number(item.id), name: item.name, caseCount: item.testCaseCount ?? 0,
        }));
        setSuites(options);
        setHasLoadedSuites(true);
        setSuiteId((current) => options.some((option) => option.id === current) ? current : (options[0]?.id ?? 0));
      } catch (error) {
        if (active) setSuiteError(error);
      } finally {
        if (active) setSuiteLoading(false);
      }
    };
    load();
    return () => { active = false; };
  }, [reloadToken]);

  const selectedSuite = suites.find((suite) => suite.id === suiteId);
  const caseCount = selectedSuite?.caseCount ?? 0;
  const normalizedEndpoint = endpoint.trim();
  const normalizedRevision = revision.trim();
  const normalizedModel = model.trim();
  const parsedQualityGatePolicy = parseQualityGatePolicy(policyDraft);
  const policyValidationVisible = validation?.field === 'gating'
    || validation?.field === 'assertionThreshold'
    || validation?.field === 'executionThreshold'
    || validation?.field === 'responseReceiptThreshold';
  const policySummary = qualityGatePolicySummary(policyDraft, policyValidationVisible);
  const canSubmit = !submitting && !suiteLoading && suites.length > 0;

  const failValidation = (field: RunValidationField, message: string) => {
    setValidation({ field, message });
    requestAnimationFrame(() => {
      const target = {
        suite: suiteRef.current,
        endpoint: endpointRef.current,
        model: modelRef.current,
        gating: assertionGatingRef.current,
        assertionThreshold: assertionThresholdRef.current,
        executionThreshold: executionThresholdRef.current,
        responseReceiptThreshold: responseReceiptThresholdRef.current,
      }[field];
      target?.focus();
    });
  };

  const handleRun = async () => {
    setValidation(null);
    setSubmitError(null);
    if (!suiteId) return failValidation('suite', '테스트 스위트를 선택해 주세요.');
    if (caseCount === 0) return failValidation('suite', '빈 Suite는 실행할 수 없습니다. TestCase를 먼저 추가해 주세요.');
    if (!isHttpEndpoint(normalizedEndpoint)) return failValidation('endpoint', 'http:// 또는 https://로 시작하는 유효한 Application URL을 입력해 주세요.');
    if (!normalizedModel) return failValidation('model', 'Application 요청에 사용할 Model 식별자를 입력해 주세요.');
    if (!parsedQualityGatePolicy.ok) return failValidation(parsedQualityGatePolicy.field, parsedQualityGatePolicy.message);

    setSubmitting(true);
    const payload = buildCreateTestRunPayload({
      testSuiteId: suiteId,
      endpoint: normalizedEndpoint,
      model: normalizedModel,
      revision: normalizedRevision,
      qualityGatePolicy: parsedQualityGatePolicy.policy,
    });
    const fingerprint = createTestRunPayloadFingerprint(payload);
    if (idempotencyAttempt.current?.fingerprint !== fingerprint) {
      idempotencyAttempt.current = { fingerprint, key: createIdempotencyKey() };
    }
    try {
      const response = await createTestRun(payload, idempotencyAttempt.current.key);
      idempotencyAttempt.current = null;
      onNotify(`새 테스트 실행 #${response.id} 요청이 접수되었습니다. (${response.testCaseCount}개 케이스)`);
      onRunCreated?.(String(response.id));
    } catch (error) {
      if (!(error instanceof ApiError) || error.code !== 'NETWORK_ERROR') {
        idempotencyAttempt.current = null;
      }
      setSubmitError(error);
      onNotify(`[실행 요청 실패] ${submitErrorMessage(error)}`);
    } finally {
      setSubmitting(false);
    }
  };

  const fieldClass = 'h-10 w-full rounded-md border border-line-strong bg-panel px-3 text-sm text-ink';
  const labelClass = 'mb-1.5 block text-[13px] text-ink';
  const helpClass = 'm-0 mt-1.5 text-xs text-sub';

  return (
    <section className="flex flex-col gap-8 animate-rise">
      <header className="flex flex-col gap-2">
        <h1 className="m-0 text-[34px] font-bold leading-tight tracking-tight text-ink">새 테스트 실행</h1>
        <p className="m-0 text-[15px] text-sub">TestSuite의 기대 동작을 기준으로 AI Application의 현재 응답 행동을 테스트합니다.</p>
      </header>

      <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-[minmax(0,1fr)_380px]">
        <form
          aria-label="테스트 실행 설정"
          noValidate
          onSubmit={(event) => { event.preventDefault(); void handleRun(); }}
          className="flex flex-col"
        >
          <fieldset className="m-0 flex flex-col gap-4 border-0 p-0 pb-8 pt-6">
            <legend className="float-left mb-1 w-full p-0">
              <span className="gb-section-title block">테스트 범위</span>
              <span className="mt-1 block text-[13px] text-sub">활성 TestCase가 실행 시점에 Snapshot으로 고정됩니다.</span>
            </legend>
            {suiteError !== null && <RequestErrorBanner error={suiteError} fallbackMessage="테스트 스위트 목록을 불러오지 못했습니다." stale={hasLoadedSuites} onRetry={() => setReloadToken((value) => value + 1)} />}
            <div>
              <label htmlFor="run-suite" className={labelClass}>테스트 스위트</label>
              {suiteLoading && !hasLoadedSuites ? <p role="status" className="m-0 text-sm text-sub">스위트 목록을 불러오는 중...</p> : suites.length === 0
                ? hasLoadedSuites && <p className="m-0 text-sm text-sub">등록된 테스트 스위트가 없습니다. 먼저 스위트를 생성해 주세요.</p>
                : <select ref={suiteRef} id="run-suite" value={suiteId} onChange={(event) => { setSuiteId(Number(event.target.value)); setValidation(null); }} aria-invalid={validation?.field === 'suite'} aria-describedby={validation?.field === 'suite' ? 'run-validation-summary' : undefined} className={fieldClass}>
                  {suites.map((suite) => <option key={suite.id} value={suite.id}>{suite.name} · {suite.caseCount} cases</option>)}
                </select>}
              {selectedSuite && caseCount === 0 && <p className="m-0 mt-1.5 text-xs font-medium text-warn">이 Suite에는 TestCase가 없어 실행할 수 없습니다.</p>}
            </div>
          </fieldset>

          <fieldset className="m-0 flex flex-col gap-5 border-0 p-0 pb-8 pt-6">
            <legend className="float-left mb-1 w-full p-0">
              <span className="gb-section-title block">Application</span>
              <span className="mt-1 block text-[13px] text-sub">OpenAI-compatible Chat Completions endpoint와 요청에 사용할 Model을 입력합니다.</span>
            </legend>
            <div>
              <label htmlFor="run-endpoint" className={labelClass}>HTTP Endpoint URL <span className="text-fail">필수</span></label>
              <input ref={endpointRef} id="run-endpoint" type="url" value={endpoint} onChange={(event) => { setEndpoint(event.target.value); setValidation(null); }} aria-invalid={validation?.field === 'endpoint'} aria-describedby={validation?.field === 'endpoint' ? 'run-validation-summary' : undefined} placeholder="https://example.com/v1/chat/completions" className={`${fieldClass} font-mono`} />
              <p className={helpClass}>OpenAI-compatible Chat Completions의 전체 HTTP 또는 HTTPS URL을 입력합니다.</p>
            </div>
            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <label htmlFor="run-model" className={labelClass}>Model <span className="text-fail">필수</span></label>
                <input ref={modelRef} id="run-model" value={model} onChange={(event) => { setModel(event.target.value); setValidation(null); }} aria-invalid={validation?.field === 'model'} aria-describedby={validation?.field === 'model' ? 'run-validation-summary' : undefined} placeholder="예: example-model" className={fieldClass} />
                <p className={helpClass}>Application이 Chat Completions 요청 body에서 인식하는 모델 식별자입니다.</p>
              </div>
              <div>
                <label htmlFor="run-revision" className={labelClass}>Revision <span className="text-sub">선택</span></label>
                <input id="run-revision" value={revision} onChange={(event) => { setRevision(event.target.value); setValidation(null); }} placeholder="예: v2, model-2026-09, commit SHA" className={fieldClass} />
              </div>
            </div>
          </fieldset>

          <fieldset className="m-0 flex flex-col gap-4 border-0 p-0 pt-6">
            <legend className="float-left mb-1 w-full p-0">
              <span className="gb-section-title block">Quality Gate 기준</span>
              <span className="mt-1 block text-[13px] text-sub">
                판정에 반영할 지표와 최소 기준을 정합니다. 기본 설정(기대 일치율·실행 성공률 95% 반영, 응답 수신률 미반영)을 바꾸지 않으면 서버 기본 정책을 사용합니다.
              </span>
            </legend>
            <div className="flex flex-col divide-y divide-line rounded-md border border-line bg-panel">
              {QUALITY_GATE_POLICY_METRICS.map(({ key, label, field, defaultPlaceholder }) => {
                const metricDraft = policyDraft[key];
                const gatingId = `run-${key}-gating`;
                const thresholdId = `run-${key}-threshold`;
                const thresholdInvalid = validation?.field === field;
                const gatingInvalid = validation?.field === 'gating';
                const refMap: Record<QualityGatePolicyMetricKey, React.RefObject<HTMLInputElement | null>> = {
                  assertionPassRate: assertionThresholdRef,
                  executionSuccessRate: executionThresholdRef,
                  responseReceiptRate: responseReceiptThresholdRef,
                };
                return (
                  <div key={key} className="grid items-end gap-4 p-4 sm:grid-cols-[minmax(0,1fr)_200px]">
                    <label htmlFor={gatingId} className="flex cursor-pointer items-center gap-2.5 self-center text-sm font-medium text-ink">
                      <input
                        ref={key === 'assertionPassRate' ? assertionGatingRef : undefined}
                        id={gatingId}
                        type="checkbox"
                        checked={metricDraft.gating}
                        onChange={(event) => {
                          const checked = event.target.checked;
                          setPolicyDraft((current) => ({
                            ...current,
                            [key]: { ...current[key], gating: checked },
                          }));
                          setValidation(null);
                        }}
                        aria-invalid={gatingInvalid}
                        aria-describedby={gatingInvalid ? 'quality-gate-policy-help run-validation-summary' : 'quality-gate-policy-help'}
                        className="h-4 w-4 accent-accent"
                      />
                      <span>{label} 판정 반영</span>
                    </label>
                    <div>
                      <label htmlFor={thresholdId} className={labelClass}>{label} 최소 기준 (%)</label>
                      <input
                        ref={refMap[key]}
                        id={thresholdId}
                        type="number"
                        inputMode="decimal"
                        min={QUALITY_GATE_PERCENT_MIN}
                        max={QUALITY_GATE_PERCENT_MAX}
                        step="0.01"
                        disabled={!metricDraft.gating}
                        value={metricDraft.thresholdPercent}
                        onChange={(event) => {
                          const value = event.target.value;
                          setPolicyDraft((current) => ({
                            ...current,
                            [key]: { ...current[key], thresholdPercent: value },
                          }));
                          setValidation(null);
                        }}
                        aria-invalid={thresholdInvalid}
                        aria-describedby={thresholdInvalid ? 'quality-gate-policy-help run-validation-summary' : 'quality-gate-policy-help'}
                        placeholder={metricDraft.gating ? defaultPlaceholder : '판정 미반영'}
                        className={`${fieldClass} tabular-nums disabled:cursor-not-allowed disabled:bg-canvas disabled:text-off`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
            <p id="quality-gate-policy-help" className="m-0 text-xs text-sub">
              최소 1개 이상의 지표를 판정에 반영해야 하며, 반영하는 지표는 최소 기준을 입력해야 합니다. 반영하지 않는 지표도 결과 화면에 값이 표시됩니다.
            </p>
          </fieldset>
        </form>

        <aside aria-labelledby="run-summary-heading" className="flex flex-col gap-5 rounded-lg border border-line bg-panel p-6 lg:sticky lg:top-6">
          <h2 id="run-summary-heading" className="gb-section-title">접수 전 확인</h2>
          <dl className="m-0 flex flex-col divide-y divide-line text-sm">
            <div className="flex justify-between gap-4 pb-3"><dt className="text-sub">TestSuite</dt><dd className="m-0 text-right text-ink">{selectedSuite?.name || '—'}</dd></div>
            <div className="flex justify-between gap-4 py-3"><dt className="text-sub">예상 실행 수</dt><dd className="m-0 text-ink"><span className="gb-num">{caseCount}</span>회</dd></div>
            <div className="py-3"><dt className="text-sub">Application</dt><dd className="m-0 mt-1 break-all font-mono text-xs text-ink">{normalizedEndpoint || '—'}</dd><dd className="m-0 mt-1 text-xs text-sub">Model: {normalizedModel || '입력 필요'}</dd>{normalizedRevision && <dd className="m-0 mt-1 text-xs text-sub">Revision: {normalizedRevision}</dd>}</div>
            <div className="pt-3"><dt className="text-sub">Quality Gate 기준</dt><dd className="m-0 mt-1 text-ink">{policySummary}</dd></div>
          </dl>
          <p className="m-0 text-xs leading-relaxed text-sub">각 Snapshot은 Application에서 1회 실행됩니다. 응답 행동 분류는 GuardBench가 내부에서 일관되게 수행합니다.</p>
          {validation && <p id="run-validation-summary" className="m-0 rounded-md bg-fail-soft px-4 py-3 text-sm font-medium text-fail">{validation.message}</p>}
          {submitError !== null && <RequestErrorBanner
            error={submitError}
            fallbackMessage="테스트 실행 요청에 실패했습니다."
            messageOverride={hasSubmitErrorMessage(submitError) ? submitErrorMessage(submitError) : undefined}
          />}
          <button type="button" onClick={handleRun} disabled={!canSubmit} aria-describedby={validation ? 'run-validation-summary' : undefined} className="inline-flex h-11 w-full items-center justify-center rounded-md bg-solid text-sm font-medium text-on-solid hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60">{submitting ? '실행 요청 중...' : '테스트 실행 요청'}</button>
        </aside>
      </div>
    </section>
  );
};
