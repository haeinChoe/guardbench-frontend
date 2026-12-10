# ADR 0006: 환경이 허용한 범위 안에서 사용자가 data mode를 고른다

> Status: APPROVED
> Owner: Frontend
> Last reviewed: 2026-12-11
> Canonical source: GitHub repository (`docs/decisions/`)

## 배경

ADR 0002에 따라 data mode는 `config.json`의 `dataMode` 하나로 정해진다. 이 값은 iac 저장소가 환경마다 관리한다.

그래서 프론트 개발자가 dev 환경에서 demo를 보려면 iac 설정 PR과 배포가 필요하다. 바꾸면 그 환경의 모든 사용자에게 함께 적용된다. 환경을 소유하는 쪽(DevOps)의 관심사와 앱을 쓰는 쪽(Frontend)의 관심사가 한 값에 섞여 있다.

- 환경 소유자: 운영 환경에 demo가 나오지 않아야 하고, 환경 설정은 버전 관리돼야 한다.
- 앱 사용자: 요청 없이 실제 API와 demo를 바로 바꿔 보고 싶다.

## 결정

### 책임 분리

| 정하는 것 | 정하는 쪽 | 위치 | 바뀌는 빈도 |
| --- | --- | --- | --- |
| 기본 모드와 허용 모드 | 환경 소유자 | `config.json` (iac, 버전 관리) | 드묾 |
| 허용 모드 중 지금 쓸 모드 | 사용자 | 브라우저 (버전 관리 밖) | 수시 |

### 실행 시점 설정

`config.json`에 `allowedModes`를 추가한다.

| 키 | 값 |
| --- | --- |
| `dataMode` | 기본 모드. `api` 또는 `demo` |
| `allowedModes` | 허용 모드 목록. 비어 있지 않고 중복이 없으며 `dataMode`를 포함한다 |
| `apiBaseUrl` | API 기준 경로. `allowedModes`에 `api`가 있으면 비어 있으면 안 된다 |
| `environment` | 환경 이름 |

- `allowedModes`는 필수다. 없거나 형식이 틀리면 지금처럼 오류 화면을 표시하고 기본값으로 대체하지 않는다.
- 환경 정책:
  - dev: 기본 `api`, 허용 `api`·`demo`
  - 릴리스: 기본 `api`, 허용 `api`만. 릴리스 배포를 구현할 때 적용한다.

### 사용자 선택

- 허용 모드가 두 개 이상이면 화면 상단에 모드 전환 토글을 표시한다. 하나뿐이면 표시하지 않는다.
- 주소 파라미터 `?mode=api|demo`로도 고를 수 있다. 적용한 뒤 주소에서 이 파라미터를 지운다.
- 선택은 같은 브라우저의 같은 origin에 저장한다(`localStorage`). 다시 방문해도 유지된다.
- 전환하면 페이지를 다시 불러온다. 이전 모드의 조회 캐시와 demo 세션 상태가 섞이지 않게 하기 위해서다.
- 앱이 쓰는 모드는 시작할 때 한 번 정한다.
  - 저장된 선택이 `allowedModes`에 있으면 그 모드를 쓴다.
  - 없으면 `dataMode`를 쓴다.
- 허용되지 않은 선택(주소 파라미터나 저장된 값)은 적용하지 않는다. 저장된 값은 지우고, 기본 모드로 시작했다는 사실을 화면에 알린다.

### 바뀌지 않는 것

- demo mode에서는 DEMO banner를 항상 표시한다.
- API 오류가 나도 demo로 자동 전환하지 않는다. 모드는 환경 설정과 사용자 선택으로만 바뀐다.
- 사용자가 기본과 다른 모드를 고른 상태면 화면에서 그 사실을 알 수 있고, 기본 모드로 되돌릴 수 있다.

## 영향

- ADR 0002의 "mode는 `config.json`이 정한다"는 "환경이 허용 범위와 기본값을 정하고, 그 안에서 사용자가 고른다"로 바뀐다. 모드를 명시하고 조용히 대체하지 않는 원칙은 그대로다.
- IaC ADR 0002의 실행 시점 설정 계약에 `allowedModes`를 추가해야 한다. iac의 설정 검증과 환경 설정 파일도 함께 바뀐다.
- `allowedModes`가 필수가 되므로 Frontend와 iac 설정을 같은 시기에 반영해야 한다. 아직 배포된 환경이 없어 이전 형식과의 호환 경로는 두지 않는다.
- 되돌리기: 환경의 `allowedModes`를 기본 모드 하나로 두면 전환이 사라진다.
- 로컬 개발은 지금처럼 `public/config.json`으로 정한다.

## 근거

- `docs/decisions/0002-explicit-api-and-demo-modes.md`
- `docs/decisions/0005-demo-data-source.md`
- `src/config/runtimeConfig.ts`
- `src/startApp.tsx`
- [IaC ADR 0002](https://github.com/haeinChoe/guardbench-iac/blob/dev/docs/decisions/0002-component-deploy-model.md)
- GitHub Issue #42
