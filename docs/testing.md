# 프론트엔드 테스트 가이드

> Status: APPROVED
> Owner: Frontend
> Last reviewed: 2026-12-11
> Canonical source: GitHub repository (`package.json`, test configuration and tests)
> Scope: GitHub Issues #111, #113, #31, #39

## 1. 선택한 구성

컴포넌트 테스트는 **Vitest Browser Mode + Playwright provider + `vitest-browser-react`**를 사용한다.
테스트는 Vite와 동일한 React·Tailwind 변환을 거쳐 실제 headless Chromium 안에서 실행한다.

검토한 대안과 선택 이유는 다음과 같다.

| 대안 | 장점 | 이 저장소에서의 한계 | 결정 |
| --- | --- | --- | --- |
| Vitest + jsdom + React Testing Library | 빠르고 익숙한 DOM 단위 테스트 | layout과 bounding box를 계산하지 않아 반응형·줄바꿈 회귀를 검증할 수 없음 | 단독 구성으로 채택하지 않음 |
| Playwright Component Testing | 실제 브라우저와 Playwright API 사용 | 별도 component mount 구성을 관리해야 하고 기존 Vite/Vitest 단위 테스트 흐름과 분리됨 | 별도 러너로 채택하지 않음 |
| Vitest Browser Mode + Playwright | Vitest mock·assertion과 실제 Chromium DOM/CSS를 한 실행 경로에서 사용 | Chromium binary 설치가 필요함 | 채택 |

## 2. 테스트 수준별 책임

- `npm test`: `scripts/*.test.mjs`의 순수 presentation, state, API 계약과 소스 수준 금지 규칙을 빠르게 검증한다.
- `npm run test:component`: browser test TypeScript를 먼저 검사한 뒤 `tests/browser/**/*.browser.test.tsx`를 실제 Chromium에 렌더링해 사용자 상호작용, portal, focus, 접근성 이름, loading/error 상태와 CSS layout을 검증한다.
- `npm run build`: application TypeScript와 production bundle을 검증한다.
- 실제 backend·배포 환경을 연결하는 end-to-end 검증은 component test에 포함하지 않는다.

같은 동작을 Node 소스 문자열 테스트와 browser component test에 중복해서 고정하지 않는다. DOM에서 관찰 가능한 요구사항은 browser test를 우선한다.

## 3. 실행 방법

최초 한 번 브라우저를 설치한다.

```bash
npm ci
npx playwright install chromium
```

CI와 같은 headless 실행은 다음과 같다.

```bash
npm run test:component
```

로컬에서 변경을 감시하려면 다음 명령을 사용한다.

```bash
npm run test:component:watch
```

GitHub Actions의 `Component Test (Chromium)` job은 검증 대상 변경이 있을 때 `npm ci`, Chromium 설치, component test 순서로 실행된다. `Workflow Tests`는 CI 변경 범위 분류 규칙을 빠르게 검증하고, `verify`는 branch required check용으로 workflow test와 해당 변경 범위에 필요한 Build·Component Test 결과를 집계한다. 문서-only 변경에서는 전체 애플리케이션 검증을 생략하고 workflow test와 `verify`만 완료한다. staging 배포는 `main` push에서 배포 대상 변경이 있고 `verify`가 성공한 경우에만 실행된다.

## 4. 작성 규칙

- 파일명은 `tests/browser/**/*.browser.test.tsx`를 사용한다.
- `vitest-browser-react`의 `render`로 컴포넌트를 렌더링한다.
- CSS가 필요한 테스트는 공통 setup에서 `src/index.css`를 불러온 실제 계산 스타일과 bounding box를 사용한다.
- 요소는 우선 role과 accessible name 또는 label로 찾는다. JSX 문자열이나 Tailwind 클래스 순서를 테스트하지 않는다.
- 사용자 입력은 locator의 `click`, `fill`, `selectOptions` 또는 `vitest/browser`의 `userEvent`로 수행한다.
- 비동기 렌더링은 고정 sleep 대신 retry 가능한 `expect.element`와 `expect.poll`로 기다린다.
- focus 요구사항은 `document.activeElement`로 확인한다.
- 좁은 화면은 `page.viewport(width, height)`로 명시하고 실제 `getBoundingClientRect()`나 computed style로 결과를 확인한다.

