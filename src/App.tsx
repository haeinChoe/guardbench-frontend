import { useCallback, useEffect, useState } from 'react';
import type { ViewType } from './types';
import { AppHeader, type AppHeaderNavItem } from './components/layout/AppHeader';
import { DataModeNotices } from './components/layout/DataModeNotices';
import { DataModeToggle } from './components/layout/DataModeToggle';
import { DashboardView } from './components/views/DashboardView';
import { SuitesView } from './components/views/SuitesView';
import { NewRunView } from './components/views/NewRunView';
import { RunsView } from './components/views/RunsView';
import { ResultDetailView } from './components/views/ResultDetailView';
import { RegressionSummaryEntry } from './components/views/RegressionSummaryEntry';
import { RegressionDetailView } from './components/views/RegressionDetailView';
import { clearStoredMode, saveStoredMode } from './config/modeSelection';
import { getDefaultMode, getRuntimeConfig, type DataMode } from './config/runtimeConfig';
import { LAYER_CLASS } from './config/layers';
import {
  parseRoute,
  routeForView,
  routePath,
  selectedRunIdForRoute,
  type AppRoute,
} from './routing/routes';
import { useRegressionComparison } from './hooks/useRegressionComparison';
import { useTheme } from './hooks/useTheme';
import { shouldRefreshRegressionAfterRunFinished } from './hooks/regressionComparisonState';
import { reloadPage } from './utils/reloadPage';

