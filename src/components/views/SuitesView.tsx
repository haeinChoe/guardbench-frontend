import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { TestSuite, SuiteStatus } from '../../types';
import { CreateSuiteModal } from '../common/CreateSuiteModal';
import { SuiteDetailPanel, type SuiteDetailPanelGuard } from '../common/SuiteDetailPanel';
import { getTestSuites } from '../../services/testSuiteService';
import { RequestErrorBanner } from '../common/RequestErrorBanner';

interface SuitesViewProps {
  onNotify: (msg: string) => void;
  onGoNewRun?: () => void;
}

const primaryButton = 'inline-flex h-10 items-center justify-center rounded-md bg-solid px-3.5 text-sm text-on-solid hover:opacity-90';

/** 스위트 목록(왼쪽)과 선택한 스위트의 TestCase 패널(오른쪽). */
export const SuitesView: React.FC<SuitesViewProps> = ({ onNotify, onGoNewRun }) => {
  const [selectedSuite, setSelectedSuite] = useState<TestSuite | null>(null);
  const [isCreateSuiteOpen, setIsCreateSuiteOpen] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);
  const [suites, setSuites] = useState<TestSuite[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [hasLoadedSuites, setHasLoadedSuites] = useState(false);
  const [loadError, setLoadError] = useState<unknown>(null);
  // 처음 목록을 받았을 때 한 번만 첫 스위트를 연다. 사용자가 패널을 닫으면 다시 열지 않는다.
  const autoSelectedRef = useRef(false);
  const panelGuardRef = useRef<SuiteDetailPanelGuard>('clean');

  const handlePanelGuardChange = useCallback((guard: SuiteDetailPanelGuard) => {
    panelGuardRef.current = guard;
  }, []);

  const selectSuite = (suite: TestSuite) => {
    if (suite.id === selectedSuite?.id) return;
    if (panelGuardRef.current === 'saving') return;
    if (panelGuardRef.current === 'dirty' && !window.confirm('저장하지 않은 입력이 있습니다. 다른 스위트를 열까요?')) return;
    setSelectedSuite(suite);
  };

  const updateCaseCount = (
    suite: TestSuite,
    change: { kind: 'delta' | 'total'; value: number },
  ): TestSuite => ({
    ...suite,
    caseCount: change.kind === 'total'
      ? Math.max(0, change.value)
      : Math.max(0, suite.caseCount + change.value),
  });

  const handleCaseCountChanged = (change: { kind: 'delta' | 'total'; value: number }) => {
    setSuites((current) => current.map((suite) => (
      suite.id === selectedSuite?.id ? updateCaseCount(suite, change) : suite
    )));
    setSelectedSuite((current) => current ? updateCaseCount(current, change) : current);
    setReloadToken((token) => token + 1);
  };

  useEffect(() => {
    let isMounted = true;
    const fetchSuites = async () => {
      setIsLoading(true);
      setLoadError(null);
      try {
        const res = await getTestSuites();
        if (isMounted) {
          const mappedSuites: TestSuite[] = (res.items || []).map((item) => ({
            id: String(item.id),
            name: item.name,
            description: item.description || '',
            caseCount: item.testCaseCount ?? 0,
            passRate: '—',
            lastRun: '—',
            status: '활성' as SuiteStatus,
          }));
          setSuites(mappedSuites);
          // updater는 StrictMode에서 두 번 호출될 수 있어 ref 변경을 updater 밖에서 한다.
          if (!autoSelectedRef.current) {
            autoSelectedRef.current = true;
            setSelectedSuite(mappedSuites[0] ?? null);
          } else {
            setSelectedSuite((current) => (
              current ? mappedSuites.find((suite) => suite.id === current.id) ?? current : current
            ));
          }
          setHasLoadedSuites(true);
        }
      } catch (error) {
        if (isMounted) {
          setLoadError(error);
        }
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };

    fetchSuites();
    return () => {
      isMounted = false;
    };
  }, [reloadToken]);

  const totalCases = suites.reduce((sum, suite) => sum + suite.caseCount, 0);

  return (
    <section aria-busy={isLoading} className="flex flex-col gap-8 animate-rise">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="flex flex-col gap-2">
          <h1 className="m-0 text-[34px] font-bold leading-tight tracking-tight text-ink">테스트 스위트</h1>
          <p className="m-0 text-[15px] text-sub">
            {hasLoadedSuites
              ? <>스위트 <span className="gb-num text-ink">{suites.length}</span>개 · TestCase <span className="gb-num text-ink">{totalCases}</span>건. 스위트를 고르면 소속 TestCase를 관리할 수 있습니다.</>
              : '검증 목적별 테스트 케이스를 관리합니다.'}
          </p>
        </div>
        <button type="button" onClick={() => setIsCreateSuiteOpen(true)} className={primaryButton}>
          스위트 만들기
        </button>
      </header>

      {loadError !== null && (
        <RequestErrorBanner
          error={loadError}
          fallbackMessage="테스트 스위트 목록을 불러오지 못했습니다."
          stale={hasLoadedSuites}
          onRetry={() => setReloadToken((token) => token + 1)}
        />
      )}

      {!hasLoadedSuites && isLoading && (
        <div role="status" aria-label="테스트 스위트 목록을 불러오는 중" className="grid gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
          <div className="flex flex-col gap-2">
            {[0, 1, 2].map((index) => <div key={index} className="h-[76px] rounded-lg bg-track motion-safe:animate-pulse" />)}
          </div>
          <div className="h-[320px] rounded-lg bg-track motion-safe:animate-pulse" />
        </div>
      )}

      {hasLoadedSuites && suites.length === 0 && (
        <div className="flex flex-col items-start gap-4 rounded-lg border border-dashed border-line-strong px-6 py-12 sm:items-center sm:text-center">
          <h2 className="m-0 text-lg font-semibold text-ink">아직 테스트 스위트가 없습니다</h2>
          <p className="m-0 text-sm text-sub">첫 스위트를 만들어 정책 회귀 검증을 시작해 보세요.</p>
          <button type="button" onClick={() => setIsCreateSuiteOpen(true)} className={primaryButton}>
            스위트 만들기
          </button>
        </div>
      )}

      {suites.length > 0 && (
        <div className={`grid items-start gap-6 ${selectedSuite ? 'lg:grid-cols-[320px_minmax(0,1fr)]' : ''}`}>
          <nav aria-label="테스트 스위트 목록">
            <ul className={`m-0 grid list-none gap-2 p-0 ${selectedSuite ? '' : 'sm:grid-cols-2 lg:grid-cols-3'}`}>
              {suites.map((suite) => {
                const isSelected = suite.id === selectedSuite?.id;
                return (
                  <li key={suite.id}>
                    <button
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => selectSuite(suite)}
                      className={`flex w-full items-start justify-between gap-4 rounded-lg border px-4 py-3.5 text-left ${
                        isSelected ? 'border-ink bg-select' : 'border-line bg-panel hover:border-line-strong'
                      }`}
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-medium text-ink">{suite.name}</span>
                        {suite.description && <span className="mt-0.5 line-clamp-2 block text-[13px] text-sub">{suite.description}</span>}
                      </span>
                      <span className="shrink-0 text-right">
                        <span aria-label={`${suite.name} 테스트 케이스 수`} className="gb-num block text-lg leading-none text-ink">{suite.caseCount}</span>
                        <span className="text-xs text-sub">케이스</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>

          {selectedSuite && (
            <SuiteDetailPanel
              key={selectedSuite.id}
              suite={selectedSuite}
              onClose={() => setSelectedSuite(null)}
              onDeleted={() => {
                setSelectedSuite(null);
                setReloadToken((token) => token + 1);
              }}
              onCaseCountChanged={handleCaseCountChanged}
              onNotify={onNotify}
              onGoNewRun={onGoNewRun}
              onGuardChange={handlePanelGuardChange}
            />
          )}
        </div>
      )}

      <CreateSuiteModal
        isOpen={isCreateSuiteOpen}
        onClose={() => setIsCreateSuiteOpen(false)}
        onCreated={() => setReloadToken((token) => token + 1)}
      />
    </section>
  );
};
