import { useRef } from 'react';
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Icon,
  LoadingState,
  SystemStateIllustration,
  Timestamp,
} from '@synclab/ui';
import type { SimulationSessionRecord } from '@synclab/core';

export interface SavedSessionsDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly sessions: readonly SimulationSessionRecord[];
  readonly loading: boolean;
  readonly error: string | null;
  readonly warning?: string | null;
  readonly cloudAvailable?: boolean;
  readonly currentUserId?: string | null;
  readonly activeSessionId: string | null;
  readonly onRefresh?: () => Promise<void>;
  readonly onResume: (session: SimulationSessionRecord) => Promise<void>;
  readonly onDuplicate: (session: SimulationSessionRecord) => Promise<void>;
  readonly onShareToCloud?: (session: SimulationSessionRecord) => Promise<void>;
  readonly onExport: (session: SimulationSessionRecord) => Promise<void>;
  readonly onDelete: (session: SimulationSessionRecord) => Promise<void>;
  readonly onImportFile: (rawJson: string) => Promise<void>;
}

export function SavedSessionsDialog({
  open,
  onOpenChange,
  sessions,
  loading,
  error,
  warning = null,
  cloudAvailable = false,
  currentUserId = null,
  activeSessionId,
  onRefresh,
  onResume,
  onDuplicate,
  onShareToCloud,
  onExport,
  onDelete,
  onImportFile,
}: SavedSessionsDialogProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const text = await file.text();
    await onImportFile(text);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Saved simulations"
        description={
          cloudAvailable
            ? 'Team cloud sessions are shared with everyone in this project. Local sessions stay in this browser.'
            : 'Resume, duplicate, export, or import isolated experiments stored in this browser.'
        }
        className="max-h-[90dvh] w-[calc(100vw-1.5rem)] max-w-xl"
      >
        <div className="space-y-3">
          <div className="flex flex-nowrap items-center justify-between gap-2">
            <span className="truncate text-xs text-[var(--foreground-muted)] tabular-nums">
              {sessions.length} saved session{sessions.length === 1 ? '' : 's'}
            </span>
            <div className="flex shrink-0 items-center gap-1.5">
              {onRefresh ? (
                <Button
                  type="button"
                  variant="icon"
                  size="compact"
                  aria-label="Refresh saved simulations"
                  disabled={loading}
                  onClick={() => void onRefresh()}
                  className="size-7 min-h-0 rounded-full border border-[var(--border)] p-0"
                >
                  <Icon
                    name="refresh"
                    size={13}
                    {...(loading ? { className: 'animate-spin' } : {})}
                  />
                </Button>
              ) : null}
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                className="sr-only"
                onChange={(e) => void handleFileChange(e)}
              />
              <Button
                type="button"
                size="compact"
                variant="outline"
                className="shrink-0 whitespace-nowrap"
                onClick={() => fileInputRef.current?.click()}
              >
                <Icon name="download" size={13} className="rotate-180" />
                Import JSON
              </Button>
            </div>
          </div>

          {warning ? (
            <p className="rounded-[var(--radius-panel)] border border-[var(--warning-border)] bg-[var(--warning-bg)] px-3 py-2 text-xs text-[var(--warning-foreground)]">
              {warning}
            </p>
          ) : null}

          {loading ? (
            <LoadingState label="Loading saved simulations…" />
          ) : error ? (
            <p className="rounded-[var(--radius-panel)] border border-[var(--danger-border)] bg-[var(--danger-bg)] p-3 text-xs text-[var(--danger-foreground)]">
              {error}
            </p>
          ) : sessions.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-1.5 py-6 text-center">
              <SystemStateIllustration kind="empty-operations" size="sm" />
              <p className="text-xs font-semibold text-[var(--foreground)]">
                No saved simulations yet
              </p>
              <p className="max-w-xs text-xs text-[var(--foreground-muted)]">
                {cloudAvailable
                  ? 'Save your current queue experiment to Team cloud so teammates can inspect and resume it.'
                  : 'Save your current queue experiment from the Session menu to resume it later.'}
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[var(--border)] rounded-[var(--radius-panel)] border border-[var(--border)]">
              {sessions.map((session) => {
                const isActive = session.id === activeSessionId;
                const isCloud = session.persistenceMode === 'cloud';
                const authorLabel = isCloud
                  ? currentUserId && session.createdBy === currentUserId
                    ? 'By you'
                    : 'Team member'
                  : 'This device';
                return (
                  <li
                    key={`${session.persistenceMode}:${session.id}`}
                    className="flex flex-col gap-2.5 px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                        <span className="truncate text-xs font-semibold text-[var(--foreground)]">
                          {session.name}
                        </span>
                        <Badge
                          tone={isCloud ? 'info' : 'outline'}
                          size="compact"
                          className="shrink-0 whitespace-nowrap"
                        >
                          {isCloud ? 'Team' : 'Local'}
                        </Badge>
                        {isActive ? (
                          <Badge
                            tone="success"
                            size="compact"
                            className="shrink-0 whitespace-nowrap"
                          >
                            Active
                          </Badge>
                        ) : null}
                      </div>
                      {session.description ? (
                        <p className="truncate text-[0.6875rem] text-[var(--foreground-secondary)]">
                          {session.description}
                        </p>
                      ) : null}
                      <div className="flex flex-wrap items-center gap-1.5 text-[0.6875rem] text-[var(--foreground-muted)]">
                        <span>{authorLabel}</span>
                        <span>·</span>
                        <span className="font-mono">cp #{session.latestCheckpointSeq}</span>
                        <span>·</span>
                        <Timestamp value={session.updatedAt} />
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center justify-end gap-1.5">
                      <Button
                        type="button"
                        size="compact"
                        variant="outline"
                        className="flex-1 whitespace-nowrap sm:flex-none"
                        onClick={() => void onResume(session)}
                      >
                        Resume
                      </Button>
                      <DropdownMenu modal={false}>
                        <DropdownMenuTrigger asChild>
                          <Button
                            type="button"
                            variant="icon"
                            size="compact"
                            aria-label={`Actions for ${session.name}`}
                            className="size-7 min-h-0 shrink-0 rounded-full border border-[var(--border)] p-0"
                          >
                            <Icon name="more" size={14} />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="min-w-[12rem]">
                          {!isCloud && cloudAvailable && onShareToCloud ? (
                            <>
                              <DropdownMenuItem onSelect={() => void onShareToCloud(session)}>
                                <Icon name="globe" size={14} />
                                Share to team
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                            </>
                          ) : null}
                          <DropdownMenuItem onSelect={() => void onDuplicate(session)}>
                            <Icon name="copy" size={14} />
                            Duplicate
                          </DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => void onExport(session)}>
                            <Icon name="download" size={14} />
                            Export JSON
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem destructive onSelect={() => void onDelete(session)}>
                            <Icon name="delete" size={14} />
                            Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