export function App({ modeSelectionRejected = false }: { modeSelectionRejected?: boolean }) {
  const { dataMode, allowedModes } = getRuntimeConfig();
  const [modeSwitchFailed, setModeSwitchFailed] = useState(false);
  const [route, setRoute] = useState<AppRoute>(() => parseRoute(window.location.pathname));
  const [rememberedRunId, setRememberedRunId] = useState(() => selectedRunIdForRoute(route, ''));
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const currentView = route.view;
  const layoutView = route.view === 'invalid-run' ? route.sourceView : route.view;
  const selectedRunId = selectedRunIdForRoute(route, rememberedRunId);
  const { theme, toggleTheme } = useTheme();
  const regression = useRegressionComparison(selectedRunId, currentView === 'regression');
  const {
    runId: regressionRunId,
    notFinished: regressionNotFinished,
    retry: retryRegression,
  } = regression.summary;

  useEffect(() => {
    const syncRoute = () => {
      const nextRoute = parseRoute(window.location.pathname);
      setRememberedRunId((current) => selectedRunIdForRoute(nextRoute, current));
      setRoute(nextRoute);
    };
    window.addEventListener('popstate', syncRoute);
    return () => window.removeEventListener('popstate', syncRoute);
  }, []);

  const showToast = (message: string) => {
    setToastMessage(message);
    setTimeout(() => {
      setToastMessage((prev) => (prev === message ? null : prev));
    }, 2800);
  };

  const navigate = useCallback((nextRoute: AppRoute) => {
    const nextPath = routePath(nextRoute);
    if (window.location.pathname !== nextPath) {
      window.history.pushState(null, '', nextPath);
    }
    setRememberedRunId((current) => selectedRunIdForRoute(nextRoute, current));
    setRoute(nextRoute);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleSelectView = (view: ViewType) => {
    navigate(routeForView(view, selectedRunId));
  };

  const handleSelectRun = (runId: string) => {
    navigate({ view: 'result', runId });
  };

  // 이전 모드의 조회 결과와 demo 세션 상태가 섞이지 않도록 전환은 새로고침으로 적용한다.
  const reloadIfStored = (stored: boolean) => {
    if (stored) reloadPage();
    else setModeSwitchFailed(true);
  };
  const handleSelectMode = (mode: DataMode) => reloadIfStored(saveStoredMode(mode));
  const handleUseDefaultMode = () => reloadIfStored(clearStoredMode());

  const handleOpenRegression = () => {
    if (!selectedRunId) return;
    navigate({ view: 'regression', runId: selectedRunId });
  };

  const handleRunFinished = useCallback((finishedRunId: string) => {
    const shouldRefresh = shouldRefreshRegressionAfterRunFinished(
      regressionRunId,
      finishedRunId,
      regressionNotFinished,
    );
    if (!shouldRefresh) return false;
    retryRegression();
    return true;
  }, [regressionNotFinished, regressionRunId, retryRegression]);

  const regressionSummary = (
    <RegressionSummaryEntry
      regression={regression.summary}
      onOpenDetail={handleOpenRegression}
    />
  );

  const navItems: AppHeaderNavItem[] = (
    [
      ['dashboard', '대시보드'],
      ['suites', '테스트 스위트'],
      ['runs', '실행 이력'],
      ['result', '결과 상세'],
    ] as const
  ).map(([view, label]) => ({ view, label, href: routePath(routeForView(view, selectedRunId)) }));

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <AppHeader
        currentView={layoutView}
        navItems={navItems}
        newRunHref={routePath({ view: 'new-run' })}
        onNavigate={handleSelectView}
        theme={theme}
        onToggleTheme={toggleTheme}
        modeToggle={allowedModes.length > 1 && (
          <DataModeToggle modes={allowedModes} activeMode={dataMode} onSelect={handleSelectMode} />
        )}
      />

      <main className="mx-auto w-full max-w-[1360px] px-4 pb-16 pt-6 sm:px-10 sm:pt-8">
        {dataMode === 'demo' && (
          <div className="mb-5 flex items-center gap-2.5 rounded-md bg-warn-soft px-4 py-3 text-sm font-medium text-ink">
            <span aria-hidden="true" className="h-[9px] w-[9px] shrink-0 border-2 border-warn" />
            DEMO 데이터 모드입니다. 화면의 데모·정적 정보는 실제 API 결과가 아닙니다.
          </div>
        )}
        <DataModeNotices
          activeMode={dataMode}
          defaultMode={getDefaultMode()}
          selectionRejected={modeSelectionRejected}
          switchFailed={modeSwitchFailed}
          onUseDefault={handleUseDefaultMode}
        />
        {currentView === 'invalid-run' && (
          <section role="alert" className="flex max-w-[640px] flex-col items-start gap-3 rounded-lg border border-line bg-panel p-6">
            <h1 className="m-0 text-xl font-semibold">잘못된 실행 주소입니다.</h1>
            <p className="m-0 text-sub">Run ID가 올바르지 않습니다. 실행 이력에서 확인할 실행을 선택해 주세요.</p>
            <button
              type="button"
              onClick={() => navigate({ view: 'runs' })}
              className="h-10 rounded-md bg-solid px-4 text-sm font-medium text-on-solid"
            >
              실행 이력으로 이동
            </button>
          </section>
        )}
        {currentView === 'dashboard' && (
          <DashboardView
            onGoNewRun={() => handleSelectView('new-run')}
            onGoRuns={() => handleSelectView('runs')}
            onSelectRun={handleSelectRun}
          />
        )}
        {currentView === 'suites' && <SuitesView onNotify={showToast} onGoNewRun={() => handleSelectView('new-run')} />}
        {currentView === 'new-run' && (
          <NewRunView
            onNotify={showToast}
            onRunCreated={(runId) => {
              handleSelectRun(runId);
            }}
          />
        )}
        {currentView === 'runs' && (
          <RunsView
            onGoNewRun={() => handleSelectView('new-run')}
            onSelectRun={handleSelectRun}
          />
        )}
        {currentView === 'result' && (
          // ResultDetailView의 Run별 UI 상태는 key에 의해 함께 초기화된다.
          <ResultDetailView
            key={selectedRunId}
            selectedRunId={selectedRunId}
            onGoNewRun={() => handleSelectView('new-run')}
            onGoRuns={() => handleSelectView('runs')}
            onRunFinished={handleRunFinished}
            onRefreshRegression={retryRegression}
            regressionRefreshing={regression.summary.loading}
            regressionSummary={regressionSummary}
          />
        )}
        {currentView === 'regression' && (
          <RegressionDetailView
            regression={regression.detail}
            onBack={() => navigate({ view: 'result', runId: selectedRunId })}
          />
        )}
      </main>

      {toastMessage && (
        <div
          className={`fixed bottom-6 right-6 ${LAYER_CLASS.toast} flex items-center gap-2.5 rounded-md bg-solid px-4 py-3 text-sm font-medium text-on-solid shadow-lg animate-rise`}
        >
          <span aria-hidden="true" className="h-2 w-2 rounded-full bg-current" />
          {toastMessage}
        </div>
      )}
    </div>
  );
}

export default App;
