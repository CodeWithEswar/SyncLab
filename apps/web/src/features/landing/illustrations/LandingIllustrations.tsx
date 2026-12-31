import { Icon } from '@synclab/ui';
import { Medallion, StudioArt, type Paint } from './StudioArt';

function Drive({
  paint,
  finish,
}: {
  readonly paint: Paint;
  readonly finish: 'steel' | 'sapphire' | 'dark';
}) {
  return (
    <g>
      <path d="M-105 0 V31 A105 37 0 0 0 105 31 V0Z" fill={paint(finish)} />
      <path d="M-105 26 A105 37 0 0 0 105 26" fill="none" stroke="#fff" strokeOpacity=".44" />
      <ellipse
        rx="105"
        ry="37"
        fill={paint(finish === 'steel' ? 'porcelain' : finish === 'sapphire' ? 'blue' : 'slate')}
        stroke="#e8f1ff"
        strokeOpacity=".7"
      />
      <ellipse rx="96" ry="32" fill="none" stroke="#768cae" strokeOpacity=".5" />
      <g transform="translate(-76 40) rotate(12)">
        <rect width="40" height="8" rx="4" fill="#131927" />
        {[0, 1, 2].map((i) => (
          <circle
            key={i}
            cx={8 + i * 12}
            cy="4"
            r="2"
            fill={finish === 'sapphire' ? '#b1ebff' : '#62f8c5'}
          />
        ))}
      </g>
    </g>
  );
}

export function ExplodedStorageIllustration() {
  return (
    <StudioArt label="Local records, revision history and the outbox commit together in SQLite while offline">
      {(paint) => (
        <g transform="translate(273 13) scale(.9)">
          <g transform="translate(0 190)">
            <Drive paint={paint} finish="dark" />
          </g>
          <g transform="translate(0 135)">
            <Drive paint={paint} finish="sapphire" />
          </g>
          <g transform="translate(0 80)">
            <Drive paint={paint} finish="steel" />
            <g transform="scale(1 .36) rotate(-18) translate(-47 -47)" color="#46536c">
              <Icon name="database" size={94} />
            </g>
          </g>
          <g transform="translate(-252 137)">
            {[0, 1, 2].map((n) => (
              <g key={n} className="sl-write" style={{ animationDelay: `${n * 1.6}s` }}>
                <rect width="60" height="44" rx="9" y="-22" fill={paint('porcelain')} />
                <rect x="10" y="-10" width="38" height="5" rx="2.5" fill="#729cdb" />
                <rect x="10" y="3" width="25" height="5" rx="2.5" fill="#92a5c0" />
              </g>
            ))}
          </g>
          <path
            d="M-104 150 A104 37 0 0 0 104 150"
            className="sl-commit"
            stroke="#bbf5ff"
            strokeWidth="4"
            strokeLinecap="round"
            pathLength="100"
            fill="none"
          />
          <g transform="translate(89 190) scale(.82)">
            <Medallion paint={paint} icon="networkOff" tone="blue" />
          </g>
        </g>
      )}
    </StudioArt>
  );
}

function Receipt({ paint }: { readonly paint: Paint }) {
  return (
    <g>
      <rect x="-77" y="-95" width="154" height="200" rx="19" fill={paint('steel')} />
      <rect
        x="-77"
        y="-100"
        width="154"
        height="200"
        rx="19"
        fill={paint('porcelain')}
        stroke="white"
      />
      <rect x="-56" y="-76" width="40" height="10" rx="5" fill="#475b78" />
      <circle cx="47" cy="-71" r="9" fill={paint('blue')} />
      {[-37, -15, 7].map((y, i) => (
        <rect key={y} x="-56" y={y} rx="4" width={i === 2 ? 68 : 112} height="8" fill="#98abc7" />
      ))}
      <path d="M-74 38H74" stroke="#657794" strokeDasharray="5 5" />
      {[0, 5, 13, 18, 21, 28, 36, 42, 46, 55, 60, 65, 73, 82, 87, 95].map((x, i) => (
        <rect key={x} x={x - 54} y="56" width={i % 3 === 0 ? 4 : 2} height="23" fill="#35445c" />
      ))}
    </g>
  );
}

export function IdempotencyFunnelIllustration() {
  return (
    <StudioArt label="Three deliveries of the same request resolve to one confirmed receipt">
      {(paint) => (
        <g transform="translate(245 141)">
          <g className="sl-receipt-back">
            <Receipt paint={paint} />
          </g>
          <g className="sl-receipt-mid">
            <Receipt paint={paint} />
          </g>
          <g transform="rotate(4)">
            <Receipt paint={paint} />
          </g>
          <g transform="translate(76 56) scale(.85)">
            <Medallion paint={paint} icon="check" tone="mint" />
          </g>
        </g>
      )}
    </StudioArt>
  );
}

