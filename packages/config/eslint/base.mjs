import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';

/**
 * Shared ESLint flat configuration for SyncLab packages and apps.
 * @param {object} [options]
 * @param {'node' | 'browser' | 'library'} [options.runtime='library']
 * @param {string[]} [options.ignores=[]]
 */
export function createEslintConfig(options = {}) {
  const { runtime = 'library', ignores = [] } = options;

  const baseGlobals =
    runtime === 'browser'
      ? { ...globals.browser }
      : runtime === 'node'
        ? { ...globals.node }
        : { ...globals.es2022 };

  const configs = [
    {
      ignores: ['**/dist/**', '**/coverage/**', '**/.turbo/**', '**/node_modules/**', ...ignores],
    },
    js.configs.recommended,
    ...tseslint.configs.strict,
    ...tseslint.configs.stylistic,
    {
      languageOptions: {
        globals: baseGlobals,
        ecmaVersion: 2022,
        sourceType: 'module',
      },
      rules: {
        '@typescript-eslint/no-unused-vars': [
          'error',
          { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
        ],
        '@typescript-eslint/no-explicit-any': 'error',
        '@typescript-eslint/consistent-type-imports': [
          'error',
          { prefer: 'type-imports', fixStyle: 'inline-type-imports' },
        ],
        'no-console': runtime === 'node' ? 'warn' : 'error',
      },
    },
  ];

  if (runtime === 'browser') {
    configs.push({
      plugins: {
        'react-hooks': reactHooks,
        'react-refresh': reactRefresh,
      },
      rules: {
        ...reactHooks.configs.recommended.rules,
        'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
        'no-restricted-imports': [
          'error',
          {
            patterns: [
              {
                group: ['node:*', 'fastify', '@fastify/*', 'better-sqlite3', '@synclab/api'],
                message: 'Browser code must not import server-only modules or Node.js built-ins.',
              },
              {
                group: ['@synclab/*/src/*'],
                message: 'Import through public package exports instead of deep internal paths.',
              },
            ],
          },
        ],
      },
    });
  } else {
    configs.push({
      rules: {
        'no-restricted-imports': [
          'error',
          {
            patterns: [
              {
                group: ['@synclab/*/src/*'],
                message: 'Import through public package exports instead of deep internal paths.',
              },
            ],
          },
        ],
      },
    });
  }

  return configs;
}
