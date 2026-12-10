# 프론트엔드 CI 검증 및 배포 신호

> Status: APPROVED
> Owner: Frontend
> Last reviewed: 2026-12-10
> Canonical source: GitHub repository (`.github/workflows/ci.yml`); 배포 실행과 AWS resource 정의는 `haeinChoe/guardbench-iac` 소유
> Scope: GitHub Issues #10, #12, #27, #34

## 책임 경계와 브랜치 흐름

- `dev`는 `agent/* → dev` PR을 통해 개발 변경을 통합하고 검증하는 기준 branch다.
- `main`은 릴리스 시점에 승격하는 기준 branch다.
- 이 저장소(`haeinChoe/guardbench-frontend`)는 코드 검증(lint, test, component test, compile build)과 `dev` 병합 후 배포 신호(`repository_dispatch`) 전송만 소유하며, AWS 자격 증명이나 배포 권한을 갖지 않는다.
- 실제 배포용 빌드 보관, 제공 버킷 업로드, CloudFront 무효화, smoke check, 롤백, GitHub Deployments 기록은 `haeinChoe/guardbench-iac`의 `.github/workflows/deploy-frontend.yml`(GitHub Environment `dev`)이 담당한다.

```text
Frontend PR → CI 검증 → 리뷰 → dev 병합 → notify-iac (repository_dispatch: frontend-dev-merged)
  → haeinChoe/guardbench-iac (.github/workflows/deploy-frontend.yml, Environment dev)
```

## 실행 조건

현재 `.github/workflows/ci.yml`(`Frontend CI`)의 실행 조건은 다음과 같다.

| 이벤트와 변경 범위 | Verification (`verify`) | IaC 배포 신호 (`notify-iac`) |
| --- | --- | --- |
| `dev` 또는 `main` 대상 코드 PR | scope detection, workflow test, lint, test, component test, build | 실행하지 않음 |
| `dev` push의 배포 대상 변경 | scope detection, workflow test, lint, test, component test, build | `verify` 성공 후 실행 |
| `dev` push의 테스트·검증 설정·workflow 변경 | scope detection, workflow test, lint, test, component test, build | 실행하지 않음 |
| `main` push의 코드·검증 설정·workflow 변경 | scope detection, workflow test, lint, test, component test, build | 실행하지 않음 |
| 문서-only PR/push | scope detection과 workflow test 실행, 전체 애플리케이션 검증 생략; `verify`는 성공으로 완료 | 실행하지 않음 |
| 수동 실행(`workflow_dispatch`) | 선택 ref에서 전체 검증 실행 | 실행하지 않음 |

문서와 검증 대상 변경이 함께 있으면 전체 검증을 실행한다. 문서 전용 변경도 workflow를 시작해 범위 감지와 workflow test를 수행한다. 전체 검증이 필요한 변경에서만 `build`와 `component-test`를 실행하고, `verify`가 결과를 집계해 branch required check에 제공한다. `docs/api/**` 또는 OpenAPI 동기화 설정 변경은 별도 `openapi-contract.yml` 검증도 실행한다.

## Job 경계

- `Detect verification scope` (`changes`): PR base 또는 push 이전·현재 commit을 비교해 `verification_required`와 `dispatch_required`를 계산한다.
- `Workflow Tests` (`workflow_tests`): `scripts/ci-change-scope.test.mjs`로 변경 범위 분류 규칙을 검증한다.
- `Build` (`build`): checkout, Node.js 설정(`.node-version`), `npm ci`, `npm run lint`, `npm test`, TypeScript/Vite 컴파일 확인용 `npm run build`를 실행한다.
- `Component Test (Chromium)` (`component-test`): Playwright Chromium 설치 후 `npm run test:component`를 실행한다.
- `verify`: branch required check 대상 집계 job이다. `changes`와 `workflow_tests` 성공을 항상 요구하며, `verification_required == 'true'`일 때 `build`와 `component-test` 결과도 모두 성공해야 통과한다.
- `Notify IaC` (`notify-iac`): `push` 이벤트, `refs/heads/dev`, `dispatch_required == 'true'`, `verify` 성공을 모두 만족할 때만 실행한다. `contents: read` 권한만 사용하며 `IAC_DISPATCH_TOKEN`으로 아래 계약을 전송한다.
  - Endpoint: `POST /repos/haeinChoe/guardbench-iac/dispatches`
  - `event_type`: `frontend-dev-merged`
  - `client_payload`: `{"sha": "<40자 hex>"}`

