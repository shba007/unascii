// vp migrate: merged .oxlintrc.json (5169e73a83f4e7a08f6e99ae49037cec).
import { defineConfig } from 'vite-plus'

export default defineConfig({
  fmt: {
    singleQuote: true,
    semi: false,
    printWidth: 200,
    trailingComma: 'es5',
    bracketSameLine: true,
    tabWidth: 2,
    useTabs: false,
    endOfLine: 'lf',
    ignorePatterns: [
      'dist',
      'build',
      '.svelte-kit',
      'apps/web/build',
      'apps/web/.svelte-kit',
      'packages/core/dist',
      'packages/core/src/**/*.js',
      'coverage',
      'temp',
      'node_modules',
      'bun.lock',
      'package.json',
      'logs',
      '*.log',
    ],
  },
  lint: {
    categories: {
      correctness: 'error',
      suspicious: 'warn',
      pedantic: 'off',
      perf: 'warn',
      style: 'off',
      restriction: 'off',
    },
    rules: {
      'typescript/ban-ts-comment': 'off',
      'unicorn/no-anonymous-default-export': 'off',
      'unicorn/consistent-function-scoping': 'off',
      'no-await-in-loop': 'off',
      'vite-plus/prefer-vite-plus-imports': 'error',
    },
    env: {
      node: true,
      browser: true,
    },
    ignorePatterns: ['dist', 'build', '.svelte-kit', 'apps/web/build', 'apps/web/.svelte-kit', 'node_modules', 'temp', 'coverage', 'docs', '**/*.md', 'dump-body.json'],
    options: {
      typeAware: true,
      typeCheck: true,
    },
    jsPlugins: [
      {
        name: 'vite-plus',
        specifier: 'vite-plus/oxlint-plugin',
      },
    ],
  },
})