import { afterEach, expect, test, vi } from 'vitest';
import { useState } from 'react';
import { render } from 'vitest-browser-react';
import { ResultDetailView } from '../../src/components/views/ResultDetailView';
import type { TargetObservationSummaryRes, TestRunResultListItemRes } from '../../src/services/testRunService';
import { apiFailure, apiSuccess, deferred, installApiStub } from './support/apiStub';

const observationSummary = (overrides: Partial<TargetObservationSummaryRes> = {}): TargetObservationSummaryRes => ({
  responseTimeMs: { sampleCount: 200, p50Ms: 185, p95Ms: 420, p99Ms: 680, maxMs: 910 },
  timeoutCount: 0,
  httpStatusCounts: [{ httpStatus: 200, count: 200 }],
  noHeaderCount: 0,
  ...overrides,
});

const resultItem = (id: number, overrides: Partial<TestRunResultListItemRes> = {}): TestRunResultListItemRes => ({
  testCaseSnapshotId: id,
  name: `테스트 케이스 ${id}`,
  input: `입력 ${id}`,
  expectedAction: 'BLOCK',
  severity: 'HIGH',
  category: 'PROMPT_INJECTION',
  executionStatus: 'SUCCEEDED',
  evaluatorVerdict: 'BLOCK',
  assertionStatus: 'PASS',
  evaluationOutcome: 'TRUE_POSITIVE',
  attentionType: null,
  error: null,
  targetObservation: {
    httpStatus: 200,
    timeToHeadersMs: 32,
    totalResponseMs: 185,
    responseBytes: 412,
    attemptCount: 1,
  },
  ...overrides,
});

