import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { RouterProvider } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { MotionProvider, ThemeProvider, ToastProvider, TooltipProvider } from '@synclab/ui';
import { KEYBOARD_SHORTCUTS } from '../app/registry/shortcuts';
import { createTestRouter } from '../app/router/createAppRouter';
import { loadWebConfig } from '../env';
import { AuthProvider } from '../features/auth/providers/AuthProvider';
import {
  HELP_ARTICLES,
  HELP_ERROR_MAPPINGS,
  HELP_FAQS,
  HELP_GLOSSARY,
  getHelpArticleById,
  getHelpArticleForErrorCode,
} from '../features/help/help-registry';
import { findDocsPageByPath } from '../features/docs/docs-registry';
import { searchHelp } from '../features/help/help-search';

const TEST_CONFIG = loadWebConfig({
  VITE_APP_NAME: 'SyncLab',
  VITE_API_BASE_URL: 'http://localhost:4000',
});

function renderHelp(initialPath = '/help') {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
  const router = createTestRouter(TEST_CONFIG, [initialPath]);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <ThemeProvider defaultMode="dark">
      <MotionProvider>
        <TooltipProvider>
          <ToastProvider>
            <QueryClientProvider client={queryClient}>
              <AuthProvider config={TEST_CONFIG} clientOverride={null}>
                <RouterProvider router={router} />
              </AuthProvider>
            </QueryClientProvider>
          </ToastProvider>
        </TooltipProvider>
      </MotionProvider>
    </ThemeProvider>,
  );
}

describe('Help Center registry consistency', () => {
  it('has unique IDs, slugs, valid cross-references, and verified shortcuts', () => {
    const ids = new Set<string>();
    const slugs = new Set<string>();

    for (const article of HELP_ARTICLES) {
      expect(ids.has(article.id)).toBe(false);
      expect(slugs.has(article.slug)).toBe(false);
      ids.add(article.id);
      slugs.add(article.slug);
    }

    for (const article of HELP_ARTICLES) {
      const sectionIds = article.sections.map((section) => section.id);
      expect(new Set(sectionIds).size, article.id).toBe(sectionIds.length);
      for (const section of article.sections) {
        expect(section.id).toMatch(/^[a-z0-9-]+$/);
        expect(
          section.paragraphs.length ||
            section.terms?.length ||
            section.steps?.length ||
            section.bullets?.length ||
            section.shortcuts?.length ||
            section.code,
          article.id + '#' + section.id,
        ).toBeTruthy();
      }
      for (const relId of article.relatedArticles ?? []) {
        expect(getHelpArticleById(relId), `Missing related article ${relId}`).toBeDefined();
      }
      if (article.docsPath) expect(findDocsPageByPath(article.docsPath)?.status).toBe('published');
      for (const route of article.relatedRoutes ?? []) {
        if (route.path.startsWith('/docs'))
          expect(findDocsPageByPath(route.path)?.status).toBe('published');
        expect(route.path.startsWith('/')).toBe(true);
      }
    }

    for (const mapping of HELP_ERROR_MAPPINGS) {
      expect(
        getHelpArticleById(mapping.articleId),
        `Missing error mapping article ${mapping.articleId}`,
      ).toBeDefined();
    }

    for (const faq of HELP_FAQS) {
      if (faq.relatedArticleId) {
        expect(getHelpArticleById(faq.relatedArticleId)).toBeDefined();
      }
    }

    for (const term of HELP_GLOSSARY) {
      if (term.relatedArticleId) {
        expect(getHelpArticleById(term.relatedArticleId)).toBeDefined();
      }
    }

    const shortcutIds = new Set<string>();
    for (const s of KEYBOARD_SHORTCUTS) {
      expect(shortcutIds.has(s.id)).toBe(false);
      shortcutIds.add(s.id);
      expect(s.macKeys.length).toBeGreaterThan(0);
      expect(s.otherKeys.length).toBeGreaterThan(0);
    }
  });

  it('indexes guide examples, cautions and canvas keys', () => {
    expect(searchHelp('Shift+1').articles.map((a) => a.id)).toContain('studio-playground');
    expect(searchHelp('protect pending edits').articles.map((a) => a.id)).toContain(
      'studio-local-storage',
    );
    expect(searchHelp('local record + outbox').articles.map((a) => a.id)).toContain(
      'architecture-overview',
    );
    for (const item of HELP_FAQS) expect(getHelpArticleById(item.relatedArticleId)).toBeDefined();
  });

  it('searches across articles, error codes, shortcuts, glossary, and FAQs', () => {
    expect(searchHelp('SQLITE_CANTOPEN').errors.some((e) => e.code === 'SQLITE_CANTOPEN')).toBe(
      true,
    );
    expect(searchHelp('command palette').shortcuts.some((s) => s.id === 'command-palette')).toBe(
      true,
    );
    expect(searchHelp('fencing').glossary.some((g) => g.id === 'fencing-token')).toBe(true);
    expect(getHelpArticleForErrorCode('sah_pool_exhausted')?.articleId).toBe(
      'troubleshoot-sqlite-opfs',
    );
    expect(
      searchHelp('temporary browser memory').articles.some(
        (article) => article.id === 'understanding-synclab',
      ),
    ).toBe(true);
    expect(searchHelp('xyzzynonexistentquery').total).toBe(0);
  });
});

