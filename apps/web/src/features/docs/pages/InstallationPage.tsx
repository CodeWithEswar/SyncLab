import { Link } from 'react-router';
import { SDK_VERSION } from '@synclab/sdk';
import {
  CodeBlock,
  Icon,
  InlineCode,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  useToast,
} from '@synclab/ui';
import { DOCS_CHANGELOG_URL, DOCS_GITHUB_REPO, getDocsNeighbors } from '../docs-registry';
import { DocsPagination } from '../DocsPagination';
import { DocsCallout } from '../mdx/DocsCallout';
import { DocsContent } from '../mdx/DocsContent';
import { DocsLinkCard } from '../mdx/DocsLinkCard';
import { DocsStep, DocsSteps } from '../mdx/DocsSteps';
import { docsMdxComponents } from '../mdx/mdx-components';

const {
  table: MdxTable,
  thead: MdxTHead,
  tbody: MdxTBody,
  tr: MdxTR,
  th: MdxTH,
  td: MdxTD,
} = docsMdxComponents;

const INSTALLATION_PATH = '/docs/getting-started/installation';

const INSTALLATION_MARKDOWN = `# Installation

Set up your local development environment, configure the required services, and run SyncLab from source.

## Prerequisites
- Node.js >= 22.0.0 and < 25.0.0 (CI runs Node 24)
- pnpm >= 10.0.0 (repository pins pnpm@12.23.0)
- Git
- Optional: Supabase CLI + Docker (only for local Supabase stack)

## Quick Setup
\`\`\`bash
git clone https://github.com/CodeWithEswar/SyncLab.git
cd SyncLab
pnpm install --frozen-lockfile
pnpm build
pnpm --filter @synclab/web dev
\`\`\`

Web app runs at http://127.0.0.1:5173. API server runs via \`pnpm --filter @synclab/api dev\` at http://127.0.0.1:4000 (\`/health\`, \`/ready\`).
`;

const PREREQUISITE_ROWS = [
  {
    tool: 'Node.js',
    version: '>= 22.0.0 < 25.0.0 (CI: 24)',
    required: 'Required',
    purpose: 'JavaScript runtime for workspace tooling, API, and tests.',
  },
  {
    tool: 'pnpm',
    version: '>= 10.0.0 (pinned: 12.23.0)',
    required: 'Required',
    purpose: 'Workspace dependency management and lockfile integrity.',
  },
  {
    tool: 'Git',
    version: 'Any recent release',
    required: 'Required',
    purpose: 'Clone the repository and manage branches.',
  },
  {
    tool: 'Supabase CLI',
    version: 'Current CLI',
    required: 'Optional',
    purpose: 'Run local Supabase services and apply SQL migrations.',
  },
  {
    tool: 'Docker',
    version: 'Current Engine / Desktop',
    required: 'Optional',
    purpose: 'Required only for local Supabase containers or Dockerfile.api.',
  },
] as const;

const INSTALL_METHOD_ROWS = [
  {
    method: 'Web & sandbox studios only',
    needs: 'Node.js, pnpm, Git',
    notes: 'Runs /docs, /devices, /sync, and /playground without Supabase or Docker.',
  },
  {
    method: 'Local apps + hosted Supabase',
    needs: 'Node.js, pnpm, Git, Supabase project',
    notes: 'Enables Google OAuth and persistent multi-tenant cloud workspaces.',
  },
  {
    method: 'Local apps + local Supabase CLI',
    needs: 'Node.js, pnpm, Git, Supabase CLI, Docker',
    notes: 'Runs the full stack locally using supabase/config.toml (ports 54321 / 54322).',
  },
] as const;

const WEB_ENV_ROWS = [
  {
    name: 'VITE_APP_NAME',
    required: 'No (default: SyncLab)',
    scope: 'Client (public)',
    description: 'Display name shown in UI chrome.',
  },
  {
    name: 'VITE_APP_URL',
    required: 'No (default: http://127.0.0.1:5173)',
    scope: 'Client (public)',
    description: 'Public web origin used for navigation/auth callbacks.',
  },
  {
    name: 'VITE_API_BASE_URL',
    required: 'No (default: http://localhost:4000)',
    scope: 'Client (public)',
    description: 'Base URL for Fastify API requests.',
  },
  {
    name: 'VITE_SUPABASE_URL',
    required: 'For auth/cloud',
    scope: 'Client (public)',
    description: 'Supabase project URL.',
  },
  {
    name: 'VITE_SUPABASE_PUBLISHABLE_KEY',
    required: 'For auth/cloud',
    scope: 'Client (public)',
    description: 'Public browser key only — never a service-role or secret key.',
  },
] as const;