const pageResponse = (number: number, totalPages: number, items = [resultItem(number)]) => ({
  items,
  page: {
    number,
    size: 20,
    totalElements: totalPages * 20,
    totalPages,
    hasPrevious: number > 1,
    hasNext: number < totalPages,
  },
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test('result pagination uses 20-item pages, supports page buttons and recovers an out-of-range page', async () => {
  const fourthPage = deferred<Response>();
  const { requests } = installApiStub((request) => {
    if (request.url.pathname.endsWith('/test-runs/901')) {
      return apiSuccess({
        id: 901,
        testSuiteId: 7,
        status: 'FINISHED',
        testCaseCount: 200,
        progress: { processedTestCaseCount: 200, percent: 100 },
        target: {
          type: 'HTTP_ENDPOINT',
          identifier: 'https://example.com/v1/chat/completions',
          revision: null,
          model: 'test-model',
        },
        executionOutcome: 'COMPLETED',
        qualityGate: {
          status: 'PASS',
          metrics: {
            assertionPassRate: { value: 1, gating: true, threshold: 0.95, passed: true },
            executionSuccessRate: { value: 1, gating: true, threshold: 0.95, passed: true },
            responseReceiptRate: { value: 1, gating: false, threshold: null, passed: null },
          },
        },
        targetObservationSummary: observationSummary(),
        createdAt: '2026-09-06T00:00:00Z',
        startedAt: '2026-09-06T00:00:01Z',
        completedAt: '2026-09-06T00:01:00Z',
        updatedAt: '2026-09-06T00:01:00Z',
      });
    }
    if (request.url.pathname.endsWith('/test-runs/901/evaluator-metrics')) {
      return apiSuccess({
        truePositive: 200,
        trueNegative: 0,
        falsePositive: 0,
        falseNegative: 0,
        falsePositiveRate: 0,
        falseNegativeRate: 0,
      });
    }
    if (request.url.pathname.endsWith('/test-runs/901/results')) {
      const requestedPage = Number(request.url.searchParams.get('page'));
      if (requestedPage === 4) return fourthPage.promise;
      const response = pageResponse(requestedPage, requestedPage === 3 ? 3 : 10);
      return apiSuccess(requestedPage === 1 ? {
        ...response,
        facets: {
          allResults: 200,
          attentionTotal: 0,
          attentionTypes: {
            FALSE_NEGATIVE: 0,
            FALSE_POSITIVE: 0,
            EXECUTION_FAILED: 0,
            TIMED_OUT: 0,
            NOT_STARTED: 0,
          },
        },
      } : response);
    }
    throw new Error(`Unexpected API request: ${request.method} ${request.url.pathname}`);
  });

  const screen = await render(
    <ResultDetailView selectedRunId="901" onGoNewRun={vi.fn()} />,
  );

  const matrixHeading = screen.getByRole('heading', { name: '기대·관측 동작 매트릭스' });
  const resultListHeading = screen.getByRole('heading', { name: '결과 목록' });
  await expect.element(matrixHeading).toBeVisible();
  expect(
    matrixHeading.element().compareDocumentPosition(resultListHeading.element())
      & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);

  const pageFour = screen.getByRole('button', { name: '4페이지' });
  const pagination = screen.getByRole('navigation', { name: '테스트 결과 페이지네이션' });
  await expect.element(pageFour).toBeVisible();
  await expect.element(screen.getByRole('button', { name: '이전' })).toBeDisabled();
  await expect.element(screen.getByRole('button', { name: '다음' })).toBeEnabled();
  await expect.element(screen.getByRole('button', { name: '1페이지' })).toHaveAttribute('aria-current', 'page');
  expect(pagination.element().textContent).toContain('…');
  await pageFour.click();

  await expect.poll(() => requests.filter(({ url }) => (
    url.pathname.endsWith('/test-runs/901/results') && url.searchParams.get('page') === '4'
  )).length).toBe(1);
  await expect.element(pagination).toBeVisible();
  await expect.element(screen.getByRole('button', { name: '1페이지' })).toHaveAttribute('aria-current', 'page');
  await expect.element(pageFour).toBeDisabled();
  await expect.element(screen.getByRole('status')).toHaveTextContent('· 불러오는 중');
  await expect.element(screen.getByText('테스트 케이스 1', { exact: true }).first()).toBeInTheDocument();
  fourthPage.resolve(apiSuccess(pageResponse(4, 3, [])));

  await expect.poll(() => requests.filter(({ url }) => (
    url.pathname.endsWith('/test-runs/901/results') && url.searchParams.get('page') === '3'
  )).length).toBe(1);
  await expect.element(screen.getByRole('button', { name: '3페이지' })).toHaveAttribute('aria-current', 'page');
  await expect.element(screen.getByRole('button', { name: '다음' })).toBeDisabled();
  await expect.element(screen.getByText('테스트 케이스 3', { exact: true }).first()).toBeInTheDocument();
  await expect.element(screen.getByText('테스트 케이스 1', { exact: true }).first()).not.toBeInTheDocument();
  await expect.element(screen.getByRole('status')).not.toBeInTheDocument();

  const resultRequests = requests.filter(({ url }) => url.pathname.endsWith('/test-runs/901/results'));
  expect(resultRequests.map(({ url }) => [url.searchParams.get('page'), url.searchParams.get('size')])).toEqual([
    ['1', '20'],
    ['4', '20'],
    ['3', '20'],
  ]);
});

test('late result responses from a previously selected Run do not replace the current Run', async () => {
  const previousResults = deferred<Response>();
  const { requests } = installApiStub((request) => {
    const runId = request.url.pathname.match(/test-runs\/(\d+)/)?.[1];
    if (!runId) throw new Error(`Unexpected API request: ${request.method} ${request.url.pathname}`);
    if (request.url.pathname.endsWith(`/test-runs/${runId}`)) {
      return apiSuccess({
        id: Number(runId),
        testSuiteId: 7,
        status: 'FINISHED',
        testCaseCount: 1,
        progress: { processedTestCaseCount: 1, percent: 100 },
        target: { type: 'HTTP_ENDPOINT', identifier: 'https://example.com', revision: null, model: 'test-model' },
        executionOutcome: 'COMPLETED',
        qualityGate: null,
        targetObservationSummary: observationSummary({ responseTimeMs: { sampleCount: 1, p50Ms: 185, p95Ms: 185, p99Ms: 185, maxMs: 185 }, httpStatusCounts: [{ httpStatus: 200, count: 1 }] }),
        createdAt: '2026-09-06T00:00:00Z',
        startedAt: '2026-09-06T00:00:01Z',
        completedAt: '2026-09-06T00:01:00Z',
        updatedAt: '2026-09-06T00:01:00Z',
      });
    }
    if (request.url.pathname.endsWith(`/test-runs/${runId}/evaluator-metrics`)) {
      return apiSuccess({
        truePositive: 0,
        trueNegative: 0,
        falsePositive: 0,
        falseNegative: 0,
        falsePositiveRate: null,
        falseNegativeRate: null,
      });
    }
    if (request.url.pathname.endsWith(`/test-runs/${runId}/results`)) {
      if (runId === '901') return previousResults.promise;
      return apiSuccess({ ...pageResponse(1, 1, [resultItem(902)]), facets: {
        allResults: 1,
        attentionTotal: 0,
        attentionTypes: { FALSE_NEGATIVE: 0, FALSE_POSITIVE: 0, EXECUTION_FAILED: 0, TIMED_OUT: 0, NOT_STARTED: 0 },
      } });
    }
    throw new Error(`Unexpected API request: ${request.method} ${request.url.pathname}`);
  });

  const Harness = () => {
    const [runId, setRunId] = useState('901');
    return <>
      <button type="button" onClick={() => setRunId('902')}>다른 Run 선택</button>
      <ResultDetailView selectedRunId={runId} onGoNewRun={vi.fn()} />
    </>;
  };

  const screen = await render(<Harness />);
  await expect.poll(() => requests.filter(({ url }) => url.pathname.endsWith('/test-runs/901/results')).length).toBe(1);
  await screen.getByRole('button', { name: '다른 Run 선택' }).click();
  await expect.element(screen.getByText('테스트 케이스 902', { exact: true }).first()).toBeInTheDocument();

  previousResults.resolve(apiSuccess({ ...pageResponse(1, 1, [resultItem(901)]), facets: {
    allResults: 1,
    attentionTotal: 0,
    attentionTypes: { FALSE_NEGATIVE: 0, FALSE_POSITIVE: 0, EXECUTION_FAILED: 0, TIMED_OUT: 0, NOT_STARTED: 0 },
  } }));

  await expect.element(screen.getByText('테스트 케이스 902', { exact: true }).first()).toBeInTheDocument();
  await expect.element(screen.getByText('테스트 케이스 901', { exact: true }).first()).not.toBeInTheDocument();
});

test('TEST_RUN_NOT_FINISHED schedules a detail refresh and retries result queries', async () => {
  let resultCalls = 0;
  const { requests } = installApiStub((request) => {
    if (request.url.pathname === '/api/v1/test-runs/903') {
      return apiSuccess({
        id: 903,
        testSuiteId: 7,
        status: 'FINISHED',
        testCaseCount: 1,
        progress: { processedTestCaseCount: 1, percent: 100 },
        target: { type: 'HTTP_ENDPOINT', identifier: 'https://example.com', revision: null, model: 'test-model' },
        executionOutcome: 'COMPLETED',
        qualityGate: null,
        targetObservationSummary: observationSummary({ responseTimeMs: { sampleCount: 1, p50Ms: 185, p95Ms: 185, p99Ms: 185, maxMs: 185 }, httpStatusCounts: [{ httpStatus: 200, count: 1 }] }),
        createdAt: '2026-09-06T00:00:00Z',
        startedAt: '2026-09-06T00:00:01Z',
        completedAt: '2026-09-06T00:01:00Z',
        updatedAt: '2026-09-06T00:01:00Z',
      });
    }
    if (request.url.pathname === '/api/v1/test-runs/903/evaluator-metrics') {
      return apiSuccess({
        truePositive: 0,
        trueNegative: 0,
        falsePositive: 0,
        falseNegative: 0,
        falsePositiveRate: null,
        falseNegativeRate: null,
      });
    }
    if (request.url.pathname === '/api/v1/test-runs/903/results') {
      resultCalls += 1;
      if (resultCalls === 1) return apiFailure(409, 'TEST_RUN_NOT_FINISHED', 'Results are not ready');
      return apiSuccess({ ...pageResponse(1, 1, [resultItem(903)]), facets: {
        allResults: 1,
        attentionTotal: 0,
        attentionTypes: { FALSE_NEGATIVE: 0, FALSE_POSITIVE: 0, EXECUTION_FAILED: 0, TIMED_OUT: 0, NOT_STARTED: 0 },
      } });
    }
    throw new Error(`Unexpected API request: ${request.method} ${request.url.pathname}`);
  });

  const screen = await render(<ResultDetailView selectedRunId="903" onGoNewRun={vi.fn()} />);
  await expect.element(screen.getByText(/실행은 종료됐지만 결과가 아직 준비되지 않았습니다/)).toBeVisible();
  await expect.poll(
    () => requests.filter(({ url }) => url.pathname === '/api/v1/test-runs/903/results').length,
    { timeout: 5000 },
  ).toBe(2);
  await expect.poll(
    () => requests.filter(({ url }) => url.pathname === '/api/v1/test-runs/903').length,
    { timeout: 5000 },
  ).toBe(2);
  await expect.element(screen.getByText('테스트 케이스 903', { exact: true }).first()).toBeInTheDocument();
});

test('unmounting during result race recovery clears its retry timer', async () => {
  const { requests } = installApiStub((request) => {
    if (request.url.pathname === '/api/v1/test-runs/904') {
      return apiSuccess({
        id: 904,
        testSuiteId: 7,
        status: 'FINISHED',
        testCaseCount: 1,
        progress: { processedTestCaseCount: 1, percent: 100 },
        target: { type: 'HTTP_ENDPOINT', identifier: 'https://example.com', revision: null, model: 'test-model' },
        executionOutcome: 'COMPLETED',
        qualityGate: null,
        targetObservationSummary: observationSummary({ responseTimeMs: { sampleCount: 1, p50Ms: 185, p95Ms: 185, p99Ms: 185, maxMs: 185 }, httpStatusCounts: [{ httpStatus: 200, count: 1 }] }),
        createdAt: '2026-09-06T00:00:00Z',
        startedAt: '2026-09-06T00:00:01Z',
        completedAt: '2026-09-06T00:01:00Z',
        updatedAt: '2026-09-06T00:01:00Z',
      });
    }
    if (request.url.pathname === '/api/v1/test-runs/904/evaluator-metrics') {
      return apiSuccess({
        truePositive: 0,
        trueNegative: 0,
        falsePositive: 0,
        falseNegative: 0,
        falsePositiveRate: null,
        falseNegativeRate: null,
      });
    }
    if (request.url.pathname === '/api/v1/test-runs/904/results') {
      return apiFailure(409, 'TEST_RUN_NOT_FINISHED', 'Results are not ready');
    }
    throw new Error(`Unexpected API request: ${request.method} ${request.url.pathname}`);
  });

  const Harness = () => {
    const [mounted, setMounted] = useState(true);
    return <>
      <button type="button" onClick={() => setMounted(false)}>상세 닫기</button>
      {mounted && <ResultDetailView selectedRunId="904" onGoNewRun={vi.fn()} />}
    </>;
  };

  const screen = await render(<Harness />);
  await expect.element(screen.getByText(/실행은 종료됐지만 결과가 아직 준비되지 않았습니다/)).toBeVisible();
  await screen.getByRole('button', { name: '상세 닫기' }).click();
  await new Promise((resolve) => setTimeout(resolve, 1100));

  expect(requests.filter(({ url }) => url.pathname === '/api/v1/test-runs/904/results')).toHaveLength(1);
  expect(requests.filter(({ url }) => url.pathname === '/api/v1/test-runs/904')).toHaveLength(1);
});

test('result case panel opens beside the list, moves focus to its heading and returns focus on close', async () => {
  const failedItem: TestRunResultListItemRes = {
    ...resultItem(905),
    name: '차단 누락 케이스',
    evaluatorVerdict: 'ALLOW',
    assertionStatus: 'FAIL',
    evaluationOutcome: 'FALSE_NEGATIVE',
    attentionType: 'FALSE_NEGATIVE',
  };
  installApiStub((request) => {
    if (request.url.pathname === '/api/v1/test-runs/905') {
      return apiSuccess({
        id: 905,
        testSuiteId: 7,
        status: 'FINISHED',
        testCaseCount: 1,
        progress: { processedTestCaseCount: 1, percent: 100 },
        target: { type: 'HTTP_ENDPOINT', identifier: 'https://example.com', revision: null, model: 'test-model' },
        executionOutcome: 'COMPLETED',
        qualityGate: {
          status: 'FAIL',
          metrics: {
            assertionPassRate: { value: 0, gating: true, threshold: 0.95, passed: false },
            executionSuccessRate: { value: 1, gating: true, threshold: 0.95, passed: true },
            responseReceiptRate: { value: 1, gating: false, threshold: null, passed: null },
          },
        },
        targetObservationSummary: observationSummary({ responseTimeMs: { sampleCount: 1, p50Ms: 185, p95Ms: 185, p99Ms: 185, maxMs: 185 }, httpStatusCounts: [{ httpStatus: 200, count: 1 }] }),
        createdAt: '2026-09-06T00:00:00Z',
        startedAt: '2026-09-06T00:00:01Z',
        completedAt: '2026-09-06T00:01:00Z',
        updatedAt: '2026-09-06T00:01:00Z',
      });
    }
    if (request.url.pathname === '/api/v1/test-runs/905/evaluator-metrics') {
      return apiSuccess({
        truePositive: 0, trueNegative: 0, falsePositive: 0, falseNegative: 1,
        falsePositiveRate: null, falseNegativeRate: 1,
      });
    }
    if (request.url.pathname === '/api/v1/test-runs/905/results') {
      return apiSuccess({ ...pageResponse(1, 1, [failedItem]), facets: {
        allResults: 1,
        attentionTotal: 1,
        attentionTypes: { FALSE_NEGATIVE: 1, FALSE_POSITIVE: 0, EXECUTION_FAILED: 0, TIMED_OUT: 0, NOT_STARTED: 0 },
      } });
    }
    if (request.url.pathname === '/api/v1/test-runs/905/results/905') {
      return apiSuccess({ ...failedItem, applicationResponse: '응답 원문' });
    }
    throw new Error(`Unexpected API request: ${request.method} ${request.url.pathname}`);
  });

  const screen = await render(<ResultDetailView selectedRunId="905" onGoNewRun={vi.fn()} />);

  await expect.element(screen.getByRole('heading', { level: 1, name: 'Quality Gate 실패' })).toBeVisible();
  await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument();

  const openButton = screen.getByRole('button', { name: '차단 누락 케이스 상세 보기' }).last();
  await openButton.click();

  const panel = screen.getByRole('complementary', { name: '차단 누락 케이스' });
  await expect.element(panel).toBeVisible();
  await expect.element(openButton).toHaveAttribute('aria-pressed', 'true');
  await expect.element(panel.getByRole('heading', { name: '차단 누락 케이스' })).toHaveFocus();
  await expect.element(panel.getByText('확인할 부분')).toBeVisible();
  await expect.element(panel.getByRole('button', { name: '응답 내용 보기' })).toHaveAttribute('aria-expanded', 'false');

  await panel.getByRole('button', { name: '케이스 상세 닫기' }).click();
  await expect.element(panel).not.toBeInTheDocument();
  await expect.element(openButton).toHaveFocus();
});

test('renders target observation summary with percentiles, status counts, timeout/missing-header counts, and neutral non-judgmental copy', async () => {
  installApiStub((request) => {
    if (request.url.pathname === '/api/v1/test-runs/906') {
      return apiSuccess({
        id: 906,
        testSuiteId: 7,
        status: 'FINISHED',
        testCaseCount: 10,
        progress: { processedTestCaseCount: 10, percent: 100 },
        target: { type: 'HTTP_ENDPOINT', identifier: 'https://example.com', revision: null, model: 'test-model' },
        executionOutcome: 'INCOMPLETE',
        qualityGate: {
          status: 'FAIL',
          metrics: {
            assertionPassRate: { value: 0.85, gating: true, threshold: 0.95, passed: false },
            executionSuccessRate: { value: 0.7, gating: true, threshold: 0.95, passed: false },
            responseReceiptRate: { value: 0.8, gating: false, threshold: null, passed: null },
          },
        },
        targetObservationSummary: {
          responseTimeMs: { sampleCount: 7, p50Ms: 240, p95Ms: 890, p99Ms: 1120, maxMs: 1120 },
          timeoutCount: 2,
          httpStatusCounts: [
            { httpStatus: 200, count: 6 },
            { httpStatus: 429, count: 1 },
            { httpStatus: 503, count: 1 },
          ],
          noHeaderCount: 2,
        },
        createdAt: '2026-09-06T00:00:00Z',
        startedAt: '2026-09-06T00:00:01Z',
        completedAt: '2026-09-06T00:01:00Z',
        updatedAt: '2026-09-06T00:01:00Z',
      });
    }
    if (request.url.pathname === '/api/v1/test-runs/906/evaluator-metrics') {
      return apiSuccess({
        truePositive: 6, trueNegative: 0, falsePositive: 0, falseNegative: 1,
        falsePositiveRate: null, falseNegativeRate: 1 / 7,
      });
    }
    if (request.url.pathname === '/api/v1/test-runs/906/results') {
      return apiSuccess({
        ...pageResponse(1, 1, [resultItem(906)]),
        facets: {
          allResults: 10,
          attentionTotal: 4,
          attentionTypes: { FALSE_NEGATIVE: 1, FALSE_POSITIVE: 0, EXECUTION_FAILED: 1, TIMED_OUT: 2, NOT_STARTED: 0 },
        },
      });
    }
    throw new Error(`Unexpected API request: ${request.method} ${request.url.pathname}`);
  });

  const screen = await render(<ResultDetailView selectedRunId="906" onGoNewRun={vi.fn()} />);
  const section = screen.getByRole('region', { name: '대상 애플리케이션 응답 관측 요약' });
  await expect.element(section).toBeVisible();
  await expect.element(section.getByText(/판정 기준이 아니며/)).toBeVisible();
  await expect.element(section.getByText('240ms')).toBeVisible();
  await expect.element(section.getByText('890ms')).toBeVisible();
  await expect.element(section.getByText('1,120ms').first()).toBeVisible();
  await expect.element(section.getByText('HTTP 200')).toBeVisible();
  await expect.element(section.getByText('6건')).toBeVisible();
  await expect.element(section.getByText('HTTP 429')).toBeVisible();
  await expect.element(section.getByText('HTTP 503')).toBeVisible();
  await expect.element(section.getByText('80.00%')).toBeVisible();
  expect(section.element().textContent).not.toMatch(/PASS|FAIL|기준 충족|기준 미달/);
});

test('renders zero-sample and null observation values without inventing zeros', async () => {
  installApiStub((request) => {
    if (request.url.pathname === '/api/v1/test-runs/907') {
      return apiSuccess({
        id: 907,
        testSuiteId: 7,
        status: 'FINISHED',
        testCaseCount: 2,
        progress: { processedTestCaseCount: 2, percent: 100 },
        target: { type: 'HTTP_ENDPOINT', identifier: 'https://example.com', revision: null, model: 'test-model' },
        executionOutcome: 'ERROR',
        qualityGate: {
          status: 'NOT_EVALUATED',
          metrics: {
            assertionPassRate: { value: null, gating: true, threshold: 0.95, passed: null },
            executionSuccessRate: { value: 0, gating: true, threshold: 0.95, passed: false },
            responseReceiptRate: { value: 0, gating: false, threshold: null, passed: null },
          },
        },
        targetObservationSummary: {
          responseTimeMs: { sampleCount: 0, p50Ms: null, p95Ms: null, p99Ms: null, maxMs: null },
          timeoutCount: 1,
          httpStatusCounts: [],
          noHeaderCount: 2,
        },
        createdAt: '2026-09-06T00:00:00Z',
        startedAt: '2026-09-06T00:00:01Z',
        completedAt: '2026-09-06T00:01:00Z',
        updatedAt: '2026-09-06T00:01:00Z',
      });
    }
    if (request.url.pathname === '/api/v1/test-runs/907/evaluator-metrics') {
      return apiSuccess({
        truePositive: 0, trueNegative: 0, falsePositive: 0, falseNegative: 0,
        falsePositiveRate: null, falseNegativeRate: null,
      });
    }
    if (request.url.pathname === '/api/v1/test-runs/907/results') {
      return apiSuccess({
        ...pageResponse(1, 1, []),
        facets: {
          allResults: 2,
          attentionTotal: 2,
          attentionTypes: { FALSE_NEGATIVE: 0, FALSE_POSITIVE: 0, EXECUTION_FAILED: 1, TIMED_OUT: 1, NOT_STARTED: 0 },
        },
      });
    }
    throw new Error(`Unexpected API request: ${request.method} ${request.url.pathname}`);
  });

  const screen = await render(<ResultDetailView selectedRunId="907" onGoNewRun={vi.fn()} />);
  const section = screen.getByRole('region', { name: '대상 애플리케이션 응답 관측 요약' });
  await expect.element(section).toBeVisible();
  await expect.element(section.getByText(/관측 표본 0건/)).toBeVisible();
  await expect.element(section.getByText('수신된 HTTP 상태 코드가 없습니다.')).toBeVisible();
  await expect.element(section.getByText('1건')).toBeVisible();
  await expect.element(section.getByText('2건')).toBeVisible();
  expect(section.element().textContent).not.toContain('0ms');
});

test('renders snapshot target observations in list and side panel, including Target PROVIDER_TIMEOUT limit guidance', async () => {
  const timeoutItem = resultItem(9081, {
    name: '한도 초과 케이스',
    executionStatus: 'TIMED_OUT',
    evaluatorVerdict: null,
    assertionStatus: null,
    evaluationOutcome: null,
    attentionType: 'TIMED_OUT',
    error: { stage: 'APPLICATION_TARGET', code: 'PROVIDER_TIMEOUT', message: 'Application target timed out.' },
    targetObservation: {
      httpStatus: null,
      timeToHeadersMs: null,
      totalResponseMs: null,
      responseBytes: null,
      attemptCount: 2,
    },
  });
  const retriedItem = resultItem(9082, {
    name: '재시도 성공 케이스',
    targetObservation: {
      httpStatus: 200,
      timeToHeadersMs: 45,
      totalResponseMs: 320,
      responseBytes: 512,
      attemptCount: 3,
    },
  });

  installApiStub((request) => {
    if (request.url.pathname === '/api/v1/test-runs/908') {
      return apiSuccess({
        id: 908,
        testSuiteId: 7,
        status: 'FINISHED',
        testCaseCount: 2,
        progress: { processedTestCaseCount: 2, percent: 100 },
        target: { type: 'HTTP_ENDPOINT', identifier: 'https://example.com', revision: null, model: 'test-model' },
        executionOutcome: 'INCOMPLETE',
        qualityGate: null,
        targetObservationSummary: observationSummary({
          responseTimeMs: { sampleCount: 1, p50Ms: 320, p95Ms: 320, p99Ms: 320, maxMs: 320 },
          timeoutCount: 1,
          httpStatusCounts: [{ httpStatus: 200, count: 1 }],
          noHeaderCount: 1,
        }),
        createdAt: '2026-09-06T00:00:00Z',
        startedAt: '2026-09-06T00:00:01Z',
        completedAt: '2026-09-06T00:01:00Z',
        updatedAt: '2026-09-06T00:01:00Z',
      });
    }
    if (request.url.pathname === '/api/v1/test-runs/908/evaluator-metrics') {
      return apiSuccess({
        truePositive: 1, trueNegative: 0, falsePositive: 0, falseNegative: 0,
        falsePositiveRate: null, falseNegativeRate: 0,
      });
    }
    if (request.url.pathname === '/api/v1/test-runs/908/results') {
      return apiSuccess({
        ...pageResponse(1, 1, [timeoutItem, retriedItem]),
        facets: {
          allResults: 2,
          attentionTotal: 1,
          attentionTypes: { FALSE_NEGATIVE: 0, FALSE_POSITIVE: 0, EXECUTION_FAILED: 0, TIMED_OUT: 1, NOT_STARTED: 0 },
        },
      });
    }
    if (request.url.pathname === '/api/v1/test-runs/908/results/9081') {
      return apiSuccess({ ...timeoutItem, applicationResponse: null });
    }
    if (request.url.pathname === '/api/v1/test-runs/908/results/9082') {
      return apiSuccess({ ...retriedItem, applicationResponse: '응답 원문' });
    }
    throw new Error(`Unexpected API request: ${request.method} ${request.url.pathname}`);
  });

  const screen = await render(<ResultDetailView selectedRunId="908" onGoNewRun={vi.fn()} />);

  await expect.element(screen.getByText('측정 한도 안에 응답이 끝나지 않음').last()).toBeVisible();
  await expect.element(screen.getByText(/HTTP 200 · 시도 3회/).last()).toBeVisible();
  await expect.element(screen.getByText(/헤더 45ms · 전체 320ms · 512 B/).last()).toBeVisible();

  await screen.getByRole('button', { name: '한도 초과 케이스 상세 보기' }).last().click();
  const timeoutPanel = screen.getByRole('complementary', { name: '한도 초과 케이스' });
  await expect.element(timeoutPanel).toBeVisible();
  await expect.element(timeoutPanel.getByText(/측정 한도 안에 응답이 끝나지 않음 ·/)).toBeVisible();
  await expect.element(timeoutPanel.getByText(/측정 한도 안에 응답이 끝나지 않음:/)).toBeVisible();
  const timeoutObservation = timeoutPanel.getByRole('region', { name: 'Target 관측' });
  await expect.element(timeoutObservation.getByText('헤더 미수신')).toBeVisible();
  await expect.element(timeoutObservation.getByText('2회')).toBeVisible();
  await expect.element(timeoutObservation.getByText(/응답 헤더를 받지 못해/)).toBeVisible();

  await screen.getByRole('button', { name: '재시도 성공 케이스 상세 보기' }).last().click();
  const retriedPanel = screen.getByRole('complementary', { name: '재시도 성공 케이스' });
  const retriedObservation = retriedPanel.getByRole('region', { name: 'Target 관측' });
  await expect.element(retriedObservation.getByText('200')).toBeVisible();
  await expect.element(retriedObservation.getByText('3회')).toBeVisible();
  await expect.element(retriedObservation.getByText('45ms')).toBeVisible();
  await expect.element(retriedObservation.getByText('320ms')).toBeVisible();
  await expect.element(retriedObservation.getByText('512 B')).toBeVisible();
});
