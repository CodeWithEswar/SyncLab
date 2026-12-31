import { useId } from 'react';
import { SyncLabMark } from '@synclab/ui';

interface ReplicaDeviceProps {
  readonly x: number;
  readonly y: number;
  readonly status: 'online' | 'isolated' | 'synced';
  readonly facingLeft?: boolean;
}

/** A projected handset with an extruded metal frame and a recessed display. */
export function ReplicaDevice({ x, y, status, facingLeft = false }: ReplicaDeviceProps) {
  const id = useId();
  const isolated = status === 'isolated';
  const accent = isolated
    ? 'var(--warning)'
    : status === 'synced'
      ? 'var(--success)'
      : 'var(--information)';
  return (
    <g transform={`translate(${x} ${y}) scale(${facingLeft ? -1 : 1} 1) skewY(-18)`}>
      <defs>
        <linearGradient id={`${id}-edge`} x2="0" y2="1">
          {[
            '#555c70',
            '#e1e8ff',
            '#697488',
            '#333745',
            '#868fa2',
            '#4b5467',
            '#e0e8ff',
            '#4e586f',
          ].map((color, i) => (
            <stop key={color} offset={i / 7} stopColor={color} />
          ))}
        </linearGradient>
        <linearGradient id={`${id}-screen`} x2=".65" y2="1">
          <stop stopColor="#454f68" />
          <stop offset=".46" stopColor="#141928" />
          <stop offset="1" stopColor={accent} stopOpacity=".6" />
        </linearGradient>
      </defs>
      <rect x="-5" y="-4" width="138" height="266" rx="26" fill={`url(#${id}-edge)`} />
      <rect width="138" height="266" rx="26" fill="#080b11" stroke="#a4aebf" strokeWidth="2" />
      <rect x="6" y="6" width="126" height="254" rx="21" fill={`url(#${id}-screen)`} />
      <rect x="45" y="14" width="48" height="12" rx="6" fill="#07080b" />
      <g transform="translate(42 62)" color="#f5f8ff">
        <SyncLabMark size={54} />
      </g>
      {[0, 1, 2].map((i) => (
        <g key={i} transform={`translate(18 ${145 + 30 * i})`}>
          <rect width="102" height="24" rx="7" fill="#111622" opacity=".88" />
          <circle
            cx="13"
            cy="12"
            r="4"
            fill={accent}
            className="wf-anim-pulse"
            style={{ animationDelay: `${i * 0.3}s` }}
          />
          <rect x="26" y="10" width={i === 1 ? 42 : 60} height="4" rx="2" fill="#b5c4dc" />
        </g>
      ))}
      <rect x="44" y="249" width="50" height="3" rx="2" fill="#e8ecff" />
      <g transform="translate(119 38)">
        <circle r="23" cy="3" fill="#111827" />
        <circle r="23" fill={accent} stroke="white" strokeOpacity=".6" />
        <path
          d={isolated ? 'M-7 -7L7 7M7 -7L-7 7' : 'M-10 0L-3 7L10 -7'}
          transform={facingLeft ? 'scale(-1 1)' : undefined}
          stroke="#0b1120"
          strokeWidth="4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
    </g>
  );
}
