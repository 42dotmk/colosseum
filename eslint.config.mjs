import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import eslintConfigPrettier from 'eslint-config-prettier';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default defineConfig([
  globalIgnores([
    '**/node_modules/**',
    '**/dist/**',
    '**/build/**',
    '**/.cache/**',
    '**/.strapi/**',
    '**/.tmp/**',
    '**/coverage/**',

    '**/src/__generated__/**',

    'senatus/types/generated/**',

    'senatus/src/admin/*.example.*',

    'senatus/src/extensions/documentation/documentation/**',
  ]),

  {
    linterOptions: {
      reportUnusedDisableDirectives: 'error',
    },
  },

  js.configs.recommended,

  ...tseslint.configs.recommended,

  {
    files: ['**/*.{js,mjs,cjs,ts,tsx}'],

    rules: {
      eqeqeq: ['error', 'always'],

      curly: ['error', 'all'],

      'no-duplicate-imports': [
        'error',
        {
          allowSeparateTypeImports: true,
        },
      ],

      'no-var': 'error',

      'prefer-const': 'error',

      'no-debugger': 'error',
    },
  },
  {
    files: ['**/*.{ts,tsx}'],

    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
          ignoreRestSiblings: true,
        },
      ],

      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/consistent-type-definitions': 'off',
      '@typescript-eslint/no-shadow': 'off',
      'no-shadow': 'off',
      '@typescript-eslint/no-require-imports': 'off',
    },
  },
  {
    files: ['**/*.cjs'],

    rules: {
      '@typescript-eslint/no-require-imports': 'off',
    },
  },
  {
    files: ['web/src/**/*.{js,jsx,ts,tsx}'],

    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.es2022,
      },
    },

    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },

    rules: {
      ...reactHooks.configs.recommended.rules,

      'react-refresh/only-export-components': [
        'warn',
        {
          allowConstantExport: true,
        },
      ],
      'no-console': [
        'warn',
        {
          allow: ['warn', 'error'],
        },
      ],
    },
  },
  {
    files: [
      'senatus/**/*.{js,mjs,cjs,ts}',
      'executioner/**/*.{js,mjs,cjs,ts}',
      'lib/queue/**/*.{js,mjs,cjs,ts}',
      'lsp-proxy/**/*.{js,mjs,cjs,ts}',
      'e2e/**/*.{js,mjs,cjs,ts}',
      'scripts/**/*.{js,mjs,cjs,ts}',
    ],

    languageOptions: {
      globals: {
        ...globals.node,
        ...globals.es2022,
      },
    },

    rules: {
      'no-console': 'off',
    },
  },
  {
    files: ['web/*.config.{js,mjs,cjs,ts}', 'web/codegen.ts', '*.config.{js,mjs,cjs,ts}', '*.mjs'],

    languageOptions: {
      globals: {
        ...globals.node,
        ...globals.es2022,
      },
    },

    rules: {
      'no-console': 'off',
    },
  },
  {
    files: ['web/src/**/*.{ts,tsx}'],
    extends: [tseslint.configs.strictTypeChecked, tseslint.configs.stylisticTypeChecked],

    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },

    rules: {
      // "No any" policy: any explicit or implicit-via-inference any is an error.
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unsafe-assignment': 'error',
      '@typescript-eslint/no-unsafe-member-access': 'error',
      '@typescript-eslint/no-unsafe-call': 'error',
      '@typescript-eslint/no-unsafe-return': 'error',
      '@typescript-eslint/no-unsafe-argument': 'error',
      '@typescript-eslint/no-unsafe-type-assertion': 'warn',
      '@typescript-eslint/no-unsafe-enum-comparison': 'error',
      '@typescript-eslint/consistent-type-definitions': 'off',

      // Non-"any" strictness tuned to be pragmatic for UI code. Still reported as warnings.
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
      '@typescript-eslint/no-confusing-void-expression': ['error', { ignoreArrowShorthand: true }],
      '@typescript-eslint/no-unnecessary-condition': 'warn',
      '@typescript-eslint/prefer-nullish-coalescing': 'warn',
      '@typescript-eslint/no-non-null-assertion': 'warn',
      '@typescript-eslint/no-floating-promises': 'warn',
      '@typescript-eslint/no-misused-promises': 'warn',
      '@typescript-eslint/no-misused-spread': 'warn',
      '@typescript-eslint/array-type': 'warn',
    },
  },
  {
    // The only sanctioned boundary where untyped network data enters the app.
    files: ['web/src/lib/http.ts'],
    rules: { '@typescript-eslint/no-unsafe-type-assertion': 'off' },
  },
  eslintConfigPrettier,
]);
