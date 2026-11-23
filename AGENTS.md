# AGENTS.md

- ORCI 프런트엔드는 iPad 우선의 Expo · React Native · TypeScript 앱이다. 초기 설정은 [FE_SETUP.md](FE_SETUP.md)를 따른다.
- 화면 이동은 [라우팅 목차](Docs/02-페이지요소%20정리.md), 화면 동작은 [이벤트 명세 목차](Docs/03-페이지별%20이벤트리스너.md)에서 관련 문서를 찾고 변경을 반영한다. 문서 배치와 파일 이름은 [문서 관리](Docs/04-문서관리.md)를 따른다.

## 코드 스타일과 검증

- [Google TypeScript 스타일 가이드](https://google.github.io/styleguide/tsguide.html)와 [팀 FE 스타일 가이드](https://app.notion.com/p/Orkie-40c13503f85a809d8ee0feb85e42a2c3?pvs=21)를 따른다. 포매터는 Prettier 3, 린터는 ESLint와 `eslint-config-expo`를 사용한다.
- 포맷을 자동 정리할 때는 `npm run format`을 사용한다. 변경 후 `npm run format:check`와 `npm run lint`를 실행한다.
- `tsconfig.json`이 있는 경우 `npm run typecheck`(`tsc --noEmit`)와 `npm test`(Jest)를 실행한다.

## CI와 팀 협업

- PR 병합에 필요한 CI 체크는 `pr-title`, `fe-lint`, `fe-test`다.
- `fe-ios-build`는 네이티브 설정이나 의존성에 영향을 주는 PR 변경과 `main` 푸시에서 실행되는 참고용 Xcode 빌드다. 수동 실행도 지원한다.
- 브랜치, 커밋, 리뷰는 [팀 협업 규칙](https://github.com/Capstone-TheWings/ORCI-Docs/blob/main/docs/team-workflow.md)을 따른다.

## 개인 에이전트 설정

- 팀 공용 작업 지침은 루트 `AGENTS.md`에서 관리한다. 개인 에이전트 설정 파일은 저장소에 커밋하지 않는다.
- 저장소 안의 개인 설정을 Git에서 제외하려면 해당 경로 패턴을 `.git/info/exclude`에 한 줄씩 추가한다. 예를 들어 루트의 `AGENTS.local.md`는 `/AGENTS.local.md`로 등록한다. 이 패턴은 현재 로컬 저장소에만 적용된다.
