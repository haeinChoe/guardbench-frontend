# ADR 0002: API mode와 demo mode를 명시적으로 구분한다

> Status: APPROVED
> Owner: Frontend
> Last reviewed: 2026-12-10
> Canonical source: GitHub repository (`src/config/runtimeConfig.ts`, `src/startApp.tsx`, `src/App.tsx`)

## 배경

Demo fixture는 Backend 없이 화면을 보여주는 데 사용할 수 있다. 그러나 API 요청 실패를 조용히 성공한 demo data로 바꾸면 만들어낸 데이터를 실제 결과처럼 보이게 한다.

## 결정

Data mode는 실행 시점 설정 `/config.json`의 `dataMode`가 `api` 또는 `demo`로 명시한다. 앱은 시작할 때 이 파일을 한 번 읽는다. 파일이 없거나 형식이 틀리면 기본 모드를 고르지 않고 오류 화면을 표시한다.

`demo`로 설정하면 현재 UI banner만 바뀐다. fixture adapter를 선택하지 않으며 API service는 계속 요청을 보낸다. API 오류를 성공한 demo/mock 응답으로 바꾸지 않는다. Fixture 기반 demo data source는 아직 구현되지 않았다.

## 영향

Browser test stub은 Backend 동작이나 API 계약의 근거가 아니다. 향후 fixture 기반 demo mode를 만들려면 별도 승인된 구현과 data source 경계가 필요하다.

## 변경 이력

- 2026-12-10: 모드를 정하는 근거를 `config.json`으로 갱신했다. 같은 빌드를 환경 설정만 바꿔 배포하기 위해서다. 모드를 명시하고 다른 모드로 조용히 대체하지 않는 원칙은 그대로다. ([Issue #33](https://github.com/haeinChoe/guardbench-frontend/issues/33), [IaC ADR 0002](https://github.com/haeinChoe/guardbench-iac/blob/dev/docs/decisions/0002-component-deploy-model.md))

## 근거

- `src/config/runtimeConfig.ts`
- `src/startApp.tsx`
- `src/App.tsx`
- `README.md`
- `docs/architecture/frontend-architecture.md`
