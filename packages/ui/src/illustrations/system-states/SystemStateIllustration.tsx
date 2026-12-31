import { useId, useEffect, useRef, useState } from 'react';
import { SyncLabMark } from '../../brand/SyncLabLogo.js';
import { cn } from '../../utils/cn.js';
import { IsoCube, IsoDot, IsoGrid } from './isometric-primitives.js';

export type SystemStateIllustrationKind =
  | 'startup-core'
  | 'workspace-loading'
  | 'network-reconnecting'
  | 'route-error'
  | 'not-found'
  | 'access-denied'
  | 'session-expired'
  | 'server-unavailable'
  | 'maintenance'
  | 'empty-workspace'
  | 'empty-dataset'
  | 'empty-devices'
  | 'empty-operations'
  | 'no-search-results'
  | 'storage-recovery'
  | 'sync-complete';

export interface SystemStateIllustrationProps {
  readonly kind: SystemStateIllustrationKind;
  readonly size?: 'sm' | 'md' | 'lg';
  readonly playing?: boolean;
  readonly reducedMotion?: boolean;
  readonly label?: string;
  readonly className?: string;
}

const SIZE_CLASSES: Readonly<Record<NonNullable<SystemStateIllustrationProps['size']>, string>> = {
  sm: 'w-24 sm:w-28',
  md: 'w-32 sm:w-44',
  lg: 'w-44 sm:w-60',
};

