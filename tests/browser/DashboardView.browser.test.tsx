import { afterEach, expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { DashboardView } from '../../src/components/views/DashboardView';
import type { TestRunListItemRes } from '../../src/services/testRunService';
import { apiFailure, apiSuccess, installApiStub } from './support/apiStub';

const run = (overrides: Partial<TestRunListItemRes>): TestRunListItemRes => ({
  id: 1,
  testSuiteId: 7,
  status: 'FINISHED',
  testCaseCount: 10,
  progress: { processedTestCaseCount: 10, percent: 100 },
  executionOutcome: 'COMPLETED',
  qualityGateStatus: 'PASS',
  qualityGateMetrics: null,
  createdAt: '2026-09-07T00:00:00Z',
  startedAt: '2026-09-07T00:00:01Z',
  completedAt: '2026-09-07T00:01:00Z',
  updatedAt: '2026-09-07T00:01:00Z',
  ...overrides,
});

const page = <T,>(items: T[]) => ({
  items,
  page: { number: 1, size: 100, totalElements: items.length, totalPages: 1, hasPrevious: false, hasNext: false },
});

const suites = page([{ id: 7, name: '고객 상담 스위트', description: null, testCaseCount: 10, createdAt: '2026-09-07T00:00:00Z', updatedAt: '2026-09-07T00:00:00Z' }]);

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test('headline counts failed Gates from server status and lists failed metrics as reasons', async () => {
  // 지표 값은 기준보다 높지만 서버가 passed=false로 판정했다. 화면은 다시 계산하지 않는다.
  const failedRun = run({
    id: 21,
    qualityGateStatus: 'FAIL',
    qualityGateMetrics: {
      assertionPassRate: { value: 0.99, gating: true, threshold: 0.95, passed: false },
      executionSuccessRate: { value: 1, gating: true, threshold: 0.95, passed: true },
      responseReceiptRate: { value: 1, gating: false, threshold: null, passed: null },
    },
  });
  const runningRun = run({ id: 22, status: 'RUNNING', executionOutcome: null, qualityGateStatus: null, progress: { processedTestCaseCount: 3, percent: 30 } });
  installApiStub((request) => {
    if (request.url.pathname === '/api/v1/test-suites') return apiSuccess(suites);
    if (request.url.pathname === '/api/v1/test-runs') return apiSuccess(page([failedRun, run({ id: 20 }), runningRun]));
    throw new Error(`Unexpected API request: ${request.method} ${request.url.pathname}`);
  });
  const onSelectRun = vi.fn();

  const screen = await render(<DashboardView onGoNewRun={vi.fn()} onGoRuns={vi.fn()} onSelectRun={onSelectRun} />);

  await expect.element(screen.getByRole('heading', { level: 1 })).toHaveTextContent('최근 종료된 Run 2건 중 1건이 Quality Gate를 통과하지 못했습니다.');
  const attention = screen.getByRole('button', { name: /Run 21 결과 상세 보기/ });
  await expect.poll(() => attention.element().textContent ?? '').toMatch(/99\.00%.*최소 기준 95\.00%/);
  expect(attention.element().textContent).not.toContain('실행 성공률');
  await attention.click();
  expect(onSelectRun).toHaveBeenCalledWith('21');

  const progress = screen.getByRole('progressbar', { name: 'Run 22 처리한 케이스' });
  await expect.element(progress).toHaveAttribute('aria-valuenow', '3');
  await expect.element(progress).toHaveAttribute('aria-valuemax', '10');
});

test('an empty history invites the first run instead of showing zero-filled charts', async () => {
  installApiStub((request) => {
    if (request.url.pathname === '/api/v1/test-suites') return apiSuccess(page([]));
    if (request.url.pathname === '/api/v1/test-runs') return apiSuccess(page([]));
    throw new Error(`Unexpected API request: ${request.method} ${request.url.pathname}`);
  });
  const onGoNewRun = vi.fn();
  const screen = await render(<DashboardView onGoNewRun={onGoNewRun} onGoRuns={vi.fn()} onSelectRun={vi.fn()} />);

  await expect.element(screen.getByRole('heading', { level: 1 })).toHaveTextContent('아직 실행한 테스트가 없습니다.');
  await expect.element(screen.getByRole('img')).not.toBeInTheDocument();
  await screen.getByRole('button', { name: '새 테스트 실행' }).click();
  expect(onGoNewRun).toHaveBeenCalledOnce();
});

test('a load failure shows the public error and never falls back to demo data', async () => {
  installApiStub(() => apiFailure(503, 'TEMPORARY_FAILURE', '잠시 후 다시 시도해 주세요.'));
  const screen = await render(<DashboardView onGoNewRun={vi.fn()} onGoRuns={vi.fn()} onSelectRun={vi.fn()} />);

  await expect.element(screen.getByText('잠시 후 다시 시도해 주세요.')).toBeVisible();
  await expect.element(screen.getByText('TEMPORARY_FAILURE')).toBeVisible();
  await expect.element(screen.getByRole('heading', { level: 1 })).not.toBeInTheDocument();
});
