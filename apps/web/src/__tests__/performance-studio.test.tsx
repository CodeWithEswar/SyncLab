import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import PerformanceStudioPage from '../features/performance/PerformanceStudioPage';

describe('PerformanceStudioPage', () => {
  it('renders clean Performance dashboard, real metrics, batching simulator, bundles, caches & passes axe-core', async () => {
    const user = userEvent.setup();
    const { container } = render(<PerformanceStudioPage />);

    // Clean simplified heading (no Phase 37 or Lab verified heading clutter).
    expect(screen.getByRole('heading', { name: 'Performance' })).toBeInTheDocument();
    // Current build bootstrap chunk is shown honestly separately from the 2026-12-28 run.
    expect(screen.getByText('5.03')).toBeInTheDocument();
    expect(screen.getByText(/2026-12-28 was 92\.41 kB/)).toBeInTheDocument();
    expect(screen.getAllByText(/3\.27× faster/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole('heading', { name: 'Performance comparison' })).toBeInTheDocument();
    expect(screen.getByText('Measurement coverage')).toBeInTheDocument();
    expect(screen.getByText('Measurement environment')).toBeInTheDocument();

    // Bundle Analysis section exposes D3 asset treemap, cumulative curve, and filtering.
    await user.click(screen.getByRole('tab', { name: 'Bundles' }));
    expect(screen.getByRole('heading', { name: 'Asset composition treemap' })).toBeInTheDocument();
    expect(screen.getByText('Chunk inspector')).toBeInTheDocument();
    expect(screen.getByText('Cumulative asset footprint')).toBeInTheDocument();

    // Switch to Adaptive Batching tab and verify exact default sequential model (102.00 s vs 4.00 s).
    await user.click(screen.getByRole('tab', { name: 'Batching' }));
    expect(screen.getByText('102.00 s')).toBeInTheDocument();
    expect(screen.getByText('4.00 s')).toBeInTheDocument();
    expect(screen.getByText('25.5×')).toBeInTheDocument();
    expect(screen.getByText('96.1%')).toBeInTheDocument();
    expect(screen.getByText('980')).toBeInTheDocument();

    // Trigger real AdaptiveBatchController simulation event (auth error never shrinks batch).
    await user.click(screen.getByRole('button', { name: /Auth error/i }));
    expect(screen.getAllByText('25 ops').length).toBeGreaterThanOrEqual(1);

    // Storage & Cache tab.
    await user.click(screen.getByRole('tab', { name: 'Storage' }));
    expect(screen.getAllByText('sqlite-prepared-statements').length).toBeGreaterThanOrEqual(1);

    // Web Vitals honestly reports INP unavailable instead of fabricating values.
    await user.click(screen.getByRole('tab', { name: 'Vitals' }));
    expect(screen.getByText('Not measured')).toBeInTheDocument();

    // Regressions tab exposes semantic comparison matrix and live comparator.
    await user.click(screen.getByRole('tab', { name: 'Regressions' }));
    expect(screen.getByRole('heading', { name: 'Comparison matrix' })).toBeInTheDocument();
    expect(screen.getByText('Baseline regression comparator')).toBeInTheDocument();

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
  }, 15_000);
});
