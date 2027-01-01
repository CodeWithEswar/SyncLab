import type { ReactNode } from 'react';
import { Link } from 'react-router';
import {
  Badge,
  Button,
  Icon,
  PanelBody,
  PanelHeader,
  Tooltip,
  cn,
  type SyncLabIconName,
} from '@synclab/ui';
import { ContentPanel } from '../../../layouts/page-layout/PageLayout';
import type { ProjectSettingsSectionMeta, ProjectSettingsSourceKind } from './settings-registry';

const SOURCE_BADGE_TONE: Readonly<
  Record<ProjectSettingsSourceKind, 'success' | 'info' | 'neutral'>
> = {
  postgres: 'success',
  rbac: 'info',
  defaults: 'neutral',
  browser: 'info',
  personal: 'neutral',
};

export function CharCounter({ current, max }: { readonly current: number; readonly max: number }) {
  const isAtMax = current >= max;
  const isNearMax = !isAtMax && current >= Math.floor(max * 0.9);
  return (
    <span
      aria-live="off"
      className={cn(
        'font-mono text-[0.6875rem] tabular-nums transition-colors duration-[var(--duration-fast)]',
        isAtMax
          ? 'font-medium text-[var(--danger-foreground)]'
          : isNearMax
            ? 'text-[var(--warning-foreground)]'
            : 'text-[var(--foreground-subtle)]',
      )}
    >
      {current}/{max}
    </span>
  );
}

export function SettingsSectionPanel({
  meta,
  headerAction,
  children,
}: {
  readonly meta: ProjectSettingsSectionMeta;
  readonly headerAction?: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <ContentPanel>
      <PanelHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold tracking-[-0.01em] text-[var(--foreground)]">
              {meta.label}
            </h3>
            <Badge tone={SOURCE_BADGE_TONE[meta.sourceKind]} size="sm" className="shrink-0">
              {meta.sourceLabel}
            </Badge>
          </div>
          <p className="text-xs text-[var(--foreground-muted)]">{meta.description}</p>
        </div>
        {headerAction ? (
          <div className="flex w-full flex-wrap items-center justify-end gap-2 sm:w-auto sm:shrink-0">
            {headerAction}
          </div>
        ) : null}
      </PanelHeader>
      <PanelBody className="space-y-4">{children}</PanelBody>
    </ContentPanel>
  );
}

export function PolicyRow({
  label,
  hint,
  value,
  badge,
}: {
  readonly label: string;
  readonly hint?: string;
  readonly value: string;
  readonly badge?: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1.5 py-3">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-[var(--foreground)]">{label}</p>
        {hint ? <p className="mt-0.5 text-xs text-[var(--foreground-muted)]">{hint}</p> : null}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <span className="font-mono text-xs font-medium text-[var(--foreground)] tabular-nums">
          {value}
        </span>
        {badge}
      </div>
    </div>
  );
}

export function PolicyList({ children }: { readonly children: ReactNode }) {
  return (
    <div className="divide-y divide-[var(--border)] rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--sidebar)]/50 px-4 py-1">
      {children}
    </div>
  );
}

export function ProgressRing({
  value,
  max,
  label,
  tooltip,
  centerText,
}: {
  readonly value: number;
  readonly max: number;
  readonly label: string;
  readonly tooltip: string;
  readonly centerText?: string;
}) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  const pctLabel =
    centerText ??
    (pct > 0 && pct < 0.1 ? '<0.1%' : `${pct < 10 ? pct.toFixed(1) : Math.round(pct)}%`);
  const size = 44;
  const stroke = 4;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const visiblePct = pct > 0 ? Math.max(pct, 2) : 0;
  const dashOffset = circumference - (visiblePct / 100) * circumference;
  const strokeColor =
    pct >= 90 ? 'var(--danger)' : pct >= 75 ? 'var(--warning)' : 'var(--interactive-outline)';

  return (
    <Tooltip content={tooltip}>
      <button
        type="button"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Number(pct.toFixed(2))}
        className="relative grid size-11 shrink-0 cursor-help place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
      >
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          className="-rotate-90"
          aria-hidden
        >
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="var(--border)"
            strokeWidth={stroke}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={strokeColor}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
          />
        </svg>
        <span className="absolute font-mono text-[9px] font-semibold text-[var(--foreground)] tabular-nums">
          {pctLabel}
        </span>
      </button>
    </Tooltip>
  );
}

export function StudioLinkButton({
  to,
  label,
  icon,
}: {
  readonly to: string;
  readonly label: string;
  readonly icon?: SyncLabIconName;
}) {
  return (
    <Button
      asChild
      variant="outline"
      size="sm"
      className="shrink-0 whitespace-nowrap [overflow-wrap:normal]"
    >
      <Link to={to}>
        {icon ? <Icon name={icon} size={14} /> : null}
        <span>{label}</span>
        <Icon name="arrowRight" size={13} />
      </Link>
    </Button>
  );
}
