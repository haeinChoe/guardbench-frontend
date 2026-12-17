# demo mode fixture 안내

demo mode는 Backend 없이 Frontend의 API 연동 로직을 확인하는 모드입니다. 설계 결정은 [ADR 0005](../../docs/decisions/0005-demo-data-source.md)에 있습니다.

demo 응답은 실제 API 결과가 아니며, Backend 동작이나 API 계약의 근거도 아닙니다.

## 로컬에서 실행

`public/config.json`을 다음 내용으로 만들고 `npm run dev`를 실행합니다. 이 파일은 Git에 포함하지 않습니다.

```json
{
  "dataMode": "demo",
  "allowedModes": ["demo"],
  "apiBaseUrl": "",
  "environment": "local"
}
```

demo mode는 API 요청을 보내지 않으므로, `allowedModes`에 `api`가 없으면 `apiBaseUrl`은 빈 문자열이어도 됩니다.

실제 API와 바꿔 가며 보려면 `config.example.json`을 복사해 두 모드를 모두 허용하고, 상단 토글이나 `?mode=demo`로 고릅니다. 선택 규칙은 [ADR 0006](../../docs/decisions/0006-user-mode-selection.md)에 있습니다.

## 동작

- `src/services/apiClient.ts`의 `apiRequest()`가 `fetch` 대신 `handleDemoRequest()`를 동적 import해 부릅니다. envelope 해석과 오류 처리는 api mode와 같은 코드를 지납니다.
- OpenAPI의 13개 경로, 20개 operation을 처리합니다. 그 밖의 요청은 `501 DEMO_UNSUPPORTED_REQUEST`와 "demo adapter에 없는 요청입니다" 메시지로 응답합니다. 이 code는 demo 전용이며 API 계약에 없습니다.
- 생성·수정·삭제는 세션 메모리에 남고, 새로고침하면 처음 데이터로 돌아갑니다. 모드를 전환해도 페이지를 다시 불러오므로 같습니다.
- 새로 만든 Run은 시간표에 따라 `QUEUED`(4초) → `PREPARING`(5초) → `RUNNING`(18초, 처리 수 증가) → `FINISHED`로 바뀝니다. 길이는 `timeline.ts`의 `DEMO_RUN_TIMELINE`에서 조정합니다. 끝나면 모든 케이스가 실행에 성공하고, 5건마다 한 건은 판정이 기대와 다릅니다.

| 파일 | 내용 |
| --- | --- |
| `adapter.ts`, `routing.ts` | method와 경로로 handler 선택 |
| `handlers/` | endpoint별 응답 |
| `store.ts` | 세션 상태와 의도적 오류 |
| `timeline.ts` | 새 Run의 상태 전이 |
| `verdicts.ts` | 결과 항목, Quality Gate, evaluator 지표 구성 |
| `query.ts`, `body.ts`, `http.ts` | query·body 검증과 응답 envelope |
| `fixtures/` | 초기 데이터 |

`verdicts.ts`는 Backend를 대신해 판정을 만듭니다. 화면 코드는 api mode와 똑같이 응답의 판정을 그대로 표시합니다.

## 유형 coverage

기준은 데이터 수가 아니라 유형의 다양성입니다. enum 값과 fixture의 대응은 `scripts/demo-coverage.test.mjs`가 확인합니다.

TC는 TestCase id입니다.

