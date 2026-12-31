import { useMemo } from 'react';
import { PERMISSION_CATEGORIES, ROLE_DESCRIPTIONS, type WorkspaceRole } from '@synclab/permissions';
import { Avatar, Badge, Icon, Sheet, SheetContent, Skeleton, Tooltip } from '@synclab/ui';
import { RequestFailure } from '../workspaces/RequestFailure';
import { useMemberPermissionsQuery } from '../workspaces/useWorkspaceQueries';
import type { MemberDto } from '../workspaces/workspace-api';

const ROLE_LABELS: Readonly<Record<WorkspaceRole, string>> = {
  owner: 'Owner',
  admin: 'Admin',
  editor: 'Editor',
  viewer: 'Viewer',
};

export interface MemberPermissionsSheetProps {
  readonly workspaceId: string;
  readonly member: MemberDto | null;
  readonly onOpenChange: (open: boolean) => void;
}

/**
 * Server-backed effective permission inspector for an individual workspace member.
 * Always fetches authoritative decisions from Fastify; never displays dummy allowances while loading.
 */
export function MemberPermissionsSheet({
  workspaceId,
  member,
  onOpenChange,
}: MemberPermissionsSheetProps) {
  const open = member !== null;
  const query = useMemberPermissionsQuery(workspaceId, member?.userId, open);

  const summary = useMemo(() => {
    const list = query.data?.permissions ?? [];
    let allowed = 0;
    let conditional = 0;
    let denied = 0;
    for (const p of list) {
      if (p.state === 'allowed') allowed += 1;
      else if (p.state === 'conditional') conditional += 1;
      else denied += 1;
    }
    return { allowed, conditional, denied };
  }, [query.data?.permissions]);

  const grouped = useMemo(() => {
    const list = query.data?.permissions ?? [];
    return PERMISSION_CATEGORIES.map((category) => ({
      category,
      items: list.filter((item) => item.category === category.id),
    })).filter((g) => g.items.length > 0);
  }, [query.data?.permissions]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        title={member ? `${member.displayName}` : 'Effective permissions'}
        description="Effective permissions evaluated by Fastify for this workspace context."
        className="w-[min(28rem,100vw)]"
      >
        {member ? (
          <div className="flex flex-col gap-4">
            {/* Member identity banner */}
            <div className="flex items-center gap-3 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--sidebar)] p-3">
              <Avatar
                name={member.displayName}
                size="lg"
                src={member.avatarUrl}
                seed={member.userId}
              />
              <div className="min-w-0 flex-1 space-y-1">
                <p className="truncate text-sm font-semibold text-[var(--foreground)]">
                  {member.displayName}
                </p>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge tone="neutral" size="sm" title={ROLE_DESCRIPTIONS[member.role]}>
                    {ROLE_LABELS[member.role]}
                  </Badge>
                  <Badge
                    tone={member.status === 'active' ? 'success' : 'neutral'}
                    size="sm"
                    className="capitalize"
                  >
                    {member.status}
                  </Badge>
                  {query.data ? (
                    <Badge tone="outline" size="sm" className="capitalize">
                      {query.data.workspaceType} · {query.data.workspaceStatus.replace('_', ' ')}
                    </Badge>
                  ) : null}
                </div>
              </div>
            </div>

            {query.isLoading ? (
              <div className="space-y-2.5" aria-busy="true" aria-label="Loading permissions">
                {[0, 1, 2, 3, 4, 5].map((i) => (
                  <div
                    key={i}
                    className="flex items-center justify-between gap-3 rounded-[12px] border border-[var(--border)] px-3 py-2.5"
                  >
                    <Skeleton className="h-3.5 w-36 rounded-full" />
                    <Skeleton className="h-5 w-16 rounded-full" />
                  </div>
                ))}
              </div>
            ) : query.isError ? (
              <RequestFailure
                error={query.error}
                retry={() => void query.refetch()}
                busy={query.isFetching}
              />
            ) : (
              <>
                <div className="grid grid-cols-3 gap-2">
                  <div className="rounded-[12px] border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-center">
                    <p className="font-mono text-base font-bold text-[var(--success-foreground)] tabular-nums">
                      {summary.allowed}
                    </p>
                    <p className="text-[0.6875rem] text-[var(--foreground-muted)]">Allowed</p>
                  </div>
                  <div className="rounded-[12px] border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-center">
                    <p className="font-mono text-base font-bold text-[var(--warning-foreground)] tabular-nums">
                      {summary.conditional}
                    </p>
                    <p className="text-[0.6875rem] text-[var(--foreground-muted)]">Conditional</p>
                  </div>
                  <div className="rounded-[12px] border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-center">
                    <p className="font-mono text-base font-bold text-[var(--foreground-muted)] tabular-nums">
                      {summary.denied}
                    </p>
                    <p className="text-[0.6875rem] text-[var(--foreground-muted)]">Restricted</p>
                  </div>
                </div>

                <div className="space-y-4">
                  {grouped.map(({ category, items }) => (
                    <section key={category.id} className="space-y-1.5">
                      <h3 className="text-[0.6875rem] font-semibold tracking-[0.04em] text-[var(--foreground-subtle)] uppercase">
                        {category.label}
                      </h3>
                      <ul className="divide-y divide-[var(--border)] overflow-hidden rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--card)]">
                        {items.map((item) => (
                          <li
                            key={item.id}
                            className="flex items-start justify-between gap-3 px-3 py-2.5"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <span className="truncate text-xs font-medium text-[var(--foreground)]">
                                  {item.label}
                                </span>
                                {item.dbParityNote ? (
                                  <Tooltip content={item.dbParityNote}>
                                    <span className="text-[var(--warning-foreground)]">
                                      <Icon name="warning" size={12} />
                                    </span>
                                  </Tooltip>
                                ) : null}
                              </div>
                              <p className="mt-0.5 text-[0.6875rem] text-[var(--foreground-muted)]">
                                {item.reason}
                              </p>
                            </div>
                            <span
                              className={
                                item.state === 'allowed'
                                  ? 'inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--success-border)] bg-[var(--success-bg)] px-2 py-0.5 text-[0.6875rem] font-medium text-[var(--success-foreground)]'
                                  : item.state === 'conditional'
                                    ? 'inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--warning-border)] bg-[var(--warning-bg)] px-2 py-0.5 text-[0.6875rem] font-medium text-[var(--warning-foreground)]'
                                    : 'inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--sidebar)] px-2 py-0.5 text-[0.6875rem] font-medium text-[var(--foreground-subtle)]'
                              }
                            >
                              {item.state === 'allowed' ? (
                                <>
                                  <Icon name="check" size={11} />
                                  Allowed
                                </>
                              ) : item.state === 'conditional' ? (
                                <>
                                  <Icon name="info" size={11} />
                                  Conditional
                                </>
                              ) : (
                                <>
                                  <span aria-hidden="true">—</span>
                                  Restricted
                                </>
                              )}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </section>
                  ))}
                </div>
              </>
            )}
          </div>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
