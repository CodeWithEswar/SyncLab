import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { TooltipProvider } from '@synclab/ui';
import CaseStudiesStudioPage from '../features/case-studies/CaseStudiesStudioPage';
import CaseStudyDetailPage from '../features/case-studies/CaseStudyDetailPage';
import {
  getAllCaseStudies,
  getCaseStudiesManifest,
  getCaseStudyBySlug,
  getRelatedCaseStudies,
} from '../features/case-studies/case-studies-api';
import { findRouteByPath, getRouteBreadcrumbs } from '../app/registry/routes';

function renderDetail(initialEntry: string) {
  return render(
    <TooltipProvider>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route path="/case-studies" element={<CaseStudiesStudioPage />} />
          <Route path="/case-studies/:slug" element={<CaseStudyDetailPage />} />
        </Routes>
      </MemoryRouter>
    </TooltipProvider>,
  );
}

describe('Case Studies Studio & Detail Page', () => {
  it('exposes real validated recordings, preserves FAIL statuses, and excludes blocked items from playback', () => {
    const manifest = getCaseStudiesManifest();
    const items = getAllCaseStudies();
    expect(items.length).toBe(21);
    expect(manifest.blocked.map((b) => b.id)).toEqual(['02', '17', '18', '19']);

    const slugs = new Set(items.map((i) => i.slug));
    expect(slugs.size).toBe(items.length);

    expect(getCaseStudyBySlug('data-foundation')?.verificationStatus).toBe('FAIL');
    expect(getCaseStudyBySlug('persistent-operation-queues')?.verificationStatus).toBe('FAIL');
    expect(getCaseStudyBySlug('offline-first-recovery')?.verificationStatus).toBe('PASS');

    for (const item of items) {
      expect(item.mediaStatus).toBe('PASS');
      expect(item.hasAudio).toBe(true);
      expect(item.ttsProvider).toBe('kokoro');
      expect(item.voice).toBe('am_michael');
      expect(item.videoPath.endsWith('.mp4')).toBe(true);
      expect(item.thumbnailPath.endsWith('.webp') || item.thumbnailPath.endsWith('.png')).toBe(
        true,
      );
      expect(item.captionsPath.endsWith('.vtt')).toBe(true);
      expect(item.captionsSrtPath?.endsWith('.srt')).toBe(true);
      expect(item.narrationTxtPath?.endsWith('.txt')).toBe(true);
      for (let i = 1; i < item.chapters.length; i += 1) {
        const prev = item.chapters[i - 1];
        const curr = item.chapters[i];
        expect(curr?.startSec ?? 0).toBeGreaterThanOrEqual(prev?.startSec ?? 0);
      }
    }
  });

  it('keeps Case Studies highlighted in route registry and builds nested breadcrumbs', () => {
    expect(findRouteByPath('/case-studies/offline-first-recovery', false)?.id).toBe('case-studies');
    const crumbs = getRouteBreadcrumbs('/case-studies/offline-first-recovery', false);
    expect(crumbs.map((c) => c.label)).toEqual([
      'SyncLab',
      'Case Studies',
      'Offline First Recovery',
    ]);
  });

  it('renders the Case Studies listing page with filters, hides blocked recordings, and toggles grid/row views', async () => {
    window.localStorage.removeItem('synclab-case-studies-view');
    const user = userEvent.setup();
    const { container } = renderDetail('/case-studies');
    expect(screen.getByRole('heading', { name: 'Case Studies Studio' })).toBeInTheDocument();
    expect(screen.getByText('Offline recovery')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Blocked recordings' })).not.toBeInTheDocument();
    expect(screen.queryByText(/02 · Team collaboration/)).not.toBeInTheDocument();
    expect(screen.getByTestId('case-studies-grid')).toBeInTheDocument();

    const gridAxe = await axe.run(container);
    expect(gridAxe.violations).toEqual([]);

    await user.click(screen.getByRole('radio', { name: 'List view' }));
    expect(screen.getByTestId('case-studies-list')).toBeInTheDocument();
    expect(window.localStorage.getItem('synclab-case-studies-view')).toBe('list');

    const listAxe = await axe.run(container);
    expect(listAxe.violations).toEqual([]);

    await user.click(screen.getByRole('radio', { name: 'Grid view' }));
    expect(screen.getByTestId('case-studies-grid')).toBeInTheDocument();
    expect(window.localStorage.getItem('synclab-case-studies-view')).toBe('grid');
  });

  it('renders the offline-first-recovery detail page with player, chapters, tabs, transcript, and related studies', async () => {
    const user = userEvent.setup();
    const { container } = renderDetail('/case-studies/offline-first-recovery');

    expect(screen.getByRole('heading', { name: 'Offline recovery' })).toBeInTheDocument();
    const video = container.querySelector('video');
    expect(video).not.toBeNull();
    expect(video?.getAttribute('src')).toBe(
      '/case-studies-media/production/offline-first-recovery/output/final-enhanced.mp4',
    );
    const track = container.querySelector('track[kind="captions"]');
    expect(track?.getAttribute('src')).toBe(
      '/case-studies-media/production/offline-first-recovery/transcript/captions.vtt',
    );
    expect(screen.getByText('Narrated')).toBeInTheDocument();

    // Switch through engineering tabs cleanly.
    await user.click(screen.getByRole('tab', { name: 'Implementation' }));
    expect(screen.getByText('Execution scope & provenance')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Results' }));
    expect(screen.getAllByText('Verification & media QA evidence').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Voiceover narration').length).toBeGreaterThan(0);

    await user.click(screen.getByRole('tab', { name: 'Resources' }));
    expect(screen.getByText('Device Studio')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Transcript' }));
    expect(screen.getByLabelText('Search transcript')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'VTT' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'SRT' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'TXT' })).toBeInTheDocument();

    const study = getCaseStudyBySlug('offline-first-recovery');
    expect(study).toBeDefined();
    if (study) {
      const related = getRelatedCaseStudies(study, 3);
      expect(related.every((r) => r.slug !== study.slug)).toBe(true);
    }

    const results = await axe.run(container);
    expect(results.violations).toEqual([]);
  });

  it('displays an honest warning banner on FAIL recordings and handles unknown slugs', () => {
    const { unmount } = renderDetail('/case-studies/data-foundation');
    expect(screen.getByText('Recorded check did not pass')).toBeInTheDocument();
    unmount();

    renderDetail('/case-studies/does-not-exist');
    expect(screen.getByText('Case study not found')).toBeInTheDocument();
  });
});
