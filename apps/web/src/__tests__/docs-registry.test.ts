import { describe, expect, it } from 'vitest';
import {
  buildPublicDocsSearchIndex,
  DOCS_GROUPS,
  DOCS_PAGES,
  DOCS_ROUTE_ALIASES,
  findDocsPageByPath,
  getDocsCoverageSummary,
  getDocsNeighbors,
  getRelatedPublishedPages,
  resolveDocsAlias,
  validateDocsRegistry,
} from '../features/docs/docs-registry';

describe('SyncLab Docs Phase 00 — Master Navigation Registry', () => {
  it('passes all registry integrity checks with zero issues', () => {
    expect(validateDocsRegistry()).toEqual([]);
  });

  it('registers all 12 categories and 110 reconciled destinations accurately', () => {
    const summary = getDocsCoverageSummary();
    expect(DOCS_GROUPS).toHaveLength(12);
    expect(summary.totalCategories).toBe(12);
    expect(summary.totalDestinations).toBe(110);
    expect(summary.internalPages).toBe(107);
    expect(summary.externalLinks).toBe(3);
    expect(summary.published).toBe(27);
    expect(summary.planned).toBe(80);
    expect(summary.draft).toBe(0);
    expect(summary.archived).toBe(0);
  });

  it('resolves aliases and returns null for unknown /docs/* routes', () => {
    expect(resolveDocsAlias('/docs/getting-started/quick-start')).toBe(
      '/docs/getting-started/quickstart',
    );
    expect(resolveDocsAlias('/docs/sdk')).toBe('/docs/sdk/typescript-sdk');
    expect(resolveDocsAlias('/docs/algorithms')).toBe('/docs/algorithms/lamport-clocks');
    expect(findDocsPageByPath('/docs/nonexistent/route')).toBeNull();
    expect(DOCS_ROUTE_ALIASES.length).toBeGreaterThanOrEqual(6);
  });

  it('filters search and pagination according to visibility configuration', () => {
    const prodSearch = buildPublicDocsSearchIndex({
      showPlannedInSidebar: true,
      includePlannedInSearch: false,
      includePlannedInPagination: false,
      noindexUnpublished: true,
    });
    expect(prodSearch.every((e) => e.status === 'published')).toBe(true);

    const devSearch = buildPublicDocsSearchIndex({
      showPlannedInSidebar: true,
      includePlannedInSearch: true,
      includePlannedInPagination: true,
      noindexUnpublished: true,
    });
    expect(devSearch.some((e) => e.status === 'planned')).toBe(true);

    const prodNeighbors = getDocsNeighbors('/docs/getting-started/first-simulation', {
      showPlannedInSidebar: true,
      includePlannedInSearch: false,
      includePlannedInPagination: false,
      noindexUnpublished: true,
    });
    expect(prodNeighbors.next?.id).toBe('offline-first');

    const devNeighbors = getDocsNeighbors('/docs/getting-started/first-simulation', {
      showPlannedInSidebar: true,
      includePlannedInSearch: true,
      includePlannedInPagination: true,
      noindexUnpublished: true,
    });
    expect(devNeighbors.next?.id).toBe('offline-first');

    const offlineFirstNeighbors = getDocsNeighbors('/docs/concepts/offline-first', {
      showPlannedInSidebar: true,
      includePlannedInSearch: false,
      includePlannedInPagination: false,
      noindexUnpublished: true,
    });
    expect(offlineFirstNeighbors.prev?.id).toBe('first-simulation');
    expect(offlineFirstNeighbors.next?.id).toBe('offline-synchronization');

    const opLifecycleNeighbors = getDocsNeighbors('/docs/concepts/operation-lifecycle', {
      showPlannedInSidebar: true,
      includePlannedInSearch: true,
      includePlannedInPagination: true,
      noindexUnpublished: true,
    });
    expect(opLifecycleNeighbors.prev?.id).toBe('local-persistence');
    expect(opLifecycleNeighbors.next?.id).toBe('operation-queues');

    const conflictNeighbors = getDocsNeighbors('/docs/concepts/conflict-resolution', {
      showPlannedInSidebar: true,
      includePlannedInSearch: false,
      includePlannedInPagination: false,
      noindexUnpublished: true,
    });
    expect(conflictNeighbors.prev?.id).toBe('push-pull-sync');
    expect(conflictNeighbors.next?.id).toBe('idempotency');

    const consistencyNeighbors = getDocsNeighbors('/docs/concepts/consistency-models', {
      showPlannedInSidebar: true,
      includePlannedInSearch: true,
      includePlannedInPagination: true,
      noindexUnpublished: true,
    });
    expect(consistencyNeighbors.prev?.id).toBe('replica-convergence');
    expect(consistencyNeighbors.next?.id).toBe('network-failures');

    const networkFailuresNeighbors = getDocsNeighbors('/docs/concepts/network-failures', {
      showPlannedInSidebar: true,
      includePlannedInSearch: true,
      includePlannedInPagination: true,
      noindexUnpublished: true,
    });
    expect(networkFailuresNeighbors.prev?.id).toBe('consistency-models');
    expect(networkFailuresNeighbors.next?.id).toBe('system-overview');
  });

  it('returns only published related pages for planned topics', () => {
    const planned = findDocsPageByPath('/docs/architecture/system-overview');
    expect(planned).not.toBeNull();
    if (!planned) return;
    const related = getRelatedPublishedPages(planned, 4);
    expect(related.length).toBeGreaterThan(0);
    expect(related.every((p) => p.status === 'published')).toBe(true);
    expect(DOCS_PAGES.filter((p) => p.id === planned.id)).toHaveLength(1);
  });
});
