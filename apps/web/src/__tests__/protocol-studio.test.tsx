import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { RouterProvider } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { MotionProvider, ThemeProvider, ToastProvider, TooltipProvider } from '@synclab/ui';
import { createTestRouter } from '../app/router/createAppRouter';
import { loadWebConfig } from '../env';
import { AuthProvider } from '../features/auth/providers/AuthProvider';

const testConfig = loadWebConfig({
  VITE_APP_NAME: 'SyncLab',
  VITE_API_BASE_URL: 'http://localhost:4000',
});

describe('@synclab/web Protocol Studio', () => {
  it('validates synthetic operation, tracks result freshness, compares SHA-256 fingerprints, opens error details, and passes axe-core', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    const user = userEvent.setup();
    const router = createTestRouter(testConfig, ['/protocol']);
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
      await screen.findByRole('heading', { name: 'Protocol' }, { timeout: 8000 }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Validation-only safety notice/i }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('tab')).toHaveLength(4);

    // Validate default synthetic message
    await user.click(screen.getByRole('button', { name: 'Validate' }));
    expect(await screen.findByText('Schema Valid')).toBeInTheDocument();
    expect(screen.getByText('Executed: false')).toBeInTheDocument();

    // Edit draft via Edit toggle -> previous result must be marked Outdated
    await user.click(screen.getByRole('button', { name: 'Edit JSON' }));
    const editor = screen.getByLabelText('Message JSON');
    await user.type(editor, ' ');
    expect(await screen.findByText('Outdated')).toBeInTheDocument();

    // Switch to Fields view (single draft source of truth)
    await user.click(screen.getByRole('radio', { name: 'Fields' }));
    expect(await screen.findByLabelText('Operation ID')).toBeInTheDocument();

    // Canonical & Fingerprint comparison
    await user.click(screen.getByRole('tab', { name: 'Canonical' }));
    await user.click(screen.getByRole('button', { name: /Canonicalize & compare SHA-256/i }));
    expect(await screen.findByText('Identical fingerprint')).toBeInTheDocument();

    // Compatibility shows honest offline status and phase-free Protocol capabilities
    await user.click(screen.getByRole('tab', { name: 'Compatibility' }));
    await waitFor(() => {
      expect(screen.getByText('Not observed')).toBeInTheDocument();
    });
    expect(screen.getByRole('heading', { name: 'Protocol capabilities' })).toBeInTheDocument();
    expect(screen.getByText('10 of 10 available')).toBeInTheDocument();
    expect(screen.queryByText(/Target Phase/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Phase 08|Phase 11|Phase 19|Future phase/i)).not.toBeInTheDocument();

    // Open Capability details sheet
    await user.click(screen.getByText('CRDT state merge'));
    expect(await screen.findByRole('button', { name: /Open CRDT Studio/i })).toBeInTheDocument();
    await user.keyboard('{Escape}');

    // Reference opens error detail inspector
    await user.click(screen.getByRole('tab', { name: 'Reference' }));
    await user.click(screen.getAllByText('PROTOCOL_VERSION_UNSUPPORTED')[0] as HTMLElement);
    expect(await screen.findByText('Illustrative synthetic trigger')).toBeInTheDocument();

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
    vi.unstubAllGlobals();
  });
});
