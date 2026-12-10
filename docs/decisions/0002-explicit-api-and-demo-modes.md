# ADR 0002: API mode와 demo mode를 명시적으로 구분한다

> Status: APPROVED
> Owner: Frontend
> Last reviewed: 2026-12-11
> Canonical source: GitHub repository (`src/config/runtimeConfig.ts`, `src/startApp.tsx`, `src/App.tsx`, `src/services/apiClient.ts`)

## 배경

Demo fixture는 Backend 없이 화면을 보여주는 데 사용할 수 있다. 그러나 API 요청 실패를 조용히 성공한 demo data로 바꾸면 만들어낸 데이터를 실제 결과처럼 보이게 한다.

## 결정

Data mode는 실행 시점 설정 `/config.json`의 `dataMode`가 `api` 또는 `demo`로 명시한다. 앱은 시작할 때 이 파일을 한 번 읽는다. 파일이 없거나 형식이 틀리면 기본 모드를 고르지 않고 오류 화면을 표시한다.

demo mode는 [ADR 0005](0005-demo-data-source.md)의 fixture adapter를 사용한다. API 요청을 네트워크로 보내지 않으며, DEMO banner로 실제 API 결과가 아님을 표시한다.

`api` mode에서는 demo 응답을 쓰지 않는다. API 오류를 성공한 demo/mock 응답으로 바꾸지 않는다.

## 영향

Browser test stub과 demo fixture는 Backend 동작이나 API 계약의 근거가 아니다. demo data source의 경계와 범위는 ADR 0005가 정한다.

## 변경 이력

- 2026-12-11: `demo`가 banner만 바꾸던 동작을 ADR 0005의 fixture adapter 사용으로 갱신했다. Backend 없이 Frontend 로직을 확인하기 위해서다. 모드를 명시하고 API 오류를 demo 응답으로 바꾸지 않는 원칙은 그대로다. ([Issue #39](https://github.com/haeinChoe/guardbench-frontend/issues/39))
- 2026-12-10: 모드를 정하는 근거를 `config.json`으로 갱신했다. 같은 빌드를 환경 설정만 바꿔 배포하기 위해서다. 모드를 명시하고 다른 모드로 조용히 대체하지 않는 원칙은 그대로다. ([Issue #33](https://github.com/haeinChoe/guardbench-frontend/issues/33), [IaC ADR 0002](https://github.com/haeinChoe/guardbench-iac/blob/dev/docs/decisions/0002-component-deploy-model.md))

## 근거

- `src/config/runtimeConfig.ts`
- `src/startApp.tsx`
- `src/App.tsx`
- `src/services/apiClient.ts`
- `src/demo/README.md`
- `README.md`
- `docs/architecture/frontend-architecture.md`
