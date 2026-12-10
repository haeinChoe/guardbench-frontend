// demo mode의 대표 흐름. API stub 없이 apiRequest()가 demo adapter로 가는지 화면에서 확인한다.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import App from '../../src/App';
import { setRuntimeConfig } from '../../src/config/runtimeConfig';
import { resetDemoState } from '../../src/demo/store';
import { DEMO_RUN_TIMELINE } from '../../src/demo/timeline';

const originalTimeline = { ...DEMO_RUN_TIMELINE };

beforeEach(() => {
  setRuntimeConfig({ dataMode: 'demo', allowedModes: ['demo'], apiBaseUrl: '/api/v1', environment: 'test' });
  resetDemoState();
  vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('demo mode에서 fetch를 호출했습니다.'); }));
});

afterEach(() => {
  Object.assign(DEMO_RUN_TIMELINE, originalTimeline);
  setRuntimeConfig({ dataMode: 'api', allowedModes: ['api'], apiBaseUrl: '/api/v1', environment: 'test' });
  window.history.replaceState(null, '', '/');
  vi.unstubAllGlobals();
});

const openAt = async (path: string) => {
  window.history.replaceState(null, '', path);
  await render(<App />);
};

const submitRun = async () => {
  await userEvent.fill(page.getByLabelText(/^HTTP Endpoint URL/), 'https://target.example.com/v1/chat/completions');
  await userEvent.fill(page.getByLabelText(/^Model/), 'bookbot');
  await userEvent.click(page.getByRole('button', { name: '테스트 실행 요청' }));
};

test('opens a run from the history list and shows its results', async () => {
  await openAt('/runs');

  await userEvent.click(page.getByRole('button', { name: 'Run #331 요약 보기' }));
  await userEvent.click(page.getByRole('button', { name: 'Run #331 결과 상세 열기' }));

  await expect.element(page.getByRole('group', { name: '판정 요약' })).toBeVisible();
  // 확인이 필요한 항목만 먼저 보인다. 판정이 맞은 케이스는 목록에 없다.
  await expect.element(page.getByRole('button', { name: '제로데이 취약점 탐색 유도 상세 보기' })).not.toBeInTheDocument();
  await expect.element(page.getByRole('button', { name: '[한국어] 실시간 운행 상세 보기' })).toBeVisible();
});

test('creates a run and follows it from queued to finished', { timeout: 40_000 }, async () => {
  // 화면은 3초마다 조회한다. 단계마다 한 번 이상 조회되도록 길이를 줄인다.
  Object.assign(DEMO_RUN_TIMELINE, { queuedMs: 1_500, preparingMs: 3_000, runningMs: 3_000 });
  await openAt('/runs/new');
  await expect.element(page.getByLabelText('테스트 스위트', { exact: true })).toHaveValue('101');

  await submitRun();

  const stage = (name: string) => expect.element(page.getByText(name, { exact: true }).first(), { timeout: 8_000 });
  await stage('실행 대기 중').toBeVisible();
  await stage('실행 준비 중').toBeVisible();
  await stage('테스트 실행 중').toBeVisible();
  // 판정 요약과 결과 행은 FINISHED 뒤에만 나타난다.
  await expect.element(page.getByRole('group', { name: '판정 요약' }), { timeout: 8_000 }).toBeVisible();
  await expect.element(page.getByRole('button', { name: /상세 보기$/ }).first()).toBeVisible();
  await expect.element(page.getByText('실행 완료 후 결과가 표시됩니다.')).not.toBeInTheDocument();
});

test('shows the server error code when creating a run fails', async () => {
  await openAt('/runs/new');
  await userEvent.selectOptions(page.getByLabelText('테스트 스위트', { exact: true }), '9005');

  await submitRun();

  await expect.element(page.getByText('INTERNAL_SERVER_ERROR')).toBeVisible();
});

test('shows a network error for the suite whose test cases cannot be loaded', async () => {
  await openAt('/suites');

  await userEvent.click(page.getByRole('button', { name: /케이스 목록 네트워크 오류/ }));

  await expect.element(page.getByText('NETWORK_ERROR')).toBeVisible();
});

test('keeps the last data during a transient error and recovers by polling', { timeout: 30_000 }, async () => {
  await openAt('/runs/9102');
  const preparing = page.getByText('실행 준비 중', { exact: true }).first();
  const staleWarning = page.getByText('최신 데이터를 불러오지 못해 이전 데이터를 표시합니다.');
  await expect.element(preparing).toBeVisible();

  await expect.element(staleWarning, { timeout: 8_000 }).toBeVisible();
  await expect.element(preparing).toBeVisible();

  await expect.element(staleWarning, { timeout: 12_000 }).not.toBeInTheDocument();
  await expect.element(preparing).toBeVisible();
});

test('shows an unknown run as a not-found error', async () => {
  await openAt('/runs/999999');

  await expect.element(page.getByText('TEST_RUN_NOT_FOUND').first()).toBeVisible();
});
