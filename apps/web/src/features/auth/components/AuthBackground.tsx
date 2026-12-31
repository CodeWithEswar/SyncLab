import { useId, useRef } from 'react';
import { replicaFace, replicaWall, replicaRim } from '@synclab/ui';
import { useVisibility } from '../../landing/hooks/use-visibility';

const routes = [
  'M-40 130 198 267 388 157 665 317',
  'M-40 526 198 388 198 267 585 490',
  'M-25 733 272 562 480 682 480 945',
  'M-40 382 272 562 272 771 547 929',
  'M1480 52 1198 215 1060 135 802 284',
  'M1480 378 1198 215 1198 395 979 522',
  'M1480 515 1248 649 1012 513 864 599',
  'M1480 783 1248 649 1100 735 1100 941',
];

function Replica({
  x,
  y,
  scale,
  levels,
  id,
}: {
  readonly x: number;
  readonly y: number;
  readonly scale: number;
  readonly levels: number;
  readonly id: string;
}) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <path
        d={replicaFace}
        transform="translate(0 30) scale(1.22)"
        fill="var(--auth-outline)"
        opacity=".13"
      />
      <path
        d={replicaFace}
        transform="translate(0 30) scale(1.48)"
        stroke="var(--auth-outline)"
        strokeWidth="2"
        strokeDasharray="10 10"
      />
      <g className="auth-stack">
        {Array.from({ length: levels }, (_, i) => (
          <g key={i} transform={`translate(0 ${-i * 50})`}>
            <path
              d={replicaWall}
              fill={`url(#${id}-edge)`}
              stroke="var(--auth-outline)"
              strokeWidth="2"
            />
            <path
              d={replicaFace}
              fill={`url(#${id}-top)`}
              stroke="var(--auth-outline)"
              strokeWidth="2"
            />
            <path d={replicaRim} fill="none" stroke="var(--auth-shine)" strokeWidth="3" />
            <circle className="auth-led" cx="-106" cy="49" r="5" fill="var(--text-link)" />
            <path
              d="M91 58l35-19"
              stroke="var(--auth-shine)"
              strokeLinecap="round"
              strokeWidth="4"
            />
          </g>
        ))}
        <g
          transform={`translate(0 ${-(levels - 1) * 50}) scale(1 .58) rotate(45)`}
          stroke="var(--auth-shine)"
          strokeWidth="7"
          strokeLinecap="round"
        >
          <path d="M0 -46V0L-42 32M0 0l42 32" />
          {[
            [0, -46],
            [-42, 32],
            [42, 32],
            [0, 0],
          ].map(([cx, cy]) => (
            <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="9" fill="var(--auth-shine)" />
          ))}
        </g>
      </g>
    </g>
  );
}

export function AuthBackground() {
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  const visible = useVisibility(ref);
  return (
    <div aria-hidden="true" className="auth-background" data-playing={visible} ref={ref}>
      <div className="auth-grid" />
      <svg className="absolute size-0" focusable="false">
        <defs>
          <linearGradient id={id + '-top'} x1="0" x2="1" y1="0" y2="1">
            <stop stopColor="var(--auth-highlight)" />
            <stop offset="1" stopColor="var(--auth-face)" />
          </linearGradient>
          <linearGradient id={id + '-edge'}>
            <stop stopColor="var(--auth-face)" />
            <stop offset=".5" stopColor="var(--auth-mid)" />
            <stop offset=".51" stopColor="var(--auth-side)" />
            <stop offset="1" stopColor="var(--auth-mid)" />
          </linearGradient>
        </defs>
      </svg>
      <svg
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        className="auth-network"
        fill="none"
        focusable="false"
      >
        {routes.map((d, i) => (
          <g key={d} className={i % 2 ? 'auth-branch' : ''}>
            <path d={d} stroke="var(--auth-outline)" strokeWidth="1.1" />
            <path
              className="auth-packet"
              d={d}
              pathLength="100"
              stroke="var(--auth-signal)"
              strokeWidth="2"
              strokeLinecap="round"
              style={{ animationDelay: `${i * -0.87}s` }}
            />
          </g>
        ))}
        {[
          [198, 388],
          [388, 157],
          [480, 682],
          [272, 771],
          [1198, 395],
          [1100, 735],
          [1060, 135],
          [1012, 513],
        ].map(([cx, cy]) => (
          <g key={`${cx}-${cy}`}>
            <circle cx={cx} cy={cy} r="6" fill="var(--background)" stroke="var(--auth-outline)" />
            <circle cx={cx} cy={cy} r="2.2" fill="var(--auth-signal)" />
          </g>
        ))}
        <Replica id={id} x={198} y={267} scale={0.35} levels={3} />
        <Replica id={id} x={1248} y={649} scale={0.36} levels={3} />
        <g className="auth-branch">
          <Replica id={id} x={272} y={562} scale={0.24} levels={2} />
          <Replica id={id} x={1198} y={215} scale={0.25} levels={2} />
        </g>
      </svg>
      {['top', 'bottom'].map((pos) => (
        <svg
          key={pos}
          className={'auth-mobile-node auth-mobile-' + pos}
          viewBox="0 0 180 100"
          fill="none"
          focusable="false"
        >
          <path d="M-5 93L66 55 180 0M66 55l88 49" stroke="var(--auth-outline)" />
          <Replica id={id} x={66} y={55} scale={0.21} levels={2} />
        </svg>
      ))}
    </div>
  );
}
