import { useId, useState } from 'react';
import { Badge, Button, Icon, IconButton, Tooltip, cn } from '@synclab/ui';

export type NetworkState = 'online' | 'offline' | 'reconnected';

const VIEW_W = 460;
const VIEW_H = 260;

/* -------------------------------------------------------------------------- */
/* Reusable 2:1 Isometric Geometry Primitives                                 */
/* -------------------------------------------------------------------------- */

function isoPts(pts: readonly (readonly [number, number])[]): string {
  return pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
}

/**
 * Generates an isometric slab/box centered at (cx, cy) on its top face
 * with half-extents (rx, ry) in 2:1 isometric axes and vertical thickness h.
 */
function slabPolygons(cx: number, cy: number, rx: number, ry: number, h: number) {
  const n: readonly [number, number] = [cx, cy - ry];
  const e: readonly [number, number] = [cx + rx, cy];
  const s: readonly [number, number] = [cx, cy + ry];
  const w: readonly [number, number] = [cx - rx, cy];
  const eB: readonly [number, number] = [cx + rx, cy + h];
  const sB: readonly [number, number] = [cx, cy + ry + h];
  const wB: readonly [number, number] = [cx - rx, cy + h];
  return {
    top: isoPts([n, e, s, w]),
    left: isoPts([w, s, sB, wB]),
    right: isoPts([s, e, eB, sB]),
  };
}

function IsometricFloorGrid({ idPrefix, muted = false }: { idPrefix: string; muted?: boolean }) {
  const maskId = `${idPrefix}-grid-mask`;
  const gradId = `${idPrefix}-grid-grad`;
  const lines: string[] = [];
  for (let i = -5; i <= 5; i++) {
    const oy = 148 + i * 22;
    lines.push(`M -20 ${oy + 120} L 480 ${oy - 130}`);
    lines.push(`M -20 ${oy - 130} L 480 ${oy + 120}`);
  }
  return (
    <g aria-hidden="true" opacity={muted ? 0.3 : 0.55}>
      <defs>
        <radialGradient id={gradId} cx="50%" cy="54%" r="52%">
          <stop offset="0%" stopColor="#fff" stopOpacity="0.9" />
          <stop offset="70%" stopColor="#fff" stopOpacity="0.25" />
          <stop offset="100%" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <mask id={maskId}>
          <rect width={VIEW_W} height={VIEW_H} fill={`url(#${gradId})`} />
        </mask>
      </defs>
      <g mask={`url(#${maskId})`} stroke="var(--border-strong)" strokeWidth="0.7" fill="none">
        {lines.map((d, i) => (
          <path key={i} d={d} />
        ))}
      </g>
    </g>
  );
}