function renderComposition(kind: SystemStateIllustrationKind) {
  switch (kind) {
    case 'startup-core':
      return (
        <>
          <IsoGrid cx={130} cy={128} size={64} />
          <g className="sys-anim-assemble-left">
            <IsoCube cx={86} cy={112} w={26} d={26} h={18} tone="elevated" />
          </g>
          <g className="sys-anim-assemble-right">
            <IsoCube cx={174} cy={112} w={26} d={26} h={18} tone="elevated" />
          </g>
          <g className="sys-anim-assemble-top">
            <IsoCube cx={130} cy={88} w={42} d={42} h={22} tone="neutral" />
            <g transform="translate(119 60)" color="var(--foreground)">
              <SyncLabMark size={22} variant="monochrome" />
            </g>
          </g>
          <IsoDot cx={130} cy={118} color="var(--foreground)" r={2.5} pulse />
        </>
      );

    case 'workspace-loading':
      return (
        <>
          <IsoGrid cx={130} cy={130} size={58} />
          <IsoCube cx={130} cy={118} w={54} d={54} h={10} tone="neutral" />
          <g className="sys-anim-resolve">
            <IsoCube cx={130} cy={98} w={48} d={48} h={10} tone="elevated" />
          </g>
          <g className="sys-anim-resolve">
            <IsoCube cx={130} cy={78} w={40} d={40} h={10} tone="info" />
          </g>
        </>
      );

    case 'network-reconnecting':
      return (
        <>
          <IsoGrid cx={130} cy={130} size={62} />
          <IsoCube cx={78} cy={104} w={30} d={30} h={18} tone="elevated" />
          <IsoCube cx={182} cy={104} w={30} d={30} h={18} tone="neutral" />
          <line
            x1="104"
            y1="96"
            x2="156"
            y2="96"
            stroke="var(--warning)"
            strokeWidth="1.75"
            className="sys-anim-dash"
          />
          <g className="sys-anim-reconnect">
            <IsoDot cx={130} cy={96} color="var(--warning)" r={4} />
          </g>
          <IsoCube cx={130} cy={126} w={22} d={22} h={8} tone="warning" />
        </>
      );

    case 'route-error':
      return (
        <>
          <IsoGrid cx={130} cy={132} size={64} />
          <g className="sys-anim-drift-left">
            <IsoCube cx={79} cy={113} w={44} d={44} h={30} tone="elevated" />
          </g>
          <g className="sys-anim-drift-right">
            <IsoCube cx={181} cy={97} w={44} d={44} h={30} tone="danger" />
          </g>
          <path
            d="M114 96 L142 84"
            stroke="var(--danger)"
            strokeWidth="1.5"
            strokeDasharray="4 4"
            className="sys-anim-dash"
          />
          <circle
            cx="129"
            cy="90"
            r="10"
            fill="var(--surface)"
            stroke="var(--danger)"
            strokeWidth="1.5"
          />
          <path
            d="M129 85V91M129 94.5V95"
            stroke="var(--danger-foreground)"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </>
      );

    case 'not-found':
      return (
        <>
          <IsoGrid cx={130} cy={130} size={64} />
          <g fill="none" strokeWidth="1.5" stroke="var(--border-strong)" strokeLinejoin="round">
            <path d="M65 98L130 60L195 98 130 135Z" />
            <path
              d="M65 98L130 60L195 98 130 135Z"
              className="sys-anim-packet"
              stroke="var(--text-link)"
              strokeLinecap="round"
            />
          </g>
          <IsoCube cx={130} cy={64} w={34} d={34} h={22} tone="elevated" />
          <IsoCube cx={65} cy={102} w={34} d={34} h={22} tone="neutral" />
          <IsoCube cx={195} cy={102} w={34} d={34} h={22} tone="neutral" />
          <IsoCube cx={130} cy={139} w={34} d={34} h={22} tone="info" dashed />
          <IsoDot cx={130} cy={117} color="var(--text-link)" r={3} pulse />
        </>
      );

    case 'access-denied':
      return (
        <>
          <IsoGrid cx={130} cy={132} size={60} />
          <IsoCube cx={130} cy={120} w={54} d={54} h={16} tone="neutral" />
          <g className="sys-anim-resolve">
            <path
              d="M130 46 L160 58 V84 C160 104 146 116 130 124 C114 116 100 104 100 84 V58 Z"
              fill="var(--surface)"
              stroke="var(--border-strong)"
              strokeWidth="1.5"
            />
            <rect
              x="120"
              y="80"
              width="20"
              height="16"
              rx="3"
              fill="var(--surface-elevated)"
              stroke="var(--danger)"
              strokeWidth="1.5"
            />
            <path
              d="M124 80 V74 A6 6 0 0 1 136 74 V80"
              fill="none"
              stroke="var(--danger)"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
            <circle cx="130" cy="88" r="2" fill="var(--danger-foreground)" />
          </g>
        </>
      );

    case 'session-expired':
      return (
        <>
          <IsoGrid cx={130} cy={132} size={60} />
          <IsoCube cx={130} cy={120} w={52} d={52} h={14} tone="warning" />
          <g className="sys-anim-resolve">
            <circle
              cx="130"
              cy="82"
              r="24"
              fill="var(--surface)"
              stroke="var(--border-strong)"
              strokeWidth="1.5"
            />
            <circle
              cx="130"
              cy="82"
              r="20"
              fill="none"
              stroke="var(--warning)"
              strokeWidth="1.25"
              strokeDasharray="6 4"
            />
            <path
              d="M130 70 V82 L139 87"
              fill="none"
              stroke="var(--foreground)"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        </>
      );

    case 'server-unavailable':
      return (
        <>
          <IsoGrid cx={130} cy={132} size={62} />
          <IsoCube cx={130} cy={120} w={58} d={34} h={14} tone="elevated" />
          <IsoCube cx={130} cy={100} w={58} d={34} h={14} tone="neutral" />
          <g className="sys-anim-resolve">
            <IsoCube cx={130} cy={78} w={58} d={34} h={14} tone="danger" />
          </g>
          <IsoDot cx={112} cy={112} color="var(--warning)" r={2.5} pulse />
          <IsoDot cx={124} cy={92} color="var(--danger)" r={2.5} pulse />
        </>
      );

    case 'maintenance':
      return (
        <>
          <IsoGrid cx={130} cy={132} size={62} />
          <IsoCube cx={130} cy={122} w={56} d={56} h={10} tone="neutral" />
          <g className="sys-anim-resolve">
            <IsoCube cx={130} cy={96} w={48} d={48} h={10} tone="warning" />
          </g>
          <g className="sys-anim-resolve">
            <IsoCube cx={130} cy={68} w={38} d={38} h={10} tone="elevated" />
          </g>
          <line
            x1="130"
            y1="72"
            x2="130"
            y2="112"
            stroke="var(--warning)"
            strokeWidth="1.25"
            strokeDasharray="3 4"
          />
        </>
      );

    case 'storage-recovery':
      return (
        <>
          <IsoGrid cx={130} cy={132} size={60} />
          <IsoCube cx={130} cy={120} w={52} d={52} h={14} tone="elevated" />
          <g className="sys-anim-resolve">
            <IsoCube cx={130} cy={96} w={46} d={46} h={12} tone="warning" />
          </g>
          <path
            d="M110 68 A22 22 0 1 1 150 68"
            fill="none"
            stroke="var(--information)"
            strokeWidth="2"
            strokeLinecap="round"
            className="sys-anim-dash"
          />
          <IsoDot cx={130} cy={52} color="var(--information)" r={3} pulse />
        </>
      );

    case 'sync-complete':
      return (
        <>
          <IsoGrid cx={130} cy={130} size={60} />
          <IsoCube cx={130} cy={116} w={50} d={50} h={18} tone="success" />
          <circle
            cx="130"
            cy="74"
            r="18"
            fill="var(--success-bg)"
            stroke="var(--success)"
            strokeWidth="1.5"
          />
          <path
            d="M122 74 L128 80 L139 68"
            fill="none"
            stroke="var(--success-foreground)"
            strokeWidth="2.25"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      );

    case 'no-search-results':
      return (
        <>
          <IsoGrid cx={130} cy={132} size={58} />
          <IsoCube cx={106} cy={116} w={26} d={26} h={10} tone="neutral" opacity={0.55} />
          <IsoCube cx={154} cy={116} w={26} d={26} h={10} tone="neutral" opacity={0.55} />
          <g className="sys-anim-resolve">
            <circle
              cx="126"
              cy="82"
              r="20"
              fill="var(--surface)"
              stroke="var(--border-strong)"
              strokeWidth="2"
            />
            <circle
              cx="126"
              cy="82"
              r="14"
              fill="none"
              stroke="var(--border)"
              strokeWidth="1"
              strokeDasharray="3 3"
            />
            <line
              x1="141"
              y1="97"
              x2="156"
              y2="112"
              stroke="var(--foreground-muted)"
              strokeWidth="3"
              strokeLinecap="round"
            />
          </g>
        </>
      );

    case 'empty-workspace':
      return (
        <>
          <IsoGrid cx={130} cy={130} size={62} />
          <IsoCube cx={130} cy={118} w={54} d={54} h={14} tone="neutral" dashed />
          <g className="sys-anim-resolve">
            <IsoCube cx={130} cy={92} w={24} d={24} h={14} tone="elevated" />
          </g>
        </>
      );

    case 'empty-dataset':
      return (
        <>
          <IsoGrid cx={130} cy={130} size={60} />
          <IsoCube cx={130} cy={116} w={54} d={36} h={8} tone="elevated" />
          <IsoCube cx={130} cy={102} w={54} d={36} h={8} tone="neutral" dashed />
          <IsoCube cx={130} cy={88} w={54} d={36} h={8} tone="neutral" dashed />
        </>
      );

    case 'empty-devices':
      return (
        <>
          <IsoGrid cx={130} cy={130} size={60} />
          <IsoCube cx={94} cy={114} w={28} d={20} h={22} tone="elevated" dashed />
          <IsoCube cx={166} cy={114} w={28} d={20} h={22} tone="neutral" dashed />
          <line
            x1="112"
            y1="100"
            x2="148"
            y2="100"
            stroke="var(--border-strong)"
            strokeWidth="1.25"
            strokeDasharray="3 4"
          />
          <IsoDot cx={130} cy={100} color="var(--foreground-subtle)" r={2.5} />
        </>
      );

    case 'empty-operations':
      return (
        <>
          <IsoGrid cx={130} cy={130} size={60} />
          <IsoCube cx={90} cy={114} w={22} d={22} h={10} tone="elevated" />
          <IsoCube cx={130} cy={114} w={22} d={22} h={10} tone="neutral" dashed />
          <IsoCube cx={170} cy={114} w={22} d={22} h={10} tone="success" />
          <line
            x1="105"
            y1="102"
            x2="155"
            y2="102"
            stroke="var(--border-strong)"
            strokeWidth="1.25"
            strokeDasharray="3 4"
          />
        </>
      );
  }
}

