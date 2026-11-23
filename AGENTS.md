# AGENTS.md

- ORCI 프런트엔드는 iPad 우선의 Expo · React Native · TypeScript 앱이다. 초기 설정은 [FE_SETUP.md](FE_SETUP.md)를 따른다.
- 작업 전 [문서 관리](Docs/04-문서관리.md)에서 관련 문서를 찾는다. 기능 범위, 화면 이동, 이벤트 동작을 바꾸면 해당 문서도 갱신한다.

## 코드 스타일과 검증

- [Google TypeScript 스타일 가이드](https://google.github.io/styleguide/tsguide.html)와 [팀 FE 스타일 가이드](https://app.notion.com/p/Orkie-40c13503f85a809d8ee0feb85e42a2c3?pvs=21)를 따른다. 포매터는 Prettier 3, 린터는 ESLint와 `eslint-config-expo`를 사용한다.
- 포맷을 자동 정리할 때는 `npm run format`을 사용한다. 변경 후 `npm run format:check`와 `npm run lint`를 실행한다.
- `tsconfig.json`이 있는 경우 `npm run typecheck`(`tsc --noEmit`)와 `npm test`(Jest)를 실행한다.

## CI와 팀 협업

- PR 병합에 필요한 CI 체크는 `pr-title`, `fe-lint`, `fe-test`다.
- `fe-ios-build`는 네이티브 설정이나 의존성에 영향을 주는 PR 변경과 `main` 푸시에서 실행되는 참고용 Xcode 빌드다. 수동 실행도 지원한다.
- 브랜치, 커밋, 리뷰는 [팀 협업 규칙](https://github.com/Capstone-TheWings/ORCI-Docs/blob/main/docs/team-workflow.md)을 따른다.