function IsometricDevice({
  cx,
  cy,
  accent,
}: {
  cx: number;
  cy: number;
  accent?: 'neutral' | 'success' | 'danger' | 'blue';
}) {
  const base = slabPolygons(cx, cy, 34, 17, 6);
  const strokeAccent =
    accent === 'danger'
      ? 'var(--danger-foreground)'
      : accent === 'success'
        ? 'var(--success-foreground)'
        : accent === 'blue'
          ? 'var(--interactive-outline)'
          : 'var(--border-strong)';
  return (
    <g aria-hidden="true">
      {/* Ground shadow */}
      <ellipse cx={cx} cy={cy + 23} rx={36} ry={11} fill="var(--foreground)" fillOpacity="0.09" />
      {/* Base keyboard deck */}
      <polygon points={base.left} fill="var(--surface-elevated)" stroke="var(--border-strong)" strokeWidth="0.9" strokeLinejoin="round" />
      <polygon points={base.right} fill="var(--sidebar)" stroke="var(--border-strong)" strokeWidth="0.9" strokeLinejoin="round" />
      <polygon points={base.top} fill="var(--card)" stroke="var(--border-strong)" strokeWidth="0.9" strokeLinejoin="round" />
      {/* Keyboard hint lines */}
      <g stroke="var(--border-strong)" strokeWidth="1" opacity="0.55" strokeLinecap="round">
        <path d={`M ${cx - 14} ${cy + 1} L ${cx + 2} ${cy - 7}`} />
        <path d={`M ${cx - 9} ${cy + 4} L ${cx + 7} ${cy - 4}`} />
        <path d={`M ${cx - 4} ${cy + 7} L ${cx + 12} ${cy - 1}`} />
      </g>
      {/* Screen lid angled up along the back-left edge */}
      <g>
        <polygon
          points={isoPts([
            [cx - 34, cy - 2],
            [cx - 1, cy - 18],
            [cx - 1, cy - 52],
            [cx - 34, cy - 36],
          ])}
          fill="var(--surface-elevated)"
          stroke="var(--border-strong)"
          strokeWidth="0.9"
          strokeLinejoin="round"
        />
        <polygon
          points={isoPts([
            [cx - 30.5, cy - 6],
            [cx - 4.5, cy - 19],
            [cx - 4.5, cy - 47],
            [cx - 30.5, cy - 34],
          ])}
          fill="var(--surface)"
          stroke={strokeAccent}
          strokeOpacity="0.7"
          strokeWidth="0.85"
          strokeLinejoin="round"
        />
        {/* Tiny UI lines inside laptop screen */}
        <g stroke="var(--foreground-muted)" strokeWidth="1.2" strokeLinecap="round" opacity="0.65">
          <path d={`M ${cx - 25} ${cy - 30} L ${cx - 11} ${cy - 37}`} />
          <path d={`M ${cx - 25} ${cy - 24} L ${cx - 15} ${cy - 29}`} />
          <path d={`M ${cx - 25} ${cy - 18} L ${cx - 9} ${cy - 26}`} />
        </g>
        {/* Small status indicator dot on screen */}
        <circle
          cx={cx - 9}
          cy={cy - 41}
          r="2"
          fill={strokeAccent === 'var(--border-strong)' ? 'var(--foreground-muted)' : strokeAccent}
        />
      </g>
    </g>
  );
}

function IsometricSDKLayer({ cx, cy, active }: { cx: number; cy: number; active: boolean }) {
  const plate = slabPolygons(cx, cy, 28, 14, 7);
  const stroke = active ? 'var(--interactive-outline)' : 'var(--border-strong)';
  return (
    <g aria-hidden="true">
      <polygon points={plate.left} fill="var(--surface-elevated)" stroke={stroke} strokeWidth="0.9" strokeLinejoin="round" />
      <polygon points={plate.right} fill="var(--sidebar)" stroke={stroke} strokeWidth="0.9" strokeLinejoin="round" />
      <polygon points={plate.top} fill="var(--card)" stroke={stroke} strokeWidth="1" strokeLinejoin="round" />
      {/* Subtle </> mark projected on top face */}
      <g transform={`translate(${cx}, ${cy}) scale(0.95, 0.5) rotate(-28)`}>
        <text
          x="0"
          y="4"
          textAnchor="middle"
          fontSize="13"
          fontWeight="700"
          fontFamily="var(--font-mono)"
          fill="var(--foreground)"
          opacity="0.82"
        >
          {'</>'}
        </text>
      </g>
    </g>
  );
}

function IsometricDatabase({
  cx,
  cy,
  rings = 3,
  radius = 24,
  muted = false,
  tone = 'neutral',
  flashClassName,
}: {
  cx: number;
  cy: number;
  rings?: number;
  radius?: number;
  muted?: boolean;
  tone?: 'neutral' | 'success' | 'danger';
  flashClassName?: string;
}) {
  const ry = Math.round(radius * 0.44);
  const step = 9;
  const ringStroke =
    tone === 'success'
      ? 'var(--success-foreground)'
      : tone === 'danger'
        ? 'var(--danger-foreground)'
        : 'var(--border-strong)';

  return (
    <g
      aria-hidden="true"
      className="iso-availability"
      style={{ opacity: muted ? 0.34 : 1 }}
    >
      <ellipse
        cx={cx}
        cy={cy + rings * step + ry * 0.55}
        rx={radius + 3}
        ry={ry + 1}
        fill="var(--foreground)"
        fillOpacity="0.09"
      />
      {Array.from({ length: rings }).map((_, idx) => {
        const y = cy + (rings - 1 - idx) * step;
        return (
          <g key={idx}>
            <path
              d={`M ${cx - radius} ${y} A ${radius} ${ry} 0 0 0 ${cx + radius} ${y} L ${cx + radius} ${y + step} A ${radius} ${ry} 0 0 1 ${cx - radius} ${y + step} Z`}
              fill={idx === rings - 1 ? 'var(--surface-elevated)' : 'var(--sidebar)'}
              stroke="var(--border-strong)"
              strokeWidth="0.9"
            />
            <ellipse
              cx={cx}
              cy={y}
              rx={radius}
              ry={ry}
              fill="var(--card)"
              stroke={idx === rings - 1 ? ringStroke : 'var(--border-strong)'}
              strokeWidth={idx === rings - 1 ? '1.05' : '0.85'}
            />
          </g>
        );
      })}
      {/* Top inner ellipse highlight */}
      <ellipse
        cx={cx}
        cy={cy}
        rx={radius * 0.62}
        ry={ry * 0.56}
        fill="none"
        stroke={ringStroke}
        strokeWidth="0.8"
        strokeOpacity="0.65"
      />
      {flashClassName && (
        <ellipse
          cx={cx}
          cy={cy}
          rx={radius + 5}
          ry={ry + 3}
          fill="none"
          stroke="var(--success-foreground)"
          strokeWidth="1.6"
          className={flashClassName}
        />
      )}
    </g>
  );
}

