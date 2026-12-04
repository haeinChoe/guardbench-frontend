import React, { useState, useEffect, useRef } from 'react';
import type { TestRunListItemRes } from '../../services/testRunService';
import { listTestRuns } from '../../services/testRunService';
import { StatusPill } from '../common/StatusPill';
import { presentStatus } from '../common/statusPresentation';
import { StatusGlyph } from '../common/StatusMark';
import { RequestErrorBanner } from '../common/RequestErrorBanner';
import { formatFullDateTime, formatShortDateTime } from '../common/dateTime';
import { progressStatusLabel } from '../common/statusLabels';
import {
  QUALITY_GATE_METRIC_PRESENTATION,
  qualityGatePercentageLabels,
  qualityGatePresentation,
} from './qualityGatePresentation';

interface RunsViewProps {
  onGoNewRun: () => void;
  onSelectRun: (id: string) => void;
}

const FILTER_OPTIONS = [
  ['ALL', '전체'],
  ['RUNNING', '진행 중'],
  ['COMPLETED', '정상 완료'],
  ['INCOMPLETE', '부분 완료'],
  ['ERROR', '실행 오류'],
  ['GATE_PASS', 'Gate 통과'],
  ['GATE_FAIL', 'Gate 실패'],
  ['NOT_EVALUATED', '평가 불가'],
] as const;

/** Quality Gate 상태. null이면 아직 평가 전이다. */
const gateDisplayStatus = (run: TestRunListItemRes) => run.qualityGateStatus ?? 'NOT_EVALUATED_BEFORE_FINISH';

/** 선택한 Run의 판정 근거 문장. 서버가 passed=false로 준 지표만 이유로 쓴다. */
const gateReason = (run: TestRunListItemRes) => {
  if (run.status !== 'FINISHED') return '실행이 끝나면 서버가 Quality Gate를 판정합니다.';
  const metrics = run.qualityGateMetrics;
  if (run.qualityGateStatus === 'FAIL' && metrics) {
    const failed = (Object.keys(QUALITY_GATE_METRIC_PRESENTATION) as Array<keyof typeof QUALITY_GATE_METRIC_PRESENTATION>)
      .filter((key) => !metrics[key].passed)
      .map((key) => {
        const { valueLabel, thresholdLabel } = qualityGatePercentageLabels(metrics[key].value, metrics[key].threshold);
        return `${QUALITY_GATE_METRIC_PRESENTATION[key].label} ${valueLabel}가 최소 기준 ${thresholdLabel}에 미달했습니다.`;
      });
    if (failed.length > 0) return failed.join(' ');
  }
  if (run.qualityGateStatus === 'PASS' && metrics) return '두 기준을 모두 충족했습니다.';
  return qualityGatePresentation(run.qualityGateStatus).missingMetricsDescription;
};