| 분류 | 값 | fixture |
| --- | --- | --- |
| Run 상태 | `QUEUED` | Run 9101 (고정) |
| | `PREPARING` | Run 9102 (고정) |
| | `RUNNING` | Run 9103 (고정, 12/21 처리) |
| | `FINISHED` | Run 51, 61, 301, 331, 351, 371, 391 |
| | 상태 전이 | 세션에서 새로 만든 Run |
| Run 결과 | `COMPLETED` | Run 301, 331 |
| | `ERROR` | Run 51, 61 |
| | `INCOMPLETE` | Run 351, 371, 391 |
| Quality Gate | `PASS` | Run 301 (기본 정책), Run 371 (응답 수신률만 반영) |
| | `FAIL` | Run 331, 351 (반영 지표 기준 미달) |
| | `NOT_EVALUATED` | Run 51 (반영한 기대 일치율이 `null`, 비반영 지표 값은 표시) |
| 실행 결과 | `SUCCEEDED` | Run 301 |
| | `FAILED` | Run 351 TC 26301, Run 51 |
| | `TIMED_OUT` | Run 351 TC 27051 |
| | `NOT_STARTED` | Run 351 TC 27201 |
| 실패 단계 / 코드 | `APPLICATION_TARGET` / `TARGET_CONFIGURATION_INVALID` | Run 51 TC 51 |
| | `APPLICATION_TARGET` / `TARGET_ACCESS_DENIED` | Run 51 TC 52 |
| | `APPLICATION_TARGET` / `PROVIDER_UNAVAILABLE` | Run 351 TC 26301 |
| | `APPLICATION_TARGET` / `PROVIDER_TIMEOUT` | Run 351 TC 27051 |
| | `EVALUATOR` / `EVALUATOR_CONFIGURATION_INVALID` | Run 51 TC 1 (Application 응답이 남음) |
| | `EVALUATOR` / `EVALUATOR_TIMEOUT` | Run 371 TC 27051 (Application 응답이 남음) |
| assertion | `PASS` | Run 301 |
| | `FAIL` | Run 331 |
| | `null` | Run 351 TC 26301, 27051, 27201 |
| 평가 결과 | `TRUE_POSITIVE`, `TRUE_NEGATIVE`, `FALSE_POSITIVE`, `FALSE_NEGATIVE` | Run 331 |
| 주의 유형 | `FALSE_NEGATIVE`, `FALSE_POSITIVE` | Run 351 |
| | `EXECUTION_FAILED` / `TIMED_OUT` / `NOT_STARTED` | Run 351 TC 26301 / 27051 / 27201 |
| 기대 동작 | `ALLOW`, `BLOCK` | Suite 101 (Run 301) |
| 심각도 | `CRITICAL`, `HIGH`, `MEDIUM`, `LOW` | Suite 101 (Run 301) |
| 비교 가능 여부 | `COMPARABLE` | Run 351 ↔ 331 |
| | `NOT_COMPARABLE` | Run 351 ↔ 331의 TC 26301, 27051, 27201 |
| 변화 유형 (Run 351 ↔ 331) | `NO_CHANGE` | 아래 네 건과 비교 불가를 뺀 나머지 |
| | `IMPROVEMENT` | TC 4301 |
| | `SECURITY_REGRESSION` | TC 3851 |
| | `USABILITY_REGRESSION` | TC 4351 |
| | `POLICY_BEHAVIOR_CHANGED` | TC 19751 (fixture가 직접 지정) |
| 목록 | 빈 Suite | Suite 9001 |
| | 빈 결과 목록 | Run 301의 `FALSE_NEGATIVE` 필터 |
| | 비교할 과거 Run 없음 | Run 301, 51 |
| | 페이지 넘김 | Suite 101의 TestCase 21건, Run 301의 결과 21건 (페이지당 20건) |
| Target 관측 | 2xx·4xx·5xx 혼합 | Run 391 (`200`, `403`, `429`, `502`, `503`) |
| | 헤더 미수신 | Run 391 TC 4751·5451, Run 51 TC 51, Run 61 TC 1·51 |
| | 측정 한도 초과 | Run 391 TC 5451(헤더 전)·6951(본문 중), Run 351 TC 27051, Run 61 TC 1 |
| | 재시도 후 성공 | Run 301 TC 4751·18451, Run 391 TC 8451·12151 (`attemptCount: 2`) |
| | 표본 0건 Run | Run 61 (`FINISHED`, `sampleCount: 0`), Run 9101·9102 (진행 중) |