function IsometricOutbox({
  cx,
  cy,
  pendingCount,
  drained,
}: {
  cx: number;
  cy: number;
  pendingCount: number;
  drained: boolean;
}) {
  const tray = slabPolygons(cx, cy + 10, 22, 11, 5);
  const stroke = pendingCount > 0 ? 'var(--warning-foreground)' : 'var(--border-strong)';
  return (
    <g aria-hidden="true">
      <ellipse cx={cx} cy={cy + 20} rx={24} ry={8} fill="var(--foreground)" fillOpacity="0.08" />
      <polygon points={tray.left} fill="var(--surface-elevated)" stroke="var(--border-strong)" strokeWidth="0.85" strokeLinejoin="round" />
      <polygon points={tray.right} fill="var(--sidebar)" stroke="var(--border-strong)" strokeWidth="0.85" strokeLinejoin="round" />
      <polygon points={tray.top} fill="var(--card)" stroke={stroke} strokeWidth="0.95" strokeLinejoin="round" />
      {/* Stacked pending operation cards */}
      {[0, 1, 2].map((i) => {
        const card = slabPolygons(cx, cy + 4 - i * 6.5, 16, 8, 3.2);
        const visible = i < pendingCount;
        return (
          <g
            key={i}
            className={cn(
              'iso-queue-item',
              visible && 'is-queued',
              drained && 'is-drained',
            )}
            style={{
              opacity: visible ? 1 : 0,
              transform: visible ? 'translateY(0px)' : 'translateY(-8px)',
              transitionDelay: `${i * 90}ms`,
            }}
          >
            <polygon points={card.left} fill="var(--warning-bg)" stroke="var(--warning-foreground)" strokeWidth="0.8" strokeLinejoin="round" />
            <polygon points={card.right} fill="var(--card)" stroke="var(--warning-foreground)" strokeWidth="0.8" strokeLinejoin="round" />
            <polygon points={card.top} fill="var(--warning-bg)" stroke="var(--warning-foreground)" strokeWidth="0.85" strokeLinejoin="round" />
          </g>
        );
      })}
    </g>
  );
}

