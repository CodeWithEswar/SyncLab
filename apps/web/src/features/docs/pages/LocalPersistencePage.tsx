import { Link } from 'react-router';
import { SDK_VERSION } from '@synclab/sdk';
import {
  Accordion,
  CodeBlock,
  CodeWorkspace,
  Icon,
  InlineCode,
  TerminalBlock,
  useToast,
} from '@synclab/ui';
import { DOCS_CHANGELOG_URL, DOCS_GITHUB_REPO, getDocsNeighbors } from '../docs-registry';
import { DocsPagination } from '../DocsPagination';
import { DocsCallout } from '../mdx/DocsCallout';
import { DocsContent } from '../mdx/DocsContent';
import { DocsFile, DocsFileTree, DocsFolder } from '../mdx/DocsFileTree';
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

const PAGE_PATH = '/docs/concepts/local-persistence';

const PAGE_MARKDOWN = `# Local persistence

Local persistence retains application records, pending outbox operations, and pull checkpoints beyond a single in-memory operation using SQLite WASM/OPFS in browsers and Node SQLite (WAL) in server/test environments.
`;

const MEMORY_VS_PERSISTENT_ROWS = [
  {
    property: 'Lifetime',
    memory: 'Single tab / process execution',
    persistent: 'Survives reloads & restarts (subject to eviction)',
  },
  {
    property: 'Restart behavior',
    memory: 'Resets cleanly to empty or seed state',
    persistent: 'Reloads records, outbox, and checkpoints',
  },
  {
    property: 'Durability',
    memory: 'Ephemeral only',
    persistent: 'File-backed SQLite / OPFS pages',
  },
  {
    property: 'Failure modes',
    memory: 'Tab close / process exit loses state',
    persistent: 'Quota limits, corruption, schema mismatch',
  },
  {
    property: 'SyncLab usage',
    memory: 'Interactive web studios & explicit fallback',
    persistent: 'Browser opfs-sahpool & Node node-file adapters',
  },
] as const;

const STORAGE_TECH_ROWS = [
  {
    tech: 'In-memory (:memory:)',
    role: 'Isolated tests, sandboxes, explicit opt-in fallback',
    status: 'Implemented',
  },
  {
    tech: 'Browser SQLite WASM (opfs-sahpool)',
    role: 'Durable worker-isolated browser persistence without COOP/COEP',
    status: 'Implemented',
  },
  {
    tech: 'Node SQLite (node:sqlite WAL)',
    role: 'File-backed server/CLI/integration test durability',
    status: 'Implemented',
  },
  {
    tech: 'Browser localStorage / IndexedDB',
    role: 'General browser APIs (not SyncLab core storage engine)',
    status: 'Not core engine',
  },
] as const;

const RETAINED_DATA_ROWS = [
  {
    data: 'Application records',
    table: 'local_records',
    purpose: 'Active & tombstoned record payloads with local/server revisions.',
  },
  {
    data: 'Version history',
    table: 'local_record_versions',
    purpose: 'Per-record snapshots keyed by (record_id, local_revision).',
  },
  {
    data: 'Sequence counter',
    table: 'local_sequence_state',
    purpose: 'Monotonic local ordering counter for outgoing mutations.',
  },
  {
    data: 'Pending operations',
    table: 'local_outbox',
    purpose: 'Immutable envelopes, SHA-256 fingerprints, and delivery metadata.',
  },
  {
    data: 'Scope metadata',
    table: 'local_metadata',
    purpose: 'account_id, workspace_id, project_id, device_id, schema_version.',
  },
  {
    data: 'Applied migrations',
    table: 'local_migrations',
    purpose: 'Ordered idempotent schema migration ledger.',
  },
] as const;

