import React, { useEffect, useMemo, useState } from 'react';
import { StatCard } from '../common/StatCard';
import { StatusGlyph } from '../common/StatusMark';
import { presentStatus } from '../common/statusPresentation';
import { RequestErrorBanner } from '../common/RequestErrorBanner';
import { formatShortDateTime } from '../common/dateTime';
import { progressStatusLabel } from '../common/statusLabels';
import {
  QUALITY_GATE_METRIC_PRESENTATION,
  qualityGatePercentageLabels,
  qualityGatePresentation,
} from './qualityGatePresentation';
import { getTestSuites } from '../../services/testSuiteService';
import { listTestRuns, type TestRunListItemRes } from '../../services/testRunService';

interface DashboardViewProps {
  onGoNewRun: () => void;
  onGoRuns: () => void;
  onSelectRun: (runId: string) => void;
}

const RECENT_PAGE_SIZE = 100;

/** 확인이 필요한 Run의 이유. 서버가 준 passed=false 지표만 이유로 쓴다. */
const attentionReason = (run: TestRunListItemRes) => {
  if (run.qualityGateStatus === 'FAIL' && run.qualityGateMetrics) {
    const metrics = run.qualityGateMetrics;
    const failed = (Object.keys(QUALITY_GATE_METRIC_PRESENTATION) as Array<keyof typeof QUALITY_GATE_METRIC_PRESENTATION>)
      .filter((key) => !metrics[key].passed)
      .map((key) => {
        const { valueLabel, thresholdLabel } = qualityGatePercentageLabels(metrics[key].value, metrics[key].threshold);
        return `${QUALITY_GATE_METRIC_PRESENTATION[key].label} ${valueLabel}, 최소 기준 ${thresholdLabel}`;
      });
    if (failed.length > 0) return failed.join(' · ');
  }
  return qualityGatePresentation(run.qualityGateStatus).missingMetricsDescription;
};

const needsAttention = (run: TestRunListItemRes) => (
  run.status === 'FINISHED'
  && (run.qualityGateStatus === 'FAIL' || run.qualityGateStatus === 'NOT_EVALUATED' || run.executionOutcome === 'ERROR')
);

