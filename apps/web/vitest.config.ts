import mdx from '@mdx-js/rollup';
import { designSystemPlugin } from '../../scripts/design-system.mjs';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [
    mdx({ include: /\/dev\/design-system\/articles\/.*\.mdx$/ }),
    designSystemPlugin(),
    react(),
  ],
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['src/**/*.test.{ts,tsx}'],
    setupFiles: ['./src/test/setup.ts'],
    testTimeout: 20_000,
    maxWorkers: 4,
  },
});