function IsometricServer({
  cx,
  cy,
  muted = false,
  tone = 'neutral',
}: {
  cx: number;
  cy: number;
  muted?: boolean;
  tone?: 'neutral' | 'success' | 'danger';
}) {
  const ledColor = muted
    ? 'var(--foreground-muted)'
    : tone === 'success'
      ? 'var(--success-foreground)'
      : tone === 'danger'
        ? 'var(--danger-foreground)'
        : 'var(--interactive-outline)';

  return (
    <g
      aria-hidden="true"
      className="iso-availability"
      style={{ opacity: muted ? 0.32 : 1 }}
    >
      <ellipse cx={cx} cy={cy + 30} rx={28} ry={9} fill="var(--foreground)" fillOpacity="0.1" />
      {[0, 1, 2].map((idx) => {
        const y = cy + (2 - idx) * 11;
        const unit = slabPolygons(cx, y, 22, 11, 8.5);
        return (
          <g key={idx}>
            <polygon points={unit.left} fill="var(--surface-elevated)" stroke="var(--border-strong)" strokeWidth="0.9" strokeLinejoin="round" />
            <polygon points={unit.right} fill="var(--sidebar)" stroke="var(--border-strong)" strokeWidth="0.9" strokeLinejoin="round" />
            <polygon points={unit.top} fill="var(--card)" stroke="var(--border-strong)" strokeWidth="0.9" strokeLinejoin="round" />
            <circle cx={cx - 11} cy={y + 8} r="1.45" fill={idx === 2 ? ledColor : 'var(--foreground-muted)'} opacity={muted ? 0.45 : 0.9} />
            <path d={`M ${cx - 5} ${y + 11} L ${cx - 1} ${y + 13}`} stroke="var(--border-strong)" strokeWidth="1" strokeLinecap="round" />
          </g>
        );
      })}
    </g>
  );
}

function NetworkBoundary({
  cx,
  cy,
  blocked,
}: {
  cx: number;
  cy: number;
  blocked: boolean;
}) {
  return (
    <g aria-hidden="true" className="iso-availability">
      <line
        x1={cx}
        y1={cy - 34}
        x2={cx}
        y2={cy + 26}
        stroke={blocked ? 'var(--danger-foreground)' : 'var(--border-strong)'}
        strokeWidth={blocked ? '1.3' : '1'}
        strokeDasharray="3 3"
        opacity={blocked ? 0.85 : 0.55}
      />
      {blocked ? (
        <g transform={`translate(${cx}, ${cy})`}>
          <circle r="9.5" fill="var(--danger-bg)" stroke="var(--danger-foreground)" strokeWidth="1.2" />
          <path d="M -3.5 -3.5 L 3.5 3.5 M 3.5 -3.5 L -3.5 3.5" stroke="var(--danger-foreground)" strokeWidth="1.4" strokeLinecap="round" />
        </g>
      ) : (
        <g transform={`translate(${cx}, ${cy})`}>
          <circle r="4" fill="var(--card)" stroke="var(--interactive-outline)" strokeWidth="1.2" />
        </g>
      )}
    </g>
  );
}

function PacketShape({
  tone,
  size = 6.5,
  className,
}: {
  tone: 'blue' | 'green' | 'amber' | 'red';
  size?: number;
  className?: string;
}) {
  const colors = {
    blue: { fill: 'var(--selected-background)', stroke: 'var(--interactive-outline)' },
    green: { fill: 'var(--success-bg)', stroke: 'var(--success-foreground)' },
    amber: { fill: 'var(--warning-bg)', stroke: 'var(--warning-foreground)' },
    red: { fill: 'var(--danger-bg)', stroke: 'var(--danger-foreground)' },
  }[tone];
  const cube = slabPolygons(0, 0, size, size * 0.52, size * 0.58);
  return (
    <g className={className} aria-hidden="true">
      <polygon points={cube.left} fill={colors.fill} stroke={colors.stroke} strokeWidth="0.95" strokeLinejoin="round" />
      <polygon points={cube.right} fill="var(--card)" stroke={colors.stroke} strokeWidth="0.95" strokeLinejoin="round" />
      <polygon points={cube.top} fill={colors.fill} stroke={colors.stroke} strokeWidth="1" strokeLinejoin="round" />
    </g>
  );
}

function SceneLabel({ x, y, text }: { x: number; y: number; text: string }) {
  return (
    <text
      x={x}
      y={y}
      textAnchor="middle"
      fontSize="11"
      fontWeight="600"
      fontFamily="var(--font-sans)"
      fill="var(--foreground-muted)"
      className="select-none"
    >
      {text}
    </text>
  );
}

/* -------------------------------------------------------------------------- */
/* Scene 1: Simplified Server-Dependent Application                           */
/* -------------------------------------------------------------------------- */