export const DashboardView: React.FC<DashboardViewProps> = ({ onGoNewRun, onGoRuns, onSelectRun }) => {
  const [runs, setRuns] = useState<TestRunListItemRes[]>([]);
  const [suiteTotal, setSuiteTotal] = useState(0);
  const [suiteLoaded, setSuiteLoaded] = useState(0);
  const [suiteNames, setSuiteNames] = useState<Map<string, string>>(new Map());
  const [testCaseTotal, setTestCaseTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [hasLoadedData, setHasLoadedData] = useState(false);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    let isMounted = true;
    const load = async () => {
      setIsLoading(true);
      setLoadError(null);
      try {
        const [suiteResponse, runResponse] = await Promise.all([
          getTestSuites({ size: RECENT_PAGE_SIZE }),
          listTestRuns({ size: RECENT_PAGE_SIZE }),
        ]);
        if (!isMounted) return;
        setSuiteTotal(suiteResponse.page.totalElements);
        setSuiteLoaded(suiteResponse.items.length);
        setSuiteNames(new Map(suiteResponse.items.map((suite) => [String(suite.id), suite.name])));
        setTestCaseTotal(suiteResponse.items.reduce((sum, suite) => sum + suite.testCaseCount, 0));
        setRuns(runResponse.items);
        setHasLoadedData(true);
      } catch (error) {
        if (isMounted) {
          setLoadError(error);
        }
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };
    load();
    return () => { isMounted = false; };
  }, [reloadToken]);

  const summary = useMemo(() => {
    const finished = runs.filter((run) => run.status === 'FINISHED');
    const gateCounts = {
      PASS: finished.filter((run) => run.qualityGateStatus === 'PASS').length,
      FAIL: finished.filter((run) => run.qualityGateStatus === 'FAIL').length,
      NOT_EVALUATED: finished.filter((run) => run.qualityGateStatus === 'NOT_EVALUATED').length,
    };
    return {
      finished,
      gateCounts,
      attention: finished.filter(needsAttention),
      inProgress: runs.filter((run) => run.status !== 'FINISHED'),
    };
  }, [runs]);

  const suiteLabel = (suiteId: number) => {
    const name = suiteNames.get(String(suiteId));
    return name ? `${name} #${suiteId}` : `Suite #${suiteId}`;
  };

  const headline = (() => {
    if (runs.length === 0) return { text: '아직 실행한 테스트가 없습니다.', emphasis: null };
    if (summary.finished.length === 0) return { text: `최근 조회한 Run ${runs.length}건이 아직 진행 중입니다.`, emphasis: null };
    const failCount = summary.gateCounts.FAIL;
    if (failCount === 0) {
      return { text: `최근 종료된 Run ${summary.finished.length}건 중 Quality Gate 실패는 없습니다.`, emphasis: null };
    }
    return {
      text: `최근 종료된 Run ${summary.finished.length}건 중 `,
      emphasis: `${failCount}건이 Quality Gate를 통과하지 못했습니다.`,
    };
  })();

  const distributionTotal = summary.gateCounts.PASS + summary.gateCounts.FAIL + summary.gateCounts.NOT_EVALUATED;

  return (
    <section className="flex flex-col gap-10 animate-rise" aria-busy={isLoading}>
      {loadError !== null && (
        <RequestErrorBanner
          error={loadError}
          fallbackMessage="대시보드 데이터를 불러오지 못했습니다."
          stale={hasLoadedData}
          onRetry={() => setReloadToken((token) => token + 1)}
        />
      )}

      {!hasLoadedData && isLoading && (
        <div className="flex max-w-[1000px] flex-col gap-4" role="status">
          <span className="sr-only">대시보드 데이터를 불러오는 중입니다.</span>
          <span aria-hidden="true" className="h-3.5 w-56 rounded bg-track" />
          <span aria-hidden="true" className="h-10 w-full max-w-[720px] rounded bg-track" />
          <span aria-hidden="true" className="mt-4 grid grid-cols-2 gap-6 sm:grid-cols-4">
            {[0, 1, 2, 3].map((key) => <span key={key} className="h-16 rounded bg-track" />)}
          </span>
        </div>
      )}

      {hasLoadedData && (
        <>
          <div className="flex max-w-[1000px] flex-col gap-7">
            <div className="flex flex-col gap-3">
              <p className="m-0 text-[13px] text-sub">
                최근 조회한 Suite <span className="gb-num">{suiteLoaded}</span>개, Run <span className="gb-num">{runs.length}</span>건 기준
              </p>
              <h1 className="m-0 text-[28px] font-bold leading-tight tracking-tight sm:text-[40px]">
                {headline.text}
                {headline.emphasis && <span className="text-fail">{headline.emphasis}</span>}
              </h1>
              {runs.length === 0 && (
                <div>
                  <button
                    type="button"
                    onClick={onGoNewRun}
                    className="mt-2 h-10 rounded-md bg-solid px-4 text-sm font-medium text-on-solid"
                  >
                    새 테스트 실행
                  </button>
                </div>
              )}
            </div>
            <dl className="m-0 grid grid-cols-2 gap-6 sm:grid-cols-4">
              <StatCard label="테스트 스위트" value={suiteTotal} note="등록된 전체 스위트" />
              <StatCard label="테스트 케이스" value={testCaseTotal} note="조회한 스위트의 활성 케이스 합계" />
              <StatCard label="최근 실행" value={runs.length} note="최근 조회한 Run" />
              <StatCard
                label="Gate 실패"
                value={summary.gateCounts.FAIL}
                note="최근 조회한 Run 기준"
                tone={summary.gateCounts.FAIL > 0 ? 'fail' : undefined}
              />
            </dl>
          </div>

          {runs.length > 0 && (
            <div className="flex flex-wrap items-start gap-10">
              <section aria-labelledby="dashboard-attention" className="flex min-w-0 flex-[2_1_560px] flex-col">
                <div className="flex items-baseline justify-between gap-3 border-b border-ink pb-2.5">
                  <h2 id="dashboard-attention" className="m-0 text-[13px] font-medium text-sub">확인이 필요한 Run</h2>
                  <button type="button" onClick={onGoRuns} className="text-[13px] text-accent hover:text-accent-strong">
                    실행 이력 전체
                  </button>
                </div>
                {summary.attention.length === 0 ? (
                  <p className="m-0 py-6 text-sub">최근 종료된 Run 가운데 확인이 필요한 Run이 없습니다.</p>
                ) : (
                  <ul className="m-0 list-none p-0">
                    {summary.attention.slice(0, 5).map((run) => {
                      const gate = run.qualityGateStatus
                        ? presentStatus('gate', run.qualityGateStatus)
                        : presentStatus('execution', run.executionOutcome ?? '');
                      return (
                        <li key={run.id} className="border-b border-line">
                          <button
                            type="button"
                            onClick={() => onSelectRun(String(run.id))}
                            aria-label={`Run ${run.id} 결과 상세 보기, ${gate.label}`}
                            className="grid w-full grid-cols-[64px_minmax(0,1fr)] items-center gap-x-5 gap-y-1 py-4 text-left hover:bg-select sm:grid-cols-[72px_minmax(0,1fr)_auto]"
                          >
                            <span className="gb-num text-[26px] font-medium leading-none">#{run.id}</span>
                            <span className="flex min-w-0 flex-col gap-0.5">
                              <span className={`inline-flex items-center gap-2 text-[17px] font-semibold ${gate.emphasize ? 'text-fail' : 'text-ink'}`}>
                                <StatusGlyph shape={gate.shape} tone={gate.tone} size={9} />
                                {gate.label}
                              </span>
                              <span className="text-[13px] text-sub">
                                {attentionReason(run)} · {suiteLabel(run.testSuiteId)}
                              </span>
                            </span>
                            <span className="gb-num col-start-2 text-xs text-sub sm:col-start-auto">{formatShortDateTime(run.completedAt ?? run.createdAt)}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>

              <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-8">
                <section aria-labelledby="dashboard-progress" className="flex flex-col gap-3.5">
                  <h2 id="dashboard-progress" className="gb-section-title">진행 중</h2>
                  {summary.inProgress.length === 0 ? (
                    <p className="m-0 text-sub">진행 중인 Run이 없습니다.</p>
                  ) : (
                    summary.inProgress.slice(0, 4).map((run) => (
                      <div key={run.id} className="flex flex-col gap-2">
                        <div className="flex justify-between gap-3">
                          <span>
                            <button
                              type="button"
                              onClick={() => onSelectRun(String(run.id))}
                              className="gb-num font-medium text-accent hover:text-accent-strong"
                            >
                              #{run.id}
                            </button>{' '}
                            <span className="text-xs text-sub">{progressStatusLabel(run.status)} · Suite {run.testSuiteId}</span>
                          </span>
                          <span className="gb-num">{run.progress.processedTestCaseCount} / {run.testCaseCount}</span>
                        </div>
                        <span
                          role="progressbar"
                          aria-label={`Run ${run.id} 처리한 케이스`}
                          aria-valuemin={0}
                          aria-valuemax={run.testCaseCount}
                          aria-valuenow={run.progress.processedTestCaseCount}
                          className="block h-1.5 overflow-hidden rounded-full bg-track"
                        >
                          <span className="block h-1.5 bg-accent" style={{ width: `${Math.min(100, Math.max(0, run.progress.percent))}%` }} />
                        </span>
                      </div>
                    ))
                  )}
                </section>

                <section aria-labelledby="dashboard-distribution" className="flex flex-col gap-3.5">
                  <h2 id="dashboard-distribution" className="gb-section-title">
                    Quality Gate 분포 · 종료 <span className="gb-num">{summary.finished.length}</span>건
                  </h2>
                  {distributionTotal > 0 && (
                    <div
                      role="img"
                      aria-label={`통과 ${summary.gateCounts.PASS}건, 실패 ${summary.gateCounts.FAIL}건, 평가 불가 ${summary.gateCounts.NOT_EVALUATED}건`}
                      className="flex h-3 gap-0.5"
                    >
                      {summary.gateCounts.PASS > 0 && <span className="bg-pass" style={{ flex: summary.gateCounts.PASS }} />}
                      {summary.gateCounts.FAIL > 0 && <span className="bg-fail" style={{ flex: summary.gateCounts.FAIL }} />}
                      {summary.gateCounts.NOT_EVALUATED > 0 && (
                        <span className="box-border border-[1.5px] border-sub" style={{ flex: summary.gateCounts.NOT_EVALUATED }} />
                      )}
                    </div>
                  )}
                  <dl className="m-0 flex flex-col gap-2">
                    {([
                      ['PASS', '통과'],
                      ['FAIL', '실패'],
                      ['NOT_EVALUATED', '평가 불가'],
                    ] as const).map(([status, label]) => {
                      const presented = presentStatus('gate', status);
                      return (
                        <div key={status} className="flex justify-between">
                          <dt className="flex items-center gap-2">
                            <StatusGlyph shape={presented.shape} tone={presented.tone} />
                            {label}
                          </dt>
                          <dd className={`gb-num m-0 ${status === 'FAIL' && summary.gateCounts.FAIL > 0 ? 'text-fail' : ''}`}>
                            {summary.gateCounts[status]}
                          </dd>
                        </div>
                      );
                    })}
                  </dl>
                </section>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
};
