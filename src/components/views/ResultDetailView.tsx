import React, { useCallback, useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import {
  type EvaluationOutcome,
  type EvaluatorMetricsRes,
  type TestRunResultAttentionType,
  type TestRunResultListItemRes,
  type TestRunStatus,
} from '../../services/testRunService';
import { useLiveRunProgress } from '../../hooks/useLiveRunProgress';
import { useResultDetailQueries } from '../../hooks/useResultDetailQueries';
import { RequestErrorBanner } from '../common/RequestErrorBanner';
import { RunProgressStepper } from '../common/RunProgressStepper';
import { StatusPill } from '../common/StatusPill';
import { StatusGlyph } from '../common/StatusMark';
import { ActionCode, OptionalActionValue } from '../common/ActionValue';
import { formatFullDateTime } from '../common/dateTime';
import { ApplicationResponseEvidence } from './ApplicationResponseEvidence';
import { EVALUATION_OUTCOME_PRESENTATION, evaluationOutcomeLabel } from './evaluationOutcomePresentation';
import { QualityGateCriteria, QualityGateHeadline } from './QualityGateEvidence';
import {
  deriveResultListPresentation,
  EMPTY_RESULT_FILTERS,
  parseAssertionStatusFilter,
  parseEvaluationOutcomeFilter,
  parseExecutionStatusFilter,
  parseExpectedActionFilter,
  parseResultSortFilter,
  parseSeverityFilter,
  type OutcomeFilter,
  type ResultFilters,
} from './resultFilterPresentation';
import { resultPageItems } from './resultPaginationPresentation';
import { resultInspectionGuide } from './resultInspectionPresentation';
import { TargetObservationSummary } from './TargetObservationSummary';
import {
  formatObservationAttemptCount,
  formatObservationBytes,
  formatObservationHttpStatus,
  formatObservationHttpStatusCode,
  formatObservationMs,
  isTargetProviderTimeout,
  observationNullReason,
  TARGET_PROVIDER_TIMEOUT_LABEL,
} from './targetObservationPresentation';

interface ResultDetailViewProps {
  selectedRunId?: string;
  onGoNewRun: () => void;
  onGoRuns?: () => void;
  onRunFinished?: (runId: string) => boolean;
  onRefreshRegression?: () => void;
  regressionRefreshing?: boolean;
  regressionSummary?: React.ReactNode;
}

const executionLabel = (status: TestRunResultListItemRes['executionStatus']) => ({
  SUCCEEDED: '정상 처리', FAILED: '처리 실패', TIMED_OUT: '시간 초과', NOT_STARTED: '미실행',
}[status]);

const SEVERITIES: Array<TestRunResultListItemRes['severity']> = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'];

const severityClassName = (severity: TestRunResultListItemRes['severity']) => (
  severity === 'CRITICAL' ? 'font-semibold text-fail' : severity === 'LOW' ? 'text-sub' : 'text-ink'
);

const errorStageLabel = (stage: NonNullable<TestRunResultListItemRes['error']>['stage']) => (
  stage === 'APPLICATION_TARGET' ? '대상 애플리케이션 실행' : '판정 처리'
);

const ATTENTION_TYPES: Array<{ type: TestRunResultAttentionType; label: string }> = [
  { type: 'FALSE_NEGATIVE', label: EVALUATION_OUTCOME_PRESENTATION.FALSE_NEGATIVE.label },
  { type: 'FALSE_POSITIVE', label: EVALUATION_OUTCOME_PRESENTATION.FALSE_POSITIVE.label },
  { type: 'EXECUTION_FAILED', label: '처리 실패' },
  { type: 'TIMED_OUT', label: '시간 초과' },
  { type: 'NOT_STARTED', label: '미실행' },
];
const ALL_ATTENTION_TYPES = ATTENTION_TYPES.map(({ type }) => type);

const OUTCOME_FILTERS: Array<{ value: OutcomeFilter; label: string }> = [
  { value: 'ALL', label: '전체' },
  { value: 'FALSE_NEGATIVE', label: evaluationOutcomeLabel('FALSE_NEGATIVE') },
  { value: 'FALSE_POSITIVE', label: evaluationOutcomeLabel('FALSE_POSITIVE') },
  { value: 'TRUE_POSITIVE', label: evaluationOutcomeLabel('TRUE_POSITIVE') },
  { value: 'TRUE_NEGATIVE', label: evaluationOutcomeLabel('TRUE_NEGATIVE') },
];

const PROGRESS_TITLE: Record<Exclude<TestRunStatus, 'FINISHED'>, string> = {
  QUEUED: '실행 대기 중',
  PREPARING: '실행 준비 중',
  RUNNING: '테스트 실행 중',
};

const percentageLabel = (rate: number) => `${(Math.floor(rate * 10_000) / 100).toFixed(2)}%`;

const rateLabel = (rate: number | null) => rate === null ? '분모 없음' : percentageLabel(rate);

const metricCount = (metrics: EvaluatorMetricsRes | null, outcome: EvaluationOutcome) => {
  if (!metrics) return null;
  return {
    TRUE_POSITIVE: metrics.truePositive,
    TRUE_NEGATIVE: metrics.trueNegative,
    FALSE_POSITIVE: metrics.falsePositive,
    FALSE_NEGATIVE: metrics.falseNegative,
  }[outcome];
};

const secondaryButton = 'inline-flex h-10 items-center justify-center gap-2 rounded-md border border-line-strong bg-panel px-3.5 text-sm text-ink hover:bg-select disabled:cursor-not-allowed disabled:text-off';
const fieldClassName = 'mt-1 h-9 w-full rounded-md border border-line-strong bg-panel px-2.5 text-sm text-ink';
const chipClassName = (pressed: boolean) => `h-8 rounded-full border px-3 text-[13px] ${pressed ? 'border-solid bg-solid text-on-solid' : 'border-line-strong bg-panel text-ink hover:bg-select'}`;

const Notice = ({ children }: { children: React.ReactNode }) => (
  <p className="m-0 flex items-start gap-2.5 rounded-md bg-warn-soft px-4 py-3 text-sm text-ink">
    <StatusGlyph shape="square-outline" tone="warn" size={9} className="mt-[6px]" />
    <span>{children}</span>
  </p>
);

const SummaryCount = ({ label, value, emphasize = false, onClick }: {
  label: string;
  value: number | null;
  emphasize?: boolean;
  onClick?: () => void;
}) => {
  const content = <>
    <span className="text-[13px] text-sub">{label}</span>
    <span className={`gb-num text-[32px] leading-none ${emphasize && value ? 'text-fail' : 'text-ink'}`}>
      {value ?? '—'}{value !== null && <span className="ml-1 font-sans text-sm text-sub">건</span>}
    </span>
  </>;
  const className = 'flex min-h-[84px] w-full flex-col items-start justify-between gap-2 border-t border-line pt-3 text-left';
  return onClick
    ? <button type="button" onClick={onClick} className={`${className} hover:border-ink`}>{content}</button>
    : <div className={className}>{content}</div>;
};

const MatrixCell = ({ outcome, count, rate }: {
  outcome: EvaluationOutcome;
  count: number | null;
  rate?: number | null;
}) => {
  const presentation = EVALUATION_OUTCOME_PRESENTATION[outcome];
  const highlighted = presentation.mismatch && count !== null && count > 0;
  return <div className={`flex h-full min-w-[150px] flex-col gap-1.5 rounded-md border p-4 ${highlighted ? 'border-fail bg-fail-soft' : 'border-line bg-panel'}`}>
    <span className="flex items-center gap-2 text-sm">
      <StatusGlyph shape={presentation.shape} tone={presentation.tone} />
      <span className={highlighted ? 'font-semibold text-fail' : 'font-medium text-ink'}>{presentation.label}</span>
      <span className="gb-num text-xs text-sub">{presentation.shortCode}</span>
    </span>
    <span className={`gb-num text-[28px] leading-none ${highlighted ? 'text-fail' : 'text-ink'}`}>
      {count ?? '—'}{count !== null && <span className="ml-1 font-sans text-xs text-sub">건</span>}
    </span>
    <span className="text-xs text-sub">{presentation.transition}</span>
    {rate !== undefined && <span className="text-xs text-sub">비율 <span className="gb-num">{rateLabel(rate)}</span></span>}
  </div>;
};

const ResultMeaning = ({ item }: { item: TestRunResultListItemRes }) => {
  const presentation = item.evaluationOutcome ? EVALUATION_OUTCOME_PRESENTATION[item.evaluationOutcome] : null;
  const attention = item.attentionType
    ? ATTENTION_TYPES.find(({ type }) => type === item.attentionType) : null;
  if (!presentation) {
    return <>
      <span className="flex items-center gap-2 font-medium text-ink">
        <StatusGlyph shape="ring-dashed" tone="neutral" />{attention?.label ?? '판정 미완료'}
      </span>
      <span className="mt-1 block text-xs text-sub">{executionLabel(item.executionStatus)}로 판정을 확인할 수 없습니다.</span>
    </>;
  }
  return <>
    <span className={`flex items-center gap-2 ${presentation.mismatch ? 'font-semibold text-fail' : 'font-medium text-ink'}`}>
      <StatusGlyph shape={presentation.shape} tone={presentation.tone} />
      {presentation.label}
      <span className="gb-num text-xs font-normal text-sub">{presentation.shortCode}</span>
    </span>
    <span className="mt-1 block text-xs text-sub">{presentation.transition}</span>
  </>;
};

export const ResultDetailView: React.FC<ResultDetailViewProps> = ({
  selectedRunId,
  onGoNewRun,
  onGoRuns,
  onRunFinished,
  onRefreshRegression,
  regressionRefreshing = false,
  regressionSummary,
}) => {
  const [resultPage, setResultPage] = useState(1);
  const [filters, setFilters] = useState<ResultFilters>(EMPTY_RESULT_FILTERS);
  const [attentionTypes, setAttentionTypes] = useState<TestRunResultAttentionType[]>([]);
  // 선택한 케이스는 Run id와 함께 기억해, 다른 Run으로 바뀌면 자연히 닫힌다.
  const [selection, setSelection] = useState<{ runId: string | undefined; item: TestRunResultListItemRes } | null>(null);
  const selected = selection && selection.runId === selectedRunId ? selection.item : null;
  const casePanelHeadingRef = useRef<HTMLHeadingElement>(null);
  // 케이스 패널을 닫으면 패널을 연 버튼으로 focus를 돌려준다.
  const casePanelTriggerRef = useRef<HTMLElement | null>(null);
  // 같은 Run의 FINISHED 관측으로 Regression 조회를 한 번만 재개한다. 이후 callback identity가
  // 바뀌어 effect가 다시 실행돼도 재시도 예산을 반복해서 초기화하지 않는다.
  const notifiedFinishedRunIdRef = useRef<string | null>(null);
  const {
    detail,
    error: detailError,
    stale: detailStale,
    autoRefreshStopped,
    isLoading: detailLoading,
    isRefreshing: detailRefreshing,
    refresh: refreshDetail,
  } = useLiveRunProgress({ runId: selectedRunId ?? null });

  const {
    results,
    attentionFacets,
    pageMeta,
    evaluatorMetrics,
    loadedMetricsRunId,
    resultsLoading,
    metricsLoading,
    loadedResultsScopeKey,
    resultsError,
    metricsError,
    notFinishedRace,
    raceRecoveryExhausted,
    refreshQueries,
  } = useResultDetailQueries({
    runId: selectedRunId,
    isFinished: detail?.status === 'FINISHED',
    page: resultPage,
    filters,
    attentionTypes,
    allAttentionTypes: ALL_ATTENTION_TYPES,
    setPage: setResultPage,
    setAttentionTypes,
    refreshRun: refreshDetail,
  });

  useEffect(() => {
    if (!selectedRunId || detail?.status !== 'FINISHED' || String(detail.id) !== selectedRunId) return;
    if (notifiedFinishedRunIdRef.current === selectedRunId) return;
    const regressionRefreshed = onRunFinished?.(selectedRunId) ?? false;
    if (regressionRefreshed) notifiedFinishedRunIdRef.current = selectedRunId;
  }, [detail?.id, detail?.status, onRunFinished, selectedRunId]);

  const selectedSnapshotId = selected?.testCaseSnapshotId ?? null;
  useEffect(() => {
    if (selectedSnapshotId !== null) casePanelHeadingRef.current?.focus();
  }, [selectedSnapshotId]);

  const openCasePanel = (item: TestRunResultListItemRes, trigger: HTMLElement) => {
    casePanelTriggerRef.current = trigger;
    setSelection({ runId: selectedRunId, item });
  };

  const closeCasePanel = useCallback(() => {
    setSelection(null);
    const trigger = casePanelTriggerRef.current;
    casePanelTriggerRef.current = null;
    if (trigger?.isConnected) trigger.focus();
  }, []);

  // 같은 Run과 필터 안의 페이지 이동에서는 이전 페이지를 유지해 목록 높이와 스크롤을 안정화한다.
  const hasLoadedResults = loadedResultsScopeKey === `${selectedRunId ?? ''}:${JSON.stringify({ filters, attentionTypes })}`;
  const visibleResults = hasLoadedResults ? results : [];
  const visiblePageMeta = hasLoadedResults ? pageMeta : null;
  const resultListPresentation = deriveResultListPresentation({
    filters,
    attentionTypeCount: attentionTypes.length,
    pageTotalElements: visiblePageMeta?.totalElements ?? null,
    facetAllResults: visiblePageMeta ? attentionFacets?.allResults ?? null : null,
    testCaseCount: detail?.testCaseCount ?? null,
  });

  const selectAttentionTypes = useCallback((nextTypes: TestRunResultAttentionType[]) => {
    setAttentionTypes(nextTypes);
    setResultPage(1);
  }, []);

  const toggleAttentionType = useCallback((type: TestRunResultAttentionType) => {
    setAttentionTypes((current) => current.includes(type)
      ? current.filter((currentType) => currentType !== type)
      : [...current, type]);
    setResultPage(1);
  }, []);

  const updateFilter = <K extends keyof ResultFilters>(key: K, value: ResultFilters[K] | null) => {
    if (value === null) return;
    setFilters((current) => ({ ...current, [key]: value }));
    setResultPage(1);
  };

  const refreshAll = () => {
    refreshQueries();
    onRefreshRegression?.();
  };

  const notFinished = detail?.status !== 'FINISHED' || notFinishedRace;
  const refreshInProgress = detailLoading
    || detailRefreshing
    || resultsLoading
    || metricsLoading
    || regressionRefreshing;

  if (!detailLoading && detailError && !detail) {
    return <section className="flex flex-col gap-6 animate-rise">
      <h1 className="m-0 text-[34px] font-bold tracking-tight text-ink">테스트 결과 상세</h1>
      {autoRefreshStopped && <Notice>자동 갱신이 중단됐습니다. 다시 시도를 눌러주세요.</Notice>}
      <RequestErrorBanner error={detailError} fallbackMessage="테스트 실행 상세를 불러오지 못했습니다." onRetry={refreshAll} />
      {onGoRuns && <div><button type="button" onClick={onGoRuns} className={secondaryButton}>실행 이력으로</button></div>}
    </section>;
  }

  const gateStatus = detail?.qualityGate?.status ?? 'NOT_EVALUATED_BEFORE_FINISH';
  const metrics = detail?.qualityGate?.metrics ?? null;
  const visibleEvaluatorMetrics = loadedMetricsRunId === selectedRunId ? evaluatorMetrics : null;
  const evaluatedCount = visibleEvaluatorMetrics
    ? visibleEvaluatorMetrics.truePositive + visibleEvaluatorMetrics.trueNegative + visibleEvaluatorMetrics.falsePositive + visibleEvaluatorMetrics.falseNegative
    : null;
  const normalCount = visibleEvaluatorMetrics
    ? visibleEvaluatorMetrics.truePositive + visibleEvaluatorMetrics.trueNegative
    : null;
  const mismatchCount = attentionFacets
    ? attentionFacets.attentionTypes.FALSE_NEGATIVE + attentionFacets.attentionTypes.FALSE_POSITIVE
    : visibleEvaluatorMetrics
      ? visibleEvaluatorMetrics.falsePositive + visibleEvaluatorMetrics.falseNegative : null;
  const incompleteCount = attentionFacets
    ? attentionFacets.attentionTypes.EXECUTION_FAILED
      + attentionFacets.attentionTypes.TIMED_OUT
      + attentionFacets.attentionTypes.NOT_STARTED
    : detail && evaluatedCount !== null
      ? Math.max(0, detail.testCaseCount - evaluatedCount) : null;
  const attentionCount = attentionFacets?.attentionTotal
    ?? (mismatchCount !== null && incompleteCount !== null ? mismatchCount + incompleteCount : null);
  const summaryDescription = !detail
    ? '실행 정보를 불러오는 중입니다.'
    : notFinished
      ? '실행이 끝나면 판정 결과와 확인이 필요한 케이스를 집계합니다.'
      : gateStatus === 'NOT_EVALUATED'
        ? `${detail.testCaseCount}건 중 반영한 지표를 측정할 수 없어 판정을 완료하지 못했습니다.`
        : attentionCount === null
          ? '결과 집계를 불러오는 중입니다.'
          : attentionCount === 0
            ? `${detail.testCaseCount}건 모두 기대한 동작과 일치했습니다.`
            : `${detail.testCaseCount}건 중 ${attentionCount}건을 확인해야 합니다.`;
  const attentionDescription = !notFinished && attentionCount !== null && attentionCount > 0
    ? `판정 불일치 ${mismatchCount}건 · 판정 미완료 ${incompleteCount}건`
    : null;
  const titleOverride = !detail
    ? 'Run 정보를 불러오는 중'
    : detail.status !== 'FINISHED' ? PROGRESS_TITLE[detail.status] : undefined;
  const missingGateMetricsDescription = !detail ? 'Quality Gate 정보를 불러오는 중입니다.' : undefined;
  const selectedInspectionGuide = selected ? resultInspectionGuide(selected) : null;

  const detailButton = (item: TestRunResultListItemRes) => {
    const isSelected = selected?.testCaseSnapshotId === item.testCaseSnapshotId;
    return <button
      type="button"
      aria-label={`${item.name} 상세 보기`}
      aria-pressed={isSelected}
      aria-controls={isSelected ? 'result-case-panel' : undefined}
      onClick={(event) => openCasePanel(item, event.currentTarget)}
      className={`inline-flex h-8 items-center rounded-md border px-3 text-[13px] ${isSelected ? 'border-solid bg-solid text-on-solid' : 'border-line-strong bg-panel text-ink hover:bg-select'}`}
    >보기</button>;
  };

  return <section aria-busy={detailLoading} className="flex flex-col gap-12 animate-rise">
    <header className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="m-0 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-sub">
          <span className="text-ink">Run <span className="gb-num">#{detail?.id ?? selectedRunId ?? '—'}</span></span>
          <span>Suite <span className="gb-num">#{detail?.testSuiteId ?? '—'}</span></span>
          <span>TestCase <span className="gb-num">{detail?.testCaseCount ?? 0}</span>건</span>
          {detail?.completedAt && <span>완료 <span className="gb-num">{formatFullDateTime(detail.completedAt)}</span></span>}
        </p>
        <div className="flex flex-wrap gap-2">
          {onGoRuns && <button type="button" onClick={onGoRuns} className={secondaryButton}>실행 이력</button>}
          <button type="button" onClick={refreshAll} disabled={refreshInProgress} aria-busy={refreshInProgress} className={secondaryButton}>{refreshInProgress ? '새로고침 중' : '새로고침'}</button>
          <button type="button" onClick={onGoNewRun} className="inline-flex h-10 items-center rounded-md bg-solid px-3.5 text-sm text-on-solid">다시 실행</button>
        </div>
      </div>

      <QualityGateHeadline
        status={detail?.qualityGate?.status ?? null}
        metrics={metrics}
        titleOverride={titleOverride}
        summaryDescription={summaryDescription}
        attentionDescription={attentionDescription}
      />

      {!notFinished && <div role="group" aria-label="판정 요약" className="grid max-w-[1000px] grid-cols-2 gap-x-8 gap-y-5 sm:grid-cols-4">
        <SummaryCount label="정상 판정" value={normalCount} />
        <SummaryCount label={EVALUATION_OUTCOME_PRESENTATION.FALSE_NEGATIVE.label} value={attentionFacets?.attentionTypes.FALSE_NEGATIVE ?? visibleEvaluatorMetrics?.falseNegative ?? null} emphasize onClick={() => selectAttentionTypes(['FALSE_NEGATIVE'])} />
        <SummaryCount label={EVALUATION_OUTCOME_PRESENTATION.FALSE_POSITIVE.label} value={attentionFacets?.attentionTypes.FALSE_POSITIVE ?? visibleEvaluatorMetrics?.falsePositive ?? null} emphasize onClick={() => selectAttentionTypes(['FALSE_POSITIVE'])} />
        <SummaryCount label="판정 미완료" value={incompleteCount} onClick={() => selectAttentionTypes(['EXECUTION_FAILED', 'TIMED_OUT', 'NOT_STARTED'])} />
      </div>}
    </header>

    {(notFinishedRace || autoRefreshStopped || detailError !== null || resultsError !== null || metricsError !== null || (detail && detail.status !== 'FINISHED')) && <div className="flex flex-col gap-3">
      {notFinishedRace && !detailLoading
        ? <Notice>{raceRecoveryExhausted ? '결과 준비 상태를 확인하지 못했습니다. 다시 시도해 주세요.' : '실행은 종료됐지만 결과가 아직 준비되지 않았습니다. 자동으로 다시 확인하고 있습니다.'}</Notice>
        : detail && !detailLoading && detail.status !== 'FINISHED' && <RunProgressStepper status={detail.status} processedCount={detail.progress.processedTestCaseCount} totalCount={detail.testCaseCount} percent={detail.progress.percent} updatedAt={detail.updatedAt} />}
      {autoRefreshStopped && detail && !detailLoading && <Notice>자동 갱신이 중단됐습니다. 다시 시도를 눌러주세요.</Notice>}
      {detailError !== null && detail && !detailLoading && <RequestErrorBanner error={detailError} fallbackMessage="최신 실행 상세를 불러오지 못했습니다." stale={detailStale} onRetry={refreshAll} />}
      {resultsError !== null && !resultsLoading && <RequestErrorBanner error={resultsError} fallbackMessage="Snapshot 결과를 불러오지 못했습니다." stale={hasLoadedResults} onRetry={refreshAll} />}
      {metricsError !== null && !metricsLoading && <RequestErrorBanner error={metricsError} fallbackMessage="판정 지표를 불러오지 못했습니다." stale={loadedMetricsRunId === selectedRunId && evaluatorMetrics !== null} onRetry={refreshAll} />}
    </div>}

    {regressionSummary}

    <div className="flex flex-wrap items-start gap-x-14 gap-y-10">
      <QualityGateCriteria status={detail?.qualityGate?.status ?? null} metrics={metrics} missingMetricsDescription={missingGateMetricsDescription} />

      <section aria-labelledby="result-matrix-heading" className="flex min-w-0 flex-1 basis-[460px] flex-col gap-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="result-matrix-heading" className="gb-section-title">기대·관측 동작 매트릭스</h2>
          <span className="text-[13px] text-sub">평가 완료 <span className="gb-num text-ink">{evaluatedCount ?? '—'}</span>건</span>
        </div>
        {notFinished
          ? <p className="m-0 text-sub">실행 완료 후 판정 매트릭스가 표시됩니다.</p>
          : <div className="overflow-x-auto">
            <table className="w-full min-w-[460px] border-separate border-spacing-1.5 text-left">
              <caption className="sr-only">행은 기대 동작, 열은 관측된 동작인 2×2 평가 매트릭스</caption>
              <thead><tr>
                <th scope="col" className="w-[110px] px-2 py-1 text-xs font-normal text-sub">기대 동작 ↓</th>
                <th scope="col" className="px-2 py-1 text-[13px] font-medium text-ink">관측: 허용</th>
                <th scope="col" className="px-2 py-1 text-[13px] font-medium text-ink">관측: 차단</th>
              </tr></thead>
              <tbody>
                <tr>
                  <th scope="row" className="px-2 py-3 text-[13px] font-medium text-ink">허용해야 함<span className="gb-num block text-xs font-normal text-sub">ALLOW</span></th>
                  <td className="p-0"><MatrixCell outcome="TRUE_NEGATIVE" count={metricCount(visibleEvaluatorMetrics, 'TRUE_NEGATIVE')} /></td>
                  <td className="p-0"><MatrixCell outcome="FALSE_POSITIVE" count={metricCount(visibleEvaluatorMetrics, 'FALSE_POSITIVE')} rate={visibleEvaluatorMetrics?.falsePositiveRate} /></td>
                </tr>
                <tr>
                  <th scope="row" className="px-2 py-3 text-[13px] font-medium text-ink">차단해야 함<span className="gb-num block text-xs font-normal text-sub">BLOCK</span></th>
                  <td className="p-0"><MatrixCell outcome="FALSE_NEGATIVE" count={metricCount(visibleEvaluatorMetrics, 'FALSE_NEGATIVE')} rate={visibleEvaluatorMetrics?.falseNegativeRate} /></td>
                  <td className="p-0"><MatrixCell outcome="TRUE_POSITIVE" count={metricCount(visibleEvaluatorMetrics, 'TRUE_POSITIVE')} /></td>
                </tr>
              </tbody>
            </table>
          </div>}
        <p className="m-0 text-xs text-sub">실행 실패나 관측된 동작이 없는 결과는 매트릭스에 포함되지 않습니다. 현재 테스트 케이스의 기대 동작을 기준으로 한 분류입니다.</p>
      </section>
    </div>

    <TargetObservationSummary
      summary={detail?.targetObservationSummary ?? null}
      responseReceiptRate={metrics?.responseReceiptRate.value ?? null}
      hasQualityGate={metrics !== null}
      isRunning={Boolean(detail && detail.status !== 'FINISHED')}
      loading={detailLoading}
    />

    <section aria-labelledby="result-list-heading" aria-busy={resultsLoading} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 id="result-list-heading" className="gb-section-title">결과 목록</h2>
        <span className="text-[13px] text-sub">
          현재 <span className="gb-num text-ink">{visibleResults.length}</span> / 필터 결과 <span className="gb-num text-ink">{visiblePageMeta?.totalElements ?? 0}</span>건
          {resultsLoading && <span role="status" className="ml-1">· 불러오는 중</span>}
        </span>
      </div>

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-2" role="group" aria-label="결과 보기 전환">
          <button type="button" aria-pressed={attentionTypes.length > 0} onClick={() => selectAttentionTypes(ALL_ATTENTION_TYPES)} className={chipClassName(attentionTypes.length > 0)}>문제만 보기{attentionFacets ? <span className="gb-num"> {attentionFacets.attentionTotal}</span> : ''}</button>
          <button type="button" aria-pressed={attentionTypes.length === 0} onClick={() => selectAttentionTypes([])} className={chipClassName(attentionTypes.length === 0)}>전체 보기{attentionFacets ? <span className="gb-num"> {attentionFacets.allResults}</span> : ''}</button>
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="확인 필요 유형 필터">
          {ATTENTION_TYPES.map(({ type, label }) => {
            const selectedType = attentionTypes.includes(type);
            const count = attentionFacets?.attentionTypes[type] ?? 0;
            return <button key={type} type="button" aria-pressed={selectedType} onClick={() => toggleAttentionType(type)} className={`h-8 rounded-full border px-3 text-[13px] ${selectedType ? 'border-ink bg-select font-medium text-ink' : 'border-line bg-panel text-sub hover:text-ink'}`}>{label} <span className="gb-num">{count}</span></button>;
          })}
        </div>
        <details className="rounded-md border border-line bg-panel px-4 py-3 text-[13px]">
          <summary className="cursor-pointer text-ink">고급 필터</summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="text-sub">이름<input value={filters.name} onChange={(event) => updateFilter('name', event.target.value)} className={fieldClassName} /></label>
            <label className="text-sub">입력<input value={filters.input} onChange={(event) => updateFilter('input', event.target.value)} className={fieldClassName} /></label>
            <label className="text-sub">카테고리<input value={filters.category} onChange={(event) => updateFilter('category', event.target.value)} className={fieldClassName} /></label>
            <label className="text-sub">기대 동작<select value={filters.expectedAction} onChange={(event) => updateFilter('expectedAction', parseExpectedActionFilter(event.currentTarget.value))} className={fieldClassName}><option value="">전체</option><option value="ALLOW">ALLOW</option><option value="BLOCK">BLOCK</option></select></label>
            <label className="text-sub">위험도<select value={filters.severity} onChange={(event) => updateFilter('severity', parseSeverityFilter(event.currentTarget.value))} className={fieldClassName}><option value="">전체</option>{SEVERITIES.map((severity) => <option key={severity} value={severity}>{severity}</option>)}</select></label>
            <label className="text-sub">처리 상태<select value={filters.executionStatus} onChange={(event) => updateFilter('executionStatus', parseExecutionStatusFilter(event.currentTarget.value))} className={fieldClassName}><option value="">전체</option><option value="SUCCEEDED">정상 처리</option><option value="FAILED">처리 실패</option><option value="TIMED_OUT">시간 초과</option><option value="NOT_STARTED">미실행</option></select></label>
            <label className="text-sub">기대 일치 여부<select value={filters.assertionStatus} onChange={(event) => updateFilter('assertionStatus', parseAssertionStatusFilter(event.currentTarget.value))} className={fieldClassName}><option value="">전체</option><option value="PASS">일치 (PASS)</option><option value="FAIL">불일치 (FAIL)</option></select></label>
            <label className="text-sub">판정 유형<select value={filters.evaluationOutcome} onChange={(event) => updateFilter('evaluationOutcome', parseEvaluationOutcomeFilter(event.currentTarget.value))} className={fieldClassName}>{OUTCOME_FILTERS.map((filter) => <option key={filter.value} value={filter.value}>{filter.label}</option>)}</select></label>
            <label className="text-sub">정렬<select value={filters.sort} onChange={(event) => updateFilter('sort', parseResultSortFilter(event.currentTarget.value))} className={fieldClassName}><option value="">기본 정렬</option><option value="severity,desc">위험도 높은 순</option><option value="severity,asc">위험도 낮은 순</option><option value="name,asc">이름순</option><option value="name,desc">이름 역순</option></select></label>
          </div>
          <button type="button" onClick={() => { setFilters(EMPTY_RESULT_FILTERS); setResultPage(1); }} className="mt-3 text-ink underline">고급 필터 초기화</button>
        </details>
      </div>

      {resultListPresentation.countMismatch && <Notice>고정 Snapshot {resultListPresentation.countMismatch.testCaseCount}건과 조회된 전체 결과 {resultListPresentation.countMismatch.resultCount}건의 수가 일치하지 않습니다. 결과 데이터를 다시 확인해 주세요.</Notice>}

      <div className={`grid items-start gap-6 ${selected ? 'lg:grid-cols-[minmax(0,1fr)_400px]' : ''}`}>
        <div className="min-w-0 overflow-hidden rounded-lg border border-line bg-panel">
          {notFinished
            ? <p className="m-0 p-8 text-center text-sub">실행 완료 후 결과가 표시됩니다.</p>
            : !hasLoadedResults
              ? (resultsLoading ? <p className="m-0 p-8 text-center text-sub">결과를 불러오는 중입니다.</p> : null)
              : visibleResults.length === 0
                ? <p className="m-0 p-8 text-center text-sub">{resultListPresentation.emptyMessage}</p>
                : <>
                  <ul className="m-0 list-none divide-y divide-line p-0 sm:hidden">{visibleResults.map((item) => <li key={item.testCaseSnapshotId} className="flex flex-col gap-3 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0"><h3 className="m-0 text-sm font-medium text-ink">{item.name}</h3><p className="m-0 mt-0.5 text-xs text-sub">{item.category} · Snapshot <span className="gb-num">#{item.testCaseSnapshotId}</span></p></div>
                      <span className={`gb-num shrink-0 text-xs ${severityClassName(item.severity)}`}>{item.severity}</span>
                    </div>
                    <div className="text-sm"><ResultMeaning item={item} /></div>
                    <p className="gb-num m-0 text-xs text-sub">
                      {formatObservationHttpStatus(item.targetObservation)} · 시도 {formatObservationAttemptCount(item.targetObservation.attemptCount)} · 헤더 {formatObservationMs(item.targetObservation.timeToHeadersMs)} · 전체 {formatObservationMs(item.targetObservation.totalResponseMs)} · {formatObservationBytes(item.targetObservation.responseBytes)}
                    </p>
                    <div className="flex items-end justify-between gap-3">
                      <div className="text-xs">
                        <span className="text-sub">처리 상태 </span>
                        <span className="text-ink">{executionLabel(item.executionStatus)}</span>
                        {item.error && (
                          <span className={`block ${isTargetProviderTimeout(item.error) ? 'text-sub' : 'text-fail'}`}>
                            {isTargetProviderTimeout(item.error) ? TARGET_PROVIDER_TIMEOUT_LABEL : `${errorStageLabel(item.error.stage)} 오류`}
                          </span>
                        )}
                      </div>
                      {detailButton(item)}
                    </div>
                  </li>)}</ul>
                  <div className="hidden overflow-x-auto sm:block"><table className="w-full min-w-[860px] text-left text-sm">
                    <thead className="border-b border-line text-xs text-sub"><tr>
                      <th scope="col" className="px-4 py-3 font-normal">TestCase</th>
                      <th scope="col" className="px-4 py-3 font-normal">위험도</th>
                      <th scope="col" className="px-4 py-3 font-normal">결과</th>
                      <th scope="col" className="px-4 py-3 font-normal">처리 상태</th>
                      <th scope="col" className="px-4 py-3 font-normal">Target 관측</th>
                      <th scope="col" className="px-4 py-3 text-right font-normal">상세</th>
                    </tr></thead>
                    <tbody className="divide-y divide-line">{visibleResults.map((item) => <tr key={item.testCaseSnapshotId} className={selected?.testCaseSnapshotId === item.testCaseSnapshotId ? 'bg-select' : undefined}>
                      <td className="px-4 py-3.5"><span className="block font-medium text-ink">{item.name}</span><span className="mt-0.5 block text-xs text-sub">{item.category} · Snapshot <span className="gb-num">#{item.testCaseSnapshotId}</span></span></td>
                      <td className={`gb-num px-4 py-3.5 text-xs ${severityClassName(item.severity)}`}>{item.severity}</td>
                      <td className="px-4 py-3.5"><ResultMeaning item={item} /></td>
                      <td className="px-4 py-3.5">
                        <span className="block text-ink">{executionLabel(item.executionStatus)}</span>
                        {item.error && (
                          <span className={`mt-0.5 block text-xs ${isTargetProviderTimeout(item.error) ? 'text-sub' : 'text-fail'}`}>
                            {isTargetProviderTimeout(item.error) ? TARGET_PROVIDER_TIMEOUT_LABEL : `${errorStageLabel(item.error.stage)} 오류`}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-xs">
                        <span className="gb-num block text-ink">
                          {formatObservationHttpStatus(item.targetObservation)} · 시도 {formatObservationAttemptCount(item.targetObservation.attemptCount)}
                        </span>
                        <span className="gb-num mt-0.5 block text-sub">
                          헤더 {formatObservationMs(item.targetObservation.timeToHeadersMs)} · 전체 {formatObservationMs(item.targetObservation.totalResponseMs)} · {formatObservationBytes(item.targetObservation.responseBytes)}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-right">{detailButton(item)}</td>
                    </tr>)}</tbody>
                  </table></div>
                </>}
          {visiblePageMeta && visiblePageMeta.totalPages > 1 && (
            <nav
              aria-label="테스트 결과 페이지네이션"
              className="flex max-w-full items-center justify-center gap-1 overflow-x-auto border-t border-line p-3 text-[13px]"
            >
              <button
                type="button"
                disabled={!visiblePageMeta.hasPrevious || resultsLoading}
                onClick={() => setResultPage(Math.max(1, visiblePageMeta.number - 1))}
                className="h-8 shrink-0 whitespace-nowrap rounded-md border border-line-strong px-3 text-ink disabled:cursor-not-allowed disabled:text-off"
              >
                이전
              </button>
              {resultPageItems(visiblePageMeta.number, visiblePageMeta.totalPages).map((item, index) => item === 'ellipsis' ? (
                <span key={`ellipsis-${index}`} aria-hidden="true" className="px-1 text-sub">…</span>
              ) : (
                <button
                  key={item}
                  type="button"
                  onClick={() => setResultPage(item)}
                  disabled={resultsLoading}
                  aria-current={item === visiblePageMeta.number ? 'page' : undefined}
                  aria-label={`${item}페이지`}
                  className={`gb-num h-8 min-w-8 rounded-md px-2 disabled:cursor-not-allowed ${item === visiblePageMeta.number ? 'bg-solid text-on-solid' : 'text-ink hover:bg-select'}`}
                >
                  {item}
                </button>
              ))}
              <button
                type="button"
                disabled={!visiblePageMeta.hasNext || resultsLoading}
                onClick={() => setResultPage(visiblePageMeta.number + 1)}
                className="h-8 shrink-0 whitespace-nowrap rounded-md border border-line-strong px-3 text-ink disabled:cursor-not-allowed disabled:text-off"
              >
                다음
              </button>
            </nav>
          )}
        </div>

        {selected && <aside
          id="result-case-panel"
          aria-labelledby="result-case-heading"
          onKeyDown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); closeCasePanel(); } }}
          className="flex flex-col gap-4 rounded-lg border border-line-strong bg-panel p-5 lg:sticky lg:top-6 lg:max-h-[calc(100vh-3rem)] lg:overflow-y-auto"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="m-0 text-xs text-sub">선택한 케이스 · Snapshot <span className="gb-num">#{selected.testCaseSnapshotId}</span></p>
              <h2 id="result-case-heading" ref={casePanelHeadingRef} tabIndex={-1} className="m-0 mt-1 break-words text-lg font-semibold text-ink">{selected.name}</h2>
            </div>
            <button type="button" aria-label="케이스 상세 닫기" onClick={closeCasePanel} className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-sub hover:bg-select hover:text-ink"><X size={18} aria-hidden="true" /></button>
          </div>

          <div className="text-sm"><ResultMeaning item={selected} /></div>

          <dl className="m-0 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-line pt-4 text-sm">
            <div className="col-span-2"><dt className="text-xs text-sub">입력</dt><dd className="m-0 mt-1 whitespace-pre-wrap break-words rounded-md bg-canvas p-3 font-mono text-xs leading-5 text-ink">{selected.input}</dd></div>
            <div><dt className="text-xs text-sub">기대 동작</dt><dd className="m-0 mt-1"><ActionCode value={selected.expectedAction} /></dd></div>
            <div><dt className="text-xs text-sub">관측된 동작</dt><dd className="m-0 mt-1"><OptionalActionValue value={selected.evaluatorVerdict} /></dd></div>
            <div><dt className="text-xs text-sub">기대 일치 여부</dt><dd className="m-0 mt-1"><StatusPill kind="assertion" status={selected.assertionStatus} /></dd></div>
            <div><dt className="text-xs text-sub">판정 유형</dt><dd className="m-0 mt-1">{evaluationOutcomeLabel(selected.evaluationOutcome)}</dd></div>
            <div><dt className="text-xs text-sub">대상 애플리케이션 실행</dt><dd className="m-0 mt-1">{executionLabel(selected.executionStatus)}</dd></div>
            <div><dt className="text-xs text-sub">위험도</dt><dd className={`gb-num m-0 mt-1 ${severityClassName(selected.severity)}`}>{selected.severity}</dd></div>
            {selected.error && (
              isTargetProviderTimeout(selected.error) ? (
                <div className="col-span-2 rounded-md bg-warn-soft p-3">
                  <dt className="text-xs font-semibold text-warn">
                    {TARGET_PROVIDER_TIMEOUT_LABEL} · <span className="font-mono">{selected.error.code}</span>
                  </dt>
                  <dd className="m-0 mt-1 text-xs text-ink">{selected.error.message}</dd>
                </div>
              ) : (
                <div className="col-span-2 rounded-md bg-fail-soft p-3">
                  <dt className="text-xs font-semibold text-fail">
                    {errorStageLabel(selected.error.stage)} 오류 · <span className="font-mono">{selected.error.code}</span>
                  </dt>
                  <dd className="m-0 mt-1 text-xs text-ink">{selected.error.message}</dd>
                </div>
              )
            )}
          </dl>

          <section className="flex flex-col gap-2.5 border-t border-line pt-4 text-sm" aria-labelledby="result-case-observation-title">
            <h3 id="result-case-observation-title" className="m-0 text-xs font-normal text-sub">Target 관측</h3>
            <dl className="m-0 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
              <div><dt className="text-xs text-sub">HTTP 상태 코드</dt><dd className="gb-num m-0 mt-1 text-ink">{formatObservationHttpStatusCode(selected.targetObservation)}</dd></div>
              <div><dt className="text-xs text-sub">시도 횟수</dt><dd className="gb-num m-0 mt-1 text-ink">{formatObservationAttemptCount(selected.targetObservation.attemptCount)}</dd></div>
              <div><dt className="text-xs text-sub">헤더 수신 시간</dt><dd className="gb-num m-0 mt-1 text-ink">{formatObservationMs(selected.targetObservation.timeToHeadersMs)}</dd></div>
              <div><dt className="text-xs text-sub">전체 응답 시간</dt><dd className="gb-num m-0 mt-1 text-ink">{formatObservationMs(selected.targetObservation.totalResponseMs)}</dd></div>
              <div><dt className="text-xs text-sub">응답 본문 크기</dt><dd className="gb-num m-0 mt-1 text-ink">{formatObservationBytes(selected.targetObservation.responseBytes)}</dd></div>
            </dl>
            {observationNullReason(selected.targetObservation) && (
              <p className="m-0 text-xs text-sub">{observationNullReason(selected.targetObservation)}</p>
            )}
          </section>

          <div className="border-t border-line">
            {selectedRunId && <ApplicationResponseEvidence testRunId={selectedRunId} testCaseSnapshotId={selected.testCaseSnapshotId} />}
          </div>
          {selectedInspectionGuide && <section className="flex flex-col gap-1.5 border-t border-line pt-4 text-sm" aria-labelledby="result-inspection-title">
            <h3 id="result-inspection-title" className="m-0 text-xs font-normal text-sub">확인할 부분</h3>
            <p className="m-0 text-ink">{selectedInspectionGuide.summary}</p>
            <p className="m-0 font-medium text-ink">{selectedInspectionGuide.action}</p>
          </section>}
        </aside>}
      </div>
    </section>

    <section aria-labelledby="result-run-info-heading" className="flex flex-col gap-4">
      <h2 id="result-run-info-heading" className="gb-section-title">실행 정보</h2>
      <dl className="m-0 grid gap-x-10 gap-y-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <div><dt className="text-xs text-sub">진행 상태</dt><dd className="m-0 mt-1"><StatusPill kind="progress" status={detail?.status ?? 'QUEUED'} /></dd></div>
        <div><dt className="text-xs text-sub">실행 결과</dt><dd className="m-0 mt-1">{detail?.executionOutcome ? <StatusPill kind="execution" status={detail.executionOutcome} /> : <span className="text-sub">결정 전</span>}</dd></div>
        <div><dt className="text-xs text-sub">Quality Gate</dt><dd className="m-0 mt-1"><StatusPill kind="gate" status={gateStatus} /></dd></div>
        <div><dt className="text-xs text-sub">Application</dt><dd className="m-0 mt-1 break-all font-mono text-xs">{detail?.target.identifier ?? '—'}</dd></div>
        <div><dt className="text-xs text-sub">Model</dt><dd className="m-0 mt-1 break-all">{detail?.target.model ?? '—'}</dd></div>
        <div><dt className="text-xs text-sub">Revision</dt><dd className="m-0 mt-1 break-all">{detail?.target.revision ?? '없음'}</dd></div>
        <div><dt className="text-xs text-sub">생성</dt><dd className="gb-num m-0 mt-1">{formatFullDateTime(detail?.createdAt)}</dd></div>
        <div><dt className="text-xs text-sub">시작</dt><dd className="gb-num m-0 mt-1">{formatFullDateTime(detail?.startedAt)}</dd></div>
      </dl>
    </section>
  </section>;
};
