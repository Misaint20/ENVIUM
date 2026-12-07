import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: [
        // The CJS/ESM entry guard has no branching logic worth unit testing.
        'src/cli.ts',
        // Type-only modules.
        'src/types/**',
        'src/version.ts',
        'src/security/Strategy.ts',
        // Re-export barrel.
        'src/utils/flattening/index.ts',
      ],
      thresholds: {
        statements: 90,
        branches: 85,
        functions: 90,
        lines: 90,
      },
      reporter: ['text', 'lcov', 'html'],
      reportsDirectory: './coverage',
    },
  },
});
