import { defineConfig, globalIgnores } from 'eslint/config';
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactPlugin from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

export default defineConfig([
  globalIgnores(['node_modules/', 'build/', 'dist/', 'cdk.out/', 'cdk.out.*/', '.cdk.staging/', '**/*.d.ts', 'app/']),

  js.configs.recommended,
  tseslint.configs.recommended,

  {
    files: ['**/*.{ts,tsx}'],
    ...reactPlugin.configs.flat.recommended,
    settings: {
      react: { version: 'detect' },
    },
  },

  {
    files: ['**/*.{ts,tsx}'],
    ...reactPlugin.configs.flat['jsx-runtime'],
  },

  {
    files: ['**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.flat.recommended.rules,
      // Ink (terminal UI) renders synchronously — setState in effects is
      // the standard pattern for CLI apps that kick off async work on mount.
      'react-hooks/set-state-in-effect': 'off',
      // Ink renders to the terminal, not a browser — HTML entity escaping
      // is irrelevant for terminal output.
      'react/no-unescaped-entities': 'off',
      // Allow underscore-prefixed unused variables (convention for intentionally unused params).
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
        },
      ],
    },
  },

  {
    files: ['**/*.js'],
    languageOptions: {
      globals: globals.node,
    },
  },
]);
