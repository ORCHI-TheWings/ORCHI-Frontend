# Frontend 처음 세팅

```bash
# 1) Expo 프로젝트 생성 (TypeScript)
npx create-expo-app@latest . --template default   # 이 폴더에 생성

# 2) 포매터 / 린터 / 훅 의존성
npm i -D prettier@3 eslint@9 @react-native/eslint-config typescript \
  husky lint-staged @commitlint/cli @commitlint/config-conventional
# 테스트: jest-expo, @testing-library/react-native 는 Expo 템플릿 또는 아래로 추가
npm i -D jest jest-expo @types/jest @testing-library/react-native

# 3) husky 활성화 (이 저장소의 .husky/ 파일을 그대로 사용)
npx husky init
```

`package.json`에 아래를 병합합니다.

```json
{
  "scripts": {
    "format": "prettier --write .",
    "format:check": "prettier --check .",
    "lint": "eslint . --max-warnings=0",
    "typecheck": "tsc --noEmit",
    "test": "jest --ci --passWithNoTests",
    "prepare": "husky"
  },
  "lint-staged": {
    "*.{ts,tsx,js,jsx}": ["prettier --write", "eslint --fix --max-warnings=0"],
    "*.{json,md,yml,yaml}": ["prettier --write"]
  },
  "jest": {
    "preset": "jest-expo"
  }
}
```

- `npx husky init`이 `.husky/pre-commit`을 덮어쓰면 이 저장소의 내용(`npx lint-staged`)으로 되돌리세요.
- Expo SDK가 고정하는 `react`, `react-native`, `expo*` 버전은 `npx expo install --fix`로 맞춥니다
  (Dependabot은 이 패키지들의 메이저 업데이트를 무시하도록 설정되어 있습니다).
