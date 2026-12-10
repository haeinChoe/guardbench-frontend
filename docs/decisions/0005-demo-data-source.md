# ADR 0005: demo mode는 apiRequest 경계의 fixture adapter로 API를 대신한다

> Status: DRAFT
> Owner: Frontend
> Last reviewed: 2026-12-10
> Canonical source: GitHub repository (`docs/decisions/`)
> AI assistance: 이 문서의 초안은 LLM의 도움으로 작성되었으며 사람의 검토가 필요합니다.

## 배경

`dataMode: "demo"`는 banner만 표시하고 API를 그대로 호출한다. Backend가 없으면 모든 화면이 API 오류가 된다. 그래서 Frontend가 API 응답에 따라 갖는 로직을 Backend 없이 확인할 수 없다. 이 로직에는 목록, 상세, 회귀 비교, 실행 진행 polling, 쓰기 흐름, 오류 처리가 포함된다.

ADR 0002는 fixture 기반 demo data source에 별도 승인된 구현과 data source 경계를 요구한다. 이 ADR이 그 경계를 정한다.

목적은 **Backend 없이 API로 드러나는 Frontend 로직 전체를 확인하는 것**이다. 시연용 화면 연출은 목적이 아니다.

## 결정

### 경계

- 모든 API 호출이 지나는 `src/services/apiClient.ts`의 `apiRequest()` 한 곳에서 분기한다. 서비스와 화면 코드는 바꾸지 않는다.
- `dataMode: "demo"`이면 `apiRequest()`가 네트워크 대신 demo adapter에 요청을 넘긴다. `api`이면 demo 코드를 호출하지 않는다.
- demo adapter와 fixture는 `src/demo/`에 두고 demo mode에서만 동적 import한다. api mode 초기 번들에 들어가지 않는다.
- demo adapter가 처리하지 않는 method·경로는 오류로 드러낸다. 다른 응답으로 대신하지 않는다.
- adapter는 실제 API와 같은 envelope(`httpStatus`, `message`, `data`)와 HTTP status로 응답한다. 그래서 `apiRequest()`의 envelope 해석과 오류 처리 경로를 그대로 지난다.

### 범위

- endpoint 13개를 모두 처리한다. 조회와 쓰기(POST, PATCH, DELETE)가 모두 포함된다.
- **쓰기는 세션 메모리 상태**에 반영한다. 같은 탭 안에서는 생성·수정·삭제 결과가 목록과 상세에 보이고, 새로고침하면 처음 데이터로 돌아간다.
- **실행 생성은 시간표 기반으로 상태가 바뀐다.** `QUEUED` → `PREPARING` → `RUNNING`(처리 수 증가) → `FINISHED` 순서다. 끝날 때 결과, Quality Gate, evaluator 지표가 생긴다. 그래서 진행 polling 로직이 실제처럼 동작한다.
- **예외 처리도 범위에 포함한다.** 정해진 fixture 항목이 의도적으로 오류를 응답한다.
  - OpenAPI 사본에 정의된 오류 응답(400 검증 오류, 404 등), 500, 네트워크 오류
  - 몇 번 실패한 뒤 성공하는 일시 오류(polling 재시도 확인용)
  
  어떤 항목이 어떤 오류를 내는지는 fixture 안내 문서에 적는다.

### 데이터

**기준은 데이터 수가 아니라 유형의 다양성이다.** 화면과 hook이 분기하는 상태, 결과, 오류 유형마다 최소한의 항목을 둔다.

- 유형 목록(coverage 표)을 fixture 안내 문서에 두고, 각 유형을 어느 fixture 항목이 보여 주는지 적는다. 예: run 상태·결과, Quality Gate 판정, 실행 결과 상태와 실패 단계·코드, assertion 결과, 회귀 비교 가능 여부와 변화 유형, 빈 목록, 오류 응답 종류.
- 화면이 분기하는 OpenAPI enum 값마다 그 값을 가진 fixture가 하나 이상 있는지 테스트로 확인한다.
- 수량이 로직인 곳만 그만큼 둔다. 예: 페이지 넘김이 보일 만큼의 목록 길이, 회귀 비교에 필요한 같은 suite의 run 두 개 이상.
- 항목은 이전 dev 환경 DB(2026-09-07 증거)에서 해당 유형의 대표를 고르고, 원본에 없는 유형은 직접 작성한다.
  - 원본에 있는 유형: run 결과 `COMPLETED`·`ERROR`·`INCOMPLETE`, Quality Gate `PASS`·`FAIL`·`NOT_EVALUATED`, 실행 실패 단계·코드 여러 종
  - 직접 작성할 유형: 진행 중 run 상태, `TIMED_OUT`·`NOT_STARTED`, 회귀 변화 유형 전부와 `NOT_COMPARABLE`, 빈 목록
- 원본의 대상 endpoint URL 같은 이전 환경 식별자는 example 도메인으로 바꾼다.

### 계약 검증

- fixture 응답을 Frontend의 OpenAPI 사본(`docs/api/openapi.yaml`)으로 검증하는 테스트를 둔다.
- OpenAPI 사본 동기화와는 순서를 묶지 않는다. 동기화 뒤 테스트가 어긋남을 드러내면 fixture를 고친다.

### ADR 0002와의 관계

ADR 0002의 원칙은 그대로다.
- api mode에서는 demo 응답을 쓰지 않는다.
- API 오류를 demo 성공으로 바꾸지 않는다.

demo mode의 응답은 실제 API 결과가 아니다. DEMO banner로 이를 표시한다. Browser test stub은 이 ADR 이후에도 계약 근거가 아니다. demo fixture도 Backend 동작의 근거가 아니다.

## 영향

- 바뀌는 곳: `apiRequest()` 분기, 새 `src/demo/`(adapter, fixture, 세션 상태, 시간표), fixture 계약 테스트, 화면별 component test, 문서(ADR 0002 갱신, fixture 안내).
- 대가: fixture를 OpenAPI 변경에 맞춰 관리해야 한다. 세션 상태와 시간표 흉내는 Backend 상태 전이의 단순화다.
- 배포 환경에서 demo를 쓸지는 이 결정과 별개로, iac 저장소의 실행 설정 변경으로 정한다.
- 되돌리기: `src/demo/`와 `apiRequest()` 분기를 제거한다.

## 근거

- `src/services/apiClient.ts`
- `src/config/runtimeConfig.ts`
- `src/hooks/useLiveRunProgress.ts`
- `docs/api/openapi.yaml`
- `docs/decisions/0002-explicit-api-and-demo-modes.md`
- GitHub Issue #37
