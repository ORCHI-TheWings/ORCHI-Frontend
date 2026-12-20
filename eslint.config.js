// TS style: https://google.github.io/styleguide/tsguide.html
const {defineConfig, globalIgnores} = require('eslint/config');
const expo = require('eslint-config-expo/flat');

module.exports = defineConfig([
  globalIgnores([
    'node_modules/',
    'dist/',
    'web-build/',
    '.expo/',
    'ios/',
    'android/',
    'coverage/',
    'docs/',
    'src/api/schema.d.ts',
  ]),
  expo,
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
