import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import type { ManagedDeviceRecord, TopologyTrafficEvent } from '@synclab/core';
import {
  Badge,
  Button,
  Icon,
  Select,
  SystemStateIllustration,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Timestamp,
  Tooltip,
  cn,
} from '@synclab/ui';
import {
  TOPOLOGY_OPERATIONS,
  getOperationsForTarget,
  parseTopologyCommand,
  type ConsoleEvent,
  type ConsoleRequestRecord,
  type ConsoleTargetKind,
  type TopologyOperationId,
} from './topology-console';

export interface ExecutionTargetOption {
  readonly id: string;
  readonly label: string;
  readonly kind: ConsoleTargetKind;
}

export interface ExecutionTerminalPanelProps {
  readonly devices: readonly ManagedDeviceRecord[];
  readonly selectedTargetId: string;
  readonly onSelectedTargetChange: (targetId: string) => void;
  readonly events: readonly ConsoleEvent[];
  readonly traffic: readonly TopologyTrafficEvent[];
  readonly droppedCount: number;
  readonly consolePaused: boolean;
  readonly onTogglePause: () => void;
  readonly onClearTraffic: () => void;
  readonly onClearTerminal: () => void;
  readonly running: boolean;
  readonly onExecute: (opId: TopologyOperationId, target: ExecutionTargetOption) => Promise<void>;
  readonly accessibleContent?: ReactNode;
}

const SEVERITY_STYLE: Readonly<Record<ConsoleEvent['severity'], string>> = {
  info: 'text-[var(--foreground-muted)]',
  success: 'text-[var(--success-foreground)]',
  warning: 'text-[var(--warning-foreground)]',
  error: 'text-[var(--danger-foreground)]',
};