function Revision({ paint, added }: { readonly paint: Paint; readonly added: boolean }) {
  const fill = paint(added ? 'mint' : 'coral');
  return (
    <g>
      <rect x="-80" y="-80" width="168" height="169" rx="22" fill={paint('steel')} />
      <rect
        x="-84"
        y="-84"
        width="168"
        height="169"
        rx="22"
        fill={paint('slate')}
        stroke="#9aaccb"
      />
      {[-62, -49, -36].map((x) => (
        <circle key={x} cx={x} cy="-62" r="3.5" fill="#d6deef" />
      ))}
      <rect
        className={added ? 'sl-add' : 'sl-remove'}
        x="-72"
        y="-15"
        width="144"
        height="34"
        rx="6"
        fill={fill}
      />
      <path
        d={added ? 'M-62 2h14M-55 -5v14' : 'M-62 2h14'}
        stroke="white"
        strokeLinecap="round"
        strokeWidth="3"
      />
      {[-34, 2, 38, 59].map((y, i) => (
        <rect
          key={y}
          x={i === 1 ? -34 : -62}
          y={y - 4}
          rx="4"
          width={i === 1 ? 82 : i === 3 ? 58 : 110}
          height="8"
          fill={i === 1 ? 'white' : '#7689a6'}
        />
      ))}
    </g>
  );
}

export function ThreeWayDiffIllustration() {
  return (
    <StudioArt label="Two revisions highlight a deletion and an addition for a three-way merge">
      {(paint) => (
        <g>
          <g transform="translate(128 124) skewY(-6)">
            <g className="sl-revision">
              <Revision paint={paint} added={false} />
            </g>
          </g>
          <g transform="translate(314 162) skewY(-6)">
            <Revision paint={paint} added />
          </g>
          <g transform="translate(220 202) scale(.72)">
            <Medallion paint={paint} tone="blue" icon="merge" />
          </g>
        </g>
      )}
    </StudioArt>
  );
}

function Block({
  paint,
  height,
  tone,
}: {
  readonly paint: Paint;
  readonly height: number;
  readonly tone: 'blue' | 'porcelain' | 'slate';
}) {
  return (
    <g strokeLinejoin="round">
      <path
        d={`M-54 0V${height}l54 30 54 -30V0Z`}
        fill={paint(tone === 'blue' ? 'sapphire' : tone === 'porcelain' ? 'steel' : 'dark')}
      />
      <path d={`M0 30v${height}l54 -30V0Z`} fill="#030e27" opacity=".27" />
      <path d="M0 -30L54 0 0 30 -54 0Z" fill={paint(tone)} stroke="#f1f7ff" strokeOpacity=".7" />
      <path d={`M0 30v${height}`} stroke="#d4ebff" strokeOpacity=".62" />
    </g>
  );
}

export function CrdtMergeIllustration() {
  return (
    <StudioArt label="Replica updates fit together to form one merged CRDT state">
      {(paint) => (
        <g transform="translate(225 160) scale(1.04)">
          {([0, -1, 1, 0] as const).map((x, i) => (
            <g key={i} transform={`translate(${x * 58} ${i === 0 ? -32 : i === 3 ? 32 : 0})`}>
              <Block paint={paint} tone="slate" height={55} />
            </g>
          ))}
          <g transform="translate(0 -91)">
            <Block paint={paint} tone="blue" height={55} />
          </g>
          <g transform="translate(-58 -59)">
            <Block paint={paint} tone="porcelain" height={55} />
          </g>
          <g transform="translate(58 -59)">
            <Block paint={paint} tone="porcelain" height={55} />
          </g>
          <g transform="translate(0 -27)">
            <g className="sl-block">
              <Block paint={paint} tone="blue" height={55} />
            </g>
          </g>
        </g>
      )}
    </StudioArt>
  );
}

export function ChaosFaultIllustration() {
  return (
    <StudioArt label="A simulated network interruption drops the connection between devices">
      {(paint) => (
        <g>
          {[42, 85, 128, 171].map((height, i) => (
            <g key={height} transform={`translate(${117 + 72 * i} 236) scale(.63 .8)`}>
              <g className="sl-signal" style={{ animationDelay: `${i * 0.25}s` }}>
                <g transform={`translate(0 ${-height * 1.34})`}>
                  <Block paint={paint} tone={i > 1 ? 'blue' : 'porcelain'} height={height * 1.34} />
                </g>
              </g>
            </g>
          ))}
          <g transform="translate(268 167) scale(.83)">
            <Medallion paint={paint} tone="coral" icon="networkOff" />
          </g>
        </g>
      )}
    </StudioArt>
  );
}

export function TimeMachineIllustration() {
  return (
    <StudioArt label="A replay dial moves back to an earlier snapshot before a timeline fork">
      {(paint) => (
        <g transform="translate(223 141) scale(.95)">
          <circle cx="-5" cy="3" r="116" fill={paint('steel')} />
          <circle r="116" fill={paint('porcelain')} stroke="white" />
          <circle r="106" fill={paint('steel')} />
          <circle r="100" fill={paint('slate')} stroke="#070c14" strokeWidth="4" />
          {Array.from({ length: 60 }, (_, i) => (
            <rect
              key={i}
              x="-1.5"
              y="-93"
              width="3"
              height={i % 5 === 0 ? 13 : 5}
              rx="1.5"
              fill={i % 5 === 0 ? 'white' : '#75839b'}
              transform={`rotate(${6 * i})`}
            />
          ))}
          <path
            className="sl-hour"
            d="M0 0L-41 -25"
            stroke="white"
            strokeWidth="9"
            strokeLinecap="round"
          />
          <path
            className="sl-hand"
            d="M0 0V-66"
            stroke="#81caff"
            strokeWidth="6"
            strokeLinecap="round"
          />
          <circle r="11" fill={paint('steel')} />
          <g transform="translate(78 76) scale(.85)">
            <Medallion paint={paint} tone="blue" icon="recovery" />
          </g>
        </g>
      )}
    </StudioArt>
  );
}
