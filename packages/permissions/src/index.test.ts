import { describe, expect, it } from 'vitest';
import {
  canAssignRole,
  canManageMember,
  evaluateAuthorization,
  getAssignableRoles,
  isValidSlug,
  normalizeSlug,
  roleHasPermission,
  sanitizeReturnPath,
  type Permission,
  type WorkspaceRole,
} from './index.js';

describe('@synclab/permissions Phase 05 matrix & policies', () => {
  const matrix: readonly [Permission, WorkspaceRole, boolean][] = [
    ['workspace:read', 'owner', true],
    ['workspace:read', 'admin', true],
    ['workspace:read', 'editor', true],
    ['workspace:read', 'viewer', true],
    ['workspace:update', 'owner', true],
    ['workspace:update', 'admin', true],
    ['workspace:update', 'editor', false],
    ['workspace:update', 'viewer', false],
    ['workspace:archive', 'owner', true],
    ['workspace:archive', 'admin', false],
    ['workspace:delete', 'owner', true],
    ['workspace:delete', 'admin', false],
    ['workspace:transfer_ownership', 'owner', true],
    ['workspace:transfer_ownership', 'admin', false],
    ['project:create', 'owner', true],
    ['project:create', 'admin', true],
    ['project:create', 'editor', true],
    ['project:create', 'viewer', false],
    ['project:archive', 'admin', true],
    ['project:archive', 'editor', false],
    ['project:delete', 'admin', true],
    ['project:delete', 'editor', false],
    ['audit:read', 'owner', true],
    ['audit:read', 'admin', true],
    ['audit:read', 'editor', false],
    ['audit:read', 'viewer', false],
    ['member:leave', 'owner', false],
    ['member:leave', 'admin', true],
    ['member:leave', 'editor', true],
    ['member:leave', 'viewer', true],
  ];

  it.each(matrix)('evaluates %s for %s => %s', (permission, role, expected) => {
    expect(roleHasPermission(role, permission)).toBe(expected);
  });

  it('denies unauthenticated, guest, and inactive memberships', () => {
    expect(
      evaluateAuthorization({
        actorId: null,
        accessMode: 'authenticated',
        action: 'workspace:read',
        resourceType: 'workspace',
        workspaceId: 'w1',
        workspaceRole: 'owner',
      }).allowed,
    ).toBe(false);

    expect(
      evaluateAuthorization({
        actorId: 'guest',
        accessMode: 'guest',
        action: 'workspace:read',
        resourceType: 'workspace',
        workspaceId: 'w1',
        workspaceRole: 'viewer',
      }).allowed,
    ).toBe(false);

    expect(
      evaluateAuthorization({
        actorId: 'u1',
        accessMode: 'authenticated',
        action: 'workspace:read',
        resourceType: 'workspace',
        workspaceId: 'w1',
        workspaceRole: 'editor',
        membershipStatus: 'removed',
      }),
    ).toEqual({ allowed: false, reason: 'MEMBERSHIP_INACTIVE' });
  });

  it('enforces contextual role management restrictions', () => {
    expect(getAssignableRoles('owner')).toEqual(['admin', 'editor', 'viewer']);
    expect(getAssignableRoles('admin')).toEqual(['editor', 'viewer']);
    expect(getAssignableRoles('editor')).toEqual([]);

    expect(canManageMember('admin', 'editor', false)).toBe(true);
    expect(canManageMember('admin', 'admin', false)).toBe(false);
    expect(canManageMember('admin', 'owner', false)).toBe(false);
    expect(canManageMember('owner', 'admin', false)).toBe(true);
    expect(canManageMember('owner', 'owner', true)).toBe(false);

    expect(canAssignRole('admin', 'editor', 'admin', false)).toBe(false);
    expect(canAssignRole('admin', 'viewer', 'editor', false)).toBe(true);
    expect(canAssignRole('owner', 'admin', 'owner', false)).toBe(false);
    expect(canAssignRole('editor', 'viewer', 'editor', true)).toBe(false);

    // Self-promotion blocked through evaluateAuthorization
    expect(
      evaluateAuthorization({
        actorId: 'u-admin',
        accessMode: 'authenticated',
        action: 'member:update',
        resourceType: 'member',
        workspaceId: 'w1',
        workspaceRole: 'admin',
        targetUserId: 'u-admin',
        currentTargetRole: 'admin',
        targetRole: 'owner',
      }).allowed,
    ).toBe(false);
  });

  it('enforces personal workspace and archived lifecycle rules', () => {
    expect(
      evaluateAuthorization({
        actorId: 'u1',
        accessMode: 'authenticated',
        action: 'member:invite',
        resourceType: 'invitation',
        workspaceId: 'w1',
        workspaceType: 'personal',
        workspaceRole: 'owner',
        targetRole: 'editor',
      }),
    ).toEqual({ allowed: false, reason: 'PERSONAL_WORKSPACE_RESTRICTED' });

    expect(
      evaluateAuthorization({
        actorId: 'u1',
        accessMode: 'authenticated',
        action: 'workspace:transfer_ownership',
        resourceType: 'workspace',
        workspaceId: 'w1',
        workspaceType: 'personal',
        workspaceRole: 'owner',
      }),
    ).toEqual({ allowed: false, reason: 'PERSONAL_WORKSPACE_RESTRICTED' });

    expect(
      evaluateAuthorization({
        actorId: 'u1',
        accessMode: 'authenticated',
        action: 'project:create',
        resourceType: 'project',
        workspaceId: 'w1',
        workspaceStatus: 'archived',
        workspaceRole: 'owner',
      }),
    ).toEqual({ allowed: false, reason: 'INVALID_RESOURCE_STATE' });

    expect(
      evaluateAuthorization({
        actorId: 'u1',
        accessMode: 'authenticated',
        action: 'workspace:restore',
        resourceType: 'workspace',
        workspaceId: 'w1',
        workspaceStatus: 'archived',
        workspaceRole: 'owner',
      }).allowed,
    ).toBe(true);
  });

  it('normalizes and validates slugs and return paths safely', () => {
    expect(normalizeSlug('  My Core Sync Lab!  ')).toBe('my-core-sync-lab');
    expect(isValidSlug('my-core-sync-lab')).toBe(true);
    expect(isValidSlug('-bad')).toBe(false);
    expect(isValidSlug('has space')).toBe(false);

    expect(sanitizeReturnPath('/w/core/projects')).toBe('/w/core/projects');
    expect(sanitizeReturnPath('https://evil.com')).toBe('/');
    expect(sanitizeReturnPath('//evil.com')).toBe('/');
    expect(sanitizeReturnPath('/auth/callback?code=1')).toBe('/');
    for (const path of [
      '/AUTH/sign-in',
      '/a/../auth/sign-in',
      '/%2fexample.test',
      '/%5Cexample.test',
      '/auth%2fcallback',
      '/bad%',
      '/a%0ab',
    ])
      expect(sanitizeReturnPath(path)).toBe('/');
  });
});