## 5. API stub

컴포넌트 테스트는 실제 backend를 호출하지 않는다. `tests/browser/support/apiStub.ts`의 `installApiStub`으로 browser `fetch`를 대체한다.

```tsx
const { requests } = installApiStub((request) => {
  if (request.method === 'GET' && request.url.pathname.endsWith('/test-cases')) {
    return apiSuccess({ items: [], page: emptyPage });
  }
  return apiFailure(500, 'TEST_ERROR', '테스트 오류');
});
```

stub handler는 예상하지 않은 요청을 명시적으로 실패시켜야 한다. mutation 검증은 `requests`에 기록된 method, URL과 body를 확인한다. pending Promise를 직접 제어하면 저장 중 중복 제출과 loading 상태를 sleep 없이 재현할 수 있다.

컴포넌트를 직접 렌더링하는 테스트를 위해 `tests/browser/setup.ts`가 `api` mode의 실행 설정을 미리 넣는다. 설정 조회 자체를 검증하는 테스트는 `startApp`을 호출하고 `/config.json` 응답을 stub한다.

각 테스트가 끝나면 공통 `afterEach`에서 mock과 stubbed global을 복원해 다른 테스트로 상태가 새지 않게 한다.

## 6. 첫 대표 사례

`SuiteDetailPanel.browser.test.tsx`는 다음을 검증한다.

- 수정 폼의 기존 다섯 값 prefill
- 필수값 오류와 오류 입력으로 focus 이동
- 정확한 다섯 필드 PATCH payload
- 저장 중 중복 제출 차단
- API 실패 후 편집 초안 유지와 재시도
- 취소 및 저장 성공 뒤 수정 trigger로 focus 복귀
- 목록 옆 패널이 열릴 때 focus를 가져가지 않고 dialog role을 쓰지 않음
- 360px viewport에서 이전·다음 가로쓰기와 페이지네이션 → 스위트 삭제 focus order
- Suite 삭제 확인 취소 시 trigger로 focus 복귀와 삭제 요청 실패 후 재시도

## 7. Quality Gate evidence 사례

`QualityGateEvidence.browser.test.tsx`는 status 표현과 서버 판정 근거가 실제 DOM에서 일관되게 연결되는지 검증한다.

- FAIL 제목 아래 문장이 기준 미달 metric을 먼저 말하는지
- `Quality Gate 판정 근거` 목록의 기대 일치율·실행 성공률·응답 수신률 현재값, 반영 여부(`판정 미반영`), 최소 기준과 `passed` 기반 기준 충족·미달·`판정 불가`
- 진행 중인 Run에서 Gate 제목 대신 진행 단계 제목 표시
- `passed`를 value와 threshold로 다시 계산하지 않는 표시 계약
- `NOT_EVALUATED`에서도 세 지표 값을 표시하고 `value: null`이면 `측정 불가`로 표시하며, metrics가 없는 평가 전 상태에서는 수치를 발명하지 않고 안내 문구 표시

## 8. 화면 셸과 테마 사례

`AppHeader.browser.test.tsx`는 다크 모드 toggle의 `aria-pressed`, `html[data-theme]` 적용과 `localStorage` 저장, 저장값이 OS 설정보다 우선하는지, 주 메뉴의 `aria-current="page"`와 일반 click이 앱 안 이동으로 처리되는지 검증한다.

