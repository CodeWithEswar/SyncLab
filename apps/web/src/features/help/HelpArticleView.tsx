import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import {
  Alert,
  Badge,
  Button,
  Card,
  CodeBlock,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Icon,
  Kbd,
  cn,
} from '@synclab/ui';
import { FloatingMobileToc } from '../docs/FloatingMobileToc';
import {
  HELP_APP_VERSION,
  HELP_CATEGORIES,
  getAdjacentHelpArticles,
  getHelpArticleById,
} from './help-registry';
import type { HelpArticle } from './help-types';

export interface HelpArticleViewProps {
  readonly article: HelpArticle;
  readonly contextQuery: string;
  readonly onBack: () => void;
  readonly onOpenCategory: (categoryId: HelpArticle['category']) => void;
  readonly onSelectArticle: (articleId: string) => void;
}

export function HelpLinks() {
  return (
    <nav aria-label="Help resources" className="flex shrink-0 items-center gap-1 sm:gap-2">
      <Button asChild variant="ghost" className="min-h-9 px-2 sm:px-3">
        <Link to="/docs" title="Documentation">
          <Icon name="book" size={17} />
          <span className="sr-only @3xl/help:not-sr-only">Documentation</span>
        </Link>
      </Button>
      <Button asChild variant="ghost" className="min-h-9 px-2 sm:px-3">
        <Link to="/status" title="System status">
          <Icon name="activity" size={17} />
          <span className="sr-only @3xl/help:not-sr-only">System status</span>
        </Link>
      </Button>
    </nav>
  );
}

