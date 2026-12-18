# AGENTS.md

ORCI-Frontend(`Capstone-TheWings/ORCI-Frontend`)에서 작업하는 코딩 에이전트용 가이드다.

## 서비스 한 줄 요약

ORCI(문서상 이름: 합주온)는 아마추어 오케스트라 단원과 개인 연주자의 혼자 하는 연습을 돕는 iPad 우선 앱이다.
악보 위에서 진입·종료를 안내하고, 음정·박자·진입을 실시간으로 판정해 해당 마디 위에 표시하며, 틀린 구간을 다시 연습하게 한다.
지휘자·파트장의 지시 공유(악보 편집·배포·공지)는 개인 연습을 악단 기준에 맞추는 핵심 부가 기능이다.

## Git 작업 방식

- `main`에 직접 커밋하거나 푸시하지 않는다. `main`은 PR로만 바뀐다.
- 작업의 첫 커밋 전에 최신 `origin/main`에서 `<type>/<짧은-설명>` 브랜치를 만든다 (예: `feat/score-viewer`, `chore/project-setup`). 커밋과 푸시는 그 브랜치에만 한다.
- 이미 머지되지 않은 작업 브랜치에 있으면 새 브랜치를 만들기 전에 그 브랜치에서 이어서 할지 먼저 묻는다.
- PR이 이미 머지된 브랜치는 다시 쓰지 않는다. `origin/main`에서 새 브랜치를 만든다.
- PR 제목은 Conventional Commits(`<type>(<scope>): <subject>`, subject는 소문자로 시작)를 따른다. `main`은 squash merge만 받으므로 PR 제목이 커밋 메시지가 된다.
- 승인 1개 이상과 CI 통과(`pr-title`, `fe-lint`, `fe-test`) 후에만 머지한다.
- PR 하나에는 목적 하나만 담는다.

전체 팀 규칙은 `docs/rules/team-workflow.md`에 있다.

## 공유 문서 (`docs/` = ORCI-Docs 서브모듈)

`docs/`가 비어 있으면 `git submodule update --init`을 실행한다.
`docs/` 안의 파일은 이 저장소에서 고치지 않는다. 문서 변경은 ORCI-Docs 저장소에 따로 PR을 올린다.
문서 색인은 `docs/AGENTS.md`에 있다. 원문이 크니 필요한 절만 읽는다.

| 우선순위 | 문서                                                                              | 쓰임                                                  |
| -------- | --------------------------------------------------------------------------------- | ----------------------------------------------------- |
| 1        | `docs/architecture/orci-service-design/api-spec.md`                               | API 명세. 서버와 주고받는 모든 것의 기준              |
| 1        | `docs/architecture/orci-service-design/openapi.yaml`                              | 위 명세의 OpenAPI 변환본. API 타입은 여기서 생성한다  |
| 2        | `docs/architecture/orci-service-design/entities.md`                               | Entity 용어                                           |
| 2        | `docs/architecture/orci-service-design/diagrams/flowchart/`, `diagrams/sequence/` | 기능별 사용자 흐름, 실시간 연습 루프·세션 저장 시퀀스 |
| 3        | `docs/planning/orci_functional_requirements.md`                                   | 기능 요구사항(ID)과 미결 사항                         |
| 3        | `docs/rules/`                                                                     | 팀 협업 규칙, 코딩 스타일 가이드                      |

내용이 충돌하면 우선순위가 높은 문서를 따른다. 최종 설계 제안서(제출용)는 기준으로 쓰지 않는다.

## 기술 스택

- Expo · React Native · TypeScript, 라우팅은 Expo Router(`app/` 폴더 구조)
- iPad 우선, 휴대폰에서도 레이아웃이 깨지지 않게 만든다
- Next.js와 웹 전용 라이브러리는 쓰지 않는다
- 처음 세팅은 `FE_SETUP.md`를 따른다

## API 사용 규칙

- 요청·응답 타입은 `openapi.yaml`에서 생성한 타입만 쓴다. 손으로 타입을 새로 만들지 않는다.
- 경로는 모두 `/api/v1`로 시작한다. 에러는 RFC 9457 Problem Details이고 도메인 사유는 `code` 필드로 구분한다.
- 서버 클래스 메서드 이름(`begin()`, `publish(by)` 등)을 호출 대상으로 쓰지 않는다. 명세의 엔드포인트를 호출한다.
- 작업 상태(악보 인식·반주·PDF)는 `GET /processing-jobs/{jobId}`로 조회(폴링)한다.
- 명세의 "열린 항목"과 "다음 MVP로 미룬 설계"에 있는 기능(이메일 인증, 비밀번호 재설정 등)은 만들지 않는다.

## 미정 사항 처리

명세나 요구사항에 정해지지 않은 동작은 임의로 정하지 않는다.
코드에 `TODO(확인 필요: <문서와 항목>)`를 남기고 작업 요약에 알린다.

## 코드 규칙

- 이벤트 리스너는 `useEffect` 안에서 등록하고 반드시 해제 함수를 반환한다(마이크, 오디오 재생, 타이머, AppState).
- 마이크·오디오처럼 무거운 리스너는 전용 훅에 모으고, 화면에서 직접 등록하지 않는다.
- 앱이 백그라운드로 가거나 화면을 떠나면 반주·마이크·판정을 멈추고 구독을 해제한다.
- 화면 이동은 Expo Router의 `router.push` / `<Link>`만 쓰고, 경로 문자열은 상수 한 곳에서 관리한다. 로그인이 필요한 화면은 `_layout.tsx`에서 한 번에 막는다.
- 제출 중에는 같은 버튼을 비활성화하고, 실패하면 입력을 유지한 채 오류를 표시한다.
- 화면에 보이는 앱 이름은 ORCI로 쓴다.

## 작업 방식

- 한 번에 한 화면 또는 한 기능만 작업한다.
- 큰 작업은 먼저 계획을 보여주고 확인받은 뒤 코드를 쓴다.
- 끝나면 `npm run format:check && npm run lint && npm run typecheck`를 통과시킨다.
- 비밀 값(`.env`, 키, 토큰)과 저작권이 있는 악보·음원은 커밋하지 않는다.
