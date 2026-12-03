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

test('a FINISHED run shows only the snapshot count without a derived execution count', async () => {
  const { screen, requests } = await renderRunsView([finishedRun, runningRun]);

  await expect.element(screen.getByText('5 snapshots', { exact: true })).toBeVisible();
  await expect.element(screen.getByText('4 snapshots · 실행 중 (1/4)')).toBeVisible();
  await expect.element(screen.getByText(/executions/)).not.toBeInTheDocument();
  expect(requests).toHaveLength(1);
});

test('the Run detail button is reachable with Tab and opens the run once with Enter or Space', async () => {
  const { screen, onSelectRun } = await renderRunsView([finishedRun, runningRun]);
  const detailButton = screen.getByRole('button', { name: 'Run #12 상세 보기' });
  await expect.element(detailButton).toBeVisible();

  screen.getByRole('combobox', { name: '실행 상태 필터' }).element().focus();
  await userEvent.tab();
  await expect.poll(() => document.activeElement).toBe(detailButton.element());

  await userEvent.keyboard('{Enter}');
  expect(onSelectRun).toHaveBeenCalledTimes(1);
  expect(onSelectRun).toHaveBeenCalledWith('12');

  onSelectRun.mockClear();
  await userEvent.keyboard(' ');
  expect(onSelectRun).toHaveBeenCalledTimes(1);
  expect(onSelectRun).toHaveBeenCalledWith('12');
});

test('clicking the detail button or another cell of the row opens the run exactly once', async () => {
  const { screen, onSelectRun } = await renderRunsView([finishedRun]);

  await screen.getByRole('button', { name: 'Run #12 상세 보기' }).click();
  expect(onSelectRun).toHaveBeenCalledTimes(1);
  expect(onSelectRun).toHaveBeenCalledWith('12');

  onSelectRun.mockClear();
  await screen.getByText('Suite #7').click();
  expect(onSelectRun).toHaveBeenCalledTimes(1);
  expect(onSelectRun).toHaveBeenCalledWith('12');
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
  await expect.element(screen.getByRole('button', { name: 'Run #12 상세 보기' })).toBeVisible();

  await statusFilter.selectOptions('GATE_FAIL');
  await expect.element(screen.getByText('검색어나 상태 조건에 맞는 실행이 없습니다.')).toBeVisible();
  await expect.element(screen.getByText('실행 이력이 없습니다.')).not.toBeInTheDocument();

  await statusFilter.selectOptions('ALL');
  await searchInput.fill('#999');
  await expect.element(screen.getByText('검색어나 상태 조건에 맞는 실행이 없습니다.')).toBeVisible();
  await statusFilter.selectOptions('GATE_PASS');

  await screen.getByRole('button', { name: '조건 초기화' }).click();
  await expect.element(screen.getByRole('button', { name: 'Run #12 상세 보기' })).toBeVisible();
  await expect.element(screen.getByRole('button', { name: 'Run #13 상세 보기' })).toBeVisible();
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
