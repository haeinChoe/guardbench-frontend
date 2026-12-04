import type { RegressionSummaryState } from '../../hooks/useRegressionComparison';
import { RequestErrorBanner } from '../common/RequestErrorBanner';

interface RegressionSummaryEntryProps {
  regression: RegressionSummaryState;
  onOpenDetail: () => void;
}

/** 결과 상세 안의 회귀 비교 한 줄 요약. 수치는 서버가 준 비교 요약 그대로다. */
export function RegressionSummaryEntry({ regression, onOpenDetail }: RegressionSummaryEntryProps) {
  const {
    runId,
    summary,
    loading,
    error,
    hasLoadedCandidates,
    hasComparableRun,
    notFinished,
    selectedCandidate,
    selectedAutomatically,
    retry,
  } = regression;

  return (
    <section
      aria-labelledby="regression-summary-heading"
      className="flex max-w-[1000px] flex-col gap-3 rounded-lg border border-line bg-panel px-5 py-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 id="regression-summary-heading" className="m-0 text-xs font-normal text-sub">과거 Run 대비 변화</h2>
          <div aria-live="polite" className="text-base">
            {loading && !selectedCandidate && <p className="m-0 text-sub">비교 가능한 과거 Run을 확인하고 있습니다.</p>}
            {loading && selectedCandidate && <p className="m-0 text-sub">선택한 Run과의 변화 요약을 불러오고 있습니다.</p>}
            {!loading && notFinished && <p className="m-0 text-sub">현재 Run이 종료되면 비교 가능한 과거 Run을 자동으로 확인합니다.</p>}
            {!loading && !notFinished && hasLoadedCandidates && !hasComparableRun && (
              <p className="m-0 text-sub">현재 비교 가능한 과거 Run이 없습니다.</p>
            )}
            {!loading && selectedCandidate && summary && (
              <p className="m-0">
                Run <span className="gb-num">#{selectedCandidate.id}</span>와 비교하면{' '}
                <span className={summary.regressedCount > 0 ? 'font-semibold text-fail' : ''}>
                  <span className="gb-num">{summary.regressedCount}</span>건 악화
                </span>
                , <span className="gb-num">{summary.improvedCount}</span>건 개선
                , <span className="gb-num">{summary.unchangedCount}</span>건 변화 없음
                {summary.notComparableCount > 0 && <>, <span className="gb-num">{summary.notComparableCount}</span>건 비교 불가</>}
                {selectedAutomatically && <span className="text-xs text-sub"> · 기준 Run 자동 선택</span>}
              </p>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenDetail}
          disabled={!runId || !hasComparableRun || notFinished}
          className="h-10 shrink-0 rounded-md border border-line-strong bg-panel px-3.5 text-sm text-ink hover:bg-select disabled:cursor-not-allowed disabled:text-off"
        >
          회귀 상세 보기
        </button>
      </div>

      {error !== null && !loading && (
        <RequestErrorBanner
          error={error}
          fallbackMessage="Regression 요약을 불러오지 못했습니다."
          onRetry={retry}
        />
      )}
    </section>
  );
}
