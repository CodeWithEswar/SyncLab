import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import ReleaseStudioPage from '../features/release/ReleaseStudioPage';

describe('ReleaseStudioPage', () => {
  it('defaults to incomplete, calculates INR budget, shows unpublished packages & passes axe-core', async () => {
    const user = userEvent.setup();
    const { container } = render(<ReleaseStudioPage />);

    expect(
      screen.getByRole('heading', { name: 'Deployment & Release Studio' }),
    ).toBeInTheDocument();
    expect(screen.getByText('incomplete')).toBeInTheDocument();
    expect(screen.getByText('10')).toBeInTheDocument();

    // Budget Planner tab defaults: ₹150/mo, ₹2,600/yr, ₹400 remaining.
    await user.click(screen.getByRole('tab', { name: 'Budget Planner (INR)' }));
    expect(screen.getByText('₹150')).toBeInTheDocument();
    expect(screen.getByText('₹2,600')).toBeInTheDocument();
    expect(screen.getByText('₹400')).toBeInTheDocument();

    // Packages & Env tab shows unpublished status and secret-free env classification.
    await user.click(screen.getByRole('tab', { name: /Packages/i }));
    expect(screen.getByText('@synclab/sdk')).toBeInTheDocument();
    expect(screen.getAllByText('not_published')).toHaveLength(3);
    expect(screen.getByText('SUPABASE_SERVICE_ROLE_KEY')).toBeInTheDocument();

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
  });
});
