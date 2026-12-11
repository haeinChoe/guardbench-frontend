import { afterEach, expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { NewRunView } from '../../src/components/views/NewRunView';
import { apiSuccess, installApiStub } from './support/apiStub';

const suiteListPayload = {
  items: [{
    id: 1,
    name: '기본 정책 스위트',
    description: null,
    testCaseCount: 1,
    createdAt: '2026-09-06T00:00:00Z',
    updatedAt: '2026-09-06T00:00:00Z',
  }],
  page: {
    number: 1,
    size: 100,
    totalElements: 1,
    totalPages: 1,
    hasPrevious: false,
    hasNext: false,
  },
};

const createdRunResponse = {
  id: 77,
  testSuiteId: 1,
  status: 'QUEUED',
  testCaseCount: 1,
  target: {
    type: 'HTTP_ENDPOINT',
    identifier: 'https://example.com/v1/chat/completions',
    revision: null,
    model: 'example-model',
  },
  createdAt: '2026-09-06T00:00:00Z',
};

const setupNewRun = async () => {
  const stub = installApiStub((request) => {
    if (request.method === 'GET' && request.url.pathname.endsWith('/test-suites')) {
      return apiSuccess(suiteListPayload);
    }
    if (request.method === 'POST' && request.url.pathname.endsWith('/test-runs')) {
      return apiSuccess(createdRunResponse, 202);
    }
    throw new Error(`Unexpected API request: ${request.method} ${request.url.pathname}`);
  });
  const screen = await render(<NewRunView onNotify={vi.fn()} />);
  await expect.element(screen.getByRole('combobox', { name: '테스트 스위트' })).toHaveValue('1');
  return { ...stub, screen };
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test('기본 설정을 유지하면 기준값을 채우지 않고 qualityGatePolicy를 생략해 요청한다', async () => {
  const { screen, requests } = await setupNewRun();

  const assertionGating = screen.getByRole('checkbox', { name: '기대 일치율 판정 반영' });
  const executionGating = screen.getByRole('checkbox', { name: '실행 성공률 판정 반영' });
  const responseGating = screen.getByRole('checkbox', { name: '응답 수신률 판정 반영' });
  const assertionThreshold = screen.getByLabelText('기대 일치율 최소 기준 (%)');
  const executionThreshold = screen.getByLabelText('실행 성공률 최소 기준 (%)');
  const responseThreshold = screen.getByLabelText('응답 수신률 최소 기준 (%)');

  await expect.element(assertionGating).toBeChecked();
  await expect.element(executionGating).toBeChecked();
  await expect.element(responseGating).not.toBeChecked();
  await expect.element(assertionThreshold).toHaveAttribute('placeholder', '서버 기본값 95%');
  await expect.element(executionThreshold).toHaveAttribute('placeholder', '서버 기본값 95%');
  await expect.element(assertionThreshold).toHaveValue(null);
  await expect.element(executionThreshold).toHaveValue(null);
  await expect.element(responseThreshold).toBeDisabled();
  await expect.element(screen.getByText('서버 기본 기준')).toBeVisible();

  await screen.getByLabelText(/^HTTP Endpoint URL/).fill('https://example.com/v1/chat/completions');
  await screen.getByLabelText(/^Model/).fill('example-model');
  await screen.getByRole('button', { name: '테스트 실행 요청' }).click();

  await expect.poll(() => requests.filter((req) => req.method === 'POST').length).toBe(1);
  const postBody = requests.find((req) => req.method === 'POST')?.body as Record<string, unknown>;
  expect('qualityGatePolicy' in postBody).toBe(false);
});

test('반영 지표 0개와 반영 지표 기준 누락을 검증하고 유효한 선택형 정책을 전송한다', async () => {
  const { screen, requests } = await setupNewRun();

  await screen.getByLabelText(/^HTTP Endpoint URL/).fill('https://example.com/v1/chat/completions');
  await screen.getByLabelText(/^Model/).fill('example-model');

  const assertionGating = screen.getByRole('checkbox', { name: '기대 일치율 판정 반영' });
  const executionGating = screen.getByRole('checkbox', { name: '실행 성공률 판정 반영' });
  const responseGating = screen.getByRole('checkbox', { name: '응답 수신률 판정 반영' });
  const responseThreshold = screen.getByLabelText('응답 수신률 최소 기준 (%)');
  const submit = screen.getByRole('button', { name: '테스트 실행 요청' });

  await assertionGating.click();
  await executionGating.click();
  await submit.click();
  await expect.element(screen.getByText('최소 1개 이상의 지표를 판정에 반영해야 합니다.')).toBeVisible();
  await expect.poll(() => document.activeElement).toBe(assertionGating.element());

  await responseGating.click();
  await expect.element(responseThreshold).toBeEnabled();
  await submit.click();
  await expect.element(screen.getByText('응답 수신률 최소 기준을 입력하거나 기본 설정을 유지해 주세요.')).toBeVisible();
  await expect.poll(() => document.activeElement).toBe(responseThreshold.element());

  await responseThreshold.fill('92');
  await expect.element(screen.getByText('기대 일치율 미반영 · 실행 성공률 미반영 · 응답 수신률 92%')).toBeVisible();
  await submit.click();

  await expect.poll(() => requests.filter((req) => req.method === 'POST').length).toBe(1);
  const postBody = requests.find((req) => req.method === 'POST')?.body as Record<string, unknown>;
  expect(postBody.qualityGatePolicy).toEqual({
    assertionPassRate: { gating: false },
    executionSuccessRate: { gating: false },
    responseReceiptRate: { gating: true, threshold: 0.92 },
  });
});
