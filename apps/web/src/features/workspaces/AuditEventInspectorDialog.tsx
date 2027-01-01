import { sanitizeAuditMetadata } from '@synclab/permissions';
import { Badge, CodeBlock, CopyableValue, Dialog, DialogContent, Timestamp } from '@synclab/ui';
import { formatAuditAction, resolveEventActor } from './WorkspaceActivityTimeline';
import type { AuditEventDto, MemberDto } from './workspace-api';

function truncateId(value: string): string {
  return value.length > 16 ? `${value.slice(0, 8)}…${value.slice(-4)}` : value;
}

/**
 * Read-only audit event inspector reused across Project Settings and Workspace Activity.
 * Displays strictly allowlisted metadata — never exposes secrets, tokens, or raw payloads.
 */
export function AuditEventInspectorDialog({
  event,
  members = [],
  open,
  onOpenChange,
}: {
  readonly event: AuditEventDto | null;
  readonly members?: readonly MemberDto[];
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}) {
  const membersById = new Map(members.map((m) => [m.userId, m]));
  const meta = event ? formatAuditAction(event.action) : null;
  const actor = event ? resolveEventActor(event.actorId, membersById) : null;
  const safeMetadata = event ? sanitizeAuditMetadata(event.metadata) : {};

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={event ? `Audit event · ${event.action}` : 'Audit event'}>
        {event && meta && actor ? (
          <div className="space-y-3.5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                tone={
                  event.outcome === 'success'
                    ? 'success'
                    : event.outcome === 'denied'
                      ? 'warning'
                      : 'danger'
                }
                size="sm"
                className="capitalize"
              >
                {event.outcome}
              </Badge>
              <Badge tone="neutral" size="sm" className="capitalize">
                {meta.category}
              </Badge>
              <Badge tone="neutral" size="sm">
                Immutable
              </Badge>
            </div>

            <div className="divide-y divide-[var(--border)] rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--sidebar)]/50 px-3.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <span className="text-[var(--foreground-muted)]">Actor</span>
                <span className="font-medium text-[var(--foreground)]">{actor.displayName}</span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <span className="text-[var(--foreground-muted)]">Summary</span>
                <span className="text-[var(--foreground)]">
                  {actor.displayName} {meta.verb}
                </span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <span className="text-[var(--foreground-muted)]">Event ID</span>
                <CopyableValue
                  label="Event ID"
                  value={event.id}
                  displayValue={truncateId(event.id)}
                  className="rounded-full"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <span className="text-[var(--foreground-muted)]">Request ID</span>
                <CopyableValue
                  label="Request ID"
                  value={event.requestId}
                  displayValue={truncateId(event.requestId)}
                  className="rounded-full"
                />
              </div>
              {event.resourceId ? (
                <div className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <span className="text-[var(--foreground-muted)]">
                    Resource ({event.resourceType})
                  </span>
                  <CopyableValue
                    label="Resource ID"
                    value={event.resourceId}
                    displayValue={truncateId(event.resourceId)}
                    className="rounded-full"
                  />
                </div>
              ) : null}
              <div className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <span className="text-[var(--foreground-muted)]">Recorded at</span>
                <Timestamp
                  value={event.createdAt}
                  mode="local"
                  className="text-[var(--foreground)]"
                />
              </div>
            </div>

            {Object.keys(safeMetadata).length > 0 ? (
              <CodeBlock
                title="Sanitized metadata"
                code={JSON.stringify(safeMetadata, null, 2)}
                language="json"
                allowCopy
                defaultWrap
                showLineNumbers={false}
                maxHeight={180}
              />
            ) : (
              <p className="text-xs text-[var(--foreground-muted)]">
                No additional allowlisted metadata recorded for this event.
              </p>
            )}
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
