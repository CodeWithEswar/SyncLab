import { describe, expect, it } from 'vitest';
import {
  PERMISSION_CATEGORIES,
  PERMISSION_REGISTRY,
  ROLE_PERMISSIONS,
  WORKSPACE_ROLES,
  buildCanonicalPermissionMatrix,
  evaluateAuthorization,
  evaluateEffectiveMemberPermissions,
} from './index.js';

describe('Canonical permission registry & contextual RBAC consistency', () => {
  it('registers only real canonical Permission IDs across valid categories', () => {
    const categoryIds = new Set(PERMISSION_CATEGORIES.map((c) => c.id));
    const seenIds = new Set<string>();
    for (const entry of PERMISSION_REGISTRY) {
      expect(categoryIds.has(entry.category)).toBe(true);
      expect(seenIds.has(entry.id)).toBe(false);
      seenIds.add(entry.id);
      const anyRoleHasIt = WORKSPACE_ROLES.some((r) => ROLE_PERMISSIONS[r].has(entry.permission));
      expect(anyRoleHasIt).toBe(true);
    }
  });

  it('prevents admins from reissuing admin invitations or inviting admins', () => {
    const resendAdmin = evaluateAuthorization({
      actorId: 'admin-1',
      accessMode: 'authenticated',
      action: 'invitation:resend',
      resourceType: 'invitation',
      workspaceId: 'ws-1',
      workspaceType: 'team',
      workspaceStatus: 'active',
      workspaceRole: 'admin',
      membershipStatus: 'active',
      targetRole: 'admin',
    });
    expect(resendAdmin).toEqual({ allowed: false, reason: 'TARGET_ROLE_RESTRICTED' });

    const inviteAdmin = evaluateAuthorization({
      actorId: 'admin-1',
      accessMode: 'authenticated',
      action: 'member:invite',
      resourceType: 'invitation',
      workspaceId: 'ws-1',
      workspaceType: 'team',
      workspaceStatus: 'active',
      workspaceRole: 'admin',
      membershipStatus: 'active',
      targetRole: 'admin',
    });
    expect(inviteAdmin).toEqual({ allowed: false, reason: 'TARGET_ROLE_RESTRICTED' });
  });

  it('builds a matrix matching ROLE_PERMISSIONS and marks admin conditional rows honestly', () => {
    const rows = buildCanonicalPermissionMatrix();
    const byId = new Map(rows.map((r) => [r.id, r]));

    expect(byId.get('workspace:archive')?.roles.owner.state).toBe('allowed');
    expect(byId.get('workspace:archive')?.roles.admin.state).toBe('denied');
    expect(byId.get('member:invite:admin')?.roles.owner.state).toBe('allowed');
    expect(byId.get('member:invite:admin')?.roles.admin.state).toBe('denied');
    expect(byId.get('member:update:editor_viewer')?.roles.admin.state).toBe('conditional');
    expect(byId.get('member:remove:editor_viewer')?.roles.admin.state).toBe('conditional');
    expect(byId.get('member:leave')?.roles.owner.state).toBe('denied');
    expect(byId.get('member:leave')?.roles.viewer.state).toBe('allowed');
    expect(byId.get('project:archive')?.roles.editor.state).toBe('denied');
    expect(byId.get('audit:read')?.roles.editor.state).toBe('denied');
    expect(byId.get('audit:read')?.roles.admin.state).toBe('allowed');
  });

  it('evaluates member effective permissions with personal and archived restrictions', () => {
    const personalOwner = evaluateEffectiveMemberPermissions({
      memberId: 'owner-1',
      role: 'owner',
      membershipStatus: 'active',
      workspaceId: 'ws-personal',
      workspaceType: 'personal',
      workspaceStatus: 'active',
    });
    const mapPersonal = new Map(personalOwner.map((i) => [i.id, i]));
    expect(mapPersonal.get('member:invite:admin')?.state).toBe('denied');
    expect(mapPersonal.get('workspace:transfer_ownership')?.state).toBe('denied');
    expect(mapPersonal.get('member:leave')?.state).toBe('denied');

    const archivedAdmin = evaluateEffectiveMemberPermissions({
      memberId: 'admin-1',
      role: 'admin',
      membershipStatus: 'active',
      workspaceId: 'ws-arch',
      workspaceType: 'team',
      workspaceStatus: 'archived',
    });
    const mapArchived = new Map(archivedAdmin.map((i) => [i.id, i]));
    expect(mapArchived.get('workspace:read')?.state).toBe('allowed');
    expect(mapArchived.get('workspace:update')?.state).toBe('denied');
    expect(mapArchived.get('project:create')?.state).toBe('denied');
    expect(mapArchived.get('audit:read')?.state).toBe('allowed');

    const removedOwner = evaluateEffectiveMemberPermissions({
      memberId: 'ex-owner',
      role: 'owner',
      membershipStatus: 'removed',
      workspaceId: 'ws-team',
      workspaceType: 'team',
      workspaceStatus: 'active',
    });
    expect(removedOwner.every((i) => i.state === 'denied')).toBe(true);
  });

  it('denies unknown roles and unknown permissions by default', () => {
    const badRole = evaluateAuthorization({
      actorId: 'u-1',
      accessMode: 'authenticated',
      action: 'workspace:read',
      resourceType: 'workspace',
      workspaceId: 'ws-1',
      workspaceRole: 'superadmin' as never,
    });
    expect(badRole).toEqual({ allowed: false, reason: 'UNKNOWN_ROLE_OR_PERMISSION' });

    const badPerm = evaluateAuthorization({
      actorId: 'u-1',
      accessMode: 'authenticated',
      action: 'workspace:nuke' as never,
      resourceType: 'workspace',
      workspaceId: 'ws-1',
      workspaceRole: 'owner',
    });
    expect(badPerm).toEqual({ allowed: false, reason: 'INSUFFICIENT_ROLE' });
  });
});
