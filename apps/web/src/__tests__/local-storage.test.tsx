import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { RouterProvider } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { MotionProvider, ThemeProvider, ToastProvider, TooltipProvider } from '@synclab/ui';
import { LOCAL_MIGRATIONS } from '@synclab/sqlite-adapter';
import { createTestRouter } from '../app/router/createAppRouter';
import { loadWebConfig } from '../env';
import { AuthProvider } from '../features/auth/providers/AuthProvider';
import {
  computeUtilizationPercent,
  formatReadableBytes,
  parseLocalMigrationsSchema,
} from '../features/local-storage/schema-parser';

const testConfig = loadWebConfig({
  VITE_APP_NAME: 'SyncLab',
  VITE_API_BASE_URL: 'http://localhost:4000',
});

describe('local-storage schema parser & byte helpers', () => {
  it('formats storage sizes cleanly up to GiB and computes bounded utilization', () => {
    expect(formatReadableBytes(null)).toBe('Unavailable');
    expect(formatReadableBytes(0)).toBe('0 B');
    expect(formatReadableBytes(2048)).toBe('2.0 KiB');
    expect(formatReadableBytes(5 * 1024 * 1024)).toBe('5.0 MiB');
    expect(formatReadableBytes(10_240 * 1024 * 1024)).toBe('10.0 GiB');

    expect(computeUtilizationPercent(null, 100)).toBeNull();
    expect(computeUtilizationPercent(0, 1000)).toBe(0);
    expect(computeUtilizationPercent(250, 1000)).toBe(25);
    expect(computeUtilizationPercent(1500, 1000)).toBe(100);
  });

  it('replays all 20 LOCAL_MIGRATIONS accurately including renames, ALTER TABLE columns, and encryption config', () => {
    const tables = parseLocalMigrationsSchema(LOCAL_MIGRATIONS);
    expect(tables.length).toBeGreaterThanOrEqual(30);
    expect(tables.find((t) => t.name === 'local_outbox_v5')).toBeUndefined();

    const outbox = tables.find((t) => t.name === 'local_outbox');
    expect(outbox).toBeDefined();
    expect(outbox?.columns.some((c) => c.name === 'retry_state')).toBe(true);
    expect(outbox?.indexes.length).toBeGreaterThanOrEqual(3);

    const fencing = tables.find((t) => t.name === 'local_fencing_state');
    expect(fencing?.isInternal).toBe(true);

    const encConfig = tables.find((t) => t.name === 'local_encryption_config');
    expect(encConfig?.isInternal).toBe(true);
  });
});

describe('@synclab/web Local Storage Inspector', () => {
  it('renders honest runtime state, 4 consolidated tabs, separate pool & origin cards, and passes axe-core', async () => {
    const user = userEvent.setup();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    const router = createTestRouter(testConfig, ['/storage']);
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    const { container } = render(
      <ThemeProvider defaultMode="dark">
        <MotionProvider>
          <TooltipProvider>
            <ToastProvider>
              <QueryClientProvider client={queryClient}>
                <AuthProvider config={testConfig} clientOverride={null}>
                  <RouterProvider router={router} />
                </AuthProvider>
              </QueryClientProvider>
            </ToastProvider>
          </TooltipProvider>
        </MotionProvider>
      </ThemeProvider>,
    );

    expect(await screen.findByRole('heading', { name: 'Local Storage' })).toBeInTheDocument();
    expect(await screen.findAllByText('Guest namespace')).not.toHaveLength(0);
    expect(await screen.findByText('Database identity')).toBeInTheDocument();
    expect(screen.getByText('Browser storage')).toBeInTheDocument();
    expect(screen.getByText('OPFS file pool')).toBeInTheDocument();
    expect(screen.getByText('Database health')).toBeInTheDocument();
    expect(screen.queryByText('Recovering…')).not.toBeInTheDocument();
    expect(screen.queryByText(/0 applied/i)).not.toBeInTheDocument();
    expect(screen.getAllByText('Not initialized').length).toBeGreaterThanOrEqual(1);
    // jsdom lacks OPFS -> honest warning shown, never claiming durable storage
    expect(screen.getByText(/Durable OPFS persistence unavailable/i)).toBeInTheDocument();
    // Single canonical refresh button + Manage menu
    expect(screen.getAllByRole('button', { name: /Refresh storage diagnostics/i })).toHaveLength(1);
    expect(screen.getByRole('button', { name: /Manage local storage/i })).toBeInTheDocument();

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);

    // 4 tabs: Overview, Explorer, Schema, Diagnostics
    expect(screen.getAllByRole('tab')).toHaveLength(4);

    await user.click(screen.getByRole('tab', { name: /^Explorer$/i }));
    await waitFor(() => {
      expect(screen.getByText(/Read-only schema explorer/i)).toBeInTheDocument();
    });
    expect(screen.getByRole('heading', { name: 'local_records' })).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: /^Schema$/i }));
    await waitFor(() => {
      expect(screen.getByText(/Expected SQLite schema \(v21\)/i)).toBeInTheDocument();
    });
    // Migrations folded inside Schema (mobile card heading + desktop ExpandableTable heading)
    expect(screen.getAllByText(/Migration history/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/0001-initial-schema/i).length).toBeGreaterThanOrEqual(1);

    await user.click(screen.getByRole('tab', { name: /^Diagnostics$/i }));
    await waitFor(() => {
      expect(screen.getByText(/Configured resource limits/i)).toBeInTheDocument();
    });

    vi.unstubAllGlobals();
  });
});