export const RunsView: React.FC<RunsViewProps> = ({ onGoNewRun, onSelectRun }) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [filter, setFilter] = useState('ALL');
  const [runs, setRuns] = useState<TestRunListItemRes[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [hasLoadedRuns, setHasLoadedRuns] = useState(false);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let isMounted = true;
    const fetchRuns = async () => {
      setIsLoading(true);
      setLoadError(null);
      try {
        const res = await listTestRuns();
        if (isMounted) {
          setRuns(res.items || []);
          setHasLoadedRuns(true);
        }
      } catch (error) {
        if (isMounted) {
          setLoadError(error);
        }
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };

    fetchRuns();
    return () => {
      isMounted = false;
    };
  }, [reloadToken]);

  const filteredRuns = runs.filter((run) => {
    const idStr = `#${run.id}`;
    const matchesSearch =
      idStr.toLowerCase().includes(searchTerm.toLowerCase()) ||
      String(run.testSuiteId).includes(searchTerm);

    if (!matchesSearch) return false;

    switch (filter) {
      case 'RUNNING':
        return run.status !== 'FINISHED';
      case 'COMPLETED':
        return run.executionOutcome === 'COMPLETED';
      case 'INCOMPLETE':
        return run.executionOutcome === 'INCOMPLETE';
      case 'ERROR':
        return run.executionOutcome === 'ERROR';
      case 'GATE_PASS':
        return run.qualityGateStatus === 'PASS';
      case 'GATE_FAIL':
        return run.qualityGateStatus === 'FAIL';
      case 'NOT_EVALUATED':
        return run.qualityGateStatus === 'NOT_EVALUATED';
      default:
        return true;
    }
  });

  const selectedRun = filteredRuns.find((run) => run.id === selectedId) ?? filteredRuns[0] ?? null;
  const inProgressCount = runs.filter((run) => run.status !== 'FINISHED').length;

  /** 검색어와 상태 filter를 초기 조건으로 되돌리고 검색 입력으로 focus를 돌려준다. */
  const handleResetConditions = () => {
    setSearchTerm('');
    setFilter('ALL');
    searchInputRef.current?.focus();
  };

  const selectedGate = selectedRun ? presentStatus('gate', gateDisplayStatus(selectedRun)) : null;

  return (
    <section className="flex flex-col gap-4 animate-rise" aria-busy={isLoading}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <h1 className="m-0 text-[22px] font-semibold">실행 이력</h1>
          {hasLoadedRuns && (
            <p className="m-0 text-sub">
              최근 <span className="gb-num">{runs.length}</span>건
              {inProgressCount > 0 && <> · 진행 중 <span className="gb-num">{inProgressCount}</span>건</>}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-end gap-2.5">
          <div className="flex flex-col gap-1">
            <label htmlFor="runs-search" className="text-xs text-sub">실행 이력 검색</label>
            <input
              ref={searchInputRef}
              id="runs-search"
              type="text"
              placeholder="Run ID 또는 Suite ID"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="h-9 w-56 rounded-md border border-line-strong bg-panel px-2.5 text-[13px] text-ink"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="runs-status-filter" className="text-xs text-sub">실행 상태 필터</label>
            <select
              id="runs-status-filter"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              className="h-9 rounded-md border border-line-strong bg-panel px-2.5 text-[13px] text-ink"
            >
              {FILTER_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
          <button
            type="button"
            onClick={() => setReloadToken((token) => token + 1)}
            disabled={isLoading}
            className="h-9 rounded-md border border-line-strong bg-panel px-3 text-[13px] text-ink hover:bg-select disabled:text-off"
          >
            {isLoading && hasLoadedRuns ? '새로 고치는 중' : '새로고침'}
          </button>
        </div>
      </div>

      {loadError !== null && (
        <RequestErrorBanner
          error={loadError}
          fallbackMessage="실행 이력을 불러오지 못했습니다."
          stale={hasLoadedRuns}
          onRetry={() => setReloadToken((token) => token + 1)}
        />
      )}

      {!hasLoadedRuns && isLoading && (
        <div className="rounded-lg border border-line bg-panel py-1" role="status">
          <span className="sr-only">실행 이력을 불러오는 중입니다.</span>
          {[52, 64, 48, 70, 58, 44].map((width) => (
            <div key={width} aria-hidden="true" className="grid h-12 grid-cols-[60px_1.4fr_1fr_1fr_1fr] items-center gap-6 border-b border-line px-3 last:border-b-0">
              <span className="h-3 w-9 rounded bg-track" />
              <span className="h-3 rounded bg-track" style={{ width: `${width}%` }} />
              <span className="h-3 w-3/4 rounded bg-track" />
              <span className="h-3 w-2/3 rounded bg-track" />
              <span className="h-3 w-1/2 rounded bg-track" />
            </div>
          ))}
        </div>
      )}

      {hasLoadedRuns && runs.length === 0 && (
        <div className="flex flex-col items-center gap-2.5 rounded-lg border border-line bg-panel px-6 py-14 text-center">
          <p className="m-0 text-[17px] font-semibold">실행 이력이 없습니다.</p>
          <p className="m-0 text-sub">테스트 스위트를 골라 Application에 보내면 여기에 쌓입니다.</p>
          <button type="button" onClick={onGoNewRun} className="mt-1.5 h-10 rounded-md bg-solid px-4 text-sm font-medium text-on-solid">
            새 테스트 실행
          </button>
        </div>
      )}

      {hasLoadedRuns && runs.length > 0 && filteredRuns.length === 0 && (
        <div className="flex flex-col items-center gap-2.5 rounded-lg border border-line bg-panel px-6 py-14 text-center">
          <p className="m-0 text-[17px] font-semibold">검색어나 상태 조건에 맞는 실행이 없습니다.</p>
          <button
            type="button"
            onClick={handleResetConditions}
            className="mt-1.5 h-10 rounded-md border border-line-strong bg-panel px-4 text-sm text-ink hover:bg-select"
          >
            조건 초기화
          </button>
        </div>
      )}

      {filteredRuns.length > 0 && selectedRun && selectedGate && (
        <div className="flex flex-col items-stretch gap-4 lg:flex-row lg:items-start">
          <div className="min-w-0 flex-1 overflow-x-auto rounded-lg border border-line bg-panel">
            <table className="w-full min-w-[760px] border-collapse text-left">
              <caption className="sr-only">실행 이력</caption>
              <thead>
                <tr>
                  {['Run', 'Suite', '진행 상태', '실행 결과', 'Quality Gate', '케이스', '생성'].map((label) => (
                    <th key={label} scope="col" className="h-[38px] whitespace-nowrap border-b border-line-strong px-3 text-xs font-medium text-sub">
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filteredRuns.map((run) => {
                  const isSelected = run.id === selectedRun.id;
                  return (
                    <tr key={run.id} className={isSelected ? 'bg-select' : ''}>
                      <td className="h-12 whitespace-nowrap border-b border-line px-3">
                        <button
                          type="button"
                          aria-label={`Run #${run.id} 요약 보기`}
                          aria-pressed={isSelected}
                          onClick={() => setSelectedId(run.id)}
                          className="gb-num rounded text-sm font-medium text-accent hover:text-accent-strong"
                        >
                          #{run.id}
                        </button>
                      </td>
                      <td className="h-12 whitespace-nowrap border-b border-line px-3 text-[13px]">Suite #{run.testSuiteId}</td>
                      <td className="h-12 whitespace-nowrap border-b border-line px-3 text-[13px]">
                        <StatusPill kind="progress" status={run.status} />
                        {run.status !== 'FINISHED' && (
                          <span className="gb-num ml-2 text-sub">{run.progress.processedTestCaseCount}/{run.testCaseCount}</span>
                        )}
                      </td>
                      <td className="h-12 whitespace-nowrap border-b border-line px-3 text-[13px]">
                        {run.executionOutcome ? <StatusPill kind="execution" status={run.executionOutcome} /> : <span className="text-sub">—</span>}
                      </td>
                      <td className="h-12 whitespace-nowrap border-b border-line px-3 text-[13px]">
                        <StatusPill kind="gate" status={gateDisplayStatus(run)} />
                      </td>
                      <td className="gb-num h-12 whitespace-nowrap border-b border-line px-3 text-[13px]">{run.testCaseCount}</td>
                      <td className="gb-num h-12 whitespace-nowrap border-b border-line px-3 text-[13px] text-sub">{formatShortDateTime(run.createdAt)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <aside
            aria-labelledby="runs-selected-heading"
            className="flex flex-col gap-1 rounded-lg border border-line bg-panel px-5 pb-5 pt-4 lg:sticky lg:top-4 lg:w-[380px] lg:shrink-0"
          >
            <span className="text-xs text-sub">선택한 Run</span>
            <h2 id="runs-selected-heading" className="m-0 flex items-baseline gap-2.5 text-lg font-semibold">
              <span className="gb-num">#{selectedRun.id}</span>
              <span className="text-sm font-medium text-sub">Suite #{selectedRun.testSuiteId}</span>
            </h2>
            <div
              className={`mt-2 flex items-center gap-2 rounded-md px-3 py-2.5 font-semibold ${
                selectedGate.tone === 'fail' ? 'bg-fail-soft text-fail' : selectedGate.tone === 'pass' ? 'bg-pass-soft text-pass' : 'bg-canvas text-ink'
              }`}
            >
              <StatusGlyph shape={selectedGate.shape} tone={selectedGate.tone} size={9} />
              {selectedRun.qualityGateStatus ? `Quality Gate ${selectedGate.label.replace('Gate ', '')}` : 'Quality Gate 평가 전'}
            </div>
            <p className="m-0 mb-1 mt-1.5 text-[13px]">{gateReason(selectedRun)}</p>
            {selectedRun.status !== 'FINISHED' && (
              <div className="flex flex-col gap-1.5 border-b border-line py-2.5">
                <div className="flex justify-between">
                  <span className="text-xs text-sub">처리한 케이스</span>
                  <span className="gb-num">{selectedRun.progress.processedTestCaseCount} / {selectedRun.testCaseCount}</span>
                </div>
                <span
                  role="progressbar"
                  aria-label="처리한 케이스"
                  aria-valuemin={0}
                  aria-valuemax={selectedRun.testCaseCount}
                  aria-valuenow={selectedRun.progress.processedTestCaseCount}
                  className="block h-1.5 overflow-hidden rounded-full bg-track"
                >
                  <span className="block h-1.5 bg-accent" style={{ width: `${Math.min(100, Math.max(0, selectedRun.progress.percent))}%` }} />
                </span>
              </div>
            )}
            <dl className="m-0 grid grid-cols-2 gap-x-4">
              <div className="flex flex-col gap-0.5 border-b border-line py-2.5">
                <dt className="text-xs text-sub">진행 상태</dt>
                <dd className="m-0">{progressStatusLabel(selectedRun.status)}</dd>
              </div>
              <div className="flex flex-col gap-0.5 border-b border-line py-2.5">
                <dt className="text-xs text-sub">실행 결과</dt>
                <dd className="m-0">{selectedRun.executionOutcome ? presentStatus('execution', selectedRun.executionOutcome).label : '결정 전'}</dd>
              </div>
              <div className="flex flex-col gap-0.5 border-b border-line py-2.5">
                <dt className="text-xs text-sub">생성</dt>
                <dd className="gb-num m-0">{formatFullDateTime(selectedRun.createdAt)}</dd>
              </div>
              <div className="flex flex-col gap-0.5 border-b border-line py-2.5">
                <dt className="text-xs text-sub">완료</dt>
                <dd className="gb-num m-0">{formatFullDateTime(selectedRun.completedAt)}</dd>
              </div>
            </dl>
            <button
              type="button"
              onClick={() => onSelectRun(String(selectedRun.id))}
              className="mt-3 h-10 rounded-md bg-solid px-4 text-sm font-medium text-on-solid"
            >
              Run #{selectedRun.id} 결과 상세 열기
            </button>
          </aside>
        </div>
      )}
    </section>
  );
};
