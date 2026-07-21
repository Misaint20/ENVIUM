import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: [
        // Entry points / integration (need mocking)
        'src/cli.ts',
        'src/index.ts',
        // Type-only (no logic to test)
        'src/types/index.ts',
        'src/security/Strategy.ts',
        // Re-export barrels
        'src/utils/flattening/index.ts',
        // Generators are secondary
        'src/generators/**',
      ],
      thresholds: {
        statements: 80,
        branches: 70,
        functions: 85,
        lines: 80,
      },
      reporter: ['text', 'lcov', 'html'],
      reportsDirectory: './coverage',
    },
  },
});
