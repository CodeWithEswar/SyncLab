# SyncLab — Editor & Highlighter Performance Audit Checklist

- [ ] Shiki initializes lazily with deduplicated concurrent promises (never once per code block).
- [ ] Language grammars load dynamically on demand (never bundled eagerly into the startup chunk).
- [ ] Highlight cache is bounded (`maxEntries`, `maxSourceChars`) to prevent unbounded memory growth.
- [ ] Oversized source falls back cleanly to plain text above configured line/character thresholds.
- [ ] Monaco Editor is strictly lazy-loaded and absent from the initial `index-*.js` entry chunk.
- [ ] Monaco models, listeners, and ResizeObservers dispose cleanly under React StrictMode double-mount.
- [ ] Initial `index-*.js` entry chunk remains under the `220 kB` gzipped budget (`pnpm check:perf`).
- [ ] Representative highlighting timings (10 / 100 / 1,000 / 10,000 lines) are measured honestly with zero fabricated metrics.
