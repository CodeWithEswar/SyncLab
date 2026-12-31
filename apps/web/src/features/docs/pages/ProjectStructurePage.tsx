import { Link } from 'react-router';
import { SDK_VERSION } from '@synclab/sdk';
import { Accordion, CodeWorkspace, Icon, InlineCode, TerminalBlock, useToast } from '@synclab/ui';
import { DOCS_CHANGELOG_URL, DOCS_GITHUB_REPO, getDocsNeighbors } from '../docs-registry';
import { DocsPagination } from '../DocsPagination';
import { DocsCallout } from '../mdx/DocsCallout';
import { DocsContent } from '../mdx/DocsContent';
import { DocsFile, DocsFileTree, DocsFolder } from '../mdx/DocsFileTree';
import { DocsLinkCard } from '../mdx/DocsLinkCard';
import { docsMdxComponents } from '../mdx/mdx-components';

const {
  table: MdxTable,
  thead: MdxTHead,
  tbody: MdxTBody,
  tr: MdxTR,
  th: MdxTH,
  td: MdxTD,
} = docsMdxComponents;

const PAGE_PATH = '/docs/getting-started/project-structure';

const PAGE_MARKDOWN = `# Project structure

Explore the SyncLab monorepo (3 apps + 12 workspace packages), understand package boundaries, and learn where to make changes.

- \`apps/web\`: React + Vite web application, studios, and standalone docs shell.
- \`apps/api\`: Fastify API backend with auth, authorization, and sync endpoints.
- \`apps/cli\`: Developer CLI package (\`@synclab/cli\`).
- \`packages/*\`: 12 framework-independent and shared libraries (\`core\`, \`protocol\`, \`algorithms\`, \`sdk\`, \`react\`, \`sqlite-adapter\`, \`postgres-adapter\`, \`storage-contracts\`, \`permissions\`, \`config\`, \`database-types\`, \`ui\`).
- \`supabase/\`: Local config, 16 ordered SQL migrations, seed, and RLS tests.
- \`scripts/\`: Boundary, export, docs, security, and performance gates.
`;

const WORKSPACE_FILES = [
  {
    path: 'pnpm-workspace.yaml',
    language: 'yaml',
    code: `packages:
  - 'apps/*'
  - 'packages/*'
allowBuilds:
  esbuild: true
overrides:
  'monaco-editor>dompurify': '^3.5.0'`,
  },
  {
    path: 'package.json',
    language: 'json',
    code: `{
  "name": "synclab",
  "version": "0.1.0",
  "private": true,
  "packageManager": "pnpm@12.23.0",
  "engines": {
    "node": ">=22.0.0 <25.0.0",
    "pnpm": ">=10.0.0"
  },
  "scripts": {
    "dev": "turbo run dev",
    "build": "turbo run build",
    "typecheck": "turbo run typecheck",
    "check:boundaries": "node scripts/check-boundaries.mjs",
    "check:exports": "node scripts/check-exports.mjs",
    "check:docs": "node scripts/check-docs.mjs"
  }
}
// Excerpt — see root package.json for all scripts and devDependencies.`,
  },
  {
    path: 'packages/sdk/src/index.ts',
    language: 'typescript',
    code: `export {
  SDK_ERROR_CODES,
  SDK_ERROR_METADATA,
  SDK_VERSION,
  SdkError,
  isSdkError,
  toSdkError,
} from './errors.js';
export {
  SDK_METHOD_REGISTRY,
  defineCollection,
  // ...adapter, plugin, and event types omitted
} from './contracts.js';
// Excerpt — see packages/sdk/src/index.ts for full public exports.`,
  },
  {
    path: 'packages/react/src/index.ts',
    language: 'typescript',
    code: `export {
  REACT_SDK_VERSION,
  createSyncExternalStore,
} from './store.js';
export {
  SyncErrorBoundary,
  SyncProvider,
  SyncStatus,
  useSyncContextValue,
} from './provider.js';
export {
  REACT_HOOK_REGISTRY,
  useCollection,
  useConflicts,
  useMutation,
  useOfflineState,
  usePendingOperations,
  useRecord,
  useSyncActions,
  useSyncClient,
  useSyncEvent,
  useSyncLifecycle,
  useSyncStatus,
} from './hooks.js';
// Excerpt — see packages/react/src/index.ts for exported types.`,
  },
] as const;