function ServerDependentScene({
  state,
  retried,
  runId,
}: {
  state: NetworkState;
  retried: boolean;
  runId: number;
}) {
  const id = useId().replace(/:/g, '');
  const titleId = `${id}-trad-title`;
  const descId = `${id}-trad-desc`;

  const isOffline = state === 'offline';
  const showSuccess = state === 'online' || (state === 'reconnected' && retried);
  const showBlocked = isOffline;
  const awaitingRetry = state === 'reconnected' && !retried;

  return (
    <svg
      viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
      className="block h-auto w-full"
      role="img"
      aria-labelledby={`${titleId} ${descId}`}
    >
      <title id={titleId}>Server-dependent application diagram</title>
      <desc id={descId}>
        {showBlocked
          ? 'The write leaves the device and stops at the disconnected network boundary. The remote server and database are unreachable.'
          : awaitingRetry
            ? 'Connectivity is restored, but the previously failed write remains unrecovered until the user retries explicitly.'
            : 'The write leaves the device, reaches the remote server and authoritative database, and returns a response.'}
      </desc>

      <IsometricFloorGrid idPrefix={id} muted={isOffline} />

      {/* Connection paths */}
      <g fill="none" strokeLinecap="round">
        <path
          d="M 122 146 L 214 114"
          stroke={showBlocked ? 'var(--danger-foreground)' : 'var(--border-strong)'}
          strokeWidth="1.4"
          strokeDasharray={showBlocked ? '4 4' : undefined}
          opacity={showBlocked ? 0.75 : 0.9}
        />
        <path
          d="M 214 114 L 300 94 L 372 128"
          stroke="var(--border-strong)"
          strokeWidth="1.2"
          strokeDasharray={isOffline ? '3 4' : undefined}
          opacity={isOffline ? 0.25 : 0.75}
        />
      </g>

      {/* Infrastructure */}
      <IsometricDevice
        cx={90}
        cy={156}
        accent={showBlocked ? 'danger' : showSuccess ? 'success' : 'neutral'}
      />
      <NetworkBoundary cx={214} cy={114} blocked={showBlocked} />
      <IsometricServer
        cx={304}
        cy={86}
        muted={isOffline}
        tone={showSuccess ? 'success' : 'neutral'}
      />
      <IsometricDatabase
        cx={378}
        cy={124}
        rings={3}
        radius={24}
        muted={isOffline}
        tone={showSuccess ? 'success' : 'neutral'}
        {...(showSuccess ? { flashClassName: 'iso-db-flash-late' } : {})}
      />

      {/* Labels */}
      <SceneLabel x={90} y={196} text="Device" />
      <SceneLabel x={214} y={158} text={showBlocked ? 'Disconnected' : 'Network'} />
      <SceneLabel x={304} y={136} text="Remote API" />
      <SceneLabel x={378} y={176} text="Server DB" />

      {/* Animated packets keyed to restart cleanly on state change or replay */}
      <g key={`${state}-${retried ? 'r' : 'n'}-${runId}`}>
        {showBlocked && (
          <PacketShape tone="red" className="iso-anim-trad-blocked" />
        )}
        {showSuccess && (
          <>
            <PacketShape tone="blue" className="iso-anim-trad-send" />
            <PacketShape tone="green" size={5.2} className="iso-anim-trad-receipt" />
          </>
        )}
      </g>
    </svg>
  );
}

/* -------------------------------------------------------------------------- */
/* Scene 2: Offline-First with @synclab/sdk                                   */
/* -------------------------------------------------------------------------- */

