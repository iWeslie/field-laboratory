// ESLint flat config: typescript-eslint + react hooks / refresh, formatting left to Prettier.
import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import prettier from 'eslint-config-prettier'

export default tseslint.config(
  { ignores: ['dist', 'node_modules', 'coverage', '.claude', 'docs/media'] },
  {
    files: ['**/*.{ts,tsx}'],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    languageOptions: { ecmaVersion: 2023, globals: { ...globals.browser } },
    plugins: { 'react-hooks': reactHooks, 'react-refresh': reactRefresh },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
      '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      // the React Compiler rules of react-hooks v7 flag patterns that are correct here (refs read in render for the
      // device's imperative views, state set from effects that subscribe to stores); kept visible as warnings
      'react-hooks/refs': 'warn',
      'react-hooks/set-state-in-effect': 'warn',
      'react-hooks/purity': 'warn',
      'react-hooks/use-memo': 'warn',
      'no-useless-assignment': 'warn',
      'no-irregular-whitespace': ['error', { skipRegExps: true }],
      // TypeScript already checks undefined names
      'no-undef': 'off',
    },
  },
  {
    files: ['tests/**/*.ts', 'scripts/**/*.{js,mjs}', 'dev/**/*.{ts,js}', '*.config.{js,ts}'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
  {
    files: ['**/*.{js,mjs}'],
    extends: [js.configs.recommended],
    languageOptions: { ecmaVersion: 2023, sourceType: 'module', globals: { ...globals.node, ...globals.browser } },
  },
  {
    files: ['**/*.worklet.js'],
    languageOptions: { globals: { ...globals.audioWorklet } },
  },
  prettier,
)