const ROOT_CONFIG_ROWS = [
  { file: 'package.json', role: 'Root workspace scripts, engines, and packageManager pin.' },
  { file: 'pnpm-workspace.yaml', role: 'Declares apps/* and packages/* workspace globs.' },
  { file: 'pnpm-lock.yaml', role: 'Locked dependency graph (do not edit manually).' },
  { file: 'turbo.json', role: 'Turborepo task pipeline (build, dev, lint, typecheck, test).' },
  { file: 'tsconfig.json', role: 'Shared strict TypeScript baseline.' },
  { file: 'eslint.config.mjs', role: 'Flat ESLint configuration across workspace packages.' },
  { file: '.prettierrc.json', role: 'Canonical Prettier formatting rules.' },
  { file: 'DESIGN.md', role: 'Authoritative visual design specification for SyncLab UI.' },
  { file: 'AGENTS.md', role: 'Permanent engineering and design governance rules.' },
  { file: '.env.example', role: 'Sanitized root reference for web and API env variables.' },
] as const;

const PACKAGE_ROWS = [
  {
    name: '@synclab/web',
    path: 'apps/web',
    role: 'React 19 + Vite frontend, engineering studios, and standalone docs shell.',
  },
  {
    name: '@synclab/api',
    path: 'apps/api',
    role: 'Fastify backend API (auth, workspaces, sync push/pull, /health, /ready).',
  },
  {
    name: '@synclab/cli',
    path: 'apps/cli',
    role: 'Developer CLI package (0.1.0-alpha.1, private workspace package).',
  },
  {
    name: '@synclab/core',
    path: 'packages/core',
    role: 'Framework-independent sync engine (mutations, queues, push/pull, recovery, devices).',
  },
  {
    name: '@synclab/protocol',
    path: 'packages/protocol',
    role: 'Wire protocol versions, limits, branded IDs, and error contracts.',
  },
  {
    name: '@synclab/algorithms',
    path: 'packages/algorithms',
    role: 'Lamport/Vector/HLC clocks, diffs, CRDT merges, and layout algorithms.',
  },
  {
    name: '@synclab/sdk',
    path: 'packages/sdk',
    role: 'Developer-facing TypeScript SDK contracts, collections, and errors.',
  },
  {
    name: '@synclab/react',
    path: 'packages/react',
    role: 'React provider, external store bindings, and synchronization hooks.',
  },
  {
    name: '@synclab/sqlite-adapter',
    path: 'packages/sqlite-adapter',
    role: 'Local SQLite persistence via @sqlite.org/sqlite-wasm (browser & Node entries).',
  },
  {
    name: '@synclab/postgres-adapter',
    path: 'packages/postgres-adapter',
    role: 'Authoritative PostgreSQL repositories and push/pull processors.',
  },
  {
    name: '@synclab/storage-contracts',
    path: 'packages/storage-contracts',
    role: 'Typed repository and adapter interfaces decoupling core from storage.',
  },
  {
    name: '@synclab/permissions',
    path: 'packages/permissions',
    role: 'Role checks, slug helpers, and returnTo path sanitization.',
  },
  {
    name: '@synclab/config',
    path: 'packages/config',
    role: 'Shared Zod environment loader and CSV parsing helpers.',
  },
  {
    name: '@synclab/database-types',
    path: 'packages/database-types',
    role: 'Shared TypeScript types aligned to PostgreSQL schema.',
  },
  {
    name: '@synclab/ui',
    path: 'packages/ui',
    role: 'Centralized shadcn/ui primitives, tokens, Hugeicons, CodeBlock, Terminal, and Table.',
  },
] as const;

const CHANGE_GUIDE_ROWS = [
  { task: 'Modify synchronization logic', location: 'packages/core/src/' },
  { task: 'Update wire contracts or IDs', location: 'packages/protocol/src/' },
  { task: 'Add or fix a logical clock / CRDT', location: 'packages/algorithms/src/' },
  { task: 'Change SDK APIs or error codes', location: 'packages/sdk/src/' },
  { task: 'Update React hooks or SyncProvider', location: 'packages/react/src/' },
  { task: 'Change shared UI or code blocks', location: 'packages/ui/src/components/' },
  { task: 'Update theme tokens or radii', location: 'packages/ui/src/styles/tokens.css' },
  { task: 'Add or edit a docs page', location: 'apps/web/src/features/docs/' },
  { task: 'Update an API route or auth hook', location: 'apps/api/src/modules/' },
  { task: 'Add a PostgreSQL migration', location: 'supabase/migrations/' },
  { task: 'Add a web or docs test', location: 'apps/web/src/__tests__/' },
  { task: 'Check CI or repository gates', location: '.github/workflows/ci.yml & scripts/' },
] as const;

