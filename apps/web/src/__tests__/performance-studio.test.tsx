import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import PerformanceStudioPage from '../features/performance/PerformanceStudioPage';

describe('PerformanceStudioPage', () => {
  it('displays real Phase 37 measured deltas, batching calculator, cache policies & passes axe-core', async () => {
    const user = userEvent.setup();
    const { container } = render(<PerformanceStudioPage />);

    expect(
      screen.getByRole('heading', { name: 'Performance Intelligence Studio' }),
    ).toBeInTheDocument();
    expect(screen.getByText('92.41 kB')).toBeInTheDocument();
    expect(screen.getByText('3.27× faster')).toBeInTheDocument();

    // Switch to Adaptive Batching tab and verify exact default sequential model (102.00 s vs 4.00 s).
    await user.click(screen.getByRole('tab', { name: 'Adaptive Batching' }));
    expect(screen.getByText('102.00 s')).toBeInTheDocument();
    expect(screen.getByText('4.00 s')).toBeInTheDocument();
    expect(screen.getByText('25.5×')).toBeInTheDocument();
    expect(screen.getByText('96.1%')).toBeInTheDocument();
    expect(screen.getByText('980')).toBeInTheDocument();

    // Switch to Caches & Regression tab.
    await user.click(screen.getByRole('tab', { name: /Caches/i }));
    expect(screen.getByText('sqlite-prepared-statements')).toBeInTheDocument();

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
  });
});
