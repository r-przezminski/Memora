// @ts-check
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';

export default tseslint.config(
  { ignores: ['**/dist/**', '**/coverage/**', '**/.angular/**', '.nx/**', '.data/**', 'tmp/**'] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    languageOptions: { globals: { ...globals.node } },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-extraneous-class': 'off',
    },
  },
  {
    // Nest używa emitDecoratorMetadata: reguła consistent-type-imports musi o tym wiedzieć,
    // inaczej zamieniłaby importy klas wstrzykiwanych przez DI na `import type` (błąd w runtime).
    files: ['apps/api/**/*.ts', 'apps/worker/**/*.ts'],
    languageOptions: {
      parserOptions: { emitDecoratorMetadata: true, experimentalDecorators: true },
    },
  },
  {
    files: ['apps/web/**/*.ts'],
    languageOptions: { globals: { ...globals.browser } },
  },
  {
    // Paczki współdzielone muszą działać w przeglądarce: zakaz modułów Node (niezmiennik z pkt 2).
    files: ['packages/*/src/**/*.ts'],
    languageOptions: { globals: { ...globals['shared-node-browser'] } },
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['node:*', 'pg', 'pg-*', 'kysely', 'fs', 'path', 'crypto', 'buffer'],
              message: 'Paczki współdzielone muszą być neutralne (przeglądarka + Node).',
            },
            {
              group: ['@memora/api', '@memora/api/*', '@memora/worker', '@memora/web', '**/apps/*'],
              message: 'Zależności idą tylko w dół (apps → packages).',
            },
          ],
        },
      ],
      'no-restricted-globals': ['error', 'Buffer', 'process', '__dirname', 'require'],
    },
  },
  {
    // Zależności tylko w dół: web nie importuje niczego z api ani workera.
    files: ['apps/web/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@memora/api',
                '@memora/api/*',
                '@memora/worker',
                '**/apps/api/**',
                '**/apps/worker/**',
              ],
              message: 'Zależności idą tylko w dół (apps → packages).',
            },
          ],
        },
      ],
    },
  },
);
