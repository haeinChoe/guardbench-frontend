// 실행 설정을 읽는 startApp부터 시작해 data mode 선택이 화면에 반영되는지 확인한다.
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { MODE_STORAGE_KEY } from '../../src/config/modeSelection';
import { setRuntimeConfig, type DataMode } from '../../src/config/runtimeConfig';
import { startApp } from '../../src/startApp';
import { reloadPage } from '../../src/utils/reloadPage';
import { apiFailure, installApiStub } from './support/apiStub';

vi.mock('../../src/utils/reloadPage', () => ({ reloadPage: vi.fn() }));

let root: Root | null = null;
let container: HTMLElement | null = null;
const originalUrl = window.location.href;

const start = async ({
  dataMode = 'api',
  allowedModes = ['api', 'demo'],
  path = '/',
  api = () => apiFailure(500, 'TEST_ERROR', '테스트 오류'),
}: {
  dataMode?: DataMode;
  allowedModes?: DataMode[];
  path?: string;
  api?: () => Response;
} = {}) => {
  window.history.replaceState(null, '', path);
  const stub = installApiStub((request) => (
    request.url.pathname === '/config.json'
      ? new Response(JSON.stringify({ dataMode, allowedModes, apiBaseUrl: '/api/v1', environment: 'test' }))
      : api()
  ));
  container = document.body.appendChild(document.createElement('div'));
  root = createRoot(container);
  await startApp(root);
  return stub;
};

const apiRequests = (requests: Array<{ url: URL }>) => requests.filter((request) => request.url.pathname.startsWith('/api/'));
const toggle = () => page.getByRole('group', { name: '데이터 모드' });
const modeButton = (name: 'API' | 'Demo') => toggle().getByRole('button', { name, exact: true });
const demoBanner = () => page.getByText('DEMO 데이터 모드입니다.', { exact: false });
const nonDefaultNotice = () => page.getByText('모드를 선택한 상태입니다.', { exact: false });
const rejectedNotice = () => page.getByText('이 환경에서 쓸 수 없어', { exact: false });
const useDefaultButton = () => page.getByRole('button', { name: '기본 모드로' });
const storedMode = () => window.localStorage.getItem(MODE_STORAGE_KEY);

beforeEach(() => {
  window.localStorage.removeItem(MODE_STORAGE_KEY);
  vi.mocked(reloadPage).mockClear();
});

afterEach(() => {
  root?.unmount();
  container?.remove();
  root = null;
  container = null;
  window.localStorage.removeItem(MODE_STORAGE_KEY);
  window.history.replaceState(null, '', originalUrl);
  setRuntimeConfig({ dataMode: 'api', allowedModes: ['api'], apiBaseUrl: '/api/v1', environment: 'test' });
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test('shows the toggle with the default mode pressed when two modes are allowed', async () => {
  await start();

  await expect.element(modeButton('API')).toHaveAttribute('aria-pressed', 'true');
  await expect.element(modeButton('Demo')).toHaveAttribute('aria-pressed', 'false');
  await expect.element(nonDefaultNotice()).not.toBeInTheDocument();
  await expect.element(rejectedNotice()).not.toBeInTheDocument();
});

test.each(['api', 'demo'] as const)('hides the toggle when only %s is allowed', async (mode) => {
  await start({ dataMode: mode, allowedModes: [mode] });

  await expect.element(page.getByRole('navigation', { name: '주 메뉴' })).toBeVisible();
  await expect.element(toggle()).not.toBeInTheDocument();
});

test('saves the choice and reloads when the user switches the mode', async () => {
  await start();

  await userEvent.click(modeButton('Demo'));

  expect(storedMode()).toBe('demo');
  expect(reloadPage).toHaveBeenCalledTimes(1);
});

test('does nothing when the user selects the mode already in use', async () => {
  await start();

  await userEvent.click(modeButton('API'));

  expect(storedMode()).toBeNull();
  expect(reloadPage).not.toHaveBeenCalled();
});

test('starts in the stored mode, says it is not the default and can go back', async () => {
  window.localStorage.setItem(MODE_STORAGE_KEY, 'demo');
  const { requests } = await start();

  await expect.element(demoBanner()).toBeVisible();
  await expect.element(modeButton('Demo')).toHaveAttribute('aria-pressed', 'true');
  await expect.element(page.getByText('기본 모드(API)가 아닌 Demo 모드를 선택한 상태입니다.')).toBeVisible();
  expect(apiRequests(requests)).toEqual([]);

  await userEvent.click(useDefaultButton());

  expect(storedMode()).toBeNull();
  expect(reloadPage).toHaveBeenCalledTimes(1);
});

test('applies ?mode=, saves it and removes it from the address', async () => {
  await start({ path: '/runs?mode=demo' });

  await expect.element(demoBanner()).toBeVisible();
  expect(window.location.pathname).toBe('/runs');
  expect(window.location.search).toBe('');
  expect(storedMode()).toBe('demo');
});

test.each([
  ['a ?mode= value', '/?mode=demo', null],
  ['a stored value', '/', 'demo'],
])('rejects %s that is not allowed, deletes the stored choice and tells the user', async (_, path, stored) => {
  if (stored) window.localStorage.setItem(MODE_STORAGE_KEY, stored);
  await start({ allowedModes: ['api'], path });

  await expect.element(page.getByText('선택한 데이터 모드는 이 환경에서 쓸 수 없어 기본 모드(API)로 시작했습니다.')).toBeVisible();
  await expect.element(demoBanner()).not.toBeInTheDocument();
  expect(window.location.search).toBe('');
  expect(storedMode()).toBeNull();
});

test('ignores a ?mode= that is not allowed and starts in the stored mode', async () => {
  window.localStorage.setItem(MODE_STORAGE_KEY, 'demo');
  await start({ path: '/?mode=mock' });

  await expect.element(page.getByText('선택한 데이터 모드는 이 환경에서 쓸 수 없어 저장해 둔 Demo 모드로 시작했습니다.')).toBeVisible();
  await expect.element(demoBanner()).toBeVisible();
  expect(window.location.search).toBe('');
  expect(storedMode()).toBe('demo');
});

test.each([
  ['an error response', () => apiFailure(500, 'TEST_ERROR', '테스트 오류'), 'TEST_ERROR'],
  ['a network failure', (): Response => { throw new TypeError('Failed to fetch'); }, 'NETWORK_ERROR'],
])('stays in api mode after %s', async (_, api, code) => {
  const { requests } = await start({ api });

  await expect.element(page.getByText(code, { exact: false }).first()).toBeVisible();
  await expect.element(modeButton('API')).toHaveAttribute('aria-pressed', 'true');
  await expect.element(demoBanner()).not.toBeInTheDocument();
  expect(apiRequests(requests).length).toBeGreaterThan(0);
  expect(storedMode()).toBeNull();
  expect(reloadPage).not.toHaveBeenCalled();
});

test('says so instead of reloading when the choice cannot be saved', async () => {
  await start();
  await expect.element(modeButton('Demo')).toBeVisible();
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('blocked', 'SecurityError'); });

  await userEvent.click(modeButton('Demo'));

  await expect.element(page.getByText('브라우저 저장소를 쓸 수 없어 데이터 모드를 바꾸지 못했습니다.')).toBeVisible();
  expect(reloadPage).not.toHaveBeenCalled();
});
