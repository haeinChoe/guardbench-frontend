export interface DemoRequest {
  /** path parameter. OpenAPI 경로에 나온 순서다. */
  ids: number[];
  query: URLSearchParams;
  headers: Headers;
  body: string | undefined;
}

export interface DemoRoute {
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  /** apiBaseUrl 뒤의 경로. parameter는 {name}으로 적는다. */
  path: string;
  handle: (request: DemoRequest) => Response;
}

/** 경로가 맞으면 parameter 문자열을 돌려준다. 값의 형식은 호출한 쪽이 검증한다. */
export const matchPath = (template: string, pathname: string) => {
  const expected = template.split('/');
  const actual = pathname.split('/');
  if (expected.length !== actual.length) return null;
  const params: Array<{ name: string; value: string }> = [];
  for (const [index, segment] of expected.entries()) {
    if (segment.startsWith('{')) params.push({ name: segment.slice(1, -1), value: actual[index] });
    else if (segment !== actual[index]) return null;
  }
  return params;
};
