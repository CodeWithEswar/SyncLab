import { lazy, Suspense } from 'react';
import { Link, useParams } from 'react-router';
import { SDK_PACKAGE } from '@synclab/sdk';
import { Button, CopyableValue, Icon, InlineCode, SystemLoadingState } from '@synclab/ui';
import { DocsContent } from '../docs/mdx/DocsContent';
import { DocsLayout } from '../docs/DocsLayout';
import { DocsPagination } from '../docs/DocsPagination';
import { useLab } from './Playground';
import { Reference } from './Reference';
import { TraditionalVsOfflineComparison } from './SdkConceptWidgets';
import { groups, pages, search } from './registry';
import heroIllustrationUrl from './assets/sdk-hero-illustration.webp';
import './sdk.css';

const Architecture = lazy(() => import('./Architecture'));

function PackageArt() {
  return (
    <img
      src={heroIllustrationUrl}
      alt=""
      aria-hidden="true"
      width={640}
      height={640}
      loading="eager"
      decoding="async"
      className="sdk-art aspect-square h-auto shrink-0 select-none object-contain"
    />
  );
}

export default function SdkExplorerPage({ embedded = false }: { embedded?: boolean }) {
  const { section } = useParams();
  const session = useLab();
  const article = pages.find((p) => p.id === (section ?? 'overview'));
  if (!article) return <Link to="/sdk">Return to SDK Explorer</Link>;
  const index = pages.indexOf(article);
  const overview = article.id === 'overview';

  const body = (
    <article className="sdk-page" data-page={article.id}>
      <header className={overview ? 'sdk-hero sdk-hero-overview' : 'sdk-hero'}>
        {overview && (
          <div className="sdk-hero-dots-wrap" aria-hidden="true">
            <div className="sdk-hero-dots-base" />
            <div className="sdk-hero-dots-aura">
              <div className="sdk-hero-aura-orb" />
              <div className="sdk-hero-aura-orb-secondary" />
            </div>
            <div className="sdk-hero-glow" />
          </div>
        )}
        <div className="relative z-[1] w-full min-w-0 flex-1 space-y-3">
          <div className="sdk-meta">
            <Icon name="package" size={18} />
            <CopyableValue label="Copy package name" value={SDK_PACKAGE.name} />
            <span className="whitespace-nowrap">v{SDK_PACKAGE.version}</span>
            <span className="whitespace-nowrap text-[var(--foreground-muted)]">
              {SDK_PACKAGE.private ? '· Private prerelease' : '· Registry'}
            </span>
          </div>
          <h1 className={overview ? 'text-balance sm:max-w-[18ch]' : undefined}>
            {overview ? 'Build applications that work beyond the network.' : article.title}
          </h1>
          <p className="max-w-[58ch]">
            {overview
              ? 'SyncLab is a TypeScript-first SDK for offline-first data storage, reliable synchronization, and explicit recovery behavior.'
              : article.description}
          </p>
          {overview && (
            <div className="sdk-links">
              <Button
                asChild
                className="shrink-0 gap-1.5 whitespace-nowrap px-3.5 text-xs sm:px-5 sm:text-sm"
              >
                <Link to="/sdk/installation">
                  Get started <Icon name="arrowRight" size={15} />
                </Link>
              </Button>
              <Button
                asChild
                variant="ghost"
                className="shrink-0 gap-1.5 whitespace-nowrap px-2.5 text-xs sm:px-4 sm:text-sm"
              >
                <Link to="/sdk/api">
                  <Icon name="book" size={14} />
                  API reference
                </Link>
              </Button>
            </div>
          )}
        </div>
        {overview && <PackageArt />}
      </header>

      {overview ? (
        <div className="sdk-content">
          <DocsContent>
            <h2 id="what-is-synclab">What is SyncLab?</h2>
            <p>
              SyncLab provides the infrastructure needed to manage local application data and
              synchronize changes across distributed environments. Instead of requiring every user
              action to wait for a remote server, an offline-first application performs supported
              operations against local storage.
            </p>
            <p>
              SyncLab coordinates these local changes, tracks pending operations, and manages their
              synchronization through a configured transport — letting you focus on application
              behavior rather than building sync primitives from scratch.
            </p>

            <h2 id="why-offline-first">Why offline-first?</h2>
            <p>
              Server-dependent applications typically require an active connection to complete a
              write. When the network drops, users may be unable to save a record, submit an update,
              or continue working.
            </p>
            <p>
              With an offline-first architecture, supported changes commit locally and synchronize
              later. Using a durable storage adapter, pending operations survive application
              restarts, while the authoritative server remains responsible for validation and
              application constraints.
            </p>
          </DocsContent>

          <TraditionalVsOfflineComparison />

          <DocsContent>
            <h2 id="how-synclab-works">How SyncLab works</h2>
            <p>
              When your application creates or updates a record, SyncLab processes the mutation
              through the configured storage adapter. With a transactional adapter, the record and
              its corresponding outbox operation commit together in one atomic step.
            </p>
            <p>
              When connectivity is available, the synchronization engine submits eligible operations
              to the server. The server validates the request, applies its authoritative effect, and
              returns a receipt. SyncLab records the acknowledgement locally, and other authorized
              replicas retrieve committed changes via incremental pulls.
            </p>
          </DocsContent>

          <Suspense fallback={<SystemLoadingState label="Loading architecture…" compact />}>
            <Architecture events={session.view.events} durable={session.mode === 'opfs'} />
          </Suspense>

          <DocsContent>
            <h2 id="what-you-can-build">What can you build?</h2>
            <p>
              SyncLab is designed for applications that must remain usable during unreliable
              connectivity:
            </p>
            <ul>
              <li>Field data collection and inspection apps</li>
              <li>Inventory and warehouse management</li>
              <li>Reporting and checklist workflows</li>
              <li>Personal productivity and note-taking tools</li>
              <li>Distributed applications operating in low-connectivity environments</li>
            </ul>
            <p>
              Domain-specific invariants, authorization rules, and transactional constraints must
              still be enforced by your application and authoritative backend.
            </p>

            <h2 id="capabilities">What SyncLab provides</h2>
            <p>
              Verified inside the <InlineCode>{SDK_PACKAGE.name}</InlineCode> client runtime:
            </p>
            <ul>
              <li>Storage adapters (in-memory for tests, Node.js SQLite, browser OPFS lab)</li>
              <li>Atomic local mutations paired with a bounded persistent outbox queue</li>
              <li>Push and pull synchronization with numeric sequence checkpoints</li>
              <li>Stable operation identities, SHA-256 fingerprints, and receipt reconciliation</li>
              <li>Full-jitter retry backoff, Retry-After support, and per-client circuit breaker</li>
              <li>Explicit manual conflict detection and resolution APIs</li>
              <li>13-state client lifecycle, typed event subscriptions, and redacted error codes</li>
            </ul>
            <p>
              Additional distributed systems algorithms — Lamport, Vector, and Hybrid Logical Clocks,
              Merkle radix trees, and six CRDT types — live in <InlineCode>@synclab/algorithms</InlineCode> and
              SyncLab&apos;s standalone interactive studios rather than durable SDK client storage.
            </p>

            <h2 id="availability">Current availability</h2>
            <p>
              <code className="font-mono font-bold text-[var(--interactive-foreground)]">
                {SDK_PACKAGE.name}@{SDK_PACKAGE.version}
              </code>{' '}
              is a <strong>private prerelease</strong> (<code>private: true</code>) and is not
              published to the public npm registry. Install it inside this workspace or via local
              tarballs. Local SQLite files are not encrypted at rest by default. See the{' '}
              <Link to="/sdk/readiness">release readiness report</Link> for full verification
              evidence and remaining limits.
            </p>

            <h2 id="next-steps">Next steps</h2>
          </DocsContent>
          <ul className="m-0 list-none space-y-3 p-0 text-sm">
            {[
              { to: '/sdk/installation', title: 'Installation', desc: 'Prepare your environment and choose a storage adapter.' },
              { to: '/sdk/quick-start', title: 'Quick start', desc: 'Build and run your first offline-first example.' },
              { to: '/sdk/concepts', title: 'Core concepts', desc: 'Understand the engineering behind synchronization.' },
              { to: '/sdk/presentation', title: 'Guided tour', desc: 'Step through a 10-slide overview with speaker notes.' },
            ].map((item) => (
              <li key={item.to} className="min-w-0 leading-relaxed">
                <Link
                  to={item.to}
                  className="inline border-b-2 border-[var(--border-strong)] pb-0.5 font-semibold text-[var(--foreground)] transition-colors hover:border-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
                >
                  {item.title}
                </Link>
                <span className="text-[var(--foreground-muted)]"> — {item.desc}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="sdk-content">
          <Reference key={article.id} id={article.id} session={session} />
        </div>
      )}

      <DocsPagination prev={pages[index - 1] ?? null} next={pages[index + 1] ?? null} />
    </article>
  );

  return embedded ? (
    <div className="mx-auto max-w-5xl p-4 sm:p-8">{body}</div>
  ) : (
    <DocsLayout
      collection={{ label: 'SDK Explorer', home: '/sdk', article, groups, search, children: body }}
    />
  );
}