const RECOVERY_ROWS = [
  {
    scenario: 'Browser reload / restart',
    behavior: 'opfs-sahpool reloads persisted tables; in-memory studio stores reset.',
  },
  {
    scenario: 'Interrupted local write',
    behavior: 'Single SQLite transaction rolls back incomplete record/version/outbox writes.',
  },
  {
    scenario: 'Lost acknowledgement',
    behavior: 'Outbox retains operationId as outcome_unknown until replay resolves receipt.',
  },
  {
    scenario: 'Schema version newer than binary',
    behavior: 'Throws SCHEMA_INCOMPATIBLE rather than mutating unknown tables.',
  },
  {
    scenario: 'Storage unavailable / OPFS missing',
    behavior: 'Throws PERSISTENCE_UNAVAILABLE unless allowMemoryFallback: true is explicitly set.',
  },
  {
    scenario: 'Database scope mismatch',
    behavior:
      'Regex + canonical root path checks reject mismatched IDs with DATABASE_SCOPE_MISMATCH.',
  },
] as const;

const BROWSER_OPEN_EXCERPT = `// Excerpt from packages/sqlite-adapter/src/browser/index.ts
export interface BrowserOpenOptions {
  readonly databaseId: string;
  /**
   * Explicitly opt into temporary in-memory mode when OPFS is unavailable.
   * Never silently downgrades durable opfs to memory (OFF-010, OFF-024).
   */
  readonly allowMemoryFallback: boolean;
}`;

