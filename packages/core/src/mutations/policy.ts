import { roleHasPermission } from '@synclab/permissions';
import type { MutationCommand, MutationError, MutationPolicyContext } from './types.js';

/**
 * Evaluates local mutation permission reusing `@synclab/permissions` (MUT-009, MUT-010).
 * Cached offline permissions NEVER authorize future privileged server mutations.
 */
export function evaluateLocalMutationPolicy(
  command: MutationCommand,
  policy: MutationPolicyContext,
): MutationError | null {
  if (policy.authState === 'guest-local') {
    return null; // Isolated local guest sandbox.
  }
  if (policy.authState === 'revoked') {
    return {
      code: 'MUTATION_NOT_AUTHORIZED',
      message: 'Workspace authorization has been revoked.',
    };
  }
  if (policy.authState === 'expired') {
    return {
      code: 'OFFLINE_AUTHORIZATION_EXPIRED',
      message: 'Offline authorization window expired; reconnect to verify membership.',
    };
  }
  if (!policy.role || policy.authState === 'unknown') {
    return {
      code: 'MUTATION_NOT_AUTHORIZED',
      message: 'No cached or verified workspace role is available for this mutation.',
    };
  }

  const allowed =
    command.type === 'delete'
      ? roleHasPermission(policy.role, 'dataset:write') &&
        (policy.role === 'owner' || policy.role === 'admin' || policy.role === 'editor')
      : roleHasPermission(policy.role, 'dataset:write');

  if (!allowed) {
    return {
      code: 'MUTATION_NOT_AUTHORIZED',
      message: `Role "${policy.role}" is not permitted to perform ${command.type} mutations.`,
    };
  }

  return null;
}
