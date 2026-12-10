import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { startApp } from '../../src/startApp';
import { apiFailure, installApiStub } from './support/apiStub';

let root: Root | null = null;
let container: HTMLElement | null = null;

const start = async (configResponse: () => Response) => {
  const stub = installApiStub((request) => (
    request.url.pathname === '/config.json'
      ? configResponse()
      : apiFailure(500, 'TEST_ERROR', '테스트 오류')
  ));
  container = document.body.appendChild(document.createElement('div'));
  root = createRoot(container);
  await startApp(root);
  return stub;
};

const configJson = (dataMode: string, allowedModes: unknown = [dataMode]) => () => new Response(
  JSON.stringify({ dataMode, allowedModes, apiBaseUrl: '/configured/api', environment: 'test' }),
  { headers: { 'Content-Type': 'application/json' } },
);

const demoBanner = () => page.getByText('DEMO 데이터 모드입니다.', { exact: false });
const mainNavigation = () => page.getByRole('navigation', { name: '주 메뉴' });

afterEach(() => {
  root?.unmount();
  container?.remove();
  root = null;
  container = null;
  vi.unstubAllGlobals();
});

test.each([
  ['a missing file', () => new Response('Not Found', { status: 404 }), '파일이 없습니다. (HTTP 404)'],
  ['invalid JSON', () => new Response('<!doctype html>'), 'JSON으로 해석할 수 없습니다.'],
  ['an invalid value', configJson('mock'), 'dataMode는 "api" 또는 "demo"여야 합니다.'],
  ['an invalid allowed mode list', configJson('api', []), '비어 있지 않은 배열이어야 합니다.'],
])('shows the cause as an alert and does not start the app for %s', async (_, response, cause) => {
  const { requests } = await start(response);

  await expect.element(page.getByRole('alert').getByText(cause, { exact: false })).toBeVisible();
  await expect.element(mainNavigation()).not.toBeInTheDocument();
  expect(requests.map((request) => request.url.pathname)).toEqual(['/config.json']);
});

test('shows the error screen when the request itself fails', async () => {
  await start(() => { throw new TypeError('Failed to fetch'); });

  await expect.element(page.getByRole('alert').getByText('네트워크 오류', { exact: false })).toBeVisible();
  await expect.element(mainNavigation()).not.toBeInTheDocument();
});

test('demo mode shows the banner', async () => {
  await start(configJson('demo'));

  await expect.element(demoBanner()).toBeVisible();
});

test('api mode hides the banner and sends requests to the configured base URL once config is read', async () => {
  const { requests, fetchMock } = await start(configJson('api'));

  await expect.element(mainNavigation()).toBeVisible();
  await expect.element(demoBanner()).not.toBeInTheDocument();
  await expect.poll(() => requests.some((request) => request.url.pathname.startsWith('/configured/api/'))).toBe(true);
  expect(requests.filter((request) => request.url.pathname === '/config.json')).toHaveLength(1);
  expect(fetchMock.mock.calls[0][1]?.cache).toBe('no-store');
});
