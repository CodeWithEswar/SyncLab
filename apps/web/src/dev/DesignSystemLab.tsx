import { Suspense, useMemo, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { SystemLoadingState } from '@synclab/ui';
import { DocsLayout } from '../features/docs/DocsLayout';
import { DocsContent } from '../features/docs/mdx/DocsContent';
import { DocsArticleHeading } from '../features/docs/DocsArticleHeading';
import { DocsPagination } from '../features/docs/DocsPagination';
import { docsMdxComponents as M } from '../features/docs/mdx/mdx-components';
import { slugifyHeading } from '../features/docs/mdx/docs-utils';
import { articles, base, groups, search, type Article, byId } from './design-system/registry';
import { ComponentPreview, PreviewBoundary } from './design-system/ComponentPreview';
import {
  PropsTable,
  Imports,
  Variants,
  Usage,
  Links,
  Related,
  Inventory,
  Exports,
} from './design-system/Reference';
import {
  Tokens,
  TypeScale,
  Spacing,
  Breakpoints,
  IconGallery,
  StatusMap,
} from './design-system/Foundations';
import './design-system/portal.css';

function heading(Tag: typeof M.h2) {
  return function Anchor({ children }: { children: ReactNode }) {
    const id = slugifyHeading(String(children));
    return (
      <Tag id={id}>
        <Link to={'#' + id}>{children}</Link>
      </Tag>
    );
  };
}
function content(article: Article) {
  const { entry } = article;
  return {
    ...M,
    h1: () => (
      <DocsArticleHeading
        home={base}
        label="Design System"
        showDescription={false}
        heading={entry.title}
        article={article}
      />
    ),
    h2: heading(M.h2),
    h3: heading(M.h3),
    Playground: () => <ComponentPreview entry={entry} />,
    PropsTable: () => <PropsTable entry={entry} />,
    Imports: () => <Imports entry={entry} />,
    Variants: () => <Variants entry={entry} />,
    Usage: () => <Usage entry={entry} />,
    Related: () => <Related entry={entry} />,
    Links,
    Inventory,
    Exports,
    Tokens,
    TypeScale,
    Spacing,
    Breakpoints,
    IconGallery,
    StatusMap,
  };
}
export default function DesignSystemLab() {
  const { pathname } = useLocation();
  const index = articles.findIndex((page) => page.path === pathname.replace(/\/$/, ''));
  const article = articles[index] ?? byId.get('introduction');
  const components = useMemo(() => article && content(article), [article]);
  if (!article || !components) throw new Error('Design System introduction is missing');
  const { Body } = article;
  return (
    <DocsLayout
      collection={{
        groups,
        search,
        article,
        children:
          index < 0 ? (
            <section>
              <h1>Article not found</h1>
              <Link to={base}>Design System</Link>
            </section>
          ) : (
            <article key={article.id} className="docs-article min-w-0 space-y-8">
              <PreviewBoundary>
                <Suspense fallback={<SystemLoadingState label="Loading component…" />}>
                  <DocsContent>
                    <Body components={components} />
                  </DocsContent>
                </Suspense>
              </PreviewBoundary>
              <DocsPagination
                prev={articles[index - 1] ?? null}
                next={articles[index + 1] ?? null}
              />
            </article>
          ),
      }}
    />
  );
}
