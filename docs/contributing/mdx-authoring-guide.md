# SyncLab Documentation — MDX Authoring Guide

This guide describes how to author documentation pages using the centralized Phase 00.01 rendering system (`apps/web/src/features/docs/mdx/`).

## Current Compiler Status

SyncLab currently ships the reusable **React/MDX component registry and scoped typography layer** (`docsMdxComponents`, `DocsContent`, `docs-typography.css`) without a build-time MDX compiler (`@mdx-js/rollup` / `remark-gfm` are **not** installed yet).

- Authoring happens in typed React components wrapped with `<DocsContent>` using primitives from `apps/web/src/features/docs/mdx/`.
- When build-time MDX files are approved later, add `@mdx-js/rollup` and `remark-gfm` and pass `components={docsMdxComponents}` directly to the compiled MDX component—no rewrite of the rendering system is required.

## Core Wrapper & Component Map

Always wrap documentation article prose inside `DocsContent` so `.docs-prose` typography, lists, blockquotes, task lists, footnotes, and media styles remain strictly scoped to documentation pages:

```tsx
import { DocsContent } from '../mdx/DocsContent';
import { docsMdxComponents } from '../mdx/mdx-components';

const {
  h2: H2,
  a: DocsLink,
  code: Code,
  table: Table,
  thead: THead,
  tbody: TBody,
  tr: TR,
  th: TH,
  td: TD,
} = docsMdxComponents;

export function ExampleDocPage() {
  return (
    <DocsContent>
      <H2 id="overview">Overview</H2>
      <p>
        Standard prose with <Code>createSyncClient</Code> and{' '}
        <DocsLink href="/docs/getting-started/quickstart">internal links</DocsLink>.
      </p>
    </DocsContent>
  );
}
```

## Reuse Rules

- **Prefer standard Markdown / semantic HTML** for prose, headings, lists, blockquotes, tables, and fenced code blocks.
- **Code blocks:** Always reuse `@synclab/ui` `CodeBlock` (powered by Shiki). The `docsMdxComponents.pre` mapping extracts `language-*` fences and passes raw code to `CodeBlock` without applying `InlineCode` styling or duplicating `<pre>`/`<code>` wrappers.
- **Inline code:** Use `docsMdxComponents.code` (`InlineCode`) only for short inline identifiers and commands.
- **Headings:** Keep `h1` as the page title rendered by the page header; use `h2`–`h6` from `docsMdxComponents` so deterministic IDs (`slugifyHeading`) and hover/focus anchor links are generated automatically.
- **Tables:** Use `docsMdxComponents.table` (`DocsTable`) with `thead`, `tbody`, `tr`, `th`, and `td`. Tables render inside a keyboard-focusable horizontal scroll region (`role="region"`, `tabIndex={0}`) so columns never clip or overflow mobile viewports.
- **Links:** Use `docsMdxComponents.a` (`DocsLink`). Safe internal routes render with React Router `<Link>`; external `http(s)://` links open with `target="_blank" rel="noopener noreferrer"`; unsafe protocols (`javascript:`, `vbscript:`, non-image `data:`) render as inert text.
- **SVG / Illustration policy:** Do **not** generate decorative SVGs, architecture diagrams, or animations unless explicitly requested for a specific page. Prefer prose, tables, code blocks, `DocsSteps`, and `DocsFileTree`.

## Custom Documentation Components

| Component                                  | Import                    | Purpose                                                                                                                         |
| :----------------------------------------- | :------------------------ | :------------------------------------------------------------------------------------------------------------------------------ |
| `DocsCallout` (`Callout`)                  | `../mdx/DocsCallout`      | Static `<aside>` callouts (`note`, `tip`, `info`, `important`, `warning`, `danger`). Never uses `role="alert"`.                 |
| `DocsImage`                                | `../mdx/DocsImage`        | Safe, lazy-loaded responsive image with optional `<figure>`/`<figcaption>`, error fallback, and `zoomable` lightbox trigger.    |
| `DocsImagePreview`                         | `../mdx/DocsImagePreview` | Fullscreen zoomable dialog (`0.5×–4×`), bounded pointer/touch pan, `+` / `-` / `0` / `Escape` shortcuts, and focus restoration. |
| `DocsSteps` / `DocsStep`                   | `../mdx/DocsSteps`        | Semantic `<ol>` sequential instructions with CSS counters (zero custom SVGs).                                                   |
| `DocsFileTree` / `DocsFolder` / `DocsFile` | `../mdx/DocsFileTree`     | Collapsible monospace directory tree using centralized Hugeicons.                                                               |
| `DocsLinkCard`                             | `../mdx/DocsLinkCard`     | Related internal or verified external documentation card with URL validation.                                                   |
| `Tabs` / `Accordion` / `Kbd` / `Badge`     | `@synclab/ui`             | Shared UI primitives re-exported through `docsMdxComponents`.                                                                   |

## Accessibility & Security Checklist

- Always provide meaningful `alt` text on informative images (empty `alt=""` only for decorative imagery) and descriptive `caption` text when helpful.
- Pair read-only task-list checkboxes (`<input type="checkbox" disabled />` or `readOnly`) with accessible labels.
- Never inject raw HTML or `dangerouslySetInnerHTML` into documentation content.
- Never document unverified APIs, fabricated benchmarks, or private implementation details.
- Verify new components and pages with unit tests, `axe-core`, and the dev-only preview route (`/docs/dev/mdx-preview`, excluded from production builds).

## Local Development Preview

In development (`pnpm --filter @synclab/web dev`), visit `/docs/dev/mdx-preview` to inspect every typography element and component across light/dark themes and responsive viewports. This route is gated by `import.meta.env.DEV` and excluded from production bundles, public sidebar navigation, and search.