function OfflineFirstScene({
  state,
  runId,
}: {
  state: NetworkState;
  runId: number;
}) {
  const id = useId().replace(/:/g, '');
  const titleId = `${id}-sdk-title`;
  const descId = `${id}-sdk-desc`;

  const isOffline = state === 'offline';
  const isReconnected = state === 'reconnected';

  return (
    <svg
      viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
      className="block h-auto w-full"
      role="img"
      aria-labelledby={`${titleId} ${descId}`}
    >
      <title id={titleId}>Offline-first SyncLab SDK architecture diagram</title>
      <desc id={descId}>
        {isOffline
          ? 'The mutation enters the SDK, commits atomically to local storage, and waits safely inside the durable outbox while the remote server is muted.'
          : isReconnected
            ? 'Connectivity is restored. Queued operations leave the outbox, commit on the authoritative server, return a receipt, and commit a local acknowledgement.'
            : 'The mutation commits locally in the SDK, pushes through the synchronization transport, receives an authoritative receipt, and acknowledges locally.'}
      </desc>

      <IsometricFloorGrid idPrefix={id} />

      {/* Connection paths */}
      <g fill="none" strokeLinecap="round">
        {/* Device -> SDK -> Local DB -> Outbox */}
        <path d="M 92 152 L 138 130" stroke="var(--border-strong)" strokeWidth="1.35" />
        <path d="M 138 136 L 138 168" stroke="var(--border-strong)" strokeWidth="1.25" />
        <path d="M 162 134 L 204 146" stroke="var(--border-strong)" strokeWidth="1.25" />
        {/* Outbox -> Boundary -> Remote API -> Authoritative DB */}
        <path
          d="M 224 138 L 268 118"
          stroke={isOffline ? 'var(--warning-foreground)' : 'var(--border-strong)'}
          strokeWidth="1.25"
          strokeDasharray={isOffline ? '3 4' : undefined}
          opacity={isOffline ? 0.65 : 0.85}
        />
        <path
          d="M 268 118 L 326 92 L 388 122"
          stroke="var(--border-strong)"
          strokeWidth="1.2"
          strokeDasharray={isOffline ? '3 4' : undefined}
          opacity={isOffline ? 0.24 : 0.78}
        />
      </g>

      {/* Local infrastructure */}
      <IsometricDevice
        cx={62}
        cy={162}
        accent={isOffline ? 'success' : 'blue'}
      />
      <IsometricDatabase
        cx={138}
        cy={176}
        rings={2}
        radius={20}
        tone="success"
        flashClassName="iso-db-flash-early"
      />
      <IsometricSDKLayer cx={138} cy={126} active />
      <IsometricOutbox
        cx={208}
        cy={142}
        pendingCount={isOffline ? 2 : 0}
        drained={isReconnected}
      />

      {/* Network boundary & remote infrastructure */}
      <NetworkBoundary cx={268} cy={118} blocked={isOffline} />
      <IsometricServer
        cx={330}
        cy={84}
        muted={isOffline}
        tone={!isOffline ? 'success' : 'neutral'}
      />
      <IsometricDatabase
        cx={392}
        cy={120}
        rings={3}
        radius={22}
        muted={isOffline}
        tone={!isOffline ? 'success' : 'neutral'}
        {...(!isOffline ? { flashClassName: 'iso-db-flash-late' } : {})}
      />

      {/* Minimal labels underneath silhouettes */}
      <SceneLabel x={62} y={202} text="Device" />
      <SceneLabel x={138} y={222} text="Local DB" />
      <SceneLabel x={208} y={180} text="Outbox" />
      <SceneLabel x={330} y={134} text="Sync API" />
      <SceneLabel x={392} y={170} text="Server DB" />

      {/* Deterministic packet sequence (no loops; receipt strictly follows server commit) */}
      <g key={`${state}-${runId}`}>
        {isOffline ? (
          <>
            <PacketShape tone="blue" size={5.8} className="iso-anim-sdk-local" />
            <PacketShape tone="amber" size={5.6} className="iso-anim-sdk-queue" />
          </>
        ) : (
          <>
            <PacketShape tone="blue" size={5.6} className="iso-anim-sdk-push" />
            <PacketShape tone="green" size={5.2} className="iso-anim-sdk-receipt" />
          </>
        )}
      </g>
    </svg>
  );
}

/* -------------------------------------------------------------------------- */
/* Public Interactive Comparison Section                                      */
/* -------------------------------------------------------------------------- */

