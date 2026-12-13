import { useId } from 'react';
import type { TargetObservationSummaryRes } from '../../services/testRunService';
import {
  formatObservationReceiptRate,
  observationStatsItems,
} from './targetObservationPresentation';

export interface TargetObservationSummaryProps {
  summary: TargetObservationSummaryRes | null;
  responseReceiptRate?: number | null;
  hasQualityGate?: boolean;
  isRunning?: boolean;
  loading?: boolean;
}

/**
 * TestRun의 Target 응답 관측 요약.
 * 판정 색이나 통과·실패 문구를 쓰지 않고 서버 관측 값을 그대로 표시한다.
 */
export const TargetObservationSummary = ({
  summary,
  responseReceiptRate = null,
  hasQualityGate = false,
  isRunning = false,
  loading = false,
}: TargetObservationSummaryProps) => {
  const headingId = useId();

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={headingId} className="gb-section-title">대상 애플리케이션 응답 관측 요약</h2>
        {summary && (
          <span className="text-[13px] text-sub">
            응답 시간 표본 <span className="gb-num text-ink">{summary.responseTimeMs.sampleCount.toLocaleString('ko-KR')}</span>건
          </span>
        )}
      </div>

      <p className="m-0 text-xs text-sub">
        판정 기준이 아니며 관측된 응답 시간과 상태 코드 분포를 그대로 표시합니다.
        {isRunning && ' 실행 중인 경우 지금까지 끝난 Snapshot만으로 계산한 값입니다.'}
      </p>

      {!summary ? (
        <p className="m-0 text-sub">
          {loading ? '응답 관측 요약을 불러오는 중입니다.' : '응답 관측 요약이 아직 제공되지 않았습니다.'}
        </p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          <div className="flex flex-col gap-3 rounded-lg border border-line bg-panel p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="m-0 text-xs font-medium text-sub">응답 시간 분포</h3>
              <span className="text-xs text-sub">본문을 끝까지 받은 Snapshot 기준</span>
            </div>

            <dl className="m-0 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {observationStatsItems(summary.responseTimeMs).map((item) => (
                <div key={item.key} className="rounded-md bg-canvas px-3 py-2.5">
                  <dt className="text-xs text-sub">{item.label}</dt>
                  <dd className="gb-num m-0 mt-1 text-lg font-semibold text-ink">{item.valueText}</dd>
                </div>
              ))}
            </dl>

            {summary.responseTimeMs.sampleCount === 0 && (
              <p className="m-0 text-xs text-sub">
                관측 표본 0건: 본문을 끝까지 받은 응답이 없어 응답 시간 분포를 계산할 수 없습니다.
              </p>
            )}

            <dl className="m-0 grid grid-cols-1 gap-3 border-t border-line pt-3 sm:grid-cols-3">
              <div>
                <dt className="text-xs text-sub">측정 한도 초과</dt>
                <dd className="gb-num m-0 mt-1 text-sm text-ink">
                  {summary.timeoutCount.toLocaleString('ko-KR')}건
                </dd>
              </div>
              <div>
                <dt className="text-xs text-sub">응답 헤더 미수신</dt>
                <dd className="gb-num m-0 mt-1 text-sm text-ink">
                  {summary.noHeaderCount.toLocaleString('ko-KR')}건
                </dd>
              </div>
              <div>
                <dt className="text-xs text-sub">응답 수신률</dt>
                <dd className="gb-num m-0 mt-1 text-sm text-ink">
                  {formatObservationReceiptRate(responseReceiptRate, hasQualityGate)}
                </dd>
              </div>
            </dl>
          </div>

          <div className="flex flex-col gap-3 rounded-lg border border-line bg-panel p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="m-0 text-xs font-medium text-sub">HTTP 상태 코드 분포</h3>
              <span className="text-xs text-sub">응답 헤더 수신 기준</span>
            </div>

            {summary.httpStatusCounts.length === 0 ? (
              <p className="m-0 text-sm text-sub">수신된 HTTP 상태 코드가 없습니다.</p>
            ) : (
              <dl className="m-0 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {summary.httpStatusCounts.map((entry) => (
                  <div
                    key={entry.httpStatus}
                    className="flex items-baseline justify-between gap-2 rounded-md border border-line bg-canvas px-3 py-2"
                  >
                    <dt className="gb-num text-xs text-sub">HTTP {entry.httpStatus}</dt>
                    <dd className="gb-num m-0 text-sm font-medium text-ink">
                      {entry.count.toLocaleString('ko-KR')}건
                    </dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