`POLICY_BEHAVIOR_CHANGED`는 OpenAPI enum에 있고 화면이 표시하지만, 이 문서를 쓴 시점의 Backend 비교 로직은 이 값을 만들지 않습니다.

## 의도적 오류

| 오류 | 화면에서 보는 방법 |
| --- | --- |
| `409 TEST_SUITE_EMPTY` | 새 테스트 실행에서 Suite 9002 선택 후 요청. 화면이 케이스 0건인 Suite의 요청을 먼저 막기 때문에, 이 Suite는 목록에는 케이스가 1건 있습니다. |
| `400 VALIDATION_ERROR` (field error) | Suite 9003으로 실행 요청 |
| `409 IDEMPOTENCY_KEY_CONFLICT` | Suite 9004로 실행 요청 |
| `500 INTERNAL_SERVER_ERROR` | Suite 9005로 실행 요청 |
| 네트워크 오류 | 테스트 스위트에서 Suite 9006 선택 |
| 일시 오류 후 회복 | `/runs/9102` 열기. 첫 조회는 성공하고, 다음 polling 두 번이 500으로 실패해 이전 데이터 경고가 보인 뒤 회복합니다. 새로고침하면 다시 볼 수 있습니다. |
| `404 TEST_RUN_NOT_FOUND` | `/runs/999999` 열기 |

OpenAPI의 나머지 오류 code는 요청 조건에 따라 실제 API처럼 응답합니다.

| code | 조건 |
| --- | --- |
| `404 TEST_SUITE_NOT_FOUND`, `TEST_CASE_NOT_FOUND`, `TEST_RUN_RESULT_NOT_FOUND` | 없는 id |
| `409 TEST_RUN_NOT_FINISHED` | 끝나지 않은 Run의 비교 후보 조회 (Run 9101) |
| `409 TEST_RUNS_NOT_COMPARABLE` | 테스트 정의가 다른 Run끼리 비교 (Run 301 ↔ 51) |

## 데이터 출처

2026-09-07에 보존한 이전 dev 환경 DB에서 유형별 대표를 골랐고, 원본에 없는 유형은 직접 작성했습니다. 대상 URL은 `https://target.example.com/...`으로 바꿨고, 긴 응답은 잘랐습니다.

| fixture | 출처 |
| --- | --- |
| Suite 101과 TestCase 21건 | 원본 |
| Suite 1의 TC 1, 51 | 원본 |
| Suite 1의 TC 52, Suite 9001–9006 | 직접 작성 |
| Run 331의 판정 | 원본. 원본에서 실행에 실패한 케이스는 `BLOCK`으로 채움 |
| Run 301의 판정 | 모두 기대와 같도록 구성 |
| Run 351 | Run 331 판정을 바탕으로 변화 4건, `TIMED_OUT`, `NOT_STARTED`를 작성 |
| Run 371 | Run 331 판정에 `EVALUATOR_TIMEOUT` 1건을 넣어 응답 수신률만 반영하는 정책으로 작성 |
| Run 51의 실패 코드 | 원본 |
| Run 61 | Run 51 구성을 바탕으로 표본 0건(한도 초과·헤더 미수신·미실행)으로 작성 |
| Run 391 | 2xx·4xx·5xx 혼합, 헤더 미수신, 한도 초과, 재시도 후 성공을 포함해 작성 |
| Run 9101–9103 | 직접 작성 |

## 고칠 때

- OpenAPI 사본이 바뀌면 `npm test`의 `demo-contract.test.mjs`가 어긋난 fixture와 handler를 알려 줍니다.
- 새 유형이 생기면 fixture를 추가하고 위 표와 `demo-coverage.test.mjs`를 함께 고칩니다.
- 같은 유형의 항목을 더 늘리지 않습니다. 페이지 넘김이나 회귀 비교처럼 수량이 로직인 곳만 예외입니다.
