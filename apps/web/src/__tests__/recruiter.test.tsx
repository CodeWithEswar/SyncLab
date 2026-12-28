import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import RecruiterPage from '../features/recruiter/RecruiterPage';

describe('RecruiterPage', () => {
  it('steps through the 7-step guided demo (100 -> 70), opens overview & deep dive, and passes axe-core', async () => {
    const user = userEvent.setup();
    const { container } = render(
      <MemoryRouter>
        <RecruiterPage />
      </MemoryRouter>,
    );

    expect(
      screen.getByRole('heading', { name: 'SyncLab — Break the network. Trust the data.' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Step 1 of 7: Initial state/i)).toBeInTheDocument();

    const nextBtn = screen.getByRole('button', { name: 'Next step' });
    for (let i = 0; i < 6; i++) {
      await user.click(nextBtn);
    }

    expect(
      screen.getByText(/Step 7 of 7: Incremental pull & verified convergence/i),
    ).toBeInTheDocument();
    expect(screen.getByText('70 / 70')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: '30s Overview' }));
    expect(screen.getByText('Open Network Playground')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: '5m Technical Deep Dive' }));
    expect(screen.getByText('/examples')).toBeInTheDocument();

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
  });
});
