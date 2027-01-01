import { Link } from 'react-router';
import { SDK_VERSION } from '@synclab/sdk';
import { CodeBlock, Icon, InlineCode, useToast } from '@synclab/ui';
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

const QUICKSTART_PATH = '/docs/getting-started/quickstart';
const SOURCE_FILE = 'apps/web/src/features/devices/DeviceStudioPage.tsx';

const QUICKSTART_MARKDOWN = `# Quickstart

Register a replica, inspect browser storage and test transport isolation.

## Prerequisites
- Local SyncLab workspace running via \`pnpm --filter @synclab/web dev\` (default URL \`http://127.0.0.1:5173\`).
- A modern desktop or mobile web browser.
- Optional: Google OAuth account only if creating cloud workspaces at \`/workspaces/new\`. Guest mode (\`/auth/sign-in\` -> **Continue as guest**) works for the Device Studio lab.

## Steps
1. Open SyncLab (\`/auth/sign-in\` -> **Continue as guest** or **Sign in with Google**).
2. Open **Device Studio** (\`/devices\`) — or create a cloud workspace at \`/workspaces/new\` (example: \`Quickstart Lab\`) when signed in.
3. Choose Register device. Name the replica Device Alpha, choose a profile and confirm.
4. Start the runtime. Inspect storage and note the replica ID.
5. Select Isolate transport in the actions menu. Verify the runtime is still running.
6. Open Inspect, choose Add record, then restore transport and choose Sync now. Check Activity. Reload to verify the same registration is ready to start.
`;

const VERIFICATION_ROWS = [
  {
    check: 'Transport state',
    expected: 'Changes from isolated to enabled after Restore transport.',
  },
  { check: 'Storage', expected: 'Check SQLite readiness separately from the running state.' },
  { check: 'Identity', expected: 'Replica ID survives reload while browser data is retained.' },
  {
    check: 'Activity log',
    expected: 'Records transport isolation, enablement, and state updates under the Activity tab.',
  },
] as const;

const TROUBLESHOOTING_ROWS = [
  {
    problem: 'Cannot open localhost:5173',
    check:
      'Confirm the dev server is running via pnpm --filter @synclab/web dev. See Installation for setup checks.',
  },
  {
    problem: 'Cannot create a cloud workspace',
    check:
      'Cloud workspaces at /workspaces/new require an authenticated session. In guest mode, use the isolated laboratory studios such as /devices.',
  },
  {
    problem: 'Storage unavailable',
    check:
      'Use a browser with OPFS support. Close competing database sessions and restart the runtime.',
  },
  {
    problem: 'Runtime is ready after reload',
    check: 'Start it again. Registration persists separately from execution.',
  },
] as const;