export function HelpArticleView({
  article,
  contextQuery,
  onBack,
  onOpenCategory,
  onSelectArticle,
}: HelpArticleViewProps) {
  const navigate = useNavigate();
  const { hash, search } = useLocation();
  const category = HELP_CATEGORIES.find((c) => c.id === article.category);
  const { previous, next } = getAdjacentHelpArticles(article.id);
  const [mobileTocOpen, setMobileTocOpen] = useState(false);
  const [activeSectionId, setActiveSectionId] = useState(article.sections[0]?.id ?? '');
  const title = useRef<HTMLHeadingElement>(null);
  const headings = article.sections.map((s) => ({ id: s.id, text: s.heading, level: 2 }));
  const hasToc = headings.length > 1;
  const routes = [...(article.relatedRoutes ?? [])];
  if (article.docsPath) routes.push({ label: 'Read the docs', path: article.docsPath });
  const [primary, ...more] = routes;
  const related = (article.relatedArticles ?? [])
    .map(getHelpArticleById)
    .filter((a): a is HelpArticle => a !== undefined && a.id !== previous?.id && a.id !== next?.id);
  const withContext = (path: string) => {
    if (!contextQuery || /^\/(docs|status|dev)(\/|$)/.test(path)) return path;
    return path + (path.includes('?') ? '&' : '?') + contextQuery;
  };

  useEffect(() => {
    const root = document.getElementById('main-content');
    if (!root) return;
    const sections = article.sections
      .map(({ id }) => document.getElementById(id))
      .filter((el): el is HTMLElement => !!el);
    const update = () => {
      const top = root.getBoundingClientRect().top + (window.innerWidth < 1280 ? 116 : 64);
      const current = sections.filter((el) => el.getBoundingClientRect().top <= top).at(-1);
      const atEnd =
        root.scrollTop > 0 && root.scrollTop + root.clientHeight >= root.scrollHeight - 2;
      const active = atEnd ? sections.at(-1) : (current ?? sections[0]);
      setActiveSectionId(active?.id ?? '');
    };
    const target = sections.find((el) => el.id === hash.slice(1));
    if (target) {
      target.scrollIntoView?.({ block: 'start' });
      target.focus({ preventScroll: true });
    } else {
      root.scrollTop = 0;
      title.current?.focus({ preventScroll: true });
    }
    update();
    root.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      root.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [article, hash]);

  const jump = (id: string) => {
    if (hash === '#' + id) {
      const target = document.getElementById(id);
      target?.scrollIntoView?.({ block: 'start' });
      target?.focus({ preventScroll: true });
    } else void navigate({ search, hash: '#' + id }, { replace: true, preventScrollReset: true });
  };

  return (
    <div className="min-w-0 [overflow-wrap:anywhere]">
      <div className="sticky top-0 z-[var(--z-sticky)] flex min-w-0 items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--background)] py-3 xl:static">
        <nav aria-label="Help breadcrumb" className="flex min-w-0 items-center gap-1 text-sm">
          <Button variant="ghost" className="shrink-0 px-1 font-bold" onClick={onBack}>
            <Icon name="arrowLeft" size={15} /> Help Center
          </Button>
          {category && (
            <>
              <Icon
                name="arrowRight"
                size={14}
                className="hidden shrink-0 text-[var(--foreground-muted)] @xl/help:block"
              />
              <Button
                variant="ghost"
                className="hidden px-2 text-[var(--foreground-muted)] @xl/help:inline-flex"
                onClick={() => onOpenCategory(category.id)}
              >
                {category.title}
              </Button>
            </>
          )}
        </nav>
        <div className="flex items-center gap-1 sm:gap-3">
          <HelpLinks />
          {hasToc && (
            <FloatingMobileToc
              inline
              headings={headings}
              activeHeadingId={activeSectionId}
              open={mobileTocOpen}
              onOpenChange={setMobileTocOpen}
              articleKey={article.id}
              onSelectHeading={jump}
            />
          )}
        </div>
      </div>
      <div
        className={cn(
          'grid min-w-0 gap-10 pt-6 sm:pt-9',
          hasToc && 'xl:grid-cols-[minmax(0,1fr)_15rem] xl:gap-14',
        )}
      >
        <article
          aria-labelledby="help-title"
          className="mx-auto w-full min-w-0 max-w-3xl space-y-8"
        >
          <header className="space-y-3 border-b border-[var(--border)] pb-6">
            {category && (
              <Button
                variant="link"
                className="text-sm text-[var(--foreground-muted)] @xl/help:hidden"
                onClick={() => onOpenCategory(category.id)}
              >
                {category.title}
                <Icon name="arrowRight" size={13} />
              </Button>
            )}
            {article.availability !== 'Available' || article.errorCodes?.length ? (
              <div className="flex flex-wrap gap-2">
                {article.availability !== 'Available' && (
                  <Badge tone="info">{article.availability}</Badge>
                )}
                {article.errorCodes?.map((code) => (
                  <Badge key={code} tone="warning" className="font-mono whitespace-normal">
                    {code}
                  </Badge>
                ))}
              </div>
            ) : null}
            <h1
              id="help-title"
              ref={title}
              tabIndex={-1}
              className="text-balance text-[clamp(1.625rem,3vw,2.25rem)] leading-tight font-bold tracking-tight text-[var(--foreground)] outline-none"
            >
              {article.title}
            </h1>
            <p className="max-w-[68ch] text-base leading-relaxed text-[var(--foreground-muted)] sm:text-lg">
              {article.description}
            </p>
            {primary && (
              <div className="flex flex-col gap-2 pt-2 @md/help:flex-row @md/help:flex-wrap">
                <Button asChild className="min-h-10 gap-2 px-5 font-bold">
                  <Link to={withContext(primary.path)}>
                    {/^(Open|View|Read) /.test(primary.label)
                      ? primary.label
                      : 'Open ' + primary.label}
                    <Icon name="arrowRight" size={16} className="shrink-0" />
                  </Link>
                </Button>
                {more.length === 1 && more[0] ? (
                  <Button
                    asChild
                    variant="secondary"
                    className="min-h-10 border border-[var(--border)] px-5 font-bold"
                  >
                    <Link to={withContext(more[0].path)}>{more[0].label}</Link>
                  </Button>
                ) : more.length > 1 ? (
                  <DropdownMenu modal={false}>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="secondary"
                        className="min-h-10 border border-[var(--border)] px-5 font-bold"
                      >
                        Related links
                        <Icon name="chevronDown" size={15} />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start" className="min-w-[13rem]">
                      {more.map((route) => (
                        <DropdownMenuItem
                          key={route.path}
                          onSelect={() => void navigate(withContext(route.path))}
                        >
                          <Icon
                            name={route.path.startsWith('/docs') ? 'book' : 'arrowRight'}
                            size={15}
                          />
                          {route.label}
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
                ) : null}
              </div>
            )}
          </header>
          {article.sections.map((section) => (
            <section
              key={section.id}
              id={section.id}
              tabIndex={-1}
              aria-labelledby={section.id + '-title'}
              className="scroll-mt-24 xl:scroll-mt-6 space-y-4 text-base leading-[1.7] text-[var(--foreground-secondary)] outline-none"
            >
              <h2
                id={section.id + '-title'}
                className="text-xl font-bold tracking-tight text-[var(--foreground)] sm:text-2xl"
              >
                {section.heading}
              </h2>
              {section.paragraphs.map((p) => (
                <p key={p} className="max-w-[72ch]">
                  {p}
                </p>
              ))}
              {section.steps?.length ? (
                <ol className="space-y-3">
                  {section.steps.map((step, i) => (
                    <li key={step} className="flex items-start gap-3">
                      <span
                        aria-hidden="true"
                        className="grid size-7 shrink-0 place-items-center rounded-full bg-[var(--selected-background)] text-sm font-bold text-[var(--interactive-foreground)]"
                      >
                        {i + 1}
                      </span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ol>
              ) : null}
              {section.terms && (
                <dl
                  className={
                    section.terms.some((term) => term.icon)
                      ? 'grid gap-3 @2xl/help:grid-cols-2'
                      : 'divide-y divide-[var(--border)]'
                  }
                >
                  {section.terms.map((term) => (
                    <div
                      key={term.label}
                      className={
                        term.icon
                          ? 'space-y-2 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-5'
                          : 'grid gap-1 py-3 first:pt-0 @2xl/help:grid-cols-[11rem_minmax(0,1fr)] sm:gap-4'
                      }
                    >
                      <dt className="flex items-start gap-2 font-bold text-[var(--foreground)]">
                        {term.icon && <Icon name={term.icon} size={20} className="mt-1" />}
                        {term.label}
                      </dt>
                      <dd>{term.description}</dd>
                    </div>
                  ))}
                </dl>
              )}
              {section.shortcuts && (
                <dl className="divide-y divide-[var(--border)] rounded-[var(--radius-card)] border border-[var(--border)] px-4">
                  {section.shortcuts.map(({ keys, action }) => (
                    <div
                      key={action}
                      className="grid items-center gap-2 py-3 text-sm @xl/help:grid-cols-[12rem_1fr]"
                    >
                      <dt className="flex flex-wrap gap-1">
                        {keys.map((key) => (
                          <Kbd key={key}>{key}</Kbd>
                        ))}
                      </dt>
                      <dd>{action}</dd>
                    </div>
                  ))}
                </dl>
              )}
              {section.bullets && section.bullets.length > 0 ? (
                <ul className="space-y-2 pl-5 list-disc">
                  {section.bullets.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              ) : null}
              {section.code ? (
                <CodeBlock
                  title={section.code.title}
                  language={section.code.language}
                  code={section.code.content}
                  allowCopy
                  allowWrapToggle
                />
              ) : null}
              {section.callout ? (
                <Alert
                  tone={section.callout.tone}
                  title={section.callout.title}
                  description={section.callout.description}
                />
              ) : null}
            </section>
          ))}
          {related.length > 0 ? (
            <Card className="space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
              <h2 className="text-sm font-bold text-[var(--foreground)]">Related guides</h2>
              <div className={cn('grid gap-2', related.length > 1 && 'sm:grid-cols-2')}>
                {related.map((rel) => (
                  <button
                    key={rel.id}
                    type="button"
                    onClick={() => onSelectArticle(rel.id)}
                    className="flex items-center justify-between gap-2 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/50 px-3.5 py-2.5 text-left text-sm font-bold text-[var(--foreground)] transition-colors hover:bg-[var(--surface-hover)]"
                  >
                    <span className="min-w-0">{rel.title}</span>
                    <Icon
                      name="arrowRight"
                      size={13}
                      className="shrink-0 text-[var(--foreground-muted)]"
                    />
                  </button>
                ))}
              </div>
            </Card>
          ) : null}

          <div className="grid gap-3 border-t border-[var(--border)] pt-5 sm:grid-cols-2">
            {previous ? (
              <button
                type="button"
                onClick={() => onSelectArticle(previous.id)}
                className="flex flex-col items-start gap-1 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] p-3.5 text-left transition-colors hover:bg-[var(--surface-hover)]"
              >
                <span className="text-sm text-[var(--foreground-muted)]">Previous</span>
                <span className="text-sm font-bold text-[var(--foreground)]">{previous.title}</span>
              </button>
            ) : (
              <div className="hidden sm:block" />
            )}
            {next ? (
              <button
                type="button"
                onClick={() => onSelectArticle(next.id)}
                className="flex flex-col items-end gap-1 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] p-3.5 text-right transition-colors hover:bg-[var(--surface-hover)]"
              >
                <span className="text-sm text-[var(--foreground-muted)]">Next</span>
                <span className="text-sm font-bold text-[var(--foreground)]">{next.title}</span>
              </button>
            ) : null}
          </div>

          <p className="text-sm text-[var(--foreground-muted)]">SyncLab v{HELP_APP_VERSION}</p>
        </article>
        {hasToc && (
          <aside aria-label="Table of contents" className="hidden min-w-0 xl:block">
            <nav
              aria-label="Article sections"
              className="scrollbar-premium sticky top-8 max-h-[calc(100dvh-11rem)] space-y-3 overflow-y-auto text-sm"
            >
              <p className="font-bold text-[var(--foreground)]">On this page</p>
              <ul className="border-l border-[var(--border)]">
                {article.sections.map((section) => {
                  const active = activeSectionId === section.id;
                  return (
                    <li key={section.id}>
                      <a
                        href={'#' + section.id}
                        aria-current={active ? 'location' : undefined}
                        onClick={(event) => {
                          if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
                            return;
                          event.preventDefault();
                          jump(section.id);
                        }}
                        className={cn(
                          'block -ml-px border-l-2 px-4 py-2 leading-relaxed transition-colors hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)]',
                          active
                            ? 'border-[var(--interactive-outline)] font-bold text-[var(--interactive-foreground)]'
                            : 'border-transparent text-[var(--foreground-muted)]',
                        )}
                      >
                        {section.heading}
                      </a>
                    </li>
                  );
                })}
              </ul>
            </nav>
          </aside>
        )}
      </div>
    </div>
  );
}
