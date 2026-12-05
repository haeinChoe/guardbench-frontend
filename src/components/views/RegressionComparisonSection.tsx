import { useMemo, useState } from 'react';
import type { RegressionDetailState } from '../../hooks/useRegressionComparison';
import type { RegressionChangeType } from '../../services/regressionService';
import { ActionCode, OptionalActionValue } from '../common/ActionValue';
import { RequestErrorBanner } from '../common/RequestErrorBanner';
import { StatusGlyph, StatusMark, type StatusShape, type StatusTone } from '../common/StatusMark';
import { formatShortDateTime } from '../common/dateTime';
import {
  regressionChangeTypeLabel,
  regressionDetailSummaryGroups,
  regressionDistribution,
  type RegressionDistributionSegment,
} from './regressionSummary';

interface RegressionComparisonSectionProps {
  regression: RegressionDetailState;
}

const changeTypeMark = (changeType: RegressionChangeType | null): { shape: StatusShape; tone: StatusTone; emphasize: boolean } => {
  if (changeType === 'SECURITY_REGRESSION' || changeType === 'USABILITY_REGRESSION') {
    return { shape: 'square', tone: 'fail', emphasize: true };
  }
  if (changeType === 'IMPROVEMENT') return { shape: 'dot', tone: 'pass', emphasize: false };
  if (changeType === 'POLICY_BEHAVIOR_CHANGED') return { shape: 'square-outline', tone: 'warn', emphasize: false };
  if (changeType === 'NO_CHANGE') return { shape: 'ring', tone: 'neutral', emphasize: false };
  return { shape: 'ring-dashed', tone: 'neutral', emphasize: false };
};

const segmentPresentation: Record<RegressionDistributionSegment['tone'], { bar: string; shape: StatusShape; tone: StatusTone }> = {
  regressed: { bar: 'bg-fail', shape: 'square', tone: 'fail' },
  improved: { bar: 'bg-pass', shape: 'dot', tone: 'pass' },
  unchanged: { bar: 'bg-line-strong', shape: 'ring', tone: 'neutral' },
  notComparable: { bar: 'bg-off', shape: 'ring-dashed', tone: 'neutral' },
  other: { bar: 'bg-sub', shape: 'square-outline', tone: 'neutral' },
};

const secondaryButton = 'inline-flex h-10 shrink-0 items-center justify-center rounded-md border border-line-strong bg-panel px-3.5 text-sm text-ink hover:bg-select disabled:cursor-not-allowed disabled:text-off';

