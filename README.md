# ORCHI Frontend

합주온(ORCHI) 모바일 앱 저장소입니다. (Expo + React Native + TypeScript, iPad 우선)

| 항목          | 내용                                                                                                |
| ------------- | --------------------------------------------------------------------------------------------------- |
| 스타일 가이드 | [Google TypeScript](https://google.github.io/styleguide/tsguide.html) + 팀 FE 스타일 가이드(Notion) |
| 포매터        | Prettier 3                                                                                          |
| 린터          | ESLint + `eslint-config-expo`                                                                       |

처음 세팅은 [FE_SETUP.md](FE_SETUP.md)를 따릅니다.

```bash
npm run format       # 포맷 자동 정리
npm run lint         # ESLint
npm run typecheck    # tsc --noEmit
npm test             # Jest
```

## CI (PR 병합 필수 체크)

`pr-title` · `fe-lint` · `fe-test`

`fe-ios-build`(Xcode 빌드)는 네이티브 설정이 바뀔 때와 main 푸시에서 실행되는 참고용 체크입니다.

팀 규칙(브랜치, 커밋, 리뷰)은 Docs 저장소의 `docs/rules/team-workflow.md`를 따릅니다.