export function OfflineFirstComparison() {
  const [state, setState] = useState<NetworkState>('offline');
  const [retried, setRetried] = useState(false);
  const [runId, setRunId] = useState(0);

  const isOffline = state === 'offline';
  const isReconnected = state === 'reconnected';

  const switchState = (next: NetworkState) => {
    setState(next);
    setRetried(false);
    setRunId((n) => n + 1);
  };

  const replay = () => {
    setRunId((n) => n + 1);
  };

  const tradBadgeTone = isOffline ? 'danger' : isReconnected && !retried ? 'warning' : 'success';
  const tradBadgeText = isOffline
    ? 'Request blocked'
    : isReconnected && !retried
      ? 'Needs retry'
      : 'Round-trip ok';

  const tradCaption = isOffline
    ? 'The server-dependent write cannot complete while offline.'
    : isReconnected && !retried
      ? 'Connectivity returned, but the blocked write must be retried explicitly.'
      : 'The request reached the authoritative server and received a response.';

  const sdkBadgeTone = isOffline ? 'warning' : 'success';
  const sdkBadgeText = isOffline
    ? 'Saved locally'
    : isReconnected
      ? 'Synced & verified'
      : 'Synced';

  const sdkCaption = isOffline
    ? 'The local write succeeds. Pending operations wait for connectivity.'
    : isReconnected
      ? 'Queued operation replays with its original operationId and settles after receipt.'
      : 'Local commit finishes first, then pushes idempotently and reconciles its receipt.';

  return (
    <section id="comparison" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <h2 className="sdk-heading">What happens when the network fails?</h2>
          <p className="sdk-note">Illustrative simulation.</p>
        </div>

        <div className="flex w-full min-w-0 items-center justify-between gap-2 sm:w-auto sm:shrink-0 sm:justify-end">
          {/* Single compact segmented control (equal-width segments on mobile down to 320px). */}
          <div
            role="group"
            aria-label="Simulated network state"
            className="inline-flex min-w-0 flex-1 rounded-[var(--radius-pill)] border border-[var(--border)] bg-[var(--sidebar)] p-0.5 sm:flex-none"
          >
            {(
              [
                ['online', 'Online'],
                ['offline', 'Offline'],
                ['reconnected', 'Reconnected'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={state === value}
                onClick={() => switchState(value)}
                className={cn(
                  'min-w-0 flex-1 cursor-pointer truncate whitespace-nowrap rounded-[var(--radius-pill)] px-2 py-1.5 text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)] sm:flex-none sm:px-3 sm:text-xs',
                  state === value
                    ? 'bg-[var(--card)] text-[var(--foreground)] shadow-sm'
                    : 'text-[var(--foreground-muted)] hover:text-[var(--foreground)]',
                )}
              >
                {label}
              </button>
            ))}
          </div>

          <Tooltip content="Replay animation">
            <IconButton
              aria-label="Replay animation"
              className="shrink-0"
              icon={<Icon name="refresh" size={14} />}
              onClick={replay}
            />
          </Tooltip>
        </div>
      </div>

      <div className="sdk-iso-grid">
        {/* Server-dependent panel */}
        <div className="flex min-w-0 flex-col justify-between gap-2 p-3.5 sm:p-5">
          <div className="flex flex-nowrap items-center justify-between gap-2">
            <h3 className="min-w-0 truncate text-xs font-semibold text-[var(--foreground)] sm:text-sm">
              Server-dependent app
            </h3>
            <Badge size="sm" tone={tradBadgeTone} className="shrink-0 whitespace-nowrap">
              {tradBadgeText}
            </Badge>
          </div>

          <div className="mx-auto w-full max-w-[460px] py-0.5 sm:py-1">
            <ServerDependentScene state={state} retried={retried} runId={runId} />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <p className="min-w-0 text-xs leading-relaxed text-[var(--foreground-muted)]">
              {tradCaption}
            </p>
            {isReconnected && !retried && (
              <Button
                size="sm"
                variant="outline"
                className="shrink-0"
                onClick={() => {
                  setRetried(true);
                  setRunId((n) => n + 1);
                }}
              >
                Retry write
              </Button>
            )}
          </div>
        </div>

        {/* SyncLab SDK panel */}
        <div className="flex min-w-0 flex-col justify-between gap-2 p-3.5 sm:p-5">
          <div className="flex flex-nowrap items-center justify-between gap-2">
            <h3 className="min-w-0 truncate text-xs font-semibold text-[var(--foreground)] sm:text-sm">
              With SyncLab SDK
            </h3>
            <Badge size="sm" tone={sdkBadgeTone} className="shrink-0 whitespace-nowrap">
              {sdkBadgeText}
            </Badge>
          </div>

          <div className="mx-auto w-full max-w-[460px] py-0.5 sm:py-1">
            <OfflineFirstScene state={state} runId={runId} />
          </div>

          <p className="pt-1 text-xs leading-relaxed text-[var(--foreground-muted)]">
            {sdkCaption}
          </p>
        </div>
      </div>
    </section>
  );
}
