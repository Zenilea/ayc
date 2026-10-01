import js from '@eslint/js';
import ts from 'typescript-eslint';

export default ts.config(
  { ignores: ['**/.next/**', '**/node_modules/**', '**/dist/**', '**/coverage/**', 'pnpm-lock.yaml'] },
  js.configs.recommended,
  ...ts.configs.recommended,
  { languageOptions: { globals: { process: 'readonly', console: 'readonly', fetch: 'readonly', URL: 'readonly', Request: 'readonly', Response: 'readonly', Headers: 'readonly', globalThis: 'readonly', setTimeout: 'readonly', clearTimeout: 'readonly' } } }
);