/**
 * Unified, theme-aware animated 3D isometric SVG illustration for SyncLab system states.
 * Reuses the Graphite ReplicaStack visual language with zero external assets or WebGL.
 */
export function SystemStateIllustration({
  kind,
  size = 'md',
  playing = true,
  reducedMotion = false,
  label,
  className,
}: SystemStateIllustrationProps) {
  const uid = useId();
  const ref = useRef<SVGSVGElement>(null);
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const el = ref.current;
    if (!el || !playing || reducedMotion) return;
    let onscreen = true;
    const update = () => setVisible(onscreen && !document.hidden);
    const observer =
      typeof IntersectionObserver === 'undefined'
        ? null
        : new IntersectionObserver(([entry]) => {
            onscreen = !!entry?.isIntersecting;
            update();
          });
    observer?.observe(el);
    document.addEventListener('visibilitychange', update);
    update();
    return () => {
      observer?.disconnect();
      document.removeEventListener('visibilitychange', update);
    };
  }, [playing, reducedMotion]);
  const isDecorative = !label;

  return (
    <svg
      ref={ref}
      viewBox="12 15 236 154"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role={isDecorative ? undefined : 'img'}
      aria-label={label}
      aria-hidden={isDecorative ? true : undefined}
      data-illustration={kind}
      data-playing={playing && visible ? 'true' : 'false'}
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
      className={cn('sys-svg h-auto shrink-0 select-none', SIZE_CLASSES[size], className)}
    >
      <defs>
        <radialGradient id={`${uid}-shadow`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="var(--foreground)" stopOpacity="0.14" />
          <stop offset="100%" stopColor="var(--foreground)" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="130" cy="134" rx="84" ry="20" fill={`url(#${uid}-shadow)`} />
      {renderComposition(kind)}
    </svg>
  );
}
