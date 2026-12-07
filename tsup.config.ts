import { defineConfig } from 'tsup';

export default defineConfig([
  {
    entry: { index: 'src/index.ts' },
    format: ['esm', 'cjs'],
    dts: true,
    platform: 'node',
    target: 'node20',
    treeshake: true,
    splitting: false,
    sourcemap: false,
    clean: true,
    minify: false,
  },
  {
    entry: { cli: 'src/cli.ts' },
    format: ['cjs'],
    dts: true,
    platform: 'node',
    target: 'node20',
    treeshake: true,
    splitting: false,
    sourcemap: false,
    clean: false,
    minify: true,
    banner: { js: '#!/usr/bin/env node' },
  },
]);