const BOUNDARY_ROWS = [
  {
    layer: 'Core & algorithms',
    allowed: 'protocol, storage-contracts, config',
    forbidden: 'React, Fastify, Supabase client code',
  },
  {
    layer: 'SDK & React integration',
    allowed: 'sdk, protocol, core (React wraps SDK)',
    forbidden: 'Direct Supabase service-role secrets or API internals',
  },
  {
    layer: 'Adapters',
    allowed: 'storage-contracts, protocol, core, sqlite-wasm / postgres',
    forbidden: 'Browser UI components inside postgres-adapter',
  },
  {
    layer: 'Web & docs shell',
    allowed: 'Public barrels (@synclab/ui, @synclab/sdk, @synclab/react, @synclab/core)',
    forbidden: 'Deep cross-package internal imports or server secrets',
  },
] as const;

const TEST_ROWS = [
  {
    area: 'Web & docs tests',
    path: 'apps/web/src/__tests__/',
    tool: 'Vitest + Testing Library + axe-core',
  },
  {
    area: 'Shared UI tests',
    path: 'packages/ui/tests/',
    tool: 'Vitest + Testing Library + axe-core',
  },
  { area: 'API tests', path: 'apps/api/src/__tests__/', tool: 'Vitest' },
  { area: 'SQL / RLS / integrity tests', path: 'supabase/tests/', tool: 'SQL rollback fixtures' },
  { area: 'Static governance gates', path: 'scripts/check-*.mjs', tool: 'Node.js scripts' },
] as const;

function Heading({ id, children }: { readonly id: string; readonly children: string }) {
  return (
    <h2
      id={id}
      className="min-w-0 text-[clamp(1.375rem,2.5vw,1.625rem)] leading-tight font-bold tracking-[-0.02em] text-[var(--foreground)]"
    >
      {children}
    </h2>
  );
}

/**
 * Source-verified Project Structure documentation page (Phase 01.04).
 * Reuses existing DocsFileTree, CodeWorkspace (File View), TerminalBlock, DocsTable,
 * DocsCallout, Accordion, DocsLinkCard, and DocsPagination — zero duplicate components or SVGs.
 */
