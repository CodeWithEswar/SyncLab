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

  it('replays all 19 LOCAL_MIGRATIONS accurately including renames and ALTER TABLE columns', () => {
    const tables = parseLocalMigrationsSchema(LOCAL_MIGRATIONS);
    expect(tables.length).toBeGreaterThanOrEqual(30);
    expect(tables.find((t) => t.name === 'local_outbox_v5')).toBeUndefined();

    const outbox = tables.find((t) => t.name === 'local_outbox');
    expect(outbox).toBeDefined();
    expect(outbox?.columns.some((c) => c.name === 'retry_state')).toBe(true);
    expect(outbox?.indexes.length).toBeGreaterThanOrEqual(3);

    const fencing = tables.find((t) => t.name === 'local_fencing_state');
    expect(fencing?.isInternal).toBe(true);
  });
});

describe('@synclab/web Local Storage Inspector', () => {
  it('renders honest runtime state, all 5 tabs, Database identity, and passes axe-core', async () => {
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

    expect(
      await screen.findByRole('heading', { name: 'Local Storage Studio' }),
    ).toBeInTheDocument();
    expect(await screen.findAllByText('Guest namespace')).not.toHaveLength(0);
    expect(await screen.findByText('Database identity')).toBeInTheDocument();
    expect(screen.getByText('Not initialized')).toBeInTheDocument();
    // jsdom lacks OPFS -> honest warning shown, never claiming durable storage
    expect(screen.getByText(/Durable OPFS persistence unavailable/i)).toBeInTheDocument();

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);

    await user.click(screen.getByRole('tab', { name: /Database explorer/i }));
    await waitFor(() => {
      expect(screen.getByText(/Read-only schema explorer/i)).toBeInTheDocument();
    });
    expect(screen.getByRole('heading', { name: 'local_records' })).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: /Local schema/i }));
    await waitFor(() => {
      expect(screen.getByText(/Expected SQLite schema \(v19\)/i)).toBeInTheDocument();
    });

    await user.click(screen.getByRole('tab', { name: /Migrations/i }));
    await waitFor(() => {
      expect(screen.getByText(/0001-initial-schema/i)).toBeInTheDocument();
    });

    await user.click(screen.getByRole('tab', { name: /Diagnostics/i }));
    await waitFor(() => {
      expect(screen.getByText(/Configured resource limits/i)).toBeInTheDocument();
    });

    vi.unstubAllGlobals();
  });
});
