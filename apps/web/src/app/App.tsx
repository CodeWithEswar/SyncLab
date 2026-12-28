import { useCallback, useMemo } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from 'react-router';
import { MotionProvider, ThemeProvider, ToastProvider, TooltipProvider } from '@synclab/ui';
import { ErrorBoundary } from '../components/ErrorBoundary';
import type { WebConfig } from '../env';
import { AuthProvider } from '../features/auth/providers/AuthProvider';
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
            retry: 1,
            refetchOnWindowFocus: false,
            staleTime: 30_000,
          },
        },
      }),
    [],
  );

  const handleIdentityChange = useCallback(() => {
    queryClient.clear();
  }, [queryClient]);

  return (
    <ThemeProvider>
      <MotionProvider reducedMotion={reducedMotionOverride === 'reduce' ? 'always' : 'user'}>
        <TooltipProvider delayDuration={200}>
          <ToastProvider>
            <ErrorBoundary>
              <QueryClientProvider client={queryClient}>
                <AuthProvider config={config} onIdentityChange={handleIdentityChange}>
                  <RouterProvider router={router} />
                </AuthProvider>
              </QueryClientProvider>
            </ErrorBoundary>
          </ToastProvider>
        </TooltipProvider>
      </MotionProvider>
    </ThemeProvider>
  );
}