export function ProjectStructurePage() {
  const { notify } = useToast();
  const { prev, next } = getDocsNeighbors(PAGE_PATH);

  const handleCopyMarkdown = () => {
    void navigator.clipboard
      ?.writeText(PAGE_MARKDOWN)
      .then(() => {
        notify({ id: 'docs-copied', title: 'Copied article as Markdown', variant: 'success' });
      })
      .catch(() => {
        notify({ id: 'docs-copy-fail', title: 'Clipboard unavailable', variant: 'warning' });
      });
  };

  return (
    <article className="docs-article min-w-0 max-w-full space-y-8">
      <header className="space-y-3 border-b border-[var(--border)] pb-4">
        <nav
          aria-label="Breadcrumb"
          className="flex flex-nowrap items-center gap-1.5 overflow-x-auto text-xs whitespace-nowrap text-[var(--foreground-muted)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          <Link to="/docs" className="shrink-0 hover:text-[var(--foreground)]">
            Docs
          </Link>
          <span aria-hidden="true" className="shrink-0">
            /
          </span>
          <span className="shrink-0">Getting started</span>
          <span aria-hidden="true" className="shrink-0">
            /
          </span>
          <span aria-current="page" className="shrink-0 font-medium text-[var(--foreground)]">
            Project structure
          </span>
        </nav>

        <h1 className="text-[clamp(1.75rem,4vw,2.5rem)] leading-[1.12] font-bold tracking-[-0.03em] text-[var(--foreground)]">
          Project structure
        </h1>
        <p className="max-w-2xl text-[0.9375rem] leading-relaxed text-[var(--foreground-muted)] sm:text-[1.0625rem]">
          Explore the SyncLab monorepo, understand its application and package boundaries, and learn
          where to make changes.
        </p>

        <div className="flex flex-col pt-0.5 text-[0.8125rem] text-[var(--foreground-muted)] md:flex-row md:items-center md:justify-between md:gap-x-4">
          <div className="flex flex-nowrap items-center justify-between gap-2 overflow-x-auto pb-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:justify-start md:gap-1 md:pb-0">
            <a
              href={`${DOCS_GITHUB_REPO}/blob/main/pnpm-workspace.yaml`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-[var(--radius-button)] px-2 font-medium whitespace-nowrap transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
            >
              <Icon name="github" size={14} />
              <span>View source</span>
            </a>
            <a
              href={DOCS_CHANGELOG_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Changelog"
              title="Changelog"
              className="inline-flex min-h-8 min-w-8 shrink-0 items-center justify-center gap-1.5 rounded-[var(--radius-button)] px-2 font-medium whitespace-nowrap transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] md:px-2.5"
            >
              <Icon name="clock" size={15} />
              <span className="sr-only md:not-sr-only">Changelog</span>
            </a>
          </div>

          <div className="flex flex-nowrap items-center justify-between gap-3 overflow-x-auto border-t border-[var(--border)] pt-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:justify-end md:border-t-0 md:pt-0">
            <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-[var(--foreground-muted)]">
              <Icon name="package" size={14} />
              <span>
                <span className="hidden sm:inline">Workspace </span>
                <span className="sm:hidden">V</span>
                <span className="hidden sm:inline">v</span>ersion:
              </span>
              <span className="inline-flex min-h-6 items-center rounded-[var(--radius-pill)] border border-[var(--border)] bg-[var(--card)] px-2 font-mono text-[0.6875rem] font-medium text-[var(--foreground-secondary)] tabular-nums">
                {SDK_VERSION}
              </span>
            </span>
            <button
              type="button"
              onClick={handleCopyMarkdown}
              className="inline-flex min-h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-[var(--radius-button)] px-2 font-medium whitespace-nowrap text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
            >
              <Icon name="copy" size={14} />
              <span>Copy page</span>
            </button>
          </div>
        </div>
      </header>

      <DocsContent className="space-y-9">
        <section className="min-w-0 space-y-3">
          <p>
            SyncLab is a <InlineCode>pnpm</InlineCode> + Turborepo monorepo containing{' '}
            <strong>3 applications</strong> and <strong>12 private workspace packages</strong>.
            Protocol contracts, distributed algorithms, and synchronization logic stay decoupled
            from React, Fastify, and Supabase-specific adapters.
          </p>
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="repository-overview">Repository overview</Heading>
          <p>
            Expand folders below to inspect tracked directories. Generated directories (
            <InlineCode>node_modules</InlineCode>, <InlineCode>.turbo</InlineCode>,{' '}
            <InlineCode>dist</InlineCode>) and private <InlineCode>.env</InlineCode> files are
            omitted.
          </p>
          <DocsFileTree>
            <DocsFolder name="apps" defaultOpen>
              <DocsFolder name="web" defaultOpen>
                <DocsFile name="src/app/router/createAppRouter.tsx" />
                <DocsFile name="src/features/docs/" highlight />
                <DocsFile name="src/features/devices/" />
                <DocsFile name="src/features/workspaces/" />
              </DocsFolder>
              <DocsFolder name="api">
                <DocsFile name="src/app.ts" />
                <DocsFile name="src/server.ts" />
                <DocsFile name="src/modules/" />
              </DocsFolder>
              <DocsFolder name="cli">
                <DocsFile name="package.json" />
              </DocsFolder>
            </DocsFolder>
            <DocsFolder name="packages" defaultOpen>
              <DocsFile name="core/" highlight />
              <DocsFile name="protocol/" />
              <DocsFile name="algorithms/" />
              <DocsFile name="sdk/" />
              <DocsFile name="react/" />
              <DocsFile name="sqlite-adapter/" />
              <DocsFile name="postgres-adapter/" />
              <DocsFile name="storage-contracts/" />
              <DocsFile name="permissions/" />
              <DocsFile name="config/" />
              <DocsFile name="database-types/" />
              <DocsFile name="ui/" highlight />
            </DocsFolder>
            <DocsFolder name="supabase">
              <DocsFile name="config.toml" />
              <DocsFile name="migrations/ (16 SQL files)" />
              <DocsFile name="seed.sql" />
              <DocsFile name="tests/" />
            </DocsFolder>
            <DocsFolder name="scripts">
              <DocsFile name="check-boundaries.mjs" />
              <DocsFile name="check-exports.mjs" />
              <DocsFile name="check-docs.mjs" />
              <DocsFile name="check-security.mjs" />
              <DocsFile name="check-performance.mjs" />
            </DocsFolder>
            <DocsFolder name="docs">
              <DocsFile name="adr/" />
              <DocsFile name="contributing/" />
              <DocsFile name="planning/" />
              <DocsFile name="reports/" />
            </DocsFolder>
            <DocsFile name="package.json" highlight />
            <DocsFile name="pnpm-workspace.yaml" />
            <DocsFile name="turbo.json" />
            <DocsFile name="DESIGN.md" />
            <DocsFile name="AGENTS.md" />
          </DocsFileTree>
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="root-configuration-files">Root configuration files</Heading>
          <MdxTable aria-label="Root configuration files">
            <MdxTHead>
              <MdxTR>
                <MdxTH>File</MdxTH>
                <MdxTH>Responsibility</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {ROOT_CONFIG_ROWS.map((row) => (
                <MdxTR key={row.file}>
                  <MdxTD className="font-mono text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.file}
                  </MdxTD>
                  <MdxTD className="text-xs">{row.role}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="explore-source-files">Explore key source files</Heading>
          <p>
            Select a file in the existing read-only <InlineCode>CodeWorkspace</InlineCode> viewer to
            inspect verified excerpts from the workspace configuration and public package barrels.
          </p>
          <CodeWorkspace
            title="Repository excerpts"
            files={[...WORKSPACE_FILES]}
            defaultFile="pnpm-workspace.yaml"
            maxHeight={320}
          />
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="package-responsibilities">Package responsibilities</Heading>
          <p>
            Every workspace package is currently marked <InlineCode>private: true</InlineCode> and
            consumed through <InlineCode>workspace:*</InlineCode> links (no public npm release yet).
          </p>
          <MdxTable aria-label="Workspace package responsibilities">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Package</MdxTH>
                <MdxTH>Location</MdxTH>
                <MdxTH>Responsibility</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {PACKAGE_ROWS.map((row) => (
                <MdxTR key={row.name}>
                  <MdxTD className="font-mono text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.name}
                  </MdxTD>
                  <MdxTD className="font-mono text-xs whitespace-nowrap">{row.path}</MdxTD>
                  <MdxTD className="text-xs">{row.role}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="application-and-engine">Application &amp; engine modules</Heading>
          <ul>
            <li>
              <InlineCode>apps/web/src/</InlineCode> holds <InlineCode>app/</InlineCode> (router &
              route registry), <InlineCode>features/</InlineCode> (studios, auth, workspaces, docs),{' '}
              <InlineCode>layouts/</InlineCode>, <InlineCode>routes/</InlineCode>, and{' '}
              <InlineCode>stores/</InlineCode>.
            </li>
            <li>
              <InlineCode>apps/api/src/</InlineCode> separates{' '}
              <InlineCode>infrastructure/</InlineCode> (Supabase clients) from feature{' '}
              <InlineCode>modules/</InlineCode> (auth, authorization, workspaces, synchronization,
              devices, datasets, conflicts, observability).
            </li>
            <li>
              <InlineCode>packages/core/src/</InlineCode> houses domain subsystems including{' '}
              <InlineCode>mutations/</InlineCode>, <InlineCode>queues/</InlineCode>,{' '}
              <InlineCode>synchronization/</InlineCode>, <InlineCode>conflicts/</InlineCode>,{' '}
              <InlineCode>resolution/</InlineCode>, <InlineCode>crdt/</InlineCode>,{' '}
              <InlineCode>consistency/</InlineCode>, <InlineCode>devices/</InlineCode>,{' '}
              <InlineCode>networking/</InlineCode>, <InlineCode>chaos/</InlineCode>, and{' '}
              <InlineCode>replay/</InlineCode>.
            </li>
            <li>
              <InlineCode>packages/ui/src/</InlineCode> centralizes <InlineCode>styles/</InlineCode>
              , <InlineCode>icons/</InlineCode>, <InlineCode>providers/</InlineCode>, and reusable
              components (<InlineCode>primitives/</InlineCode>, <InlineCode>forms/</InlineCode>,{' '}
              <InlineCode>navigation/</InlineCode>, <InlineCode>overlays/</InlineCode>,{' '}
              <InlineCode>data-display/</InlineCode>, <InlineCode>code/</InlineCode>).
            </li>
          </ul>
          <DocsCallout type="note" title="Security & persistence boundaries">
            <p>
              Frontend route guards under <InlineCode>apps/web</InlineCode> improve navigation UX
              and never replace server-side authorization in <InlineCode>apps/api</InlineCode> or
              PostgreSQL RLS policies in <InlineCode>supabase/migrations/</InlineCode>. Local SQLite
              persistence lives in <InlineCode>@synclab/sqlite-adapter</InlineCode> while simulation
              studios keep sandbox state isolated in memory.
            </p>
          </DocsCallout>
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="dependency-boundaries">Dependency boundaries</Heading>
          <MdxTable aria-label="Architecture dependency boundaries">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Layer</MdxTH>
                <MdxTH>Allowed dependencies</MdxTH>
                <MdxTH>Disallowed</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {BOUNDARY_ROWS.map((row) => (
                <MdxTR key={row.layer}>
                  <MdxTD className="text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.layer}
                  </MdxTD>
                  <MdxTD className="text-xs">{row.allowed}</MdxTD>
                  <MdxTD className="text-xs text-[var(--foreground-muted)]">{row.forbidden}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="testing-and-ci">Testing &amp; CI infrastructure</Heading>
          <MdxTable aria-label="Testing and verification locations">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Category</MdxTH>
                <MdxTH>Location</MdxTH>
                <MdxTH>Tooling</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {TEST_ROWS.map((row) => (
                <MdxTR key={row.area}>
                  <MdxTD className="text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.area}
                  </MdxTD>
                  <MdxTD className="font-mono text-xs whitespace-nowrap">{row.path}</MdxTD>
                  <MdxTD className="text-xs">{row.tool}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
          <Accordion title="GitHub Actions CI checks (.github/workflows/ci.yml)">
            CI installs with <InlineCode>pnpm install --frozen-lockfile</InlineCode> on Node 24,
            then runs <InlineCode>format:check</InlineCode>, <InlineCode>lint</InlineCode>,{' '}
            <InlineCode>typecheck</InlineCode>, <InlineCode>check:boundaries</InlineCode>,{' '}
            <InlineCode>check:docs</InlineCode>, <InlineCode>test</InlineCode>,{' '}
            <InlineCode>build</InlineCode>, <InlineCode>check:security</InlineCode>,{' '}
            <InlineCode>check:perf</InlineCode>, <InlineCode>npm pack --dry-run</InlineCode> on
            SDK/CLI/React packages, and <InlineCode>pnpm audit --audit-level=high</InlineCode>.
          </Accordion>
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="where-to-make-changes">Where should I make changes?</Heading>
          <MdxTable aria-label="Contributor change directory guide">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Task</MdxTH>
                <MdxTH>Where to look</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {CHANGE_GUIDE_ROWS.map((row) => (
                <MdxTR key={row.task}>
                  <MdxTD className="text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.task}
                  </MdxTD>
                  <MdxTD className="font-mono text-xs">{row.location}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="inspect-locally">Inspect the repository locally</Heading>
          <p>Run these read-only inspection commands from the repository root:</p>
          <TerminalBlock
            title="Repository inspection"
            command="git ls-files apps packages"
            illustrative={false}
          />
          <TerminalBlock
            title="Verify package boundaries"
            command="pnpm check:boundaries"
            illustrative={false}
          />
        </section>

        <section className="min-w-0 space-y-4">
          <Heading id="next-steps">Next steps</Heading>
          <p>
            Now that you know how SyncLab is organized, continue exploring its synchronization model
            and developer APIs:
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <DocsLinkCard
              title="Installation"
              description="Review runtime requirements, environment setup, and dev scripts."
              href="/docs/getting-started/installation"
              icon="package"
            />
            <DocsLinkCard
              title="Offline synchronization"
              description="Understand durable outboxes, push/pull sync, and checkpoints."
              href="/docs/concepts/synchronization"
              icon="syncArrows"
            />
            <DocsLinkCard
              title="TypeScript SDK"
              description="Browse source-derived @synclab/sdk methods and contracts."
              href="/docs/sdk/typescript-sdk"
              icon="code"
            />
            <DocsLinkCard
              title="React hooks"
              description="Explore SyncProvider and reactive hooks in @synclab/react."
              href="/docs/sdk/react-hooks"
              icon="layers"
            />
          </div>
        </section>
      </DocsContent>

      <DocsPagination prev={prev} next={next} />
    </article>
  );
}
