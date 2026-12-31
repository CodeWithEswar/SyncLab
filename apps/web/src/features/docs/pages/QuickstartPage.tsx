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

Run your first synchronization workflow and explore how SyncLab handles offline changes, pending operations, and network recovery.

## Prerequisites
- Local SyncLab workspace running via \`pnpm --filter @synclab/web dev\` (default URL \`http://127.0.0.1:5173\`).
- A modern desktop or mobile web browser.
- Optional: Google OAuth account only if creating cloud workspaces at \`/workspaces/new\`. Guest mode (\`/auth/sign-in\` -> **Continue as guest**) works for the Device Studio lab.

## Steps
1. Open SyncLab (\`/auth/sign-in\` -> **Continue as guest** or **Sign in with Google**).
2. Open **Device Studio** (\`/devices\`) — or create a cloud workspace at \`/workspaces/new\` (example: \`Quickstart Lab\`) when signed in.
3. Inspect pre-seeded replicas (\`Device Alpha\`, \`Device Beta\`, \`Device Gamma\`) or click **Register device**.
4. Click **Add record** on \`Device Alpha\`, then **Sync now** to advance \`Lab server records\` and \`Checkpoint\`. Click **Sync now** on \`Device Beta\` to bring its \`Local records\` level.
5. Click **Isolate** on \`Device Alpha\` to simulate disconnected transport (\`transport: isolated\`).
6. Click **Add record** on \`Device Alpha\` while isolated and observe \`Outbox\` increment locally.
7. Inspect \`Outbox\`, the **Inspector** panel, and the **Activity** tab (or open \`/sync\` for operation IDs and SHA-256 request fingerprints).
8. Confirm **Sync now** reports **Action blocked** while isolated, then click **Enable transport** and manually click **Sync now**.
9. Verify \`Outbox\` returns to \`0\`, \`Lab server records\` increments, and \`Device Alpha\` / \`Device Beta\` reflect the updated state after syncing.
10. Reload \`/devices\` to reset the isolated in-memory laboratory.
`;

