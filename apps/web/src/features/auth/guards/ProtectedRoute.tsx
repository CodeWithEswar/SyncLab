import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { SystemLoadingState } from '@synclab/ui';
import { sanitizeReturnPath } from '@synclab/permissions';
import { useAuth } from '../providers/AuthProvider';

export interface ProtectedRouteProps {
  readonly children: ReactNode;
  readonly allowGuest?: boolean;
}

/**
 * Frontend route guard improving UX and preventing flashes of private views.
 *
 * SECURITY NOTE: This is NOT an authorization boundary. All protected data
 * and actions are enforced server-side in Fastify and via PostgreSQL RLS.
 */
export function ProtectedRoute({ children, allowGuest = false }: ProtectedRouteProps) {
  const { status, accessMode } = useAuth();
  const location = useLocation();

  if (status === 'initializing' || status === 'signing-out') {
    return (
      <SystemLoadingState
        compact
        label={status === 'signing-out' ? 'Signing out…' : 'Restoring session…'}
      />
    );
  }

  if (accessMode === 'authenticated') {
    return <>{children}</>;
  }

  if (allowGuest && accessMode === 'guest') {
    return <>{children}</>;
  }

  const returnTo = sanitizeReturnPath(`${location.pathname}${location.search}`, '/overview');
  const query = returnTo !== '/overview' ? `?returnTo=${encodeURIComponent(returnTo)}` : '';
  return <Navigate to={`/auth/sign-in${query}`} replace />;
}
