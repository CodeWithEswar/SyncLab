import { useId } from 'react';
import {
  replicaFace as FACE,
  replicaRim as RIM,
  replicaWall as WALL,
  SyncLabMark,
} from '@synclab/ui';
import type { NetworkVisualState } from '../hooks/use-network-animation';
import './replica-stack.css';

const materials = {
  titanium: ['#2d3749', '#364157', '#4d5970', '#292e3f', '#192033'],
  alloy: ['#a5b1c6', '#c1cce0', '#dde5f4', '#aebcd1', '#96a5be'],
  ceramic: ['#fdfefe', '#f4f7fc', '#e7edf7', '#e5ebf6'],
  graphite: ['#465169', '#373e4d', '#232b40', '#282d39'],
  crystal: ['#335aaf', '#588bec', '#82afff', '#3864d3', '#3f66b2'],
  glass: ['#b4daff', '#739ef3', '#5383e4', '#6997f5'],
} as const;

// Orthographic projection. The rounded top and side share the same front contour.
export function ReplicaStack({
  state,
  expanded = false,
}: {
  readonly state: NetworkVisualState;
  readonly expanded?: boolean;
}) {
  const id = useId();
  const paint = (name: keyof typeof materials | 'shade' | 'beam') => `url(#${id}-${name})`;
  const led =
    state === 'pending'
      ? 'var(--warning)'
      : state === 'converged'
        ? 'var(--success-foreground)'
        : 'var(--information-foreground)';
  return (
    <g aria-hidden="true" className="sl-stack" data-phase={state} data-expanded={expanded}>
      <defs>
        {Object.entries(materials).map(([name, stops]) => {
          const diagonal = stops.length === 4;
          return (
            <linearGradient
              key={name}
              id={`${id}-${name}`}
              x2={diagonal ? '60%' : '100%'}
              y2={diagonal ? '100%' : '0%'}
            >
              {stops.map((color, index) => (
                <stop key={color} offset={index / (stops.length - 1)} stopColor={color} />
              ))}
            </linearGradient>
          );
        })}
        <radialGradient id={`${id}-shade`}>
          <stop stopColor="#020619" stopOpacity=".86" />
          <stop offset="1" stopColor="#020619" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${id}-beam`}>
          <stop stopColor="white" stopOpacity="0" />
          <stop offset=".5" stopColor="white" stopOpacity=".65" />
          <stop offset="1" stopColor="white" stopOpacity="0" />
        </linearGradient>
        <clipPath id={`${id}-face`}>
          <path d={FACE} />
        </clipPath>
      </defs>
      <ellipse cy="152" rx="198" ry="86" fill={paint('shade')} opacity=".46" />
      <g transform="translate(0 67)">
        <path d={WALL} fill={paint('titanium')} stroke="#97abcf" strokeOpacity=".28" />
        <path d={FACE} fill={paint('graphite')} stroke="#bacbf4" strokeOpacity=".64" />
        <path d={FACE} transform="scale(.9)" fill="none" stroke="#8fbbff" strokeOpacity=".36" />
        <path d={RIM} transform="translate(0 4)" stroke="#0a1026" strokeWidth="3" fill="none" />
        <path d={RIM} transform="translate(0 26)" stroke="#dce6ff" strokeOpacity=".4" fill="none" />
        <g transform="matrix(1 .57 0 1 -134 34)">
          {Array.from({ length: 16 }, (_, i) => (
            <rect key={i} x={i * 4} width="2" height="11" rx="1" fill="#0a0e17" />
          ))}
        </g>
        <g transform="matrix(1 -.57 0 1 85 69)">
          <rect width="45" height="7" rx="3.5" fill="#070b16" />
          {[0, 1, 2].map((n) => (
            <rect
              key={n}
              x={4 + n * 13}
              y="2"
              width="10"
              height="3"
              rx="1.5"
              fill={led}
              className="sl-stack-led"
              style={{ animationDelay: `${n * 0.22}s` }}
            />
          ))}
        </g>
        <ellipse rx="153" ry="81" cy="-2" fill={paint('shade')} />
      </g>
      <g className="sl-stack-middle">
        <path d={WALL} fill={paint('crystal')} stroke="#a5eaff" />
        <path d={FACE} fill={paint('glass')} stroke="#e5ffff" strokeWidth="1.6" />
        <path
          d={RIM}
          transform="translate(0 16)"
          fill="none"
          stroke="#cdffff"
          strokeWidth="3"
          className="sl-route-packet"
          pathLength="100"
          strokeLinecap="round"
        />
        <path d={FACE} transform="scale(.92)" fill="none" stroke="#e6fcff" strokeWidth="2" />
        <ellipse rx="156" ry="83" fill={paint('shade')} />
      </g>
      <g className="sl-stack-lid">
        <path d={WALL} fill={paint('alloy')} />
        <path d={RIM} transform="translate(0 26)" fill="none" stroke="#69758e" strokeWidth="1.5" />
        <path
          d={RIM}
          transform="translate(0 23)"
          fill="none"
          stroke="#f7fcff"
          strokeOpacity=".85"
        />
        <path d={FACE} fill={paint('ceramic')} stroke="#ffffff" strokeWidth="2" />
        <path d={FACE} transform="scale(.96)" stroke="#9caabe" strokeOpacity=".38" fill="none" />
        <g clipPath={`url(#${id}-face)`}>
          <rect
            className="sl-stack-glint"
            x="-48"
            y="-105"
            width="96"
            height="210"
            fill={paint('beam')}
          />
        </g>
        <g transform="scale(1 .57) rotate(45) translate(-61 -61)" color="#121623">
          <SyncLabMark size={122} variant="monochrome" />
        </g>
      </g>
    </g>
  );
}
