import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import QualityStudioPage from '../features/quality/QualityStudioPage';

describe('QualityStudioPage', () => {
  it('defaults to incomplete (11 unknown), runs duplicate-delivery lab, shows traceability & passes axe-core', async () => {
    const user = userEvent.setup();
    const { container } = render(<QualityStudioPage />);

    expect(screen.getByRole('heading', { name: 'Quality Engineering Studio' })).toBeInTheDocument();
    expect(screen.getByText('incomplete')).toBeInTheDocument();
    expect(screen.getByText('11')).toBeInTheDocument();

    // Open Duplicate Delivery Lab and verify 70 (enabled) -> 40 (disabled).
    await user.click(screen.getByRole('tab', { name: 'Duplicate Delivery Lab' }));
    expect(screen.getAllByText('70').length).toBeGreaterThanOrEqual(2);
    await user.click(screen.getByRole('switch', { name: /Enable idempotency protection/i }));
    expect(screen.getByText('40')).toBeInTheDocument();
    expect(screen.getByText('violated')).toBeInTheDocument();

    // Open Traceability tab.
    await user.click(screen.getByRole('tab', { name: 'Traceability' }));
    expect(screen.getByText('01–03')).toBeInTheDocument();

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
  });
});
