# SyncLab — Syntax Highlighting Governance (`CODE-001`–`CODE-020`)

Standards for SyncLab's centralized syntax highlighting engine across read-only code, docs, studios, and the landing page.

## Core Rules

- **CODE-001:** Use centralized syntax highlighting from `@synclab/ui` (`foundations/syntax/`). Never instantiate competing highlighters in apps or feature pages.
- **CODE-002:** Preserve the Graphite design system (`dark` and `light` themes bound to `ThemeProvider`).
- **CODE-003:** Use **Shiki** (`createHighlighterCore` + `createJavaScriptRegexEngine`) for read-only source presentation, rendering structured tokens as pure React JSX (`<span>`) elements without raw HTML injection.
- **CODE-004:** Use **Monaco Editor** only when genuinely editable code functionality is required.
- **CODE-005:** Preserve exact original source when copying (exclude line numbers and decorative diff markers).
- **CODE-006:** Never allow code blocks or inline code to expand page width (`min-width: 0`, contained horizontal scroll).
- **CODE-007:** Support independent scrolling inside code viewports and file trees.
- **CODE-008:** Preserve overlay layout stability (`Dialog`/`DropdownMenu` follow `SCROLL-001`–`010`).
- **CODE-009:** Lazy-load language grammars and expensive editor resources on demand.
- **CODE-010:** Sanitize untrusted technical content (escape sequences, HTML, downloadable filenames).
- **CODE-011:** Never expose secrets, authorization headers, cookies, or private tokens through technical inspectors.
- **CODE-012:** Provide accessible non-color diff indicators (`+` / `−`, labels, line numbers).
- **CODE-013:** Verify syntax token contrast against Graphite dark (`#0d0d10`) and light (`#f8f8fa`) backgrounds.
- **CODE-014:** Never fabricate command execution output, durations, or benchmark measurements.
- **CODE-015:** Use actual `@synclab/sdk`, `@synclab/react`, `@synclab/cli`, and API contracts in examples.
- **CODE-016:** Dispose editor models, workers, listeners, and timeouts cleanly on unmount and route changes.
- **CODE-017:** Bound highlighting cache size, source size thresholds, diff size, and JSON inspector depth/nodes.
- **CODE-018:** Preserve responsive behavior from `320px` mobile through ultrawide desktop.
- **CODE-019:** Reuse shared `@synclab/ui` code components across landing page, docs, studios, and Design System Lab.
- **CODE-020:** Every code presentation change requires unit, security, accessibility, and build/bundle verification.
