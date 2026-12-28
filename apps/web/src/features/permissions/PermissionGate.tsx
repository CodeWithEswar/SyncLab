import type { ReactNode } from 'react';
import {
  ROLE_DESCRIPTIONS,
  WORKSPACE_ROLES,
  roleHasPermission,
  type Permission,
  type WorkspaceRole,
} from '@synclab/permissions';
import { Badge, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@synclab/ui';

/**
 * Presentation-only permission gate. Never rely on this as a security boundary.
 */
export function PermissionGate({
  role,
  permission,
  fallback = null,
  children,
}: {
  readonly role: WorkspaceRole | undefined;
  readonly permission: Permission;
  readonly fallback?: ReactNode;
  readonly children: ReactNode;
}) {
  if (!role || !roleHasPermission(role, permission)) {
    return <>{fallback}</>;
  }
  return <>{children}</>;
}

const MATRIX_ROWS: readonly { label: string; permission: Permission }[] = [
  { label: 'View workspace', permission: 'workspace:read' },
  { label: 'Update workspace', permission: 'workspace:update' },
  { label: 'Archive workspace', permission: 'workspace:archive' },
  { label: 'Delete workspace', permission: 'workspace:delete' },
  { label: 'Transfer ownership', permission: 'workspace:transfer_ownership' },
  { label: 'View members', permission: 'member:read' },
  { label: 'Invite editors/viewers', permission: 'member:invite' },
  { label: 'Create projects', permission: 'project:create' },
  { label: 'Edit projects', permission: 'project:update' },
  { label: 'Archive projects', permission: 'project:archive' },
  { label: 'Delete projects', permission: 'project:delete' },
  { label: 'View audit logs', permission: 'audit:read' },
];

export function PermissionMatrix({ currentRole }: { readonly currentRole?: WorkspaceRole }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Permission</TableHead>
          {WORKSPACE_ROLES.map((role) => (
            <TableHead key={role} className="capitalize">
              {role}
              {currentRole === role ? (
                <Badge tone="info" className="ml-1.5">
                  You
                </Badge>
              ) : null}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {MATRIX_ROWS.map((row) => (
          <TableRow key={row.permission}>
            <TableCell className="font-medium text-[var(--foreground)]">{row.label}</TableCell>
            {WORKSPACE_ROLES.map((role) => (
              <TableCell key={role} className="font-mono text-xs">
                {roleHasPermission(role, row.permission) ? 'Allowed' : '—'}
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

export function RoleBadge({ role }: { readonly role: WorkspaceRole }) {
  const tone =
    role === 'owner'
      ? 'info'
      : role === 'admin'
        ? 'success'
        : role === 'editor'
          ? 'neutral'
          : 'outline';
  return (
    <Badge tone={tone} title={ROLE_DESCRIPTIONS[role]} className="capitalize">
      {role}
    </Badge>
  );
}
