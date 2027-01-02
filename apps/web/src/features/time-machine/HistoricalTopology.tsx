import { useId, useState } from 'react';
import type { ReplayEventV1, ReplicaInventoryState } from '@synclab/core';
import {
  Badge,
  Icon,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Sheet,
  SheetContent,
  cn,
  type SyncLabIconName,
} from '@synclab/ui';
import type { HistoricalRecordMeta } from './time-machine-api';

export interface HistoricalTopologyProps {
  readonly isLab: boolean;
  readonly state: ReplicaInventoryState;
  readonly activeEvent: ReplayEventV1 | null;
  readonly eventMeta: HistoricalRecordMeta | undefined;
}

interface NodeDescriptor {
  readonly id: string;
  readonly label: string;
  readonly role: string;
  readonly icon: SyncLabIconName;
  readonly primaryMetricLabel: string;
  readonly primaryMetricValue: string;
  readonly statusLabel: string;
  readonly tone: 'success' | 'warning' | 'danger' | 'info' | 'neutral';
  readonly details: readonly { readonly label: string; readonly value: string }[];
}

/**
 * Dynamic, SVG-connected historical topology visualization.
 * Strictly renders recorded historical state at the selected boundary —
 * never reads live device connectivity or current database values.
 */
export function HistoricalTopology({
  isLab,
  state,
  activeEvent,
  eventMeta,
}: HistoricalTopologyProps) {
  const reactId = useId().replace(/:/g, '');
  const arrowId = `tm-arrow-${reactId}`;
  const arrowWarnId = `tm-arrow-warn-${reactId}`;
  const [mobileNodeId, setMobileNodeId] = useState<string | null>(null);

  const activeSource = activeEvent?.source ?? 'system';
  const lostAck = state.lostAckPending;
  const converged = isLab
    ? state.alpha === state.server && state.beta === state.server && state.pendingOps === 0 && !lostAck
    : state.pendingOps === 0 && !lostAck;

  const nodes: readonly NodeDescriptor[] = isLab
    ? [
        {
          id: 'alpha',
          label: 'Device Alpha',
          role: 'Recorded replica',
          icon: 'device',
          primaryMetricLabel: 'Inventory',
          primaryMetricValue: String(state.alpha),
          statusLabel: lostAck
            ? 'Outcome unknown'
            : activeSource === 'alpha'
              ? 'Active'
              : converged
                ? 'Matched'
                : state.alpha !== state.server
                  ? 'Pending'
                  : 'Synced',
          tone: lostAck
            ? 'danger'
            : state.alpha !== state.server
              ? 'warning'
              : converged
                ? 'success'
                : 'neutral',
          details: [
            { label: 'Recorded value', value: String(state.alpha) },
            { label: 'Server delta', value: `${state.alpha - state.server}` },
            { label: 'Pending ops (global)', value: String(state.pendingOps) },
            { label: 'Observation', value: 'Historical snapshot (Lab)' },
          ],
        },
        {
          id: 'server',
          label: 'Authoritative Server',
          role: 'PostgreSQL boundary',
          icon: 'database',
          primaryMetricLabel: 'Committed',
          primaryMetricValue: String(state.server),
          statusLabel: lostAck ? 'ACK lost' : converged ? 'Converged' : 'Authoritative',
          tone: lostAck ? 'warning' : converged ? 'success' : 'info',
          details: [
            { label: 'Committed value', value: String(state.server) },
            { label: 'Boundary note', value: state.note },
            { label: 'Lost ACK pending', value: lostAck ? 'Yes' : 'No' },
            { label: 'Live DB mutated', value: 'Never (read-only)' },
          ],
        },
        {
          id: 'beta',
          label: 'Device Beta',
          role: 'Recorded replica',
          icon: 'device',
          primaryMetricLabel: 'Inventory',
          primaryMetricValue: String(state.beta),
          statusLabel:
            activeSource === 'beta'
              ? 'Active'
              : converged
                ? 'Matched'
                : state.beta !== state.server
                  ? 'Pending'
                  : 'Synced',
          tone:
            state.beta !== state.server ? 'warning' : converged ? 'success' : 'neutral',
          details: [
            { label: 'Recorded value', value: String(state.beta) },
            { label: 'Server delta', value: `${state.beta - state.server}` },
            { label: 'Pending ops (global)', value: String(state.pendingOps) },
            { label: 'Observation', value: 'Historical snapshot (Lab)' },
          ],
        },
      ]
    : [
        {
          id: 'client',
          label: 'Origin Device',
          role: eventMeta?.deviceId ? `Device ${eventMeta.deviceId.slice(0, 8)}` : 'Recorded sender',
          icon: 'device',
          primaryMetricLabel: 'Pending',
          primaryMetricValue: String(state.pendingOps),
          statusLabel: state.pendingOps > 0 ? 'Queued' : 'Cleared',
          tone: state.pendingOps > 0 ? 'warning' : 'success',
          details: [
            { label: 'Operation ID', value: eventMeta?.operationId?.slice(0, 12) ?? 'Not recorded' },
            { label: 'Collection', value: eventMeta?.collectionName ?? 'Not recorded' },
            { label: 'Record ID', value: eventMeta?.recordId ?? 'Not recorded' },
            { label: 'Local inventory', value: 'Not recorded' },
          ],
        },
        {
          id: 'api',
          label: 'Sync API',
          role: 'Receipt state',
          icon: 'syncArrows',
          primaryMetricLabel: 'Applied',
          primaryMetricValue: String(state.server),
          statusLabel: eventMeta?.serverStatus ?? 'Recorded',
          tone:
            eventMeta?.serverStatus === 'applied'
              ? 'success'
              : eventMeta?.serverStatus === 'conflicted' || eventMeta?.serverStatus === 'rejected'
                ? 'danger'
                : 'warning',
          details: [
            { label: 'Operation type', value: eventMeta?.operationType ?? 'Not recorded' },
            {
              label: 'Revision',
              value: eventMeta?.revision !== null && eventMeta?.revision !== undefined
                ? String(eventMeta.revision)
                : 'Not recorded',
            },
            { label: 'Error code', value: eventMeta?.errorCode ?? 'None' },
            { label: 'Recorded at', value: eventMeta?.recordedAt ?? 'Not recorded' },
          ],
        },
        {
          id: 'conflicts',
          label: 'Conflicts',
          role: 'At boundary',
          icon: 'conflict',
          primaryMetricLabel: 'Flagged',
          primaryMetricValue: String(state.beta),
          statusLabel: state.beta > 0 ? 'Review' : 'Clear',
          tone: state.beta > 0 ? 'danger' : 'success',
          details: [
            { label: 'Flagged at boundary', value: String(state.beta) },
            { label: 'Lost/rejected flag', value: lostAck ? 'Yes' : 'No' },
            { label: 'Live device state', value: 'Ignored in replay' },
            { label: 'Summary', value: state.note },
          ],
        },
      ];

  const selectedMobileNode = mobileNodeId ? (nodes.find((n) => n.id === mobileNodeId) ?? null) : null;

  const renderNodeCard = (node: NodeDescriptor, interactive = true) => {
    const isHighlighted =
      (node.id === 'alpha' && activeSource === 'alpha') ||
      (node.id === 'beta' && activeSource === 'beta') ||
      (node.id === 'server' && (activeSource === 'server' || activeSource === 'network'));

    const cardInner = (
      <div
        className={cn(
          'flex min-w-0 flex-col gap-2.5 rounded-[var(--radius-panel)] border bg-[var(--card)] p-3.5 text-left transition-colors',
          isHighlighted
            ? 'border-[var(--interactive-outline)] bg-[var(--selected-background)]/20'
            : lostAck && node.id === 'server'
              ? 'border-[var(--danger)]/55'
              : 'border-[var(--border)] hover:border-[var(--border-strong)]',
        )}
      >
        <div className="flex min-w-0 items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-navigation)] border border-[var(--border)] bg-[var(--surface-elevated)]/60 text-[var(--foreground)]">
              <Icon name={node.icon} size={15} />
            </span>
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-[var(--foreground)]">{node.label}</p>
              <p className="truncate text-[11px] text-[var(--foreground-muted)]">{node.role}</p>
            </div>
          </div>
          <Badge tone={node.tone} size="sm" className="shrink-0 whitespace-nowrap">
            {node.statusLabel}
          </Badge>
        </div>
        <div className="flex items-baseline justify-between gap-2 border-t border-[var(--border)]/60 pt-2">
          <span className="text-[11px] text-[var(--foreground-muted)]">{node.primaryMetricLabel}</span>
          <span className="font-mono text-xl font-bold tracking-tight text-[var(--foreground)] tabular-nums">
            {node.primaryMetricValue}
          </span>
        </div>
      </div>
    );

    if (!interactive) return cardInner;

    return (
      <Popover key={node.id}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={`Inspect historical node ${node.label}, ${node.statusLabel}`}
            className="hidden w-full min-w-0 cursor-pointer rounded-[var(--radius-panel)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] md:block"
          >
            {cardInner}
          </button>
        </PopoverTrigger>
        <PopoverContent align="center" className="w-72 space-y-2.5 p-3.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <p className="font-semibold text-[var(--foreground)]">{node.label}</p>
            <Badge tone={node.tone} size="sm">
              {node.statusLabel}
            </Badge>
          </div>
          <dl className="space-y-1.5 border-t border-[var(--border)] pt-2">
            {node.details.map((d) => (
              <div key={d.label} className="flex items-start justify-between gap-3">
                <dt className="text-[var(--foreground-muted)]">{d.label}</dt>
                <dd className="text-right font-mono text-[var(--foreground)] [overflow-wrap:anywhere]">
                  {d.value}
                </dd>
              </div>
            ))}
          </dl>
        </PopoverContent>
      </Popover>
    );
  };

  return (
    <div className="relative min-w-0 overflow-hidden rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)]/60 p-3 sm:p-4">
      {/* Desktop horizontal 3-node layout with SVG connectors */}
      <div className="relative hidden md:grid md:grid-cols-[1fr_44px_1fr_44px_1fr] md:items-center">
        {nodes[0] ? renderNodeCard(nodes[0]) : null}

        <svg
          aria-hidden="true"
          viewBox="0 0 44 24"
          className="h-6 w-full overflow-visible"
        >
          <defs>
            <marker
              id={arrowId}
              viewBox="0 0 8 8"
              refX="6"
              refY="4"
              markerWidth="5"
              markerHeight="5"
              orient="auto-start-reverse"
            >
              <path d="M0,1 L7,4 L0,7 Z" fill="var(--border-strong)" />
            </marker>
            <marker
              id={arrowWarnId}
              viewBox="0 0 8 8"
              refX="6"
              refY="4"
              markerWidth="5"
              markerHeight="5"
              orient="auto-start-reverse"
            >
              <path d="M0,1 L7,4 L0,7 Z" fill="var(--danger)" />
            </marker>
          </defs>
          <line
            x1="2"
            y1="12"
            x2="42"
            y2="12"
            stroke={lostAck ? 'var(--danger)' : 'var(--border-strong)'}
            strokeWidth="1.75"
            strokeDasharray={lostAck ? '4 3' : undefined}
            markerEnd={`url(#${lostAck ? arrowWarnId : arrowId})`}
          />
        </svg>

        {nodes[1] ? renderNodeCard(nodes[1]) : null}

        <svg
          aria-hidden="true"
          viewBox="0 0 44 24"
          className="h-6 w-full overflow-visible"
        >
          <line
            x1="2"
            y1="12"
            x2="42"
            y2="12"
            stroke="var(--border-strong)"
            strokeWidth="1.75"
            markerEnd={`url(#${arrowId})`}
          />
        </svg>

        {nodes[2] ? renderNodeCard(nodes[2]) : null}
      </div>

      {/* Mobile stacked node cards with vertical SVG connector rail */}
      <div className="space-y-2 md:hidden">
        {nodes.map((node, idx) => (
          <div key={node.id} className="min-w-0">
            <button
              type="button"
              onClick={() => setMobileNodeId(node.id)}
              aria-label={`Inspect historical node ${node.label}`}
              className="w-full min-w-0 cursor-pointer rounded-[var(--radius-panel)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
            >
              {renderNodeCard(node, false)}
            </button>
            {idx < nodes.length - 1 ? (
              <div className="flex justify-center py-0.5" aria-hidden="true">
                <svg viewBox="0 0 12 16" className="h-4 w-3">
                  <line
                    x1="6"
                    y1="0"
                    x2="6"
                    y2="16"
                    stroke={lostAck && idx === 0 ? 'var(--danger)' : 'var(--border-strong)'}
                    strokeWidth="1.5"
                    strokeDasharray={lostAck && idx === 0 ? '3 2' : undefined}
                  />
                </svg>
              </div>
            ) : null}
          </div>
        ))}
      </div>

      {/* Mobile bottom sheet inspector */}
      <Sheet
        open={selectedMobileNode !== null}
        onOpenChange={(open) => {
          if (!open) setMobileNodeId(null);
        }}
      >
        <SheetContent side="bottom" title={selectedMobileNode?.label ?? 'Historical node'}>
          {selectedMobileNode ? (
            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--foreground-muted)]">{selectedMobileNode.role}</span>
                <Badge tone={selectedMobileNode.tone} size="sm">
                  {selectedMobileNode.statusLabel}
                </Badge>
              </div>
              <dl className="space-y-2 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/25 p-3">
                {selectedMobileNode.details.map((d) => (
                  <div key={d.label} className="flex items-start justify-between gap-3">
                    <dt className="text-[var(--foreground-muted)]">{d.label}</dt>
                    <dd className="text-right font-mono text-[var(--foreground)] [overflow-wrap:anywhere]">
                      {d.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}
