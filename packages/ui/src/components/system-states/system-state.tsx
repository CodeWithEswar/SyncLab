import type { ReactNode } from 'react';
import type { SemanticTone } from '../../foundations/tokens/index.js';
import {
  SystemStateIllustration,
  type SystemStateIllustrationKind,
} from '../../illustrations/system-states/SystemStateIllustration.js';
import { cn } from '../../utils/cn.js';
import { Badge } from '../primitives/Badge.js';
import { SystemStateActions } from './system-state-actions.js';
import type { SystemStateScope } from './types.js';

export interface SystemStateProps {
  readonly illustration?: SystemStateIllustrationKind | undefined;
  readonly illustrationSize?: 'sm' | 'md' | 'lg' | undefined;
  readonly badge?: string | undefined;
  readonly badgeTone?: SemanticTone | undefined;
  readonly title: string;
  readonly titleAs?: 'h1' | 'h2' | 'h3' | 'h4' | undefined;
  readonly description: string;
  readonly scope?: SystemStateScope | undefined;
  readonly role?: 'status' | 'alert' | 'region' | undefined;
  readonly ariaLive?: 'polite' | 'assertive' | 'off' | undefined;
  readonly primaryAction?: ReactNode | undefined;
  readonly secondaryAction?: ReactNode | undefined;
  readonly details?: ReactNode | undefined;
  readonly footer?: ReactNode | undefined;
  readonly className?: string | undefined;
}

const SCOPE_CLASSES: Readonly<Record<SystemStateScope, string>> = {
  document: 'min-h-screen w-full bg-[var(--background)] px-6 py-12',
  content: 'min-h-full w-full px-5 py-8 sm:py-12',
  page: 'min-h-[min(56vh,30rem)] w-full px-4 py-10 sm:px-6',
  panel:
    'w-full rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--sidebar)] px-5 py-10',
  card: 'w-full rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] px-4 py-8',
  table: 'w-full px-4 py-10',
  inline: 'w-full px-3 py-4',
};

/**
 * Neutral Graphite composition for SyncLab system states (loading, errors, 404, 403, offline, empty).
 * Avoids oversized colored containers and keeps recovery actions reachable on short screens.
 */
export function SystemState({
  illustration,
  illustrationSize,
  badge,
  badgeTone = 'neutral',
  title,
  titleAs = 'h1',
  description,
  scope = 'content',
  role = 'region',
  ariaLive,
  primaryAction,
  secondaryAction,
  details,
  footer,
  className,
}: SystemStateProps) {
  const HeadingTag = titleAs;
  const resolvedSize =
    illustrationSize ??
    (scope === 'document' || scope === 'content' || scope === 'page' ? 'lg' : 'sm');
  const isCompact =
    scope === 'panel' || scope === 'card' || scope === 'table' || scope === 'inline';

  return (
    <div
      role={role}
      aria-live={ariaLive}
      aria-label={role === 'region' ? title : undefined}
      className={cn(
        'flex min-w-0 [overflow-wrap:anywhere] flex-col items-center justify-center text-center text-[var(--foreground)]',
        SCOPE_CLASSES[scope],
        className,
      )}
    >
      {illustration ? (
        <SystemStateIllustration kind={illustration} size={resolvedSize} className="mb-4" />
      ) : null}

      {badge ? (
        <Badge
          tone={badgeTone}
          size="compact"
          className="mb-3 font-mono tracking-[0.06em] uppercase"
        >
          {badge}
        </Badge>
      ) : null}

      <HeadingTag
        className={cn(
          'max-w-[440px] font-semibold tracking-[-0.025em] text-[var(--foreground)]',
          isCompact ? 'text-base leading-snug' : 'text-[1.25rem] sm:text-[1.625rem] leading-[1.2]',
        )}
      >
        {title}
      </HeadingTag>

      <p
        className={cn(
          'mt-2 max-w-[440px] leading-relaxed text-[var(--foreground-muted)]',
          isCompact ? 'text-xs' : 'text-sm sm:text-[0.9375rem]',
        )}
      >
        {description}
      </p>

      {primaryAction || secondaryAction ? (
        <SystemStateActions>
          {primaryAction}
          {secondaryAction}
        </SystemStateActions>
      ) : null}

      {details ? <div className="mt-6 w-full max-w-xl text-left">{details}</div> : null}

      {footer ? (
        <div className="mt-8 font-mono text-[0.6875rem] text-[var(--foreground-subtle)]">
          {footer}
        </div>
      ) : null}
    </div>
  );
}
