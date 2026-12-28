# SyncLab — Editable Code Editor Architecture

Rules governing lazy-loaded **Monaco Editor** integration (`CODE-004`, `CODE-009`, `CODE-016`).

- **When to use:** Only when users genuinely edit code/JSON/schemas. Never load Monaco for read-only snippets, landing page examples, or docs pages.
- **Loading:** Always import Monaco dynamically via `import('monaco-editor')` inside an isolated lazy chunk with a clean skeleton fallback and error boundary.
- **Themes:** Define coordinated `synclab-graphite-dark` and `synclab-graphite-light` Monaco themes matching the Shiki token palette and synced with `useTheme()`.
- **Lifecycle:** Keep one stable editor instance per mount; update values without recreating the editor; dispose all `ITextModel` instances, event listeners, and resize observers on unmount (React StrictMode safe).
- **Execution safety:** Editing code never executes user input via `eval`, `new Function`, or remote runners. Validation uses Zod schemas or trusted domain engines only.
