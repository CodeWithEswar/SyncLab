import { Fragment, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  PERMISSION_CATEGORIES,
  ROLE_DESCRIPTIONS,
  WORKSPACE_ROLES,
  buildCanonicalPermissionMatrix,
  roleHasPermission,
  type EvaluatedPermissionCell,
  type Permission,
  type PermissionCategoryId,
  type WorkspaceRole,
} from '@synclab/permissions';
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  Icon,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tooltip,
  cn,
} from '@synclab/ui';

/**
 * Presentation-only permission gate. Never rely on this as a security boundary;
 * Fastify and PostgreSQL RLS enforce all authorization independently.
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

const CANONICAL_MATRIX = buildCanonicalPermissionMatrix();

const CATEGORY_FILTER_OPTIONS: readonly {
  readonly id: 'all' | PermissionCategoryId;
  readonly label: string;
}[] = [
  { id: 'all', label: 'All' },
  { id: 'workspace', label: 'Workspace' },
  { id: 'members', label: 'Members' },
  { id: 'invitations', label: 'Invitations' },
  { id: 'projects', label: 'Projects' },
  { id: 'studios', label: 'Studios' },
  { id: 'audit', label: 'Audit' },
];

export function PermissionStateIndicator({
  cell,
  label,
  roleLabel,
}: {
  readonly cell: EvaluatedPermissionCell;
  readonly label: string;
  readonly roleLabel: string;
}) {
  if (cell.state === 'allowed') {
    return (
      <span
        role="img"
        title={cell.reason}
        aria-label={`${roleLabel}: ${label} — Allowed. ${cell.reason}`}
        className="inline-flex size-6 items-center justify-center rounded-full border border-[var(--success-border)] bg-[var(--success-bg)] text-[var(--success-foreground)]"
      >
        <Icon name="check" size={13} strokeWidth={2.4} />
      </span>
    );
  }
  if (cell.state === 'conditional') {
    return (
      <Tooltip content={cell.reason}>
        <button
          type="button"
          aria-label={`${roleLabel}: ${label} — Conditional. ${cell.reason}`}
          className="inline-flex size-6 cursor-help items-center justify-center rounded-full border border-[var(--warning-border)] bg-[var(--warning-bg)] text-[var(--warning-foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
        >
          <Icon name="info" size={13} />
        </button>
      </Tooltip>
    );
  }
  return (
    <span
      role="img"
      title={cell.reason}
      aria-label={`${roleLabel}: ${label} — Restricted. ${cell.reason}`}
      className="inline-flex size-6 items-center justify-center rounded-full text-xs text-[var(--foreground-subtle)]"
    >
      <span aria-hidden="true">—</span>
    </span>
  );
}

function MatrixTable({
  currentRole,
  categoryFilter,
  expanded = false,
}: {
  readonly currentRole?: WorkspaceRole | undefined;
  readonly categoryFilter: 'all' | PermissionCategoryId;
  readonly expanded?: boolean;
}) {
  const groups = useMemo(() => {
    const activeCategories =
      categoryFilter === 'all'
        ? PERMISSION_CATEGORIES
        : PERMISSION_CATEGORIES.filter((c) => c.id === categoryFilter);
    return activeCategories
      .map((cat) => ({
        category: cat,
        rows: CANONICAL_MATRIX.filter((r) => r.category === cat.id),
      }))
      .filter((g) => g.rows.length > 0);
  }, [categoryFilter]);

  return (
    <Table className={cn(expanded ? 'min-w-[44rem]' : 'min-w-[35.5rem]')}>
      <TableHeader>
        <TableRow className="bg-[var(--sidebar)]">
          <TableHead className="sticky left-0 z-10 w-[10.25rem] max-w-[10.25rem] min-w-[10.25rem] border-r border-[var(--border)] bg-[var(--sidebar)] sm:w-[15rem] sm:max-w-[15rem] sm:min-w-[15rem]">
            Permission
          </TableHead>
          {WORKSPACE_ROLES.map((role) => {
            const isCurrent = currentRole === role;
            return (
              <TableHead
                key={role}
                scope="col"
                className={cn(
                  'text-center capitalize whitespace-nowrap',
                  isCurrent ? 'min-w-[7.25rem]' : 'min-w-[5.25rem]',
                  isCurrent && 'bg-[var(--selected-background)]/40 text-[var(--foreground)]',
                )}
              >
                <span className="inline-flex flex-nowrap items-center justify-center gap-1.5 whitespace-nowrap">
                  <span>{role}</span>
                  {isCurrent ? (
                    <Badge tone="info" size="sm" className="shrink-0 whitespace-nowrap">
                      You
                    </Badge>
                  ) : null}
                </span>
              </TableHead>
            );
          })}
        </TableRow>
      </TableHeader>
      <TableBody>
        {groups.map(({ category, rows }) => (
          <Fragment key={category.id}>
            <TableRow className="bg-[var(--sidebar)]/70 hover:bg-[var(--sidebar)]/70">
              <TableCell
                colSpan={WORKSPACE_ROLES.length + 1}
                className="py-2 text-[0.6875rem] font-semibold tracking-[0.04em] text-[var(--foreground-subtle)] uppercase"
              >
                <span className="sticky left-3 inline-block">{category.label}</span>
              </TableCell>
            </TableRow>
            {rows.map((row) => (
              <TableRow key={row.id} className="group">
                <TableCell className="sticky left-0 z-10 w-[10.25rem] max-w-[10.25rem] min-w-[10.25rem] border-r border-[var(--border)] bg-[var(--card)] py-2.5 align-middle transition-colors duration-[var(--duration-fast)] group-hover:bg-[color-mix(in_srgb,var(--surface-hover)_55%,var(--card))] sm:w-[15rem] sm:max-w-[15rem] sm:min-w-[15rem]">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className="line-clamp-2 text-[0.75rem] leading-snug font-medium text-[var(--foreground)] sm:text-[0.8125rem]">
                      {row.label}
                    </span>
                    {row.dbParityNote ? (
                      <Tooltip content={row.dbParityNote}>
                        <button
                          type="button"
                          aria-label={`Database policy note for ${row.label}`}
                          className="inline-flex size-4 shrink-0 cursor-help items-center justify-center rounded-full text-[var(--warning-foreground)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]"
                        >
                          <Icon name="warning" size={12} />
                        </button>
                      </Tooltip>
                    ) : null}
                  </div>
                  <span className="block truncate font-mono text-[0.625rem] text-[var(--foreground-subtle)] sm:text-[0.6875rem]">
                    {row.permission}
                  </span>
                </TableCell>
                {WORKSPACE_ROLES.map((role) => {
                  const isCurrent = currentRole === role;
                  return (
                    <TableCell
                      key={role}
                      className={cn(
                        'py-2.5 text-center',
                        isCurrent && 'bg-[var(--selected-background)]/20',
                      )}
                    >
                      <PermissionStateIndicator
                        cell={row.roles[role]}
                        label={row.label}
                        roleLabel={role}
                      />
                    </TableCell>
                  );
                })}
              </TableRow>
            ))}
          </Fragment>
        ))}
      </TableBody>
    </Table>
  );
}

export function PermissionMatrix({ currentRole }: { readonly currentRole?: WorkspaceRole }) {
  const [categoryFilter, setCategoryFilter] = useState<'all' | PermissionCategoryId>('all');
  const [expanded, setExpanded] = useState(false);
  const expandBtnRef = useRef<HTMLButtonElement | null>(null);

  const handleExpandedChange = (nextOpen: boolean) => {
    setExpanded(nextOpen);
    if (!nextOpen) {
      queueMicrotask(() => {
        if (expandBtnRef.current?.isConnected) {
          expandBtnRef.current.focus();
        }
      });
    }
  };

  return (
    <div className="min-w-0 space-y-3">
      {/* Single-row filter bar, legend & right-pinned expand control */}
      <div className="flex min-w-0 flex-nowrap items-center justify-between gap-2">
        <div
          role="group"
          aria-label="Filter permissions by category"
          className="scrollbar-none flex min-w-0 flex-1 items-center gap-1 overflow-x-auto overscroll-x-contain pr-2"
        >
          {CATEGORY_FILTER_OPTIONS.map((opt) => {
            const active = categoryFilter === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                onClick={() => setCategoryFilter(opt.id)}
                className={cn(
                  'inline-flex h-7 shrink-0 cursor-pointer items-center rounded-full border px-2.5 text-xs font-medium whitespace-nowrap transition-colors duration-[var(--duration-fast)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]',
                  active
                    ? 'border-[var(--foreground)] bg-[var(--foreground)] text-[var(--background)]'
                    : 'border-[var(--border)] bg-transparent text-[var(--foreground-muted)] hover:border-[var(--border-strong)] hover:text-[var(--foreground)]',
                )}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <div className="flex shrink-0 items-center gap-3 border-l border-[var(--border)] pl-2 sm:border-l-0 sm:pl-0">
          <div className="hidden items-center gap-3 text-[0.6875rem] text-[var(--foreground-muted)] sm:flex">
            <span className="inline-flex items-center gap-1">
              <Icon name="check" size={12} className="text-[var(--success-foreground)]" />
              Allowed
            </span>
            <span className="inline-flex items-center gap-1">
              <Icon name="info" size={12} className="text-[var(--warning-foreground)]" />
              Conditional
            </span>
            <span className="inline-flex items-center gap-1">
              <span aria-hidden="true">—</span>
              Restricted
            </span>
          </div>

          <Tooltip content="Expand permission matrix">
            <Button
              ref={expandBtnRef}
              type="button"
              variant="ghost"
              size="sm"
              aria-label="Expand permission matrix"
              onClick={() => setExpanded(true)}
              className="size-8 min-h-0 shrink-0 p-0 text-[var(--foreground-muted)] hover:text-[var(--foreground)]"
            >
              <Icon name="expand" size={15} />
            </Button>
          </Tooltip>
        </div>
      </div>

      <MatrixTable currentRole={currentRole} categoryFilter={categoryFilter} />

      <Dialog open={expanded} onOpenChange={handleExpandedChange}>
        <DialogContent
          title="Role permission matrix"
          description="Generated from the canonical RBAC registry. Role access shown for active team workspaces; member-specific effective permissions are available on the Members page."
          className="max-h-[90dvh] w-[min(64rem,calc(100%-1.5rem))] p-4 sm:p-5"
        >
          <MatrixTable currentRole={currentRole} categoryFilter={categoryFilter} expanded />
        </DialogContent>
      </Dialog>
    </div>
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