const SOURCE_EXCERPT_FILES = [
  {
    path: 'packages/storage-contracts/src/local.ts',
    language: 'typescript',
    code: `export type PersistenceMode = 'opfs' | 'indexeddb' | 'memory' | 'node-file';

export type DatabaseLifecycleState =
  | 'uninitialized'
  | 'opening'
  | 'migrating'
  | 'ready'
  | 'closing'
  | 'closed'
  | 'recovering'
  | 'failed';`,
  },
  {
    path: 'packages/sqlite-adapter/src/migrations/registry.ts',
    language: 'typescript',
    code: `export const LOCAL_SCHEMA_VERSION = 20;

// Shared, ordered, idempotent local SQLite migrations executed inside
// single transactions by both Browser WASM and Node adapters (OFF-008).`,
  },
  {
    path: 'packages/sqlite-adapter/src/node/node-sqlite-adapter.ts',
    language: 'typescript',
    code: `export interface NodeSqliteAdapterOptions {
  readonly scope: LocalDatabaseScope;
  /** Explicit persistence mode: 'node-file' or 'memory'. Never silently downgraded. */
  readonly mode: 'node-file' | 'memory';
  /** Base directory for file-backed databases (required when mode === 'node-file'). */
  readonly rootDir?: string;
}`,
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
 * Source-verified Phase 02.03 article: Local persistence & durability.
 */
export function LocalPersistencePage() {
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
          <span className="shrink-0">Core concepts</span>
          <span aria-hidden="true" className="shrink-0">
            /
          </span>
          <span aria-current="page" className="shrink-0 font-medium text-[var(--foreground)]">
            Local persistence
          </span>
        </nav>

        <h1 className="text-[clamp(1.75rem,4vw,2.5rem)] leading-[1.12] font-bold tracking-[-0.03em] text-[var(--foreground)]">
          Local persistence
        </h1>
        <p className="max-w-2xl text-[0.9375rem] leading-relaxed text-[var(--foreground-muted)] sm:text-[1.0625rem]">
          Understand how SyncLab stores local application state, pending operations, and
          synchronization metadata with explicit durability boundaries.
        </p>

        <div className="flex flex-col pt-0.5 text-[0.8125rem] text-[var(--foreground-muted)] md:flex-row md:items-center md:justify-between md:gap-x-4">
          <div className="flex flex-nowrap items-center justify-between gap-2 overflow-x-auto pb-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:justify-start md:gap-1 md:pb-0">
            <a
              href={`${DOCS_GITHUB_REPO}/blob/main/packages/sqlite-adapter/src/browser/index.ts`}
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
            Local persistence retains records, pending outbox operations, and checkpoints beyond an
            individual in-memory call. Durability depends on the chosen storage adapter, transaction
            boundaries, and environment constraints — never assume an in-memory sandbox persists
            across reloads.
          </p>
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="memory-vs-persistent">In-memory vs. persistent storage</Heading>
          <MdxTable aria-label="In-memory vs persistent storage comparison">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Property</MdxTH>
                <MdxTH>In-memory</MdxTH>
                <MdxTH>Persistent SQLite</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {MEMORY_VS_PERSISTENT_ROWS.map((row) => (
                <MdxTR key={row.property}>
                  <MdxTD className="text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.property}
                  </MdxTD>
                  <MdxTD className="text-xs">{row.memory}</MdxTD>
                  <MdxTD className="text-xs">{row.persistent}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="storage-technologies">Storage technologies</Heading>
          <MdxTable aria-label="Local storage technologies in SyncLab">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Technology</MdxTH>
                <MdxTH>Role</MdxTH>
                <MdxTH>Status</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {STORAGE_TECH_ROWS.map((row) => (
                <MdxTR key={row.tech}>
                  <MdxTD className="text-xs font-medium text-[var(--foreground)]">{row.tech}</MdxTD>
                  <MdxTD className="text-xs">{row.role}</MdxTD>
                  <MdxTD className="text-xs whitespace-nowrap">{row.status}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="retained-data">What SyncLab persists locally</Heading>
          <p>
            Both browser and Node SQLite adapters apply the same ordered migrations up to{' '}
            <InlineCode>LOCAL_SCHEMA_VERSION = 20</InlineCode>:
          </p>
          <MdxTable aria-label="Local SQLite persisted tables">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Information</MdxTH>
                <MdxTH>Table</MdxTH>
                <MdxTH>Responsibility</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {RETAINED_DATA_ROWS.map((row) => (
                <MdxTR key={row.table}>
                  <MdxTD className="text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.data}
                  </MdxTD>
                  <MdxTD className="font-mono text-xs whitespace-nowrap">{row.table}</MdxTD>
                  <MdxTD className="text-xs">{row.purpose}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
        </section>

        <section className="min-w-0 space-y-4">
          <Heading id="initialization-lifecycle">Initialization and migration sequence</Heading>
          <CodeBlock
            code={BROWSER_OPEN_EXCERPT}
            language="typescript"
            filename="packages/sqlite-adapter/src/browser/index.ts"
            showLineNumbers
          />
          <DocsSteps>
            <DocsStep title="Validate derived database scope">
              Verify <InlineCode>databaseId</InlineCode> matches{' '}
              <InlineCode>synclab-(acct|guest)-&lt;16-hex&gt;</InlineCode>; Node file mode also
              verifies canonical path containment.
            </DocsStep>
            <DocsStep title="Open SQLite VFS or reject explicitly">
              Install <InlineCode>opfs-sahpool</InlineCode> in browsers (or open WAL file in Node).
              Never silently downgrade durable storage to memory.
            </DocsStep>
            <DocsStep title="Enable foreign keys & inspect user_version">
              Execute <InlineCode>PRAGMA foreign_keys = ON;</InlineCode> and compare{' '}
              <InlineCode>PRAGMA user_version</InlineCode> against{' '}
              <InlineCode>LOCAL_SCHEMA_VERSION</InlineCode>.
            </DocsStep>
            <DocsStep title="Run ordered transactional migrations">
              Each pending migration in <InlineCode>LOCAL_MIGRATIONS</InlineCode> runs inside{' '}
              <InlineCode>BEGIN IMMEDIATE … COMMIT</InlineCode> with automatic rollback on failure.
            </DocsStep>
          </DocsSteps>
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="transaction-boundaries">Atomic transaction boundaries</Heading>
          <p>
            Separating a record write from its outbox insert creates split-brain local state if the
            tab crashes in between. SyncLab writes <InlineCode>local_records</InlineCode>,{' '}
            <InlineCode>local_record_versions</InlineCode>, and{' '}
            <InlineCode>local_outbox</InlineCode> atomically inside one SQLite transaction — while
            prohibiting network I/O inside database transactions (<InlineCode>PUSH-021</InlineCode>
            ).
          </p>
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="recovery-and-failures">Recovery and storage failure handling</Heading>
          <MdxTable aria-label="Persistence failure and recovery behavior">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Scenario</MdxTH>
                <MdxTH>Verified behavior</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {RECOVERY_ROWS.map((row) => (
                <MdxTR key={row.scenario}>
                  <MdxTD className="text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.scenario}
                  </MdxTD>
                  <MdxTD className="text-xs">{row.behavior}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
          <Accordion title="Local storage security and scope isolation">
            Browser storage does not provide an independent authorization boundary. SyncLab isolates
            local databases by account/guest scope using derived identifiers, supports opt-in
            passphrase-protected AES-256-GCM payload encryption for{' '}
            <InlineCode>local_records</InlineCode>, <InlineCode>local_record_versions</InlineCode>,
            and <InlineCode>local_outbox</InlineCode> (with SQLite file headers, table names, row
            counts, and timestamps remaining unencrypted), never stores service-role credentials
            client-side, and always enforces PostgreSQL RLS when synchronizing.
          </Accordion>
        </section>

        <section className="min-w-0 space-y-4">
          <Heading id="implementation">Implementation modules</Heading>
          <DocsFileTree>
            <DocsFolder name="packages/sqlite-adapter/src" defaultOpen>
              <DocsFile name="browser/index.ts" highlight />
              <DocsFile name="browser/capabilities.ts" />
              <DocsFile name="coordination/web-locks.ts" />
              <DocsFile name="migrations/registry.ts" highlight />
              <DocsFile name="node/node-sqlite-adapter.ts" />
              <DocsFile name="worker/supervisor.ts" />
            </DocsFolder>
            <DocsFolder name="packages/storage-contracts/src">
              <DocsFile name="local.ts" />
              <DocsFile name="index.ts" />
            </DocsFolder>
          </DocsFileTree>

          <CodeWorkspace
            title="Storage contracts & migrations"
            files={[...SOURCE_EXCERPT_FILES]}
            defaultFile="packages/storage-contracts/src/local.ts"
            maxHeight={240}
          />

          <TerminalBlock
            title="Run SQLite adapter integration tests"
            command="pnpm --filter @synclab/sqlite-adapter test"
            illustrative={false}
          />
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="guarantees-and-limitations">Guarantees and limitations</Heading>
          <DocsCallout type="important" title="Durability boundaries">
            <p>
              Persistent browser storage is not permanent: users or browsers may clear or evict OPFS
              data. Local writes never prove remote durability, opt-in AES-256-GCM encryption
              protects payload columns only (not full-file SQLCipher metadata), and in-memory studio
              state always resets on reload.
            </p>
          </DocsCallout>
        </section>

        <section className="min-w-0 space-y-4">
          <Heading id="next-steps">Next steps</Heading>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <DocsLinkCard
              title="Operation lifecycle"
              description="Creation, validation, transitions, and finalization."
              href="/docs/concepts/operation-lifecycle"
              icon="workflow"
            />
            <DocsLinkCard
              title="Offline synchronization"
              description="Push/pull exchange, receipts, and checkpoint recovery."
              href="/docs/concepts/synchronization"
              icon="syncArrows"
            />
            <DocsLinkCard
              title="Security overview"
              description="Authentication, RLS, and workspace isolation."
              href="/docs/security/guarantees"
              icon="shield"
            />
            <DocsLinkCard
              title="Guarantees & limits"
              description="Verified guarantees and explicit non-claims."
              href="/docs/reliability/guarantees-and-limits"
              icon="alert"
            />
          </div>
        </section>
      </DocsContent>

      <DocsPagination prev={prev} next={next} />
    </article>
  );
}
