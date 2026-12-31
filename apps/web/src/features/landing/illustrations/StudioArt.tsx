import { useId, useRef, type ReactNode } from 'react';
import { Icon, type SyncLabIconName } from '@synclab/ui';
import { useVisibility } from '../hooks/use-visibility';
import './studio-art.css';

// Broad, low-contrast ramps keep the motion readable against either canvas.
const finishes = {
  steel: ['#95a4bd', '#c7d0df', '#a9b5c9', '#8794ab', '#a5b4ca'],
  dark: ['#202534', '#353e53', '#2c3446', '#232937', '#171b24'],
  sapphire: ['#345eaf', '#517ec4', '#406ccd', '#284e9d', '#254482'],
  porcelain: ['#f6f8fc', '#ebeff7', '#e1e7f1', '#d9e1ef'],
  slate: ['#424b60', '#333c50', '#242c3e', '#242b39'],
  blue: ['#98c5ff', '#6ca1f6', '#507bdf', '#4266ca'],
  mint: ['#52d5b0', '#36bf99', '#17a889', '#149f80'],
  coral: ['#ffaf8c', '#f38c67', '#e6775a', '#d16854'],
} as const;
export type Paint = (finish: keyof typeof finishes | 'shadow') => string;

export function StudioPaints({ id }: { readonly id: string }) {
  return (
    <defs>
      {Object.entries(finishes).map(([key, stops]) => (
        <linearGradient
          key={key}
          id={`${id}-${key}`}
          x2={stops.length === 4 ? '.58' : '1'}
          y2={stops.length === 4 ? '1' : '0'}
        >
          {stops.map((stop, i) => (
            <stop key={stop} offset={i / (stops.length - 1)} stopColor={stop} />
          ))}
        </linearGradient>
      ))}
      <radialGradient id={`${id}-shadow`}>
        <stop stopColor="#02071b" stopOpacity=".72" />
        <stop offset="1" stopColor="#02071b" stopOpacity="0" />
      </radialGradient>
    </defs>
  );
}

export function StudioArt({
  label,
  children,
}: {
  readonly label: string;
  readonly children: (paint: Paint) => ReactNode;
}) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const visible = useVisibility(root);
  const paint: Paint = (finish) => `url(#${id}-${finish})`;
  return (
    <div ref={root} className="sl-art relative w-full" data-running={visible}>
      <svg viewBox="0 0 450 300" role="img" aria-label={label} className="block w-full">
        <StudioPaints id={id} />
        <g aria-hidden="true">
          <ellipse cx="225" cy="265" rx="166" ry="29" fill={paint('shadow')} opacity=".56" />
          {children(paint)}
        </g>
      </svg>
    </div>
  );
}

export function Medallion({
  paint,
  icon,
  tone,
}: {
  readonly paint: Paint;
  readonly icon: SyncLabIconName;
  readonly tone: 'blue' | 'mint' | 'coral';
}) {
  return (
    <g className={icon === 'check' ? 'sl-checkmark' : 'sl-medallion'}>
      <circle cx="-2" cy="2" r="48" fill={paint('steel')} />
      <circle r="48" fill={paint(tone)} stroke="#eefaff" strokeWidth=".8" />

      <g transform="translate(-27 -27)" color="white">
        <Icon name={icon} size={54} strokeWidth={2.3} />
      </g>
    </g>
  );
}