const API_ENV_ROWS = [
  {
    name: 'NODE_ENV',
    required: 'No (default: development)',
    scope: 'Server',
    description: 'development, test, or production.',
  },
  {
    name: 'HOST / PORT',
    required: 'No (default: 127.0.0.1 / 4000)',
    scope: 'Server',
    description: 'Bind host and port for Fastify.',
  },
  {
    name: 'CORS_ORIGINS',
    required: 'No (default: http://localhost:5173)',
    scope: 'Server',
    description:
      'Comma-separated explicit http(s) origins (no wildcards). Include http://127.0.0.1:5173 to match Vite dev.',
  },
  {
    name: 'LOG_LEVEL',
    required: 'No (default: info)',
    scope: 'Server',
    description: 'fatal, error, warn, info, debug, trace, or silent.',
  },
  {
    name: 'TRUST_PROXY',
    required: 'No (default: false)',
    scope: 'Server',
    description: 'Set true only behind a trusted reverse proxy.',
  },
  {
    name: 'RATE_LIMIT_MAX / RATE_LIMIT_WINDOW_MS',
    required: 'No (100 / 60000)',
    scope: 'Server',
    description: 'Default API rate-limit threshold and window.',
  },
  {
    name: 'SUPABASE_URL',
    required: 'For auth/cloud',
    scope: 'Server',
    description: 'Supabase project URL (explicit origin, no path).',
  },
  {
    name: 'SUPABASE_PUBLISHABLE_KEY',
    required: 'For auth/cloud',
    scope: 'Server',
    description: 'Supabase publishable key for JWT/user-scoped calls.',
  },
  {
    name: 'SUPABASE_SECRET_KEY',
    required: 'Optional (server-only)',
    scope: 'Server-only secret',
    description: 'Privileged key for security_events writes. Never expose to browser builds.',
  },
  {
    name: 'DATABASE_URL / DATABASE_SSL',
    required: 'Optional (server-only)',
    scope: 'Server-only secret',
    description: 'Direct PostgreSQL connection string (postgres:// or postgresql://) and SSL flag.',
  },
] as const;

const VERIFICATION_ROWS = [
  {
    check: 'Dependencies & workspace',
    verify: 'pnpm install --frozen-lockfile exits cleanly with zero lockfile drift.',
  },
  {
    check: 'Web application',
    verify: 'http://127.0.0.1:5173 loads the landing page and /docs is publicly accessible.',
  },
  {
    check: 'API server',
    verify: 'http://127.0.0.1:4000/health returns 200 ok; /ready reports dependency states.',
  },
  {
    check: 'Auth & workspaces',
    verify:
      'When Supabase is configured, /auth/sign-in offers Google OAuth and /workspaces enforces auth.',
  },
  {
    check: 'Local persistence',
    verify: '@synclab/sqlite-adapter bundles @sqlite.org/sqlite-wasm automatically.',
  },
  {
    check: 'Repository quality gates',
    verify: 'pnpm check:boundaries, pnpm check:exports, pnpm check:docs, and pnpm typecheck pass.',
  },
] as const;