`DashboardView.browser.test.tsx`는 첫 줄 문장이 서버 Gate status의 FAIL 수를 쓰는지, 실패 이유가 metric `passed` 값을 따르는지, 실제 empty와 조회 오류를 구분하고 오류 때 demo data로 대체하지 않는지 검증한다.

`SuitesView.browser.test.tsx`는 처음 목록을 받았을 때 `StrictMode`에서도 첫 Suite 패널이 열리고 닫은 뒤 다시 열리지 않는지 확인한다. `ResultDetailView.browser.test.tsx`는 Snapshot 결과 패널을 열 때 패널 제목으로 focus가 가고 Escape로 닫으면 `보기` button으로 돌아오는지와 함께, Target 응답 관측 요약, 표본 0건과 `null` 값 표시, Snapshot별 관측 값과 Target 단계 `PROVIDER_TIMEOUT`의 측정 한도 안내를 검증한다. `scripts/target-observation-presentation.test.mjs`는 관측 값 formatting과 비판정 표현을 검증한다.

## 9. 실행 설정 사례

`scripts/runtime-config.test.mjs`는 `/config.json`의 정상 값, 키별 누락·타입 오류·빈 문자열, `allowedModes`의 형식과 `dataMode` 포함 여부, `api`를 허용하지 않을 때의 빈 `apiBaseUrl`, 모르는 키 무시, 404·기타 HTTP 오류·네트워크 오류·JSON 오류를 검증한다.

`scripts/mode-selection.test.mjs`는 `?mode=` → 저장값 → 기본 mode의 우선순위, `mode` 파라미터만 주소에서 지우는지, 허용되지 않은 `?mode=`를 무시하고 허용된 저장값을 유지하는지, 허용되지 않은 저장값의 삭제, 저장소를 쓸 수 없을 때 기본 mode를 쓰는지 검증한다.

`RuntimeConfig.browser.test.tsx`는 설정을 읽지 못하면 원인을 담은 alert만 표시하고 API를 호출하지 않는지, `demo` mode에서만 DEMO banner가 보이는지, 요청이 설정의 `apiBaseUrl`로 가는지 확인한다.

`DataModeSelection.browser.test.tsx`는 허용 mode 수에 따른 toggle 표시, 전환할 때의 저장과 새로고침, 기본이 아닌 mode의 안내와 복귀, `?mode=` 적용과 제거, 허용되지 않은 선택의 안내, 저장 실패 안내, API 오류 응답과 네트워크 오류 뒤에도 `api` mode가 유지되는지 확인한다. 새로고침은 `src/utils/reloadPage.ts`를 mock해 확인한다.

## 10. demo mode 사례

demo fixture adapter는 Node test가 Vite의 SSR module loader로 불러와 검증한다.

| 파일 | 확인하는 것 |
| --- | --- |
| `scripts/demo-contract.test.mjs` | 모든 operation의 fixture 응답이 OpenAPI 사본의 schema와 맞는지 |
| `scripts/demo-coverage.test.mjs` | [coverage 표](../src/demo/README.md)의 유형마다 fixture가 있는지 |
| `scripts/demo-session.test.mjs` | 쓰기 결과가 조회에 반영되고, 새 Run이 시간표대로 상태가 바뀌는지 |
| `scripts/demo-errors.test.mjs` | 의도적 오류의 status·code, 모르는 요청, api mode가 demo를 부르지 않는지 |
| `scripts/demo-bundle.test.mjs` | build의 초기 chunk에 demo 코드와 fixture가 없는지 |

`scripts/support/openapi.mjs`는 새 dependency 없이 OpenAPI 사본을 읽는 test 전용 도구다. 지원하지 않는 schema keyword를 만나면 통과시키지 않고 실패한다.

`DemoMode.browser.test.tsx`는 대표 흐름만 확인한다. 목록에서 상세 이동, 실행 생성부터 진행·완료, 생성·네트워크·일시·404 오류 표시이며, 이 동안 `fetch`를 부르면 실패하도록 stub한다.
