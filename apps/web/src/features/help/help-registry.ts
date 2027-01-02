import { HELP_CORE_ARTICLES } from './help-articles-core';
import { HELP_ENGINEERING_ARTICLES } from './help-articles-engineering';
import {
  HELP_APP_VERSION,
  HELP_CATEGORIES,
  HELP_ERROR_MAPPINGS,
  HELP_FAQS,
  HELP_GLOSSARY,
  HELP_RELEASE_NOTES,
} from './help-reference-data';
import type { HelpArticle, HelpCategoryId, HelpErrorMapping } from './help-types';

export {
  HELP_APP_VERSION,
  HELP_CATEGORIES,
  HELP_ERROR_MAPPINGS,
  HELP_FAQS,
  HELP_GLOSSARY,
  HELP_RELEASE_NOTES,
};

export const HELP_ARTICLES: readonly HelpArticle[] = [
  ...HELP_CORE_ARTICLES,
  ...HELP_ENGINEERING_ARTICLES,
];

const ARTICLE_BY_ID = new Map<string, HelpArticle>(HELP_ARTICLES.map((a) => [a.id, a]));
const ARTICLE_BY_SLUG = new Map<string, HelpArticle>(HELP_ARTICLES.map((a) => [a.slug, a]));

export function getHelpArticleById(idOrSlug: string | undefined): HelpArticle | undefined {
  if (!idOrSlug) return undefined;
  return ARTICLE_BY_ID.get(idOrSlug) ?? ARTICLE_BY_SLUG.get(idOrSlug);
}

export function getHelpArticlesByCategory(category: HelpCategoryId): readonly HelpArticle[] {
  return HELP_ARTICLES.filter((a) => a.category === category);
}

export function getPopularHelpArticles(): readonly HelpArticle[] {
  return HELP_ARTICLES.filter((a) => a.popular);
}

export function getAdjacentHelpArticles(articleId: string): {
  readonly previous: HelpArticle | null;
  readonly next: HelpArticle | null;
} {
  const idx = HELP_ARTICLES.findIndex((a) => a.id === articleId);
  if (idx === -1) return { previous: null, next: null };
  return {
    previous: idx > 0 ? (HELP_ARTICLES[idx - 1] ?? null) : null,
    next: idx < HELP_ARTICLES.length - 1 ? (HELP_ARTICLES[idx + 1] ?? null) : null,
  };
}

export function getHelpArticleForErrorCode(code: string): HelpErrorMapping | undefined {
  const normalized = code.trim().toUpperCase();
  return HELP_ERROR_MAPPINGS.find((m) => m.code.toUpperCase() === normalized);
}