const COMMAND_ROWS = [
  { cmd: 'pnpm install --frozen-lockfile', desc: 'Install dependencies using the locked graph.' },
  { cmd: 'pnpm dev', desc: 'Run persistent workspace dev tasks via Turborepo.' },
  { cmd: 'pnpm --filter @synclab/web dev', desc: 'Start the Vite web app on 127.0.0.1:5173.' },
  { cmd: 'pnpm --filter @synclab/api dev', desc: 'Start the Fastify API on 127.0.0.1:4000.' },
  { cmd: 'pnpm build', desc: 'Build all workspace packages and apps in dependency order.' },
  { cmd: 'pnpm typecheck', desc: 'Run TypeScript checks across workspace packages.' },
  { cmd: 'pnpm lint', desc: 'Run ESLint across workspace packages.' },
  { cmd: 'pnpm format:check', desc: 'Verify Prettier formatting without modifying files.' },
  { cmd: 'pnpm test', desc: 'Execute automated unit/component test suites.' },
  { cmd: 'pnpm check:boundaries', desc: 'Verify package import boundaries and hygiene.' },
  { cmd: 'pnpm check:exports', desc: 'Verify shared package barrel exports.' },
  { cmd: 'pnpm check:docs', desc: 'Validate documentation links and formatting.' },
  { cmd: 'pnpm check:gates', desc: 'Run boundary, export, docs, security, and perf gates.' },
] as const;