const VERIFICATION_ROWS = [
  {
    check: 'Transport state',
    expected: 'Changes from isolated back to enabled after clicking Enable transport.',
  },
  {
    check: 'Local change',
    expected: 'Local records keeps the increment added while disconnected.',
  },
  {
    check: 'Outbox count',
    expected: 'Returns from pending (> 0) to 0 after clicking Sync now.',
  },
  {
    check: 'Server & checkpoint',
    expected: 'Lab server records and Checkpoint advance by the synced operation count.',
  },
  {
    check: 'Peer replica state',
    expected:
      'Device Beta matches Device Alpha Local records after clicking Sync now on Device Beta.',
  },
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
    problem: 'Action blocked: transport is intentionally isolated',
    check:
      'Expected while simulating an offline replica (DEV-020). Click Enable transport before clicking Sync now.',
  },
  {
    problem: 'Action blocked: runtime is paused or stopped',
    check:
      'A replica must be in running runtime state to synchronize. Click Start on the device card.',
  },
  {
    problem: 'Device Beta still shows older Local records',
    check:
      'Device Studio uses manual synchronization. Click Sync now on Device Beta after Device Alpha pushes its changes.',
  },
  {
    problem: 'Refreshing cleared laboratory records',
    check:
      'Device Studio stores simulated replica state in memory for isolation. Reloading resets the lab session.',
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
          Run your first synchronization workflow and explore how SyncLab handles offline changes,
          pending operations, and network recovery.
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
            By the end of this guide, you will have completed a reproducible offline synchronization
            experiment using SyncLab&apos;s built-in{' '}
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
            <li>Establish a shared initial record count across two devices.</li>
            <li>Simulate an isolated transport disconnection on one device.</li>
            <li>Record an offline mutation and inspect its pending outbox count.</li>
            <li>Restore transport, trigger manual synchronization, and verify replica state.</li>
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
                Open{' '}
                <Link
                  to="/devices"
                  className="font-medium text-[var(--foreground)] underline underline-offset-4"
                >
                  Device Studio
                </Link>{' '}
                (<InlineCode>/devices</InlineCode>). Three virtual replicas are pre-seeded on load:
              </p>
              <ul>
                <li>
                  <strong>Device Alpha</strong> (desktop) — <InlineCode>running</InlineCode>,{' '}
                  <InlineCode>transport: enabled</InlineCode>
                </li>
                <li>
                  <strong>Device Beta</strong> (laptop) — <InlineCode>running</InlineCode>,{' '}
                  <InlineCode>transport: enabled</InlineCode>
                </li>
                <li>
                  <strong>Device Gamma</strong> (mobile) — <InlineCode>running</InlineCode>,{' '}
                  <InlineCode>transport: isolated</InlineCode>
                </li>
              </ul>
              <p>
                You can also register another replica under{' '}
                <strong>Register new virtual device (quota enforced)</strong> by entering a{' '}
                <strong>Device name</strong>, picking a <strong>Device profile</strong>, and
                clicking <strong>Register device</strong>.
              </p>
            </DocsStep>

            <DocsStep title="Create your first record">
              <p>
                On <strong>Device Alpha</strong>, click <strong>Add record</strong>. Notice{' '}
                <strong>Local records</strong> and <strong>Outbox</strong> both increase by{' '}
                <InlineCode>1</InlineCode> while <strong>Lab server records</strong> stays{' '}
                <InlineCode>0</InlineCode>.
              </p>
              <p>
                Device Studio uses <strong>manual synchronization</strong>. Click{' '}
                <strong>Sync now</strong> on <strong>Device Alpha</strong> to commit its pending
                operation to the lab server, then click <strong>Sync now</strong> on{' '}
                <strong>Device Beta</strong> so both replicas report matching{' '}
                <strong>Local records</strong> and <strong>Checkpoint</strong> values.
              </p>
            </DocsStep>

            <DocsStep title="Disconnect a device">
              <p>
                On <strong>Device Alpha</strong>, click <strong>Isolate</strong>. Its transport
                badge switches to <InlineCode>transport: isolated</InlineCode> and the top{' '}
                <strong>Isolated</strong> summary counter increments.
              </p>
              <DocsCallout type="note" title="Simulated transport vs OS network">
                <p>
                  <strong>Isolate</strong> disables only the simulated synchronization transport
                  gate for that replica. Do not turn off your computer&apos;s real internet
                  connection.
                </p>
              </DocsCallout>
            </DocsStep>

            <DocsStep title="Make changes while offline">
              <p>
                With <strong>Device Alpha</strong> still isolated, click <strong>Add record</strong>{' '}
                again. <strong>Local records</strong> advances to <InlineCode>2</InlineCode> and{' '}
                <strong>Outbox</strong> becomes <InlineCode>1</InlineCode>, while{' '}
                <strong>Lab server records</strong> and <strong>Device Beta</strong> stay at{' '}
                <InlineCode>1</InlineCode>.
              </p>
              <p>
                If you try clicking <strong>Sync now</strong> while isolated, Device Studio displays
                an <strong>Action blocked</strong> alert explaining that transport is intentionally
                isolated (<InlineCode>DEV-020</InlineCode>).
              </p>
            </DocsStep>

            <DocsStep title="Inspect the pending operation">
              <p>
                Select <strong>Device Alpha</strong> to inspect its lifecycle dimensions in the{' '}
                <strong>Inspector</strong> panel (<InlineCode>Device ID</InlineCode>,{' '}
                <InlineCode>Incarnation ID</InlineCode>, <InlineCode>Registration</InlineCode>,{' '}
                <InlineCode>Runtime</InlineCode>, <InlineCode>Storage</InlineCode>,{' '}
                <InlineCode>Transport</InlineCode>, <InlineCode>Reachability</InlineCode>,{' '}
                <InlineCode>Synchronization</InlineCode>, <InlineCode>Consistency</InlineCode>) and
                switch to the <strong>Activity</strong> tab to see recent state transitions.
              </p>
              <p>
                To inspect full operation IDs, SHA-256 request fingerprints, and lost-response
                receipt replay, open{' '}
                <Link
                  to="/sync"
                  className="font-medium text-[var(--foreground)] underline underline-offset-4"
                >
                  Push Sync Studio
                </Link>{' '}
                (<InlineCode>/sync</InlineCode>) or{' '}
                <Link
                  to="/operations"
                  className="font-medium text-[var(--foreground)] underline underline-offset-4"
                >
                  Operation Studio
                </Link>{' '}
                (<InlineCode>/operations</InlineCode>).
              </p>
            </DocsStep>

            <DocsStep title="Reconnect and synchronize">
              <p>
                Click <strong>Enable transport</strong> on <strong>Device Alpha</strong> to restore
                connectivity (<InlineCode>transport: enabled</InlineCode>). Because synchronization
                in Device Studio is manual, restoring transport alone keeps the mutation in{' '}
                <strong>Outbox</strong> until you click <strong>Sync now</strong>.
              </p>
              <p>
                Click <strong>Sync now</strong> on <strong>Device Alpha</strong>, then click{' '}
                <strong>Sync now</strong> on <strong>Device Beta</strong> to reconcile its local
                count with the updated server state.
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
                  This walkthrough demonstrates manual push/reconciliation in an isolated in-memory
                  laboratory. It does not claim exactly-once network delivery, automatic conflict
                  resolution, or durability across browser reloads.
                </p>
              </DocsCallout>
            </DocsStep>

            <DocsStep title="Reset or clean up">
              <p>
                Laboratory state in <InlineCode>/devices</InlineCode> lives purely in browser memory
                for isolation. Reload the page to reset all virtual replicas back to their initial
                state. If you created a temporary cloud workspace such as{' '}
                <InlineCode>Quickstart Lab</InlineCode>, you can leave it isolated or manage it from
                its workspace settings (destructive deletion remains restricted to authorized
                owners).
              </p>
            </DocsStep>
          </DocsSteps>
        </section>

        <section className="min-w-0 space-y-3">
          <HeadingLink id="what-happened">What happened?</HeadingLink>
          <p>
            While <strong>Device Alpha</strong> had its transport gate isolated, local writes
            continued independently and incremented its pending <strong>Outbox</strong> without
            reaching the server or affecting <strong>Device Beta</strong>. Attempting to synchronize
            while isolated failed fast instead of silently dropping data.
          </p>
          <p>
            After restoring transport and manually triggering <strong>Sync now</strong>, queued
            operations drained to the lab server, advancing <strong>Lab server records</strong> and
            the replica <strong>Checkpoint</strong>. Re-syncing <strong>Device Beta</strong>{' '}
            reconciled its observed local record count with the updated server state.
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
