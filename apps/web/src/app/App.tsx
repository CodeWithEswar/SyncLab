import { useCallback, useMemo } from 'react';
import { ApiClientError } from '../features/workspaces/workspace-api';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from 'react-router';
import { MotionProvider, ThemeProvider, ToastProvider, TooltipProvider } from '@synclab/ui';
import type { WebConfig } from '../env';
import { AuthProvider } from '../features/auth/providers/AuthProvider';
import { realtimeHub } from '../lib/realtime/realtime-hub';
import { usePreferencesStore } from '../stores/preferences-store';
import { createAppRouter } from './router/createAppRouter';

/**
 * Authoritative root provider composition for SyncLab Web.
 * Clears TanStack Query cache on identity switch or sign-out (MT-007).
 */
export function ApplicationRoot({ config }: { readonly config: WebConfig }) {
  const reducedMotionOverride = usePreferencesStore((state) => state.reducedMotionOverride);
  const router = useMemo(() => createAppRouter(config), [config]);
  const queryClient = useMemo(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: (count, error) =>
              count < 1 &&
              !(
                error instanceof ApiClientError &&
                (error.status < 500 || error.retryAt !== undefined || error.code === 'MAINTENANCE')
              ),
            refetchOnWindowFocus: false,
            staleTime: 30_000,
          },
        },
      }),
    [],
  );

  const handleIdentityChange = useCallback(() => {
    realtimeHub.teardownAllChannels();
    queryClient.clear();
  }, [queryClient]);

  return (
    <ThemeProvider>
      <MotionProvider reducedMotion={reducedMotionOverride === 'reduce' ? 'always' : 'user'}>
        <TooltipProvider delayDuration={200}>
          <ToastProvider>
            <QueryClientProvider client={queryClient}>
              <AuthProvider config={config} onIdentityChange={handleIdentityChange}>
                <RouterProvider router={router} />
              </AuthProvider>
            </QueryClientProvider>
          </ToastProvider>
        </TooltipProvider>
      </MotionProvider>
    </ThemeProvider>
  );
}
