# Frontend 처음 세팅

## 포맷과 린트

```bash
npm ci
npm run format
npm run format:check
npm run lint
```

Node.js 버전은 `.nvmrc`를 따릅니다. `npm ci`가 기존 Husky 훅을 설치합니다.

## Expo 앱 추가

1. 별도 폴더에 `npx create-expo-app@latest orchi-app --template default`로 앱을 생성합니다.
2. 앱 소스와 Expo 설정을 이 저장소에 복사하고, 생성된 `package.json`의 앱 설정, 의존성, 스크립트를 기존 파일에 병합합니다. 이 저장소의 포맷·린트 설정, 훅, `prepare` 스크립트는 유지합니다.
3. Expo SDK에 맞는 `jest-expo`, Jest, React Native Testing Library를 설정하고 `test` 스크립트로 `jest --ci --passWithNoTests`를 등록합니다.
4. `npx expo install --fix`와 `npm install`을 실행한 뒤 갱신된 `package-lock.json`도 커밋합니다.
