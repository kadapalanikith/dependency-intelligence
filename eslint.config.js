import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/.next/**',
      '**/.expo/**',
      '**/node_modules/**',
      '**/coverage/**',
      '**/generated/**',
      'apps/mobile/android/**',
      'apps/mobile/dist-web/**',
      '**/playwright-report/**',
      '**/test-results/**',
      'apps/mobile/ios/**',
      'apps/website/next-env.d.ts',
      '**/*.config.{js,cjs,mjs}',
      'apps/mobile/babel.config.js',
      'apps/mobile/metro.config.js',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports', disallowTypeAnnotations: false }],
      'no-console': ['warn', { allow: ['warn', 'error'] }],
      eqeqeq: ['error', 'smart'],
    },
  },
  {
    // NestJS DI reads constructor parameter types via emitDecoratorMetadata, so injected
    // classes must stay value imports. Rewriting them to `import type` breaks injection.
    files: ['apps/api/**/*.ts', 'apps/worker/**/*.ts'],
    rules: { '@typescript-eslint/consistent-type-imports': 'off' },
  },
  {
    files: ['**/*.test.ts', '**/e2e/**/*.ts', '**/test/**/*.ts', '**/scripts/**/*.ts', 'packages/db/src/seed.ts', 'packages/design-tokens/src/emit-css.ts'],
    rules: { 'no-console': 'off' },
  },
);