const TROUBLESHOOTING_ROWS = [
  {
    problem: 'Unsupported Node.js version',
    fix: 'Install Node.js >= 22.0.0 and < 25.0.0 (CI uses Node 24) and confirm with node -v.',
  },
  {
    problem: 'Wrong package manager / lockfile error',
    fix: 'Use pnpm (pinned to pnpm@12.23.0). Do not commit package-lock.json or yarn.lock.',
  },
  {
    problem: 'Missing or invalid environment variables',
    fix: 'Zod schemas in apps/web/src/env.ts and apps/api/src/env.ts fail fast with the offending key name. Compare against .env.example.',
  },
  {
    problem: 'Port 5173 or 4000 already in use',
    fix: 'Vite sets strictPort: true on 5173. Stop the conflicting process or change PORT in apps/api/.env for the API.',
  },
  {
    problem: 'Overview shows API health as Unreachable',
    fix: 'Verify pnpm --filter @synclab/api dev is running on port 4000, confirm http://127.0.0.1:4000/health returns 200 OK, and include both http://localhost:5173 and http://127.0.0.1:5173 in CORS_ORIGINS.',
  },
  {
    problem: 'Google OAuth redirect mismatch',
    fix: 'Allow http://localhost:5173/auth/callback and http://127.0.0.1:5173/auth/callback in Supabase Auth redirect URLs.',
  },
  {
    problem: 'Internal package import fails',
    fix: 'Run pnpm build so Turborepo emits dist/ artifacts for shared workspace packages.',
  },
  {
    problem: 'Protected routes redirect to sign-in',
    fix: 'Expected when Supabase auth is unconfigured or signed out. Never disable ProtectedRoute or RLS policies.',
  },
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
 * Verified source-based Installation guide (Phase 01.03).
 * Reuses centralized Phase 00.01 MDX components with zero custom SVGs.
 */
export function InstallationPage() {
  const { notify } = useToast();
  const { prev, next } = getDocsNeighbors(INSTALLATION_PATH);

  const handleCopyMarkdown = () => {
    void navigator.clipboard
      ?.writeText(INSTALLATION_MARKDOWN)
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
            Installation
          </span>
        </nav>

        <h1 className="text-[clamp(1.75rem,4vw,2.5rem)] leading-[1.12] font-bold tracking-[-0.03em] text-[var(--foreground)]">
          Installation
        </h1>
        <p className="max-w-2xl text-[0.9375rem] leading-relaxed text-[var(--foreground-muted)] sm:text-[1.0625rem]">
          Set up your local development environment, configure the required services, and run
          SyncLab from source.
        </p>

        <div className="flex flex-col pt-0.5 text-[0.8125rem] text-[var(--foreground-muted)] md:flex-row md:items-center md:justify-between md:gap-x-4">
          <div className="flex flex-nowrap items-center justify-between gap-2 overflow-x-auto pb-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:justify-start md:gap-1 md:pb-0">
            <a
              href={`${DOCS_GITHUB_REPO}/blob/main/package.json`}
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
            SyncLab is currently distributed as a local prerelease monorepo (
            <InlineCode>{SDK_VERSION}</InlineCode>). Internal packages are consumed through{' '}
            <InlineCode>pnpm</InlineCode> workspace links rather than a public npm registry.
          </p>
          <p>
            This guide covers cloning the repository, installing dependencies, configuring
            environment variables securely, connecting Supabase when needed, initializing the
            database, building workspace packages, and starting local development services.
          </p>
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="system-requirements">System requirements</Heading>
          <p>
            SyncLab runs on standard Node.js environments on Windows (PowerShell), macOS, and Linux.
            No native database daemon is required for documentation or sandbox simulation studios.
          </p>
          <p className="text-xs text-[var(--foreground-muted)]">
            A modern Chromium, Firefox, or Safari browser is recommended for SQLite WASM / OPFS
            compatibility. Hardware minimums have not been formally benchmarked.
          </p>
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="prerequisites">Prerequisites</Heading>
          <MdxTable aria-label="Installation prerequisites">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Tool</MdxTH>
                <MdxTH>Version</MdxTH>
                <MdxTH>Requirement</MdxTH>
                <MdxTH>Purpose</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {PREREQUISITE_ROWS.map((row) => (
                <MdxTR key={row.tool}>
                  <MdxTD className="text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.tool}
                  </MdxTD>
                  <MdxTD className="font-mono text-xs whitespace-nowrap">{row.version}</MdxTD>
                  <MdxTD className="text-xs whitespace-nowrap">{row.required}</MdxTD>
                  <MdxTD className="text-xs">{row.purpose}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
          <CodeBlock
            code={'node -v\npnpm -v\ngit --version'}
            language="bash"
            filename="Check installed versions"
            showLineNumbers={false}
          />
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="supported-methods">Supported installation methods</Heading>
          <MdxTable aria-label="Supported installation methods">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Method</MdxTH>
                <MdxTH>Required tools</MdxTH>
                <MdxTH>What works</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {INSTALL_METHOD_ROWS.map((row) => (
                <MdxTR key={row.method}>
                  <MdxTD className="text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.method}
                  </MdxTD>
                  <MdxTD className="text-xs">{row.needs}</MdxTD>
                  <MdxTD className="text-xs">{row.notes}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
        </section>

        <section className="min-w-0 space-y-4">
          <Heading id="set-up-synclab">Set up SyncLab</Heading>
          <DocsSteps>
            <DocsStep title="Clone the repository">
              <p>Download the SyncLab source code from GitHub and enter the repository root.</p>
              <CodeBlock
                code={'git clone https://github.com/CodeWithEswar/SyncLab.git\ncd SyncLab'}
                language="bash"
                filename="Terminal"
                showLineNumbers={false}
              />
            </DocsStep>

            <DocsStep title="Install dependencies">
              <p>
                Install all workspace packages from the repository root using{' '}
                <InlineCode>pnpm</InlineCode>. Workspace links are resolved automatically from{' '}
                <InlineCode>pnpm-workspace.yaml</InlineCode>.
              </p>
              <CodeBlock
                code="pnpm install --frozen-lockfile"
                language="bash"
                filename="Terminal"
                showLineNumbers={false}
              />
            </DocsStep>

            <DocsStep title="Configure environment variables">
              <p>
                Copy the sanitized templates into each app&apos;s local environment file (see also
                root <InlineCode>.env.example</InlineCode>). Skip optional Supabase values if you
                only want to run documentation and sandbox studios.
              </p>
              <Tabs defaultValue="powershell">
                <TabsList aria-label="Operating system shell">
                  <TabsTrigger value="powershell">Windows (PowerShell)</TabsTrigger>
                  <TabsTrigger value="posix">macOS / Linux</TabsTrigger>
                </TabsList>
                <TabsContent value="powershell" className="pt-2">
                  <CodeBlock
                    code={
                      'Copy-Item apps/web/.env.example apps/web/.env.local\nCopy-Item apps/api/.env.example apps/api/.env'
                    }
                    language="powershell"
                    filename="PowerShell"
                    showLineNumbers={false}
                  />
                </TabsContent>
                <TabsContent value="posix" className="pt-2">
                  <CodeBlock
                    code={
                      'cp apps/web/.env.example apps/web/.env.local\ncp apps/api/.env.example apps/api/.env'
                    }
                    language="bash"
                    filename="Shell"
                    showLineNumbers={false}
                  />
                </TabsContent>
              </Tabs>

              <p className="pt-2 text-xs font-semibold text-[var(--foreground)]">
                Frontend variables (apps/web/.env.local — VITE_ prefix exposed to browser builds)
              </p>
              <MdxTable aria-label="Frontend environment variables">
                <MdxTHead>
                  <MdxTR>
                    <MdxTH>Variable</MdxTH>
                    <MdxTH>Required</MdxTH>
                    <MdxTH>Scope</MdxTH>
                    <MdxTH>Description</MdxTH>
                  </MdxTR>
                </MdxTHead>
                <MdxTBody>
                  {WEB_ENV_ROWS.map((row) => (
                    <MdxTR key={row.name}>
                      <MdxTD className="font-mono text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                        {row.name}
                      </MdxTD>
                      <MdxTD className="text-xs whitespace-nowrap">{row.required}</MdxTD>
                      <MdxTD className="text-xs whitespace-nowrap">{row.scope}</MdxTD>
                      <MdxTD className="text-xs">{row.description}</MdxTD>
                    </MdxTR>
                  ))}
                </MdxTBody>
              </MdxTable>

              <p className="pt-2 text-xs font-semibold text-[var(--foreground)]">
                Backend variables (apps/api/.env — server-only, auto-loaded by dev and start via
                --env-file-if-exists=.env)
              </p>
              <MdxTable aria-label="Backend environment variables">
                <MdxTHead>
                  <MdxTR>
                    <MdxTH>Variable</MdxTH>
                    <MdxTH>Required</MdxTH>
                    <MdxTH>Scope</MdxTH>
                    <MdxTH>Description</MdxTH>
                  </MdxTR>
                </MdxTHead>
                <MdxTBody>
                  {API_ENV_ROWS.map((row) => (
                    <MdxTR key={row.name}>
                      <MdxTD className="font-mono text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                        {row.name}
                      </MdxTD>
                      <MdxTD className="text-xs whitespace-nowrap">{row.required}</MdxTD>
                      <MdxTD className="text-xs whitespace-nowrap">{row.scope}</MdxTD>
                      <MdxTD className="text-xs">{row.description}</MdxTD>
                    </MdxTR>
                  ))}
                </MdxTBody>
              </MdxTable>

              <DocsCallout type="danger" title="Environment variable security">
                <p>
                  Never commit <InlineCode>.env</InlineCode> or <InlineCode>.env.local</InlineCode>{' '}
                  files to GitHub. Never place <InlineCode>SUPABASE_SECRET_KEY</InlineCode> or{' '}
                  <InlineCode>DATABASE_URL</InlineCode> inside <InlineCode>VITE_*</InlineCode>{' '}
                  variables. Public client keys do not replace PostgreSQL Row Level Security (RLS)
                  or server-side authorization.
                </p>
              </DocsCallout>
            </DocsStep>

            <DocsStep title="Configure Supabase (optional for sandbox mode)">
              <p>
                SyncLab includes <InlineCode>supabase/config.toml</InlineCode> configured for local
                development (API port <InlineCode>54321</InlineCode>, PostgreSQL 15 port{' '}
                <InlineCode>54322</InlineCode>, site URL{' '}
                <InlineCode>http://localhost:5173</InlineCode>). Choose either hosted or local
                Supabase when testing authentication and persistent multi-tenant workspaces:
              </p>
              <Tabs defaultValue="hosted">
                <TabsList aria-label="Supabase setup mode">
                  <TabsTrigger value="hosted">Hosted Supabase</TabsTrigger>
                  <TabsTrigger value="local">Local Supabase CLI</TabsTrigger>
                </TabsList>
                <TabsContent value="hosted" className="space-y-2 pt-2">
                  <ul>
                    <li>Create or select a dedicated development Supabase project.</li>
                    <li>
                      Set <InlineCode>VITE_SUPABASE_URL</InlineCode> and{' '}
                      <InlineCode>VITE_SUPABASE_PUBLISHABLE_KEY</InlineCode> in{' '}
                      <InlineCode>apps/web/.env.local</InlineCode> (and matching keys in{' '}
                      <InlineCode>apps/api/.env</InlineCode>).
                    </li>
                    <li>
                      Under Supabase Auth URL configuration, allow redirect URLs{' '}
                      <InlineCode>http://localhost:5173/auth/callback</InlineCode> and{' '}
                      <InlineCode>http://127.0.0.1:5173/auth/callback</InlineCode>.
                    </li>
                    <li>
                      Enable Google OAuth if testing cloud sign-in; keep server-only secrets out of
                      browser variables.
                    </li>
                  </ul>
                </TabsContent>
                <TabsContent value="local" className="space-y-2 pt-2">
                  <p>
                    With Docker and the Supabase CLI installed, start the local stack defined in{' '}
                    <InlineCode>supabase/config.toml</InlineCode>:
                  </p>
                  <CodeBlock
                    code={'supabase start\nsupabase status'}
                    language="bash"
                    filename="Terminal"
                    showLineNumbers={false}
                  />
                  <p className="text-xs text-[var(--foreground-muted)]">
                    For local Google OAuth, export{' '}
                    <InlineCode>SUPABASE_AUTH_GOOGLE_CLIENT_ID</InlineCode> and{' '}
                    <InlineCode>SUPABASE_AUTH_GOOGLE_SECRET</InlineCode> in your local shell before
                    starting. Stop safely later with <InlineCode>supabase stop</InlineCode>.
                  </p>
                </TabsContent>
              </Tabs>
            </DocsStep>

            <DocsStep title="Initialize the database">
              <p>
                Authoritative PostgreSQL migrations live in{' '}
                <InlineCode>supabase/migrations/</InlineCode> (16 ordered SQL files spanning
                identity, workspaces, data foundation, push/pull sync, idempotency, causality,
                conflicts, CRDTs, consistency, virtual devices, topology, network policies, chaos,
                and datasets).
              </p>
              <p>
                Apply migrations to your local or linked development database with the Supabase CLI.
                Do <strong>not</strong> run destructive resets against shared or production
                databases.
              </p>
              <CodeBlock
                code={'# Apply pending migrations to a local Supabase instance\nsupabase db push'}
                language="bash"
                filename="Terminal"
                showLineNumbers={false}
              />
              <p className="text-xs text-[var(--foreground-muted)]">
                <InlineCode>supabase/seed.sql</InlineCode> is intentionally a synthetic no-op.
                Rollback-safe SQL verification suites live in{' '}
                <InlineCode>supabase/tests/</InlineCode>.
              </p>
            </DocsStep>

            <DocsStep title="Local persistence">
              <p>
                Browser and Node.js local persistence are implemented via{' '}
                <InlineCode>@synclab/sqlite-adapter</InlineCode> using{' '}
                <InlineCode>@sqlite.org/sqlite-wasm</InlineCode>. You do <strong>not</strong> need
                to install a system-level SQLite service. Simulation studios initialize their own
                isolated adapters automatically.
              </p>
            </DocsStep>

            <DocsStep title="Build workspace packages">
              <p>
                Turborepo builds shared packages in dependency order (
                <InlineCode>dependsOn: [&quot;^build&quot;]</InlineCode>) and emits{' '}
                <InlineCode>dist/</InlineCode> outputs consumed by both apps.
              </p>
              <CodeBlock
                code="pnpm build"
                language="bash"
                filename="Terminal"
                showLineNumbers={false}
              />
              <p className="text-xs text-[var(--foreground-muted)]">
                During development, <InlineCode>@synclab/web</InlineCode> aliases{' '}
                <InlineCode>@synclab/ui</InlineCode> directly to live source in{' '}
                <InlineCode>apps/web/vite.config.ts</InlineCode>.
              </p>
            </DocsStep>

            <DocsStep title="Start SyncLab">
              <p>
                Start the web application alone for documentation and sandbox studios, or run the
                Fastify API in a second terminal when working with authenticated cloud workspaces:
              </p>
              <CodeBlock
                code={
                  '# Terminal 1 — Web application (http://127.0.0.1:5173)\npnpm --filter @synclab/web dev\n\n# Terminal 2 — Fastify API (http://127.0.0.1:4000)\npnpm --filter @synclab/api dev'
                }
                language="bash"
                filename="Terminal"
                showLineNumbers={false}
              />
              <p className="text-xs text-[var(--foreground-muted)]">
                Alternatively, run <InlineCode>pnpm dev</InlineCode> from the repository root to
                start persistent dev tasks via Turborepo. Press <InlineCode>Ctrl+C</InlineCode> to
                stop any running dev server.
              </p>
            </DocsStep>

            <DocsStep title="Open SyncLab in your browser">
              <p>
                Visit <InlineCode>http://127.0.0.1:5173</InlineCode> for the landing page,{' '}
                <InlineCode>http://127.0.0.1:5173/docs</InlineCode> for public documentation, or{' '}
                <InlineCode>http://127.0.0.1:5173/auth/sign-in</InlineCode> to continue as a guest
                or sign in with Google (when configured).
              </p>
            </DocsStep>
          </DocsSteps>
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="verify-installation">Verify your installation</Heading>
          <MdxTable aria-label="Installation verification checklist">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Check</MdxTH>
                <MdxTH>Expected result</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {VERIFICATION_ROWS.map((row) => (
                <MdxTR key={row.check}>
                  <MdxTD className="text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.check}
                  </MdxTD>
                  <MdxTD className="text-xs">{row.verify}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
          <CodeBlock
            code={'pnpm check:boundaries\npnpm check:exports\npnpm check:docs\npnpm typecheck'}
            language="bash"
            filename="Terminal"
            showLineNumbers={false}
          />
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="available-commands">Available commands</Heading>
          <MdxTable aria-label="Root workspace development commands">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Command</MdxTH>
                <MdxTH>Description</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {COMMAND_ROWS.map((row) => (
                <MdxTR key={row.cmd}>
                  <MdxTD className="font-mono text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.cmd}
                  </MdxTD>
                  <MdxTD className="text-xs">{row.desc}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="troubleshooting">Troubleshooting</Heading>
          <MdxTable aria-label="Installation troubleshooting">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Problem</MdxTH>
                <MdxTH>Resolution</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {TROUBLESHOOTING_ROWS.map((row) => (
                <MdxTR key={row.problem}>
                  <MdxTD className="text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.problem}
                  </MdxTD>
                  <MdxTD className="text-xs">{row.fix}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="updating-synclab">Updating SyncLab</Heading>
          <p>
            Review your working tree before pulling changes so local edits stay safe. Re-run frozen
            installation, check for new SQL migrations or <InlineCode>.env.example</InlineCode>{' '}
            additions, rebuild workspace packages, and restart dev servers:
          </p>
          <CodeBlock
            code={'git status\ngit pull\npnpm install --frozen-lockfile\npnpm build'}
            language="bash"
            filename="Terminal"
            showLineNumbers={false}
          />
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="stopping-services">Stopping the development environment</Heading>
          <ul>
            <li>
              Press <InlineCode>Ctrl+C</InlineCode> in each terminal running Vite, Fastify, or{' '}
              <InlineCode>pnpm dev</InlineCode>.
            </li>
            <li>
              If you started local Supabase containers, run <InlineCode>supabase stop</InlineCode>{' '}
              (persistent Docker volumes are retained unless explicitly removed).
            </li>
          </ul>
        </section>

        <section className="min-w-0 space-y-4">
          <Heading id="next-steps">Next steps</Heading>
          <p>
            Your local SyncLab development environment is ready. Try the interactive workflow or
            explore how synchronization works under the hood:
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <DocsLinkCard
              title="Quickstart"
              description="Run your first offline synchronization workflow in Device Studio."
              href="/docs/getting-started/quickstart"
              icon="rocket"
            />
            <DocsLinkCard
              title="Offline synchronization"
              description="Understand durable outboxes, push/pull sync, and checkpoints."
              href="/docs/concepts/synchronization"
              icon="syncArrows"
            />
            <DocsLinkCard
              title="Local persistence"
              description="Learn how SQLite WASM/OPFS and typed storage adapters work."
              href="/docs/concepts/local-persistence"
              icon="storage"
            />
            <DocsLinkCard
              title="Security overview"
              description="Review authentication, authorization, and RLS boundaries."
              href="/docs/security/guarantees"
              icon="shield"
            />
          </div>
        </section>
      </DocsContent>

      <DocsPagination prev={prev} next={next} />
    </article>
  );
}
