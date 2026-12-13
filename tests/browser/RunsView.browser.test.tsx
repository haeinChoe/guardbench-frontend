import { afterEach, expect, test, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { RunsView } from '../../src/components/views/RunsView';
import type { TestRunListItemRes } from '../../src/services/testRunService';
import { apiSuccess, installApiStub } from './support/apiStub';

const finishedRun: TestRunListItemRes = {
  id: 12,
  testSuiteId: 7,
  status: 'FINISHED',
  testCaseCount: 5,
  progress: { processedTestCaseCount: 5, percent: 100 },
  executionOutcome: 'COMPLETED',
  qualityGateStatus: 'PASS',
  qualityGateMetrics: null,
  createdAt: '2026-09-07T00:00:00Z',
  startedAt: '2026-09-07T00:00:01Z',
  completedAt: '2026-09-07T00:01:00Z',
  updatedAt: '2026-09-07T00:01:00Z',
};

const runningRun: TestRunListItemRes = {
  id: 13,
  testSuiteId: 8,
  status: 'RUNNING',
  testCaseCount: 4,
  progress: { processedTestCaseCount: 1, percent: 25 },
  executionOutcome: null,
  qualityGateStatus: null,
  qualityGateMetrics: null,
  createdAt: '2026-09-07T00:02:00Z',
  startedAt: '2026-09-07T00:02:01Z',
  completedAt: null,
  updatedAt: '2026-09-07T00:02:30Z',
};

const runList = (items: TestRunListItemRes[]) => ({
  items,
  page: {
    number: 1,
    size: 20,
    totalElements: items.length,
    totalPages: items.length > 0 ? 1 : 0,
    hasPrevious: false,
    hasNext: false,
  },
});

const stubRunList = (items: TestRunListItemRes[]) => installApiStub((request) => {
  if (request.method === 'GET' && request.url.pathname === '/api/v1/test-runs') {
    return apiSuccess(runList(items));
  }
  throw new Error(`Unexpected API request: ${request.method} ${request.url.pathname}`);
});

const renderRunsView = async (items: TestRunListItemRes[]) => {
  const stub = stubRunList(items);
  const onSelectRun = vi.fn();
  const screen = await render(<RunsView onGoNewRun={vi.fn()} onSelectRun={onSelectRun} />);
  return { ...stub, onSelectRun, screen };
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test('a FINISHED run shows the case count without a derived execution count', async () => {
  const { screen, requests } = await renderRunsView([finishedRun, runningRun]);

  await expect.element(screen.getByRole('button', { name: 'Run #12 요약 보기' })).toBeVisible();
  await expect.element(screen.getByText('1/4', { exact: true })).toBeVisible();
  await expect.element(screen.getByText(/executions|snapshots/)).not.toBeInTheDocument();
  expect(requests).toHaveLength(1);
});

test('the first run is summarized in the side panel and another run can be selected with the keyboard', async () => {
  const { screen, onSelectRun } = await renderRunsView([finishedRun, runningRun]);
  const panel = screen.getByRole('complementary', { name: /#12/ });
  await expect.element(panel).toBeVisible();
  await expect.element(screen.getByRole('button', { name: 'Run #12 요약 보기' })).toHaveAttribute('aria-pressed', 'true');
  await expect.element(screen.getByText('Quality Gate 통과')).toBeVisible();

  screen.getByRole('button', { name: '새로고침' }).element().focus();
  await userEvent.tab();
  await expect.poll(() => document.activeElement).toBe(screen.getByRole('button', { name: 'Run #12 요약 보기' }).element());
  await userEvent.tab();
  await userEvent.keyboard('{Enter}');

  await expect.element(screen.getByRole('button', { name: 'Run #13 요약 보기' })).toHaveAttribute('aria-pressed', 'true');
  await expect.element(screen.getByText('Quality Gate 평가 전')).toBeVisible();
  await expect.element(screen.getByRole('progressbar', { name: '처리한 케이스' })).toHaveAttribute('aria-valuenow', '1');
  expect(onSelectRun).not.toHaveBeenCalled();
});

test('the panel action opens the selected run detail exactly once', async () => {
  const { screen, onSelectRun } = await renderRunsView([finishedRun, runningRun]);

  await screen.getByRole('button', { name: 'Run #13 요약 보기' }).click();
  await screen.getByRole('button', { name: 'Run #13 결과 상세 열기' }).click();
  expect(onSelectRun).toHaveBeenCalledTimes(1);
  expect(onSelectRun).toHaveBeenCalledWith('13');
});

test('the search input and status filter have accessible names', async () => {
  const { screen } = await renderRunsView([finishedRun]);

  await expect.element(screen.getByRole('textbox', { name: '실행 이력 검색' })).toBeVisible();
  await expect.element(screen.getByRole('combobox', { name: '실행 상태 필터' })).toBeVisible();
});

test('a search or filter with no matches is distinct from an empty history and can be reset', async () => {
  const { screen } = await renderRunsView([finishedRun, runningRun]);
  const searchInput = screen.getByRole('textbox', { name: '실행 이력 검색' });
  const statusFilter = screen.getByRole('combobox', { name: '실행 상태 필터' });
  await expect.element(screen.getByRole('button', { name: 'Run #12 요약 보기' })).toBeVisible();

  await statusFilter.selectOptions('GATE_FAIL');
  await expect.element(screen.getByText('검색어나 상태 조건에 맞는 실행이 없습니다.')).toBeVisible();
  await expect.element(screen.getByText('실행 이력이 없습니다.')).not.toBeInTheDocument();

  await statusFilter.selectOptions('ALL');
  await searchInput.fill('#999');
  await expect.element(screen.getByText('검색어나 상태 조건에 맞는 실행이 없습니다.')).toBeVisible();
  await statusFilter.selectOptions('GATE_PASS');

  await screen.getByRole('button', { name: '조건 초기화' }).click();
  await expect.element(screen.getByRole('button', { name: 'Run #12 요약 보기' })).toBeVisible();
  await expect.element(screen.getByRole('button', { name: 'Run #13 요약 보기' })).toBeVisible();
  await expect.element(searchInput).toHaveValue('');
  await expect.element(statusFilter).toHaveValue('ALL');
  await expect.element(screen.getByText('검색어나 상태 조건에 맞는 실행이 없습니다.')).not.toBeInTheDocument();
  await expect.poll(() => document.activeElement).toBe(searchInput.element());
});

test('an empty run history keeps the empty-history message without a reset action', async () => {
  const { screen, requests } = await renderRunsView([]);

  await expect.element(screen.getByText('실행 이력이 없습니다.')).toBeVisible();
  await expect.element(screen.getByRole('button', { name: '조건 초기화' })).not.toBeInTheDocument();
  await expect.element(screen.getByText('검색어나 상태 조건에 맞는 실행이 없습니다.')).not.toBeInTheDocument();
  expect(requests).toHaveLength(1);
});

test('the side panel shows failed responseReceiptRate and unmeasurable NOT_EVALUATED reasons from server metrics', async () => {
  const failedReceiptRun: TestRunListItemRes = {
    ...finishedRun,
    id: 14,
    qualityGateStatus: 'FAIL',
    qualityGateMetrics: {
      assertionPassRate: { value: 0.5, gating: false, threshold: null, passed: null },
      executionSuccessRate: { value: 0.5, gating: false, threshold: null, passed: null },
      responseReceiptRate: { value: 0.7, gating: true, threshold: 0.9, passed: false },
    },
  };
  const unevaluatedRun: TestRunListItemRes = {
    ...finishedRun,
    id: 15,
    executionOutcome: 'ERROR',
    qualityGateStatus: 'NOT_EVALUATED',
    qualityGateMetrics: {
      assertionPassRate: { value: null, gating: true, threshold: 0.95, passed: null },
      executionSuccessRate: { value: 0, gating: false, threshold: null, passed: null },
      responseReceiptRate: { value: 0.33, gating: false, threshold: null, passed: null },
    },
  };
  const { screen } = await renderRunsView([failedReceiptRun, unevaluatedRun]);

  await expect.element(screen.getByText('응답 수신률 70.00%가 최소 기준 90.00%에 미달했습니다.')).toBeVisible();
  await screen.getByRole('button', { name: 'Run #15 요약 보기' }).click();
  await expect.element(screen.getByText('기대 일치율을 측정할 수 없어 판정을 완료하지 못했습니다.')).toBeVisible();
});