## `IAC_DISPATCH_TOKEN` 준비 방법

`notify-iac` job은 `haeinChoe/guardbench-iac`에 `repository_dispatch`를 보내기 위해 repository secret `IAC_DISPATCH_TOKEN`을 사용한다.

1. Fine-grained Personal Access Token(PAT)을 생성한다.
2. Resource owner는 `haeinChoe`, Repository access는 Only select repositories에서 `haeinChoe/guardbench-iac`만 선택한다.
3. Repository permissions는 `Contents: Read and write`만 부여한다(다른 권한은 부여하지 않는다).
4. `haeinChoe/guardbench-frontend` 저장소 `Settings → Secrets and variables → Actions → Repository secrets`에 `IAC_DISPATCH_TOKEN` 이름으로 등록한다.

`IAC_DISPATCH_TOKEN`이 등록되지 않았거나 비어 있으면 `notify-iac`는 명확한 오류 메시지를 출력하고 실패한다.

## 배포·롤백·확인 (IaC 저장소)

- 배포 실행, smoke check 결과, 배포 이력은 `haeinChoe/guardbench-iac` 저장소의 `.github/workflows/deploy-frontend.yml` 실행 기록과 GitHub Deployments에서 확인한다.
- 수동 배포 또는 이전 sha로의 롤백은 `haeinChoe/guardbench-iac`의 `deploy-frontend.yml`을 `workflow_dispatch`(입력: `sha`)로 실행한다.
- 실행 중인 사이트의 현재 버전과 실행 설정은 제공 버킷의 `version.json`과 `config.json`에서 확인한다.
- `repository_dispatch`는 기본 branch(`main`)에 반영된 workflow로만 실행되므로, `haeinChoe/guardbench-iac`의 `deploy-frontend.yml`이 `main`에 릴리스되기 전에는 iac 저장소에서 수동 실행으로 배포한다.

## 기타 유지되는 Workflow

- `.github/workflows/component-release.yml`: `workflow_dispatch` 전용 수동 release workflow다. 입력 version을 `vMAJOR.MINOR.PATCH`로 확인하고 현재 `main` HEAD와 기존 immutable tag 여부를 검사한 뒤 새 tag와 GitHub release를 생성한다.
- `.github/workflows/close-issues-on-dev-merge.yml`: `dev` push마다 실행한다. 병합된 PR 본문에서 `Closes #N`, `Fixes #N`, `Resolves #N` 참조를 찾아 같은 저장소의 열린 Issue를 닫는다. `Refs #N`은 닫지 않으며 권한은 `issues: write`, `pull-requests: read`로 제한한다.
- `.github/workflows/openapi-contract.yml`: `docs/api/**` 또는 OpenAPI 동기화 설정 변경 시 OpenAPI 계약 사본을 검증한다.

## 실패 확인과 재실행

1. `Build` 또는 `Component Test (Chromium)`가 실패하면 해당 lint, test, TypeScript, Vite 또는 component test 오류를 먼저 수정한다.
2. `verify` 성공 후 `Notify IaC`가 실패하면 `IAC_DISPATCH_TOKEN` 등록 여부, 만료 여부, `haeinChoe/guardbench-iac`의 `Contents: write` 권한을 확인한다.
3. 토큰 문제를 해결한 뒤 실패한 `dev` push workflow를 재실행하거나, `haeinChoe/guardbench-iac`의 `deploy-frontend.yml`을 해당 commit sha로 수동 실행한다.
4. 배포 실패를 해결하기 위해 동일한 코드의 빈 commit을 만들지 않는다.
