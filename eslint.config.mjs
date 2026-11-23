// Replaces the `eslintConfig` block that Create React App ran during every build. Vite does not lint, so
// `npm run lint` (warnings are errors) is now its own gate in CI. `no-undef` stays an error: an undefined
// variable would otherwise only fail in the browser.
import js from '@eslint/js';
import globals from 'globals';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';

export default [
  { ignores: ['build/**', 'node_modules/**'] },
  js.configs.recommended,
  // Old eslint-disable comments for rules this config does not enable are harmless; do not fail the gate on them.
  { linterOptions: { reportUnusedDisableDirectives: 'off' } },
  {
    files: ['src/**/*.{js,jsx}'],
    plugins: { react, 'react-hooks': reactHooks },
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      parserOptions: { ecmaFeatures: { jsx: true } },
      globals: { ...globals.browser, ...globals.es2021, process: 'readonly' },
    },
    settings: { react: { version: '18' } },
    rules: {
      'no-undef': 'error',
      'no-unused-vars': 'off',
      'react/jsx-no-undef': 'error',
      'react/jsx-uses-vars': 'error',
      'react/jsx-uses-react': 'off',
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'off',
    },
  },
  {
    files: ['src/**/*.test.{js,jsx}'],
    languageOptions: { globals: { ...globals.jest, vi: 'readonly', global: 'readonly' } },
  },
];
