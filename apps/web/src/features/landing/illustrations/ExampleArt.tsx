import { useId } from 'react';
import { Icon } from '@synclab/ui';
import type { SolutionCard } from '../data/landing-content';
import { StudioPaints, type Paint } from './StudioArt';

function Parcel({ paint }: { readonly paint: Paint }) {
  return (
    <g>
      <path d="M61 43 118 22 179 41 121 64Z" fill={paint('porcelain')} />
      <path d="M61 43 121 64V127L61 103Z" fill={paint('blue')} />
      <path d="M121 64 179 41V103L121 127Z" fill={paint('sapphire')} />
      <path d="M85 34 143 55V76L156 71V50L98 29Z" fill={paint('steel')} />
      <g transform="matrix(1 .36 0 1 73 70)">
        <rect width="36" height="24" rx="3" fill="#fff" />
        <path
          d="M6 4v16m4 0V4m3 0v16m3 0V4m5 0v16m6 0V4m3 0v16"
          stroke={paint('dark')}
          strokeWidth="2"
        />
        <rect x="2" y="0" width="3" height="24" rx="1" fill={paint('mint')} className="sl-scan" />
      </g>
    </g>
  );
}
function Tasks({ paint }: { readonly paint: Paint }) {
  return (
    <g>
      {[0, 1, 2].map((i) => (
        <g key={i} transform={`translate(${i === 1 ? 72 : 43} ${18 + 39 * i})`}>
          <g className={i === 1 ? 'sl-slide' : ''}>
            <rect width="126" height="33" rx="10" fill={paint(i === 1 ? 'mint' : 'porcelain')} />
            <circle cx="18" cy="16.5" r="10" fill={paint(i === 1 ? 'porcelain' : 'steel')} />
            <g transform="translate(11 10)" color={i === 1 ? '#08795e' : '#fff'}>
              <Icon name="check" size={14} strokeWidth={3} />
            </g>
            <rect
              x="38"
              y="13"
              rx="4"
              width={i === 2 ? 47 : 68}
              height="7"
              fill={i === 1 ? '#ffffff' : paint('steel')}
            />
          </g>
        </g>
      ))}
    </g>
  );
}
function Ledger({ paint }: { readonly paint: Paint }) {
  return (
    <g>
      {[0, 1].map((i) => (
        <g
          key={i}
          transform={`translate(${i ? 136 : 36},${i ? 63 : 23}) rotate(${i ? 8 : -8} 36 36)`}
        >
          <g className={i ? 'sl-credit' : 'sl-debit'}>
            <rect width="72" height="62" rx="16" fill={paint(i ? 'mint' : 'coral')} />
            <path
              d={i ? 'M23 31H49M36 18V44' : 'M23 31H49'}
              strokeWidth="7"
              strokeLinecap="round"
              stroke="#fff"
            />
          </g>
        </g>
      ))}
      <g color="var(--foreground-muted)" transform="translate(131 22)">
        <Icon name="arrowRight" size={33} />
      </g>
      <g color="var(--foreground-muted)" transform="translate(74 96)">
        <Icon name="arrowLeft" size={33} />
      </g>
    </g>
  );
}
function Notes({ paint }: { readonly paint: Paint }) {
  return (
    <g transform="translate(76 18)">
      <rect width="86" height="110" rx="11" fill={paint('steel')} transform="rotate(-12 43 55)" />
      <rect width="86" height="110" rx="11" fill={paint('porcelain')} transform="rotate(6 43 55)" />
      <g transform="rotate(6 43 55)">
        <path d="M17 20H41" stroke={paint('blue')} strokeLinecap="round" strokeWidth="9" />
        <path
          d="M16 41H68M16 55H68M16 69H53"
          stroke={paint('steel')}
          strokeWidth="5"
          strokeLinecap="round"
        />
        <path
          className="sl-writing"
          d="M16 83H52"
          stroke={paint('blue')}
          strokeWidth="5"
          strokeLinecap="round"
        />
        <g className="sl-pencil">
          <g transform="translate(27 83) rotate(-140)">
            <path d="M0 0 8 17H-8Z" fill={paint('slate')} />
            <rect x="-8" y="16" width="16" height="68" rx="3" fill={paint('blue')} />
            <rect x="-8" y="76" width="16" height="12" rx="3" fill={paint('sapphire')} />
          </g>
        </g>
      </g>
    </g>
  );
}
const illustrations = { inventory: Parcel, tasks: Tasks, ledger: Ledger, notes: Notes };

export function ExampleArt({ subject }: { readonly subject: SolutionCard['id'] }) {
  const id = useId();
  const Drawing = illustrations[subject];
  return (
    <svg viewBox="0 0 240 154" className="mx-auto mb-4 w-full max-w-60" aria-hidden="true">
      <StudioPaints id={id} />
      <ellipse cx="120" cy="131" rx="86" ry="14" fill={`url(#${id}-shadow)`} opacity=".45" />
      <Drawing paint={(finish) => `url(#${id}-${finish})`} />
    </svg>
  );
}
