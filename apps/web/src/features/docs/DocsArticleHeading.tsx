import { Link } from 'react-router';
import type { DocsArticle } from './docs-registry';
export function DocsArticleHeading({
  article,
  home = '/docs',
  label = 'Docs',
  showDescription = true,
  heading,
}: {
  article: DocsArticle;
  home?: string;
  label?: string;
  showDescription?: boolean;
  heading?: string;
}) {
  return (
    <>
      <nav
        aria-label="Breadcrumb"
        className="flex flex-nowrap items-center gap-1.5 overflow-x-auto text-xs whitespace-nowrap text-[var(--foreground-muted)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <Link to={home} className="shrink-0 hover:text-[var(--foreground)]">
          {label}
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
        {heading ?? article.title}
      </h1>
      {showDescription && (
        <p className="max-w-2xl text-[0.9375rem] leading-relaxed text-[var(--foreground-muted)] sm:text-[1.0625rem]">
          {article.description}
        </p>
      )}
    </>
  );
}