function HeadingLink({ id, children }: { readonly id: string; readonly children: string }) {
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
 * Verified application-first Quickstart documentation page (Phase 01.02).
 * Reuses centralized Phase 00.01 MDX primitives with zero custom SVG illustrations.
 */
export function QuickstartPage() {
  const { notify } = useToast();
  const { prev, next } = getDocsNeighbors(QUICKSTART_PATH);

  const handleCopyMarkdown = () => {
    void navigator.clipboard
      ?.writeText(QUICKSTART_MARKDOWN)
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
            Quickstart
          </span>
        </nav>

        <h1 className="text-[clamp(1.75rem,4vw,2.5rem)] leading-[1.12] font-bold tracking-[-0.03em] text-[var(--foreground)]">
          Quickstart
        </h1>
        <p className="max-w-2xl text-[0.9375rem] leading-relaxed text-[var(--foreground-muted)] sm:text-[1.0625rem]">
          Register a replica, inspect browser storage and test transport isolation.
        </p>

        <div className="flex flex-col pt-0.5 text-[0.8125rem] text-[var(--foreground-muted)] md:flex-row md:items-center md:justify-between md:gap-x-4">
          <div className="flex flex-nowrap items-center justify-between gap-2 overflow-x-auto pb-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:justify-start md:gap-1 md:pb-0">
            <a
              href={`${DOCS_GITHUB_REPO}/blob/main/${SOURCE_FILE}`}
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
            In this guide, you will prepare an isolated laboratory environment, work with
            independent virtual replicas, simulate a transport disconnection, and observe manual
            recovery when connectivity is restored.
          </p>
          <p>
            By the end of this guide, you will have completed a transport isolation experiment using
            SyncLab&apos;s built-in{' '}
            <Link
              to="/devices"
              className="font-medium text-[var(--foreground)] underline decoration-[var(--border-strong)] underline-offset-4 hover:decoration-[var(--interactive-outline)]"
            >
              Device Studio
            </Link>
            .
          </p>
        </section>

        <section className="min-w-0 space-y-3">
          <HeadingLink id="what-you-will-accomplish">What you will accomplish</HeadingLink>
          <ul>
            <li>Access SyncLab locally using guest mode or Google sign-in.</li>
            <li>Inspect or register independent virtual replicas.</li>
            <li>Compare runtime, browser storage and simulated connectivity.</li>
          </ul>
        </section>

        <section className="min-w-0 space-y-3">
          <HeadingLink id="prerequisites">Prerequisites</HeadingLink>
          <p>
            SyncLab is currently a local repository — there is no public hosted demo URL yet. Start
            the web application locally before running the steps below:
          </p>
          <CodeBlock
            code="pnpm --filter @synclab/web dev"
            language="bash"
            filename="Terminal"
            showLineNumbers={false}
          />
          <ul>
            <li>A modern web browser open to the local development server URL.</li>
            <li>
              <strong>No account is required</strong> for the isolated simulation studios (
              <InlineCode>/devices</InlineCode>, <InlineCode>/sync</InlineCode>,{' '}
              <InlineCode>/playground</InlineCode>).
            </li>
            <li>
              A configured Google OAuth session is required only if you want to create a persistent
              multi-tenant cloud workspace at <InlineCode>/workspaces/new</InlineCode>.
            </li>
          </ul>
          <p className="text-xs text-[var(--foreground-muted)]">
            Need help setting up Node.js, pnpm, or workspace builds first? See{' '}
            <Link
              to="/docs/getting-started/installation"
              className="font-medium text-[var(--foreground)] underline underline-offset-4"
            >
              Installation
            </Link>
            .
          </p>
        </section>

        <section className="min-w-0 space-y-4">
          <HeadingLink id="run-your-first-workflow">
            Run your first synchronization workflow
          </HeadingLink>
          <DocsSteps>
            <DocsStep title="Open SyncLab">
              <p>
                Open the{' '}
                <Link
                  to="/auth/sign-in"
                  className="font-medium text-[var(--foreground)] underline underline-offset-4"
                >
                  sign-in page
                </Link>{' '}
                (<InlineCode>/auth/sign-in</InlineCode>). Choose <strong>Continue as guest</strong>{' '}
                to explore locally without an account, or use <strong>Sign in with Google</strong>{' '}
                when Supabase authentication is configured. Both paths take you to{' '}
                <InlineCode>/overview</InlineCode> (or your validated{' '}
                <InlineCode>returnTo</InlineCode> route).
              </p>
            </DocsStep>

            <DocsStep title="Prepare a workspace">
              <p>
                For this Quickstart, the simulation studios already run inside an isolated sandbox
                context so you do not need to modify shared data. If you are signed in and want a
                dedicated multi-tenant workspace, open{' '}
                <Link
                  to="/workspaces"
                  className="font-medium text-[var(--foreground)] underline underline-offset-4"
                >
                  Workspaces
                </Link>
                , click <strong>New workspace</strong> to open the Create workspace dialog (also
                reachable directly at <InlineCode>/workspaces/new</InlineCode>), enter a name such
                as <InlineCode>Quickstart Lab</InlineCode>, choose <strong>Team workspace</strong>{' '}
                or <strong>Personal workspace</strong>, and submit to become its owner.
              </p>
            </DocsStep>

            <DocsStep title="Prepare your devices">
              <p>
                Open <Link to="/devices">Device Studio</Link>. Select{' '}
                <strong>Register device</strong> and enter <strong>Device Alpha</strong>. Choose a
                profile and initial transport, then confirm. Templates prefill this dialog.
              </p>
              <p>
                Local registrations stay in this browser under the guest or account namespace. For a
                shared registration, use Devices inside an authenticated project with the registry
                migration installed. Guest registrations stay local.
              </p>
            </DocsStep>
            <DocsStep title="Start and inspect">
              <p>
                Click Start, then Inspect. Note the replica ID and storage mode. A dash means no
                observation is available. Browser OPFS availability and storage retention depend on
                the browser.
              </p>
            </DocsStep>
            <DocsStep title="Disconnect a device">
              <p>
                Choose Isolate transport from the actions menu. The replica can remain running. To
                reconnect, choose <strong>Restore transport</strong> (previously{' '}
                <strong>Enable transport</strong>). Check Activity for both transitions.
              </p>
            </DocsStep>
            <DocsStep title="Sync the laboratory inventory">
              <p>
                Open Inspect and choose Add record. Open Queues from the inspector to see the
                operation ID. Return to Devices and choose Sync now after restoring transport. Check
                the receipt count and change log cursor in Push Sync with the same replica selected.
              </p>
              <p>
                Register a second device, start it and sync it. In Convergence, select both replicas
                to compare the inventory at the same cursor. The controls below the comparison use
                example records.
              </p>
              <p>
                Lab counts come from this account’s simulation. IndexedDB saves the queue, records
                and receipts when supported. SQLite diagnostics describe a separate OPFS database.
                Browser storage can be evicted and does not provide application-level encryption.
              </p>
            </DocsStep>
            <DocsStep title="Verify the results">
              <p>
                Compare the Device Studio cards, summary metrics, and <strong>Activity</strong> tab
                against the expected outcomes below:
              </p>
              <MdxTable aria-label="Quickstart verification results">
                <MdxTHead>
                  <MdxTR>
                    <MdxTH>Verification</MdxTH>
                    <MdxTH>Expected result</MdxTH>
                  </MdxTR>
                </MdxTHead>
                <MdxTBody>
                  {VERIFICATION_ROWS.map((row) => (
                    <MdxTR key={row.check}>
                      <MdxTD className="text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                        {row.check}
                      </MdxTD>
                      <MdxTD className="text-xs">{row.expected}</MdxTD>
                    </MdxTR>
                  ))}
                </MdxTBody>
              </MdxTable>
              <DocsCallout type="warning" title="Scope of this experiment">
                <p>
                  Changing a transport gate does not submit mutations. Use the separate Push Sync
                  simulator to explore delivery and retries.
                </p>
              </DocsCallout>
            </DocsStep>

            <DocsStep title="Reset or clean up">
              <p>
                Stop the runtime to release storage. Reload ends execution and preserves
                registration while the underlying store remains available.
              </p>
            </DocsStep>
          </DocsSteps>
        </section>

        <section className="min-w-0 space-y-3">
          <HeadingLink id="what-happened">What happened?</HeadingLink>
          <p>
            The gate changed transport for one replica. Each registration has a stable identity,
            independent of the profile and display name.
          </p>
          <p className="text-xs text-[var(--foreground-muted)]">
            Explore the underlying model in{' '}
            <Link
              to="/docs/concepts/synchronization"
              className="font-medium text-[var(--foreground)] underline underline-offset-4"
            >
              Offline synchronization
            </Link>
            ,{' '}
            <Link
              to="/docs/concepts/local-persistence"
              className="font-medium text-[var(--foreground)] underline underline-offset-4"
            >
              Local persistence
            </Link>
            , and{' '}
            <Link
              to="/docs/concepts/network-failures"
              className="font-medium text-[var(--foreground)] underline underline-offset-4"
            >
              Network failures
            </Link>
            .
          </p>
        </section>

        <section className="min-w-0 space-y-3">
          <HeadingLink id="troubleshooting">Troubleshooting</HeadingLink>
          <MdxTable aria-label="Quickstart troubleshooting">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Problem</MdxTH>
                <MdxTH>What to check</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {TROUBLESHOOTING_ROWS.map((row) => (
                <MdxTR key={row.problem}>
                  <MdxTD className="text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.problem}
                  </MdxTD>
                  <MdxTD className="text-xs">{row.check}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
        </section>

        <section className="min-w-0 space-y-4">
          <HeadingLink id="next-steps">Next steps</HeadingLink>
          <p>
            You have completed a basic offline synchronization workflow. Continue exploring SyncLab:
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <DocsLinkCard
              title="Installation"
              description="Configure Node.js, pnpm, and local workspace builds."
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
              title="Conflict resolution"
              description="Explore three-way diffing and explicit merge policies."
              href="/docs/concepts/conflict-resolution"
              icon="merge"
            />
            <DocsLinkCard
              title="Network failures"
              description="Simulate packet loss, reordering, and interrupted acknowledgements."
              href="/docs/concepts/network-failures"
              icon="networkOff"
            />
          </div>
        </section>
      </DocsContent>

      <DocsPagination prev={prev} next={next} />
    </article>
  );
}
