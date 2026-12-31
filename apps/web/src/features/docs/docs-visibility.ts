import type { DocsPageStatus } from './docs-types';

/**
 * Centralized documentation lifecycle visibility policy (Phase 00).
 * Development exposes the complete 12-category roadmap (including planned pages).
 * Production excludes draft/archived pages from default navigation, search, and pagination.
 */
export interface DocsVisibilityConfig {
  readonly showPlannedInSidebar: boolean;
  readonly includePlannedInSearch: boolean;
  readonly includePlannedInPagination: boolean;
  readonly noindexUnpublished: boolean;
}

const isProduction = import.meta.env?.MODE === 'production';

export const DOCS_VISIBILITY: DocsVisibilityConfig = {
  showPlannedInSidebar: true,
  includePlannedInSearch: !isProduction,
  includePlannedInPagination: !isProduction,
  noindexUnpublished: true,
};

export function isPageVisibleInSidebar(
  status: DocsPageStatus,
  config: DocsVisibilityConfig = DOCS_VISIBILITY,
): boolean {
  if (status === 'published') return true;
  if (status === 'planned') return config.showPlannedInSidebar;
  return false;
}

export function isPageVisibleInSearch(
  status: DocsPageStatus,
  config: DocsVisibilityConfig = DOCS_VISIBILITY,
): boolean {
  if (status === 'published') return true;
  if (status === 'planned') return config.includePlannedInSearch;
  return false;
}

export function isPageVisibleInPagination(
  status: DocsPageStatus,
  config: DocsVisibilityConfig = DOCS_VISIBILITY,
): boolean {
  if (status === 'published') return true;
  if (status === 'planned') return config.includePlannedInPagination;
  return false;
}
