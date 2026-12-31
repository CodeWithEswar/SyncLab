import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ command }) => ({
  // Serve the live public barrel during development. Production uses package exports.
  resolve: {
    alias:
      command === 'serve'
        ? [
            {
              find: /^@synclab\/ui$/,
              replacement: fileURLToPath(
                new URL('../../packages/ui/src/index.ts', import.meta.url),
              ),
            },
          ]
        : [],
  },
  plugins: [tailwindcss(), react()],
  envPrefix: 'VITE_',
  optimizeDeps: {
    exclude: ['@synclab/ui', '@sqlite.org/sqlite-wasm'],
  },
  worker: {
    format: 'es',
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
    strictPort: true,
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    target: 'es2022',
    rollupOptions: {
      output: {
        manualChunks(id) {
          const normalized = id.replaceAll('\\', '/');
          if (!normalized.includes('/node_modules/')) return undefined;
          if (normalized.includes('/@xyflow/')) return undefined;
          if (
            normalized.includes('/node_modules/react/') ||
            normalized.includes('/node_modules/react-dom/') ||
            normalized.includes('/node_modules/react-router/') ||
            normalized.includes('/node_modules/scheduler/')
          ) {
            return 'react-vendor';
          }
          if (normalized.includes('/node_modules/framer-motion/')) return 'motion-vendor';
          if (normalized.includes('/node_modules/@supabase/')) return 'supabase-vendor';
          if (normalized.includes('/node_modules/@tanstack/')) return 'query-vendor';
          if (normalized.includes('/node_modules/zod/')) return 'validation-vendor';
          return undefined;
        },
      },
    },
  },
}));
