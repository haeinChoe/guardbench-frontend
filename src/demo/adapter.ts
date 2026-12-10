import { COMPARISON_ROUTES } from './handlers/comparisons';
import { SUITE_ROUTES } from './handlers/suites';
import { TEST_CASE_ROUTES } from './handlers/testCases';
import { TEST_RUN_ROUTES } from './handlers/testRuns';
import { DemoHttpError, failure, validationError } from './http';
import { matchPath } from './routing';

// dataMode "demo"에서 apiRequest()가 fetch 대신 부르는 곳. 실제 API와 같은 status와 envelope로 응답한다.

export const DEMO_ROUTES = [...SUITE_ROUTES, ...TEST_CASE_ROUTES, ...TEST_RUN_ROUTES, ...COMPARISON_ROUTES];

const findRoute = (method: string, pathname: string) => {
  for (const route of DEMO_ROUTES) {
    if (route.method !== method) continue;
    const params = matchPath(route.path, pathname);
    if (params) return { route, params };
  }
  return null;
};

const toId = ({ name, value }: { name: string; value: string }) => {
  if (!/^\d+$/.test(value) || Number(value) < 1) throw validationError(name, `${name}은 1 이상의 정수여야 합니다.`);
  return Number(value);
};

/**
 * @param endpoint apiBaseUrl 뒤의 경로와 query. 예: `/test-runs?page=1`
 * @throws TypeError 의도적 네트워크 오류. DOMException 이미 취소된 요청.
 */
export async function handleDemoRequest(endpoint: string, init: RequestInit = {}): Promise<Response> {
  // 취소된 요청은 상태를 바꾸지 않고, 일시 오류 횟수도 쓰지 않는다.
  if (init.signal?.aborted) throw new DOMException('요청이 취소되었습니다.', 'AbortError');

  const { pathname, searchParams } = new URL(endpoint, 'http://demo.invalid');
  const method = (init.method ?? 'GET').toUpperCase();
  const match = findRoute(method, pathname);
  if (!match) {
    return failure(new DemoHttpError(
      501, 'DEMO_UNSUPPORTED_REQUEST', `demo adapter에 없는 요청입니다: ${method} ${pathname}`,
    ));
  }

  try {
    return match.route.handle({
      ids: match.params.map(toId),
      query: searchParams,
      headers: new Headers(init.headers),
      body: typeof init.body === 'string' ? init.body : undefined,
    });
  } catch (error) {
    if (error instanceof DemoHttpError) return failure(error);
    throw error;
  }
}