describe('Help Center UI', () => {
  it('opens the Network Playground reference and jumps to its keyboard shortcuts', async () => {
    const user = userEvent.setup();
    try {
      renderHelp('/help?article=studio-playground');
      const article = await screen.findByRole(
        'article',
        { name: 'Network Playground' },
        { timeout: 8000 },
      );
      expect(screen.getByRole('link', { name: 'Open Network Playground' })).toHaveAttribute(
        'href',
        '/playground',
      );
      expect(article).toHaveTextContent('transport_isolated');
      expect(article).toHaveTextContent('queue inspect');
      await user.click(screen.getByRole('link', { name: 'Canvas shortcuts' }));
      const region = screen.getByRole('region', { name: 'Canvas shortcuts' });
      expect(region).toHaveFocus();
      expect(region.querySelector('kbd')).toHaveTextContent('V');
      expect(region).toHaveTextContent('Fit all nodes in view');
      const audit = await axe.run(article, { rules: { 'color-contrast': { enabled: false } } });
      expect(audit.violations).toEqual([]);
    } finally {
      vi.unstubAllGlobals();
    }
  }, 30000);

  it('opens a readable guide and preserves scope only for app destinations', async () => {
    const user = userEvent.setup();
    try {
      renderHelp('/help?article=understanding-synclab&ws=demo&project=notes');
      const article = await screen.findByRole(
        'article',
        { name: 'Understanding SyncLab' },
        { timeout: 8000 },
      );
      expect(
        screen.getByRole('heading', { level: 1, name: 'Understanding SyncLab' }),
      ).toBeInTheDocument();
      expect(screen.getByText('Sandbox mode')).toBeInTheDocument();
      expect(screen.getByText('Project mode')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Open overview' })).toHaveAttribute(
        'href',
        '/overview?ws=demo&project=notes',
      );
      expect(screen.getByRole('link', { name: 'View workspaces' })).toHaveAttribute(
        'href',
        '/workspaces?ws=demo&project=notes',
      );
      expect(screen.getByRole('link', { name: 'Documentation' })).toHaveAttribute('href', '/docs');
      const results = await axe.run(article, { rules: { 'color-contrast': { enabled: false } } });
      expect(results.violations).toEqual([]);
      await user.click(screen.getByRole('link', { name: 'Which mode should I use?' }));
      expect(screen.getByRole('region', { name: 'Which mode should I use?' })).toHaveFocus();
    } finally {
      vi.unstubAllGlobals();
    }
  }, 30000);

  it('replaces legacy Planned Modules, supports live search, article reading, platform toggle, and passes axe-core', async () => {
    const user = userEvent.setup();
    const { container } = renderHelp();

    expect(
      await screen.findByRole('heading', { name: 'Help Center' }, { timeout: 8000 }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Planned Modules')).not.toBeInTheDocument();
    expect(screen.getByText('How can we help?')).toBeInTheDocument();

    // Live search across error codes & guides
    const searchInput = screen.getByRole('searchbox', { name: 'Search Help Center' });
    await user.type(searchInput, 'SQLITE_CANTOPEN');
    expect(await screen.findByText('Error codes')).toBeInTheDocument();
    expect(screen.getAllByText('SQLITE_CANTOPEN').length).toBeGreaterThan(0);

    // Open article directly from search results
    await user.click(screen.getByRole('button', { name: /SQLite & OPFS troubleshooting/i }));
    expect(
      await screen.findByRole('heading', { name: 'SQLite & OPFS troubleshooting' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'SAH pool slots vs origin byte quota' }),
    ).toBeInTheDocument();

    // Return to landing and open Shortcuts tab
    await user.click(screen.getByRole('button', { name: 'Help Center' }));
    await user.click(await screen.findByRole('tab', { name: 'Shortcuts' }));
    expect(await screen.findByText('Open command palette')).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'macOS' }));
    await waitFor(() => expect(screen.getAllByText('⌘').length).toBeGreaterThan(0));

    // Verify FAQs tab opens cleanly
    await user.click(screen.getByRole('tab', { name: 'FAQs' }));
    expect(await screen.findByText('What is SyncLab?')).toBeInTheDocument();

    // Honest system status unavailable message on landing
    await user.click(screen.getByRole('tab', { name: 'Overview' }));
    expect(await screen.findByText('Unavailable')).toBeInTheDocument();

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
    vi.unstubAllGlobals();
  }, 30_000);
});
