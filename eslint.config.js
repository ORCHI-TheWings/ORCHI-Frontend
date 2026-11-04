// ESLint 9 flat config - @react-native/eslint-config
// TS style: https://google.github.io/styleguide/tsguide.html
const {defineConfig, globalIgnores} = require('eslint/config');
const reactNative = require('@react-native/eslint-config/flat');

module.exports = defineConfig([
  globalIgnores([
    'node_modules/',
    'dist/',
    'web-build/',
    '.expo/',
    'ios/',
    'android/',
    'coverage/',
  ]),
  reactNative,
  {
    files: ['**/*.{ts,tsx}'],
    rules: {
      eqeqeq: ['error', 'always'],
      'no-var': 'error',
      'prefer-const': 'error',
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
    },
  },
]);
