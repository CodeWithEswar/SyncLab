import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import {
  ContextualEmptyState,
  ForbiddenState,
  NoResultsState,
  NotFoundState,
  OfflineState,
  RecoveryState,
  RefreshIndicator,
  RouteSkeleton,
  StartupLoader,
  SystemErrorState,
  SystemStateIllustration,
  UnavailableState,
  useDelayedLoading,
} from '../src/index.js';

function DelayedProbe({ loading }: { readonly loading: boolean }) {
  const show = useDelayedLoading(loading, 150);
  return <span>{show ? 'shown' : 'hidden'}</span>;
}

describe('@synclab/ui Phase 40-R5 System States', () => {
  it('renders unique gradient IDs across multiple SystemStateIllustration instances', () => {
    const { container } = render(
      <div>
        <SystemStateIllustration kind="startup-core" label="Startup core" />
        <SystemStateIllustration kind="route-error" label="Route error" />
        <SystemStateIllustration kind="not-found" label="Missing node" />
      </div>,
    );
    const gradientIds = Array.from(container.querySelectorAll('radialGradient')).map((el) => el.id);
    expect(gradientIds).toHaveLength(3);
    expect(new Set(gradientIds).size).toBe(3);
  });

  it('sanitizes paths and stacks inside expandable SystemErrorState details', async () => {
    const user = userEvent.setup();
    render(
      <SystemErrorState
        code="RENDER_ERROR"
        onRetry={vi.fn()}
        diagnostic={{
          category: 'RENDER_ERROR',
          message: 'Failed at D:\\secret\\path\\app.ts token=sk_live_1234567890abcdef',
          referenceId: 'ERR-40R5',
          route: '/overview',
        }}
      />,
    );

    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('Something went wrong')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Technical details/i }));
    expect(await screen.findByText(/\[path\]/)).toBeInTheDocument();
    expect(screen.queryByText(/D:\\secret/)).not.toBeInTheDocument();
    expect(document.body.textContent).not.toContain('sk_live');
  });

  it('renders 404, 403, offline banner, recovery, unavailable, empty, and no-results states', () => {
    const onReconnect = vi.fn();
    render(
      <div>
        <NotFoundState resourcePath="/unknown/node" onPrimary={vi.fn()} />
        <ForbiddenState onPrimary={vi.fn()} />
        <OfflineState variant="banner" nextRetrySeconds={12} onReconnect={onReconnect} />
        <RecoveryState variant="integrity-failure" onPrimary={vi.fn()} />
        <UnavailableState code="429" retryAfterSeconds={5} onRetry={vi.fn()} />
        <ContextualEmptyState domain="devices" />
        <NoResultsState query="replica-z" onClear={vi.fn()} />
        <StartupLoader stage="Restoring session…" />
        <RouteSkeleton variant="datasets" />
        <RefreshIndicator active label="Syncing…" />
      </div>,
    );

    expect(screen.getByText('Lost in the network')).toBeInTheDocument();
    expect(screen.getByText('Access restricted')).toBeInTheDocument();
    expect(screen.getByText(/Next retry in 12s/)).toBeInTheDocument();
    expect(screen.getByText('Database recovery required')).toBeInTheDocument();
    expect(screen.getByText('Too many requests')).toBeInTheDocument();
    expect(screen.getByText('No devices registered')).toBeInTheDocument();
    expect(screen.getByText('No matching results')).toBeInTheDocument();
    expect(screen.getByText('Restoring session…')).toBeInTheDocument();
    expect(screen.getByRole('status', { name: 'Loading datasets view' })).toBeInTheDocument();
    expect(screen.getByText('Syncing…')).toBeInTheDocument();
  });

  it('delays non-critical loading indicators with useDelayedLoading', () => {
    vi.useFakeTimers();
    try {
      const { rerender } = render(<DelayedProbe loading />);
      expect(screen.getByText('hidden')).toBeInTheDocument();

      act(() => {
        vi.advanceTimersByTime(149);
      });
      expect(screen.getByText('hidden')).toBeInTheDocument();

      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(screen.getByText('shown')).toBeInTheDocument();

      rerender(<DelayedProbe loading={false} />);
      expect(screen.getByText('hidden')).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});
