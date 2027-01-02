import mdx from '@mdx-js/rollup';
import { designSystemPlugin } from '../../scripts/design-system.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const CASE_STUDIES_ROOT = fileURLToPath(
  new URL('../../test-results/case-studies', import.meta.url),
);
const ALLOWED_MEDIA_PREFIXES = [
  'final/',
  'production/',
  'thumbnails/',
  'captions/',
  'evidence/',
  'manifest.json',
];
const MEDIA_CONTENT_TYPES: Readonly<Record<string, string>> = {
  '.mp4': 'video/mp4',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.vtt': 'text/vtt; charset=utf-8',
  '.srt': 'application/x-subrip; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

/**
 * Serves local case-study recordings during dev and preview with HTTP byte-range
 * (`206 Partial Content`) support so MP4s are never bundled into `dist/`.
 * Enforces strict path traversal & prefix allowlisting.
 */
function caseStudiesMediaPlugin(): Plugin {
  const middleware = (
    req: import('node:http').IncomingMessage,
    res: import('node:http').ServerResponse,
    next: () => void,
  ) => {
    const rawUrl = req.url ?? '';
    if (!rawUrl.startsWith('/case-studies-media/')) {
      next();
      return;
    }
    const reqPath = decodeURIComponent(
      rawUrl.slice('/case-studies-media/'.length).split('?')[0] ?? '',
    );
    if (
      !reqPath ||
      reqPath.includes('..') ||
      reqPath.includes('\\') ||
      !ALLOWED_MEDIA_PREFIXES.some((prefix) =>
        prefix.endsWith('/') ? reqPath.startsWith(prefix) : reqPath === prefix,
      )
    ) {
      res.statusCode = 403;
      res.end('Forbidden');
      return;
    }

    const fullPath = path.resolve(CASE_STUDIES_ROOT, reqPath);
    const rootWithSep = CASE_STUDIES_ROOT.endsWith(path.sep)
      ? CASE_STUDIES_ROOT
      : `${CASE_STUDIES_ROOT}${path.sep}`;
    if (!fullPath.startsWith(rootWithSep) || !fs.existsSync(fullPath)) {
      res.statusCode = 404;
      res.end('Media not found');
      return;
    }

    const stat = fs.statSync(fullPath);
    if (!stat.isFile()) {
      res.statusCode = 404;
      res.end('Media not found');
      return;
    }

    const ext = path.extname(fullPath).toLowerCase();
    const contentType = MEDIA_CONTENT_TYPES[ext] ?? 'application/octet-stream';
    res.setHeader('Content-Type', contentType);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'no-cache');

    const range = req.headers.range;
    if (range && ext === '.mp4') {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (!match) {
        res.statusCode = 416;
        res.setHeader('Content-Range', `bytes */${stat.size}`);
        res.end();
        return;
      }
      const start = match[1] ? Number(match[1]) : 0;
      const end = match[2] ? Math.min(Number(match[2]), stat.size - 1) : stat.size - 1;
      if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= stat.size) {
        res.statusCode = 416;
        res.setHeader('Content-Range', `bytes */${stat.size}`);
        res.end();
        return;
      }
      res.statusCode = 206;
      res.setHeader('Content-Range', `bytes ${start}-${end}/${stat.size}`);
      res.setHeader('Content-Length', String(end - start + 1));
      fs.createReadStream(fullPath, { start, end }).pipe(res);
      return;
    }

    res.statusCode = 200;
    res.setHeader('Content-Length', String(stat.size));
    fs.createReadStream(fullPath).pipe(res);
  };

  return {
    name: 'synclab-case-studies-media',
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
  };
}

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
  plugins: [
    mdx({ include: /\/dev\/design-system\/articles\/.*\.mdx$/ }),
    designSystemPlugin(),
    tailwindcss(),
    react(),
    caseStudiesMediaPlugin(),
  ],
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