export function RegressionComparisonSection({ regression }: RegressionComparisonSectionProps) {
  const {
    runId,
    candidates,
    candidatePageMeta,
    selectedComparisonId,
    selectedCandidate,
    selectedAutomatically,
    comparison,
    candidatesLoading,
    comparisonLoading,
    candidatesError,
    comparisonError,
    notFinished,
    autoRetryExhausted,
    hasLoadedCandidates,
    setCandidatePage,
    selectComparison,
    refreshCandidates,
    refreshComparison,
  } = regression;
  const [changedOnly, setChangedOnly] = useState(true);
  const [includeNotComparable, setIncludeNotComparable] = useState(false);
  const visibleItems = useMemo(() => {
    if (!comparison) return [];

    return comparison.items.filter((item) => {
      if (item.comparabilityStatus === 'NOT_COMPARABLE') {
        return includeNotComparable;
      }
      if (changedOnly) {
        return item.changeType !== 'NO_CHANGE';
      }
      return true;
    });
  }, [changedOnly, comparison, includeNotComparable]);
  const summaryGroups = comparison ? regressionDetailSummaryGroups(comparison) : [];
  const distribution = comparison ? regressionDistribution(comparison) : null;

  return (
    <section aria-labelledby="regression-comparison-heading" className="flex flex-col gap-8">
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 flex-col gap-2">
            <h2 id="regression-comparison-heading" className="m-0 text-[34px] font-bold leading-tight tracking-tight text-ink sm:text-[44px]">
              {comparison && !comparisonLoading && selectedCandidate
                ? <>
                  Run <span className="gb-num">#{selectedCandidate.id}</span> 대비{' '}
                  <span className={comparison.regressedCount > 0 ? 'text-fail' : undefined}>
                    <span className="gb-num">{comparison.regressedCount}</span>건 악화
                  </span>
                </>
                : '과거 Run과 저장 결과 비교'}
            </h2>
            <p className="m-0 max-w-[820px] text-[15px] text-sub">
              현재 Run <span className="gb-num">#{runId}</span>과 Backend가 comparable로 판정한 과거 Run의 Evaluator 결과를 비교합니다. Application과 Evaluator를 다시 실행하지 않습니다.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              refreshCandidates();
              refreshComparison();
            }}
            disabled={candidatesLoading || comparisonLoading}
            className={secondaryButton}
          >
            비교 새로고침
          </button>
        </div>

        {notFinished && (
          <p className="m-0 flex items-start gap-2.5 rounded-md bg-warn-soft px-4 py-3 text-sm text-ink">
            <StatusGlyph shape="square-outline" tone="warn" size={9} className="mt-[6px]" />
            {autoRetryExhausted
              ? '자동 확인을 5회 마쳤습니다. Run 상태를 확인한 뒤 다시 시도해 주세요.'
              : '현재 Run이 종료된 뒤 비교 가능한 과거 Run을 자동으로 다시 확인합니다.'}
          </p>
        )}

        {candidatesError !== null && !candidatesLoading && (
          <RequestErrorBanner
            error={candidatesError}
            fallbackMessage="비교 가능한 과거 Run을 불러오지 못했습니다."
            onRetry={refreshCandidates}
          />
        )}

        {candidatesLoading && !notFinished && (
          <p role="status" className="m-0 text-sm text-sub">비교 가능한 과거 Run을 확인하고 있습니다.</p>
        )}

        {!candidatesLoading && hasLoadedCandidates && !notFinished && candidates.length === 0 && (
          <p className="m-0 rounded-lg border border-dashed border-line-strong px-4 py-8 text-center text-sm text-sub">
            동일한 평가 정책과 테스트 정의로 비교할 수 있는 과거 Run이 없습니다.
          </p>
        )}

        {!candidatesLoading && candidates.length > 0 && (
          <div className="flex flex-wrap items-end gap-x-8 gap-y-3">
            <div className="flex min-w-[260px] flex-1 flex-col gap-1.5 sm:max-w-[520px]">
              <label htmlFor="comparison-run" className="text-[13px] text-sub">비교할 과거 Run</label>
              <select
                id="comparison-run"
                value={selectedComparisonId}
                onChange={(event) => selectComparison(event.target.value)}
                className="h-10 w-full rounded-md border border-line-strong bg-panel px-3 text-sm text-ink"
              >
                {candidates.map((candidate) => (
                  <option key={candidate.id} value={candidate.id}>
                    Run #{candidate.id} · {candidate.target.model} · {formatShortDateTime(candidate.completedAt)}
                  </option>
                ))}
              </select>
              {selectedAutomatically && (
                <p className="m-0 text-xs text-sub">가장 최근의 비교 가능한 Run을 자동으로 선택했습니다.</p>
              )}
            </div>
            {selectedCandidate && (
              <dl className="m-0 flex flex-wrap gap-x-8 gap-y-2 text-[13px]">
                <div><dt className="text-xs text-sub">Application</dt><dd className="m-0 mt-0.5 break-all font-mono text-xs text-ink">{selectedCandidate.target.identifier}</dd></div>
                <div><dt className="text-xs text-sub">Model</dt><dd className="m-0 mt-0.5 text-ink">{selectedCandidate.target.model}{selectedCandidate.target.revision ? ` · ${selectedCandidate.target.revision}` : ''}</dd></div>
                <div><dt className="text-xs text-sub">완료 시각</dt><dd className="gb-num m-0 mt-0.5 text-ink">{formatShortDateTime(selectedCandidate.completedAt)}</dd></div>
              </dl>
            )}
            {candidatePageMeta && candidatePageMeta.totalPages > 1 && (
              <div className="flex w-full items-center gap-3 text-xs text-sub">
                <span><span className="gb-num">{candidatePageMeta.number} / {candidatePageMeta.totalPages}</span> 페이지 · 총 <span className="gb-num">{candidatePageMeta.totalElements}</span>개</span>
                <button
                  type="button"
                  disabled={!candidatePageMeta.hasPrevious || candidatesLoading}
                  onClick={() => setCandidatePage((page) => Math.max(1, page - 1))}
                  className="h-8 rounded-md border border-line-strong px-2.5 text-ink disabled:text-off"
                >
                  이전
                </button>
                <button
                  type="button"
                  disabled={!candidatePageMeta.hasNext || candidatesLoading}
                  onClick={() => setCandidatePage((page) => page + 1)}
                  className="h-8 rounded-md border border-line-strong px-2.5 text-ink disabled:text-off"
                >
                  다음
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {comparisonError !== null && !comparisonLoading && (
        <RequestErrorBanner
          error={comparisonError}
          fallbackMessage="선택한 Run과의 Regression 비교를 불러오지 못했습니다."
          onRetry={refreshComparison}
        />
      )}

      {comparisonLoading && (
        <p role="status" className="m-0 text-sm text-sub">저장된 Evaluator 결과를 비교하고 있습니다.</p>
      )}

      {comparison && !comparisonLoading && (
        <div className="flex flex-col gap-10">
          {distribution && <figure className="m-0 flex max-w-[1000px] flex-col gap-3">
            <figcaption className="gb-section-title">전체 결과 분포</figcaption>
            <div
              role="img"
              aria-label={`전체 ${comparison.totalCases}건 중 악화 ${comparison.regressedCount}건, 개선 ${comparison.improvedCount}건, 변화 없음 ${comparison.unchangedCount}건, 비교 불가 ${comparison.notComparableCount}건${distribution.unaccountedCases > 0 ? `, 기타 ${distribution.unaccountedCases}건` : ''}`}
              className="flex h-3 w-full gap-0.5 overflow-hidden rounded-sm bg-track"
            >
              {distribution.segments.filter((segment) => segment.value > 0).map((segment) => (
                <span
                  key={segment.label}
                  className={`shrink-0 ${segmentPresentation[segment.tone].bar}`}
                  style={{ width: `${segment.widthPercent}%`, minWidth: '0.375rem' }}
                />
              ))}
            </div>
            <ul className="m-0 flex list-none flex-wrap gap-x-5 gap-y-1 p-0 text-[13px] text-ink">
              {distribution.segments
                .filter((segment) => segment.tone !== 'other' || segment.value > 0)
                .map((segment) => (
                  <li key={segment.label} className="inline-flex items-center gap-2">
                    <StatusGlyph shape={segmentPresentation[segment.tone].shape} tone={segmentPresentation[segment.tone].tone} />
                    {segment.label} <span className="gb-num">{segment.value}</span>
                  </li>
                ))}
            </ul>
            {!distribution.matchesTotal && (
              <p role="status" className="m-0 text-xs text-warn">
                분류된 결과 {distribution.categorizedCases}건과 전체 {comparison.totalCases}건이 일치하지 않습니다.
              </p>
            )}
          </figure>}

          <div className="flex flex-wrap gap-x-14 gap-y-6">
            {summaryGroups.map((group) => (
              <section key={group.id} aria-labelledby={`regression-${group.id}-title`} className="flex min-w-[260px] flex-1 flex-col gap-3">
                <h3 id={`regression-${group.id}-title`} className="gb-section-title">{group.title}</h3>
                <dl className="m-0 grid grid-cols-3 gap-x-6">
                  {group.items.map((item) => (
                    <div key={item.label} className="flex flex-col gap-1 border-t border-line pt-3">
                      <dt className="text-[13px] text-sub">{item.label}</dt>
                      <dd className={`gb-num m-0 text-[28px] leading-none ${item.tone === 'regressed' && item.value > 0 ? 'text-fail' : 'text-ink'}`}>{item.value}</dd>
                    </div>
                  ))}
                </dl>
                {group.description && <p className="m-0 text-xs leading-relaxed text-sub">{group.description}</p>}
              </section>
            ))}
          </div>

          <section aria-labelledby="regression-items-title" className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 id="regression-items-title" className="gb-section-title">Snapshot 비교 결과</h3>
              <div className="flex flex-wrap items-center gap-5 text-[13px] text-ink">
                <label className="inline-flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={changedOnly}
                    onChange={(event) => setChangedOnly(event.target.checked)}
                    className="h-4 w-4 accent-[var(--gb-accent)]"
                  />
                  변화가 있는 케이스만 보기
                </label>
                <label className="inline-flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={includeNotComparable}
                    onChange={(event) => setIncludeNotComparable(event.target.checked)}
                    className="h-4 w-4 accent-[var(--gb-accent)]"
                  />
                  비교 불가 포함
                </label>
              </div>
            </div>

            <div className="overflow-x-auto rounded-lg border border-line bg-panel">
              <table className="w-full min-w-[820px] text-left text-sm">
                <thead className="border-b border-line text-xs text-sub">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-normal">테스트 케이스</th>
                    <th scope="col" className="px-3 py-3 font-normal">기대 동작</th>
                    <th scope="col" className="px-3 py-3 font-normal">과거 동작</th>
                    <th scope="col" className="px-3 py-3 font-normal">현재 동작</th>
                    <th scope="col" className="px-3 py-3 font-normal">변화</th>
                    <th scope="col" className="px-3 py-3 font-normal">비교 가능 여부</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {visibleItems.map((item) => {
                    const mark = changeTypeMark(item.changeType);
                    return (
                      <tr key={item.snapshotId} className="align-top">
                        <td className="px-4 py-3.5">
                          <div className="font-medium text-ink">{item.name}</div>
                          <div className="mt-0.5 max-w-[360px] truncate text-xs text-sub" title={item.input}>{item.input}</div>
                        </td>
                        <td className="px-3 py-3.5"><ActionCode value={item.expectedAction} /></td>
                        <td className="px-3 py-3.5"><OptionalActionValue value={item.comparisonVerdict} /></td>
                        <td className="px-3 py-3.5"><OptionalActionValue value={item.currentVerdict} /></td>
                        <td className="px-3 py-3.5">
                          <StatusMark shape={mark.shape} tone={mark.tone} emphasize={mark.emphasize} label={regressionChangeTypeLabel(item.changeType)} />
                        </td>
                        <td className="px-3 py-3.5 text-sub">{item.comparabilityStatus === 'COMPARABLE' ? '비교 가능' : '비교 불가'}</td>
                      </tr>
                    );
                  })}
                  {visibleItems.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-sub">
                        현재 필터에 표시할 비교 결과가 없습니다.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </section>
  );
}