export function ExecutionTerminalPanel({
  devices,
  selectedTargetId,
  onSelectedTargetChange,
  events,
  traffic,
  droppedCount,
  consolePaused,
  onTogglePause,
  onClearTraffic,
  onClearTerminal,
  running,
  onExecute,
  accessibleContent,
}: ExecutionTerminalPanelProps) {
  const targets = useMemo<readonly ExecutionTargetOption[]>(
    () => [
      ...devices.map((d) => ({
        id: d.identity.deviceId,
        label: d.config.displayName,
        kind: 'device' as const,
      })),
      { id: 'service:api', label: 'Fastify Sync API', kind: 'service' as const },
    ],
    [devices],
  );

  const activeTarget = targets.find((t) => t.id === selectedTargetId) ??
    targets[0] ?? {
      id: 'service:api',
      label: 'Fastify Sync API',
      kind: 'service' as const,
    };

  const availableOps = useMemo(
    () => getOperationsForTarget(activeTarget.kind),
    [activeTarget.kind],
  );

  const [selectedOpId, setSelectedOpId] = useState<TopologyOperationId>(
    availableOps[0]?.id ?? 'health.check',
  );
  const [commandInput, setCommandInput] = useState('');
  const [cmdHistory, setCmdHistory] = useState<string[]>([]);
  const [historyIdx, setHistoryIdx] = useState(-1);
  const [panelSize, setPanelSize] = useState<'normal' | 'tall' | 'collapsed'>('normal');
  const [autoScroll, setAutoScroll] = useState(true);
  const [inputError, setInputError] = useState<string | null>(null);
  const outputRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!availableOps.some((o) => o.id === selectedOpId)) {
      const next = availableOps[0]?.id;
      if (next) setSelectedOpId(next);
    }
  }, [availableOps, selectedOpId]);

  useEffect(() => {
    if (autoScroll && outputRef.current) {
      outputRef.current.scrollTop = outputRef.current.scrollHeight;
    }
  }, [events.length, autoScroll]);

  const requests = useMemo<readonly ConsoleRequestRecord[]>(
    () => events.map((e) => e.request).filter((r): r is ConsoleRequestRecord => Boolean(r)),
    [events],
  );

  const problems = useMemo(
    () => events.filter((e) => e.severity === 'error' || e.severity === 'warning'),
    [events],
  );

  const suggestions = useMemo(() => {
    const q = commandInput.trim().toLowerCase();
    if (!q) return [];
    return TOPOLOGY_OPERATIONS.filter(
      (op) =>
        op.targetKinds.includes(activeTarget.kind) &&
        (op.command.startsWith(q) || op.command.includes(q)),
    ).slice(0, 4);
  }, [commandInput, activeTarget.kind]);

  const submitCommand = async () => {
    const trimmed = commandInput.trim();
    if (!trimmed || running) return;
    const parsed = parseTopologyCommand(trimmed, activeTarget.kind);
    if (!parsed.ok) {
      setInputError(parsed.error);
      return;
    }
    setInputError(null);
    setCmdHistory((prev) => [trimmed, ...prev.filter((c) => c !== trimmed)].slice(0, 20));
    setHistoryIdx(-1);
    setCommandInput('');
    await onExecute(parsed.spec.id, activeTarget);
  };

  const handleCommandKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      void submitCommand();
    } else if (e.key === 'Tab' && suggestions[0]) {
      e.preventDefault();
      setCommandInput(suggestions[0].command);
    } else if (e.key === 'Escape') {
      setCommandInput('');
      setInputError(null);
    } else if (e.key === 'ArrowUp' && cmdHistory.length > 0) {
      e.preventDefault();
      const next = Math.min(cmdHistory.length - 1, historyIdx + 1);
      setHistoryIdx(next);
      setCommandInput(cmdHistory[next] ?? '');
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      const next = historyIdx - 1;
      setHistoryIdx(next);
      setCommandInput(next >= 0 ? (cmdHistory[next] ?? '') : '');
    }
  };

  const handleCopyOutput = async () => {
    const text = events
      .map(
        (e) => `[${new Date(e.timestamp).toISOString().slice(11, 23)}] [${e.phase}] ${e.message}`,
      )
      .join('\n');
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Clipboard API unavailable
    }
  };

  const bodyHeightClass =
    panelSize === 'collapsed' ? 'hidden' : panelSize === 'tall' ? 'h-[420px]' : 'h-[240px]';

  return (
    <div
      data-ui-code="dark"
      className="w-full min-w-0 overflow-hidden rounded-[var(--radius-card)] border border-[var(--code-border)] bg-[var(--code-background)]"
    >
      {/* Unified compact VS Code-style execution toolbar */}
      <div className="flex min-w-0 flex-col gap-2 border-b border-[var(--code-border)] bg-[var(--code-header)] px-3 py-2.5 lg:flex-row lg:items-center lg:justify-between lg:py-2">
        <div className="flex min-w-0 items-center justify-between gap-2 lg:w-auto lg:shrink-0">
          <div className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-[var(--foreground)]">
            <Icon name="terminal" size={14} className="shrink-0 text-[var(--foreground-muted)]" />
            <span className="truncate whitespace-nowrap">Execution Console</span>
          </div>

          <div className="flex shrink-0 items-center gap-0.5 lg:hidden">
            <Tooltip content={autoScroll ? 'Pause auto-scroll' : 'Resume auto-scroll'}>
              <Button
                type="button"
                size="compact"
                variant="icon"
                aria-label={autoScroll ? 'Pause auto-scroll' : 'Resume auto-scroll'}
                aria-pressed={autoScroll}
                onClick={() => setAutoScroll((v) => !v)}
                className={cn(
                  'size-7 min-h-0 rounded-full p-0',
                  autoScroll
                    ? 'text-[var(--foreground)]'
                    : 'text-[var(--foreground-muted)] opacity-60',
                )}
              >
                <Icon name="chevronDown" size={14} />
              </Button>
            </Tooltip>
            <Tooltip content="Copy terminal output">
              <Button
                type="button"
                size="compact"
                variant="icon"
                aria-label="Copy terminal output"
                disabled={events.length === 0}
                onClick={() => void handleCopyOutput()}
                className="size-7 min-h-0 rounded-full p-0 text-[var(--foreground-muted)] hover:text-[var(--foreground)]"
              >
                <Icon name="copy" size={13} />
              </Button>
            </Tooltip>
            <Tooltip content="Clear terminal output">
              <Button
                type="button"
                size="compact"
                variant="icon"
                aria-label="Clear terminal output"
                disabled={events.length === 0}
                onClick={onClearTerminal}
                className="size-7 min-h-0 rounded-full p-0 text-[var(--foreground-muted)] hover:text-[var(--foreground)]"
              >
                <Icon name="delete" size={13} />
              </Button>
            </Tooltip>
            <Tooltip content={panelSize === 'tall' ? 'Restore height' : 'Expand terminal'}>
              <Button
                type="button"
                size="compact"
                variant="icon"
                aria-label={panelSize === 'tall' ? 'Restore height' : 'Expand terminal'}
                onClick={() => setPanelSize((s) => (s === 'tall' ? 'normal' : 'tall'))}
                className="size-7 min-h-0 rounded-full p-0 text-[var(--foreground-muted)] hover:text-[var(--foreground)]"
              >
                <Icon name="expand" size={13} />
              </Button>
            </Tooltip>
            <Tooltip content={panelSize === 'collapsed' ? 'Open terminal' : 'Collapse terminal'}>
              <Button
                type="button"
                size="compact"
                variant="icon"
                aria-label={panelSize === 'collapsed' ? 'Open terminal' : 'Collapse terminal'}
                onClick={() => setPanelSize((s) => (s === 'collapsed' ? 'normal' : 'collapsed'))}
                className="size-7 min-h-0 rounded-full p-0 text-[var(--foreground-muted)] hover:text-[var(--foreground)]"
              >
                <Icon name={panelSize === 'collapsed' ? 'chevronUp' : 'close'} size={13} />
              </Button>
            </Tooltip>
          </div>
        </div>

        <div className="grid min-w-0 grid-cols-2 gap-2 sm:flex sm:flex-1 sm:items-center lg:max-w-xl lg:justify-end">
          <div className="min-w-0 sm:w-44 sm:flex-1">
            <Select
              aria-label="Execution target"
              value={activeTarget.id}
              onValueChange={onSelectedTargetChange}
              className="h-8 w-full text-xs"
              options={targets.map((t) => ({ value: t.id, label: t.label }))}
            />
          </div>

          <div className="min-w-0 sm:w-48 sm:flex-1">
            <Select
              aria-label="Console operation"
              value={selectedOpId}
              onValueChange={(v) => setSelectedOpId(v as TopologyOperationId)}
              className="h-8 w-full text-xs"
              options={availableOps.map((op) => ({ value: op.id, label: op.label }))}
            />
          </div>

          <Button
            type="button"
            size="sm"
            variant="primary"
            disabled={running}
            onClick={() => void onExecute(selectedOpId, activeTarget)}
            className="col-span-2 h-8 w-full shrink-0 gap-1.5 px-3 text-xs whitespace-nowrap sm:col-span-1 sm:w-auto"
          >
            <Icon
              name={running ? 'loading' : 'play'}
              size={12}
              className={running ? 'animate-spin' : ''}
            />
            {running ? 'Running…' : 'Execute'}
          </Button>
        </div>

        <div className="hidden shrink-0 items-center justify-end gap-1 lg:flex">
          <Tooltip content={autoScroll ? 'Pause auto-scroll' : 'Resume auto-scroll'}>
            <Button
              type="button"
              size="compact"
              variant="icon"
              aria-label={autoScroll ? 'Pause auto-scroll' : 'Resume auto-scroll'}
              aria-pressed={autoScroll}
              onClick={() => setAutoScroll((v) => !v)}
              className={cn(
                'size-7 min-h-0 rounded-full p-0',
                autoScroll
                  ? 'text-[var(--foreground)]'
                  : 'text-[var(--foreground-muted)] opacity-60',
              )}
            >
              <Icon name="chevronDown" size={14} />
            </Button>
          </Tooltip>
          <Tooltip content="Copy terminal output">
            <Button
              type="button"
              size="compact"
              variant="icon"
              aria-label="Copy terminal output"
              disabled={events.length === 0}
              onClick={() => void handleCopyOutput()}
              className="size-7 min-h-0 rounded-full p-0 text-[var(--foreground-muted)] hover:text-[var(--foreground)]"
            >
              <Icon name="copy" size={13} />
            </Button>
          </Tooltip>
          <Tooltip content="Clear terminal output">
            <Button
              type="button"
              size="compact"
              variant="icon"
              aria-label="Clear terminal output"
              disabled={events.length === 0}
              onClick={onClearTerminal}
              className="size-7 min-h-0 rounded-full p-0 text-[var(--foreground-muted)] hover:text-[var(--foreground)]"
            >
              <Icon name="delete" size={13} />
            </Button>
          </Tooltip>
          <Tooltip content={panelSize === 'tall' ? 'Restore height' : 'Expand terminal'}>
            <Button
              type="button"
              size="compact"
              variant="icon"
              aria-label={panelSize === 'tall' ? 'Restore height' : 'Expand terminal'}
              onClick={() => setPanelSize((s) => (s === 'tall' ? 'normal' : 'tall'))}
              className="size-7 min-h-0 rounded-full p-0 text-[var(--foreground-muted)] hover:text-[var(--foreground)]"
            >
              <Icon name="expand" size={13} />
            </Button>
          </Tooltip>
          <Tooltip content={panelSize === 'collapsed' ? 'Open terminal' : 'Collapse terminal'}>
            <Button
              type="button"
              size="compact"
              variant="icon"
              aria-label={panelSize === 'collapsed' ? 'Open terminal' : 'Collapse terminal'}
              onClick={() => setPanelSize((s) => (s === 'collapsed' ? 'normal' : 'collapsed'))}
              className="size-7 min-h-0 rounded-full p-0 text-[var(--foreground-muted)] hover:text-[var(--foreground)]"
            >
              <Icon name={panelSize === 'collapsed' ? 'chevronUp' : 'close'} size={13} />
            </Button>
          </Tooltip>
        </div>
      </div>

      {/* Tabs + body */}
      <Tabs defaultValue="terminal" className="min-w-0">
        <div className="scrollbar-none flex min-w-0 items-center justify-between gap-2 overflow-x-auto overscroll-x-contain border-b border-[var(--code-border)] bg-[var(--code-header)]/60 px-2 py-1.5 sm:px-3">
          <TabsList className="h-8 w-max min-w-0 shrink-0 gap-0.5 rounded-none border-0 bg-transparent p-0">
            <TabsTrigger value="terminal" className="h-7 shrink-0 px-2.5 text-xs whitespace-nowrap">
              Terminal ({events.length})
            </TabsTrigger>
            <TabsTrigger value="traffic" className="h-7 shrink-0 px-2.5 text-xs whitespace-nowrap">
              <span className="sm:hidden">Traffic ({traffic.length})</span>
              <span className="hidden sm:inline">Live Traffic Console ({traffic.length})</span>
            </TabsTrigger>
            <TabsTrigger value="requests" className="h-7 shrink-0 px-2.5 text-xs whitespace-nowrap">
              Requests ({requests.length})
            </TabsTrigger>
            <TabsTrigger value="problems" className="h-7 shrink-0 px-2.5 text-xs whitespace-nowrap">
              Problems ({problems.length})
            </TabsTrigger>
            {accessibleContent ? (
              <TabsTrigger
                value="accessible"
                className="h-7 shrink-0 px-2.5 text-xs whitespace-nowrap"
              >
                <span className="sm:hidden">Nodes</span>
                <span className="hidden sm:inline">Accessible Node List</span>
              </TabsTrigger>
            ) : null}
          </TabsList>

          <span className="hidden shrink-0 font-mono text-[10px] text-[var(--foreground-muted)] md:inline">
            Restricted app console · no OS shell
          </span>
        </div>

        <TabsContent value="terminal" className="m-0">
          <div className={cn('flex flex-col', bodyHeightClass)}>
            <div
              ref={outputRef}
              className="scrollbar-premium min-h-0 flex-1 overflow-auto p-3 font-mono text-xs leading-relaxed"
            >
              {events.length === 0 ? (
                <div className="space-y-1 text-[var(--foreground-muted)]">
                  <p>SyncLab execution console ready — select an operation and click Execute.</p>
                  <p className="text-[11px] opacity-80">
                    Try: <code className="text-[var(--foreground)]">device inspect</code> ·{' '}
                    <code className="text-[var(--foreground)]">queue create</code> ·{' '}
                    <code className="text-[var(--foreground)]">sync run</code> ·{' '}
                    <code className="text-[var(--foreground)]">health check</code>
                  </p>
                </div>
              ) : (
                <div className="space-y-2 sm:space-y-1">
                  {events.map((ev) => (
                    <div
                      key={ev.eventId}
                      className="flex min-w-0 flex-col gap-0.5 sm:flex-row sm:items-start sm:gap-2 [overflow-wrap:anywhere]"
                    >
                      <div className="flex shrink-0 items-center gap-1.5">
                        <span className="text-[10px] text-[var(--foreground-muted)]/70 tabular-nums sm:text-[11px]">
                          <span className="sm:hidden">
                            {new Date(ev.timestamp).toISOString().slice(11, 19)}
                          </span>
                          <span className="hidden sm:inline">
                            {new Date(ev.timestamp).toISOString().slice(11, 23)}
                          </span>
                        </span>
                        <span
                          className={cn(
                            'text-[10px] font-semibold sm:text-[11px]',
                            SEVERITY_STYLE[ev.severity],
                          )}
                        >
                          [{ev.phase}]
                        </span>
                      </div>
                      <span
                        className={cn(
                          'min-w-0 flex-1',
                          ev.phase === 'cmd'
                            ? 'font-semibold text-[var(--foreground)]'
                            : ev.severity === 'error'
                              ? 'text-[var(--danger-foreground)]'
                              : ev.severity === 'warning'
                                ? 'text-[var(--warning-foreground)]'
                                : ev.severity === 'success'
                                  ? 'text-[var(--success-foreground)]'
                                  : 'text-[var(--code-foreground)]',
                        )}
                      >
                        {ev.message}
                        {ev.durationMs !== undefined ? (
                          <span className="ml-2 text-[10px] text-[var(--foreground-muted)] tabular-nums">
                            ({ev.durationMs.toFixed(1)} ms)
                          </span>
                        ) : null}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Interactive allowlisted command input */}
            <div className="border-t border-[var(--code-border)] bg-[var(--code-footer)] px-3 py-2">
              {suggestions.length > 0 ? (
                <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                  {suggestions.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setCommandInput(s.command)}
                      className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 font-mono text-[11px] text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
                    >
                      {s.command}
                    </button>
                  ))}
                </div>
              ) : null}
              <div className="flex items-center gap-2 font-mono text-xs">
                <span className="shrink-0 text-[var(--success-foreground)] select-none" aria-hidden>
                  $
                </span>
                <input
                  type="text"
                  aria-label="SyncLab console command"
                  placeholder={`Command for ${activeTarget.label} (Tab)`}
                  value={commandInput}
                  onChange={(e) => {
                    setCommandInput(e.target.value);
                    if (inputError) setInputError(null);
                  }}
                  onKeyDown={handleCommandKeyDown}
                  className="min-w-0 flex-1 bg-transparent text-[var(--code-foreground)] placeholder:text-[var(--foreground-muted)]/60 focus:outline-none"
                />
              </div>
              {inputError ? (
                <p className="mt-1 font-mono text-[11px] text-[var(--danger-foreground)]">
                  {inputError}
                </p>
              ) : null}
            </div>
          </div>
        </TabsContent>

        <TabsContent value="traffic" className="m-0">
          <div className={cn('flex flex-col', bodyHeightClass)}>
            <div className="flex items-center justify-between gap-2 border-b border-[var(--code-border)]/70 px-3 py-1.5 text-xs">
              <span className="font-mono text-[11px] text-[var(--foreground-muted)]">
                Buffer {traffic.length}/150 · dropped {droppedCount}
              </span>
              <div className="flex items-center gap-1.5">
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-6 px-2 text-[11px]"
                  onClick={onTogglePause}
                >
                  {consolePaused ? 'Resume console' : 'Pause console'}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={traffic.length === 0}
                  className="h-6 px-2 text-[11px]"
                  onClick={onClearTraffic}
                >
                  Clear console
                </Button>
              </div>
            </div>
            <div className="scrollbar-premium min-h-0 flex-1 overflow-auto p-3 font-mono text-xs">
              {traffic.length === 0 ? (
                <p className="text-[var(--foreground-muted)]">
                  Listening for device lifecycle and lab push events…
                </p>
              ) : (
                <div className="space-y-1">
                  {traffic.map((ev) => (
                    <div
                      key={ev.eventId}
                      className="flex flex-wrap items-baseline gap-x-2 [overflow-wrap:anywhere]"
                    >
                      <span className="text-[11px] text-[var(--foreground-muted)]/70">
                        {new Date(ev.observedAt).toISOString().slice(11, 23)}
                      </span>
                      <span className="text-[var(--foreground-muted)]">{ev.direction}</span>
                      <span className="font-semibold text-[var(--foreground)]">{ev.stage}</span>
                      <span className="text-[var(--foreground-muted)]">— {ev.summary}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </TabsContent>

        <TabsContent value="requests" className="m-0">
          <div className={cn('scrollbar-premium overflow-auto p-3', bodyHeightClass)}>
            {requests.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
                <SystemStateIllustration kind="empty-operations" size="sm" />
                <p className="text-xs text-[var(--foreground-muted)]">
                  Run <code className="font-mono">sync run</code> or{' '}
                  <code className="font-mono">health check</code> to inspect sanitized requests.
                </p>
              </div>
            ) : (
              <Table className="min-w-[640px]">
                <TableHeader>
                  <TableRow>
                    <TableHead className="whitespace-nowrap">Method</TableHead>
                    <TableHead className="whitespace-nowrap">Endpoint</TableHead>
                    <TableHead className="whitespace-nowrap">Status</TableHead>
                    <TableHead className="text-right whitespace-nowrap">Duration</TableHead>
                    <TableHead className="text-right whitespace-nowrap">Observed</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {requests.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className="font-mono text-xs whitespace-nowrap">
                        {r.method}
                      </TableCell>
                      <TableCell className="font-mono text-xs">{r.endpoint}</TableCell>
                      <TableCell>
                        <Badge
                          size="sm"
                          tone={r.status.startsWith('200') ? 'success' : 'danger'}
                          className="shrink-0 whitespace-nowrap"
                        >
                          {r.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs tabular-nums whitespace-nowrap">
                        {r.durationMs.toFixed(1)} ms
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs whitespace-nowrap text-[var(--foreground-muted)]">
                        <Timestamp value={r.observedAt} mode="relative" />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </div>
        </TabsContent>

        <TabsContent value="problems" className="m-0">
          <div
            className={cn('scrollbar-premium overflow-auto p-3 font-mono text-xs', bodyHeightClass)}
          >
            {problems.length === 0 ? (
              <p className="text-[var(--foreground-muted)]">
                No warnings or errors in this session.
              </p>
            ) : (
              <div className="space-y-1.5">
                {problems.map((p) => (
                  <div
                    key={p.eventId}
                    className="flex items-start gap-2 rounded-[var(--radius-navigation)] border border-[var(--border)] bg-[var(--surface-elevated)]/20 px-2.5 py-1.5"
                  >
                    <Badge
                      size="sm"
                      tone={p.severity === 'error' ? 'danger' : 'warning'}
                      className="shrink-0 whitespace-nowrap"
                    >
                      {p.severity}
                    </Badge>
                    <span className="min-w-0 flex-1 text-[var(--foreground)] [overflow-wrap:anywhere]">
                      [{p.phase}] {p.targetLabel}: {p.message}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </TabsContent>
        {accessibleContent ? (
          <TabsContent value="accessible" className="m-0">
            <div className={cn('scrollbar-premium overflow-auto p-3', bodyHeightClass)}>
              {accessibleContent}
            </div>
          </TabsContent>
        ) : null}
      </Tabs>
    </div>
  );
}
