import { Link, Navigate, useLocation } from 'react-router';
import { SDK_VERSION } from '@synclab/sdk';
import { Badge, CodeBlock, Icon, useToast } from '@synclab/ui';
import {
  articleToMarkdown,
  DOCS_CHANGELOG_URL,
  DOCS_GITHUB_REPO,
  findDocsPageByPath,
  getDocsBadgeMeta,
  getDocsNeighbors,
  resolveDocsAlias,
} from './docs-registry';
import { DocsNotFoundPage } from './DocsNotFoundPage';
import { DocsPagination } from './DocsPagination';
import { DocsPlannedPage } from './DocsPlannedPage';
import { DocsInteractivePlayground } from './DocsPlaygrounds';
import { DocsReferenceTable } from './DocsReferenceTables';
import { DocsContent } from './mdx/DocsContent';
import { ConflictResolutionPage } from './pages/ConflictResolutionPage';
import { ConsistencyModelsPage } from './pages/ConsistencyModelsPage';
import { FirstSimulationPage } from './pages/FirstSimulationPage';
import { IdempotencyPage } from './pages/IdempotencyPage';
import { InstallationPage } from './pages/InstallationPage';
import { LocalPersistencePage } from './pages/LocalPersistencePage';
import { NetworkFailuresPage } from './pages/NetworkFailuresPage';
import { OfflineFirstPage } from './pages/OfflineFirstPage';
import { OfflineSynchronizationPage } from './pages/OfflineSynchronizationPage';
import { OperationLifecyclePage } from './pages/OperationLifecyclePage';
import { OperationQueuesPage } from './pages/OperationQueuesPage';
import { ProjectStructurePage } from './pages/ProjectStructurePage';
import { PushPullSyncPage } from './pages/PushPullSyncPage';
import { ReplicaConvergencePage } from './pages/ReplicaConvergencePage';
import { QuickstartPage } from './pages/QuickstartPage';

/**
 * Shared documentation article renderer.
 * Resolves route aliases, renders DocsNotFoundPage for unknown URLs,
 * DocsPlannedPage for planned topics, and full content for published articles.
 */
export default function DocsArticleView() {
  const { pathname, hash } = useLocation();
  const { notify } = useToast();

  const aliasTarget = resolveDocsAlias(pathname);
  if (aliasTarget) {
    return <Navigate to={`${aliasTarget}${hash}`} replace />;
  }

  const article = findDocsPageByPath(pathname);
  if (!article) {
    return <DocsNotFoundPage />;
  }

  if (article.status === 'planned') {
    return <DocsPlannedPage page={article} />;
  }

  if (article.id === 'quickstart') {
    return <QuickstartPage />;
  }

  if (article.id === 'installation') {
    return <InstallationPage />;
  }

  if (article.id === 'project-structure') {
    return <ProjectStructurePage />;
  }

  if (article.id === 'first-simulation') {
    return <FirstSimulationPage />;
  }

  if (article.id === 'offline-first') {
    return <OfflineFirstPage />;
  }

  if (article.id === 'offline-synchronization') {
    return <OfflineSynchronizationPage />;
  }

  if (article.id === 'local-persistence') {
    return <LocalPersistencePage />;
  }

  if (article.id === 'operation-lifecycle') {
    return <OperationLifecyclePage />;
  }

  if (article.id === 'operation-queues') {
    return <OperationQueuesPage />;
  }

  if (article.id === 'push-pull-sync') {
    return <PushPullSyncPage />;
  }

  if (article.id === 'conflict-resolution') {
    return <ConflictResolutionPage />;
  }

  if (article.id === 'idempotency') {
    return <IdempotencyPage />;
  }

  if (article.id === 'replica-convergence') {
    return <ReplicaConvergencePage />;
  }

  if (article.id === 'consistency-models') {
    return <ConsistencyModelsPage />;
  }

  if (article.id === 'network-failures') {
    return <NetworkFailuresPage />;
  }

  const { prev, next } = getDocsNeighbors(pathname);

  const handleCopyMarkdown = () => {
    const md = articleToMarkdown(article);
    void navigator.clipboard
      ?.writeText(md)
      .then(() => {
        notify({ id: 'docs-copied', title: 'Copied article as Markdown', variant: 'success' });
      })
      .catch(() => {
        notify({ id: 'docs-copy-fail', title: 'Clipboard unavailable', variant: 'warning' });
      });
  };

  return (
    <article className="docs-article min-w-0 max-w-full space-y-6">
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
          <span className="shrink-0">{article.category}</span>
          <span aria-hidden="true" className="shrink-0">
            /
          </span>
          <span aria-current="page" className="shrink-0 font-medium text-[var(--foreground)]">
            {article.title}
          </span>
        </nav>

        <h1 className="text-[clamp(1.75rem,4vw,2.5rem)] leading-[1.12] font-bold tracking-[-0.03em] text-[var(--foreground)]">
          {article.title}
        </h1>
        <p className="max-w-2xl text-[0.9375rem] leading-relaxed text-[var(--foreground-muted)] sm:text-[1.0625rem]">
          {article.description}
        </p>

        {article.badges.length > 0 ? (
          <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {article.badges.map((badge) => {
              const meta = getDocsBadgeMeta(badge);
              return (
                <Badge
                  key={badge}
                  tone={meta.tone}
                  icon={meta.icon}
                  className="shrink-0 font-semibold whitespace-nowrap"
                >
                  {badge}
                </Badge>
              );
            })}
          </div>
        ) : null}

        <div className="flex flex-col pt-0.5 text-[0.8125rem] text-[var(--foreground-muted)] md:flex-row md:items-center md:justify-between md:gap-x-4">
          <div className="flex flex-nowrap items-center justify-between gap-2 overflow-x-auto pb-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:justify-start md:gap-1 md:pb-0">
            {article.sourceFile ? (
              <a
                href={`${DOCS_GITHUB_REPO}/blob/main/${article.sourceFile}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-[var(--radius-button)] px-2 font-medium whitespace-nowrap transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
              >
                <Icon name="github" size={14} />
                <span>View source</span>
              </a>
            ) : (
              <span aria-hidden="true" className="md:hidden" />
            )}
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

      <DocsContent className="space-y-8">
        {article.content.map((section) => (
          <section key={section.id} className="min-w-0 space-y-3">
            <h2
              id={section.id}
              className="min-w-0 text-[clamp(1.375rem,2.5vw,1.75rem)] leading-tight font-bold tracking-[-0.02em] text-[var(--foreground)]"
            >
              {section.heading}
            </h2>
            {section.body.map((paragraph, i) => (
              <p key={i}>{paragraph}</p>
            ))}
            {section.bullets ? (
              <ul>
                {section.bullets.map((bullet, i) => (
                  <li key={i}>{bullet}</li>
                ))}
              </ul>
            ) : null}
            {section.code ? (
              <CodeBlock
                code={section.code.code}
                language={section.code.language}
                filename={section.code.filename}
                showLineNumbers={false}
                allowWrapToggle
                allowExpand
              />
            ) : null}
            {section.interactive ? <DocsInteractivePlayground kind={section.interactive} /> : null}
            {section.table ? <DocsReferenceTable kind={section.table} /> : null}
          </section>
        ))}
      </DocsContent>

      <DocsPagination prev={prev} next={next} />
    </article>
  );
}
