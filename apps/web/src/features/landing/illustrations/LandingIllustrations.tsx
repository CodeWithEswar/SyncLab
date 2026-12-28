import { cn } from '@synclab/ui';

interface IllustrationProps {
  readonly className?: string;
}

/**
 * Original theme-aware isometric SVG illustrations for SyncLab's public landing page.
 * Uses CSS design tokens only — zero external image URLs, zero fake screenshots (LANDING-003).
 */

export function HeroDistributedIllustration({ className }: IllustrationProps) {
  return (
    <svg
      viewBox="0 0 560 400"
      fill="none"
      role="img"
      aria-label="Isometric diagram of three independent local SQLite devices synchronizing over guarded links to an authoritative PostgreSQL core"
      className={cn('h-auto w-full select-none', className)}
    >
      <defs>
        <pattern id="sl-iso-grid" width="32" height="32" patternUnits="userSpaceOnUse">
          <path
            d="M 32 0 L 0 0 0 32"
            stroke="var(--border)"
            strokeWidth="0.7"
            strokeOpacity="0.45"
          />
        </pattern>
        <radialGradient id="sl-hero-glow" cx="50%" cy="46%" r="52%">
          <stop offset="0%" stopColor="var(--foreground)" stopOpacity="0.09" />
          <stop offset="100%" stopColor="var(--background)" stopOpacity="0" />
        </radialGradient>
      </defs>

      <rect width="560" height="400" rx="16" fill="url(#sl-iso-grid)" />
      <rect width="560" height="400" rx="16" fill="url(#sl-hero-glow)" />

      {/* Ground perspective diamond */}
      <polygon
        points="280,74 504,200 280,326 56,200"
        fill="var(--surface)"
        fillOpacity="0.35"
        stroke="var(--border)"
        strokeWidth="1"
        strokeDasharray="4 4"
      />

      {/* Sync connections */}
      <g strokeWidth="1.5" strokeLinecap="round">
        <path d="M 148 164 L 246 196" stroke="var(--success-foreground)" strokeOpacity="0.85" />
        <path
          d="M 148 264 L 246 218"
          stroke="var(--warning-foreground)"
          strokeDasharray="5 5"
          strokeOpacity="0.9"
        />
        <path d="M 412 164 L 314 196" stroke="var(--success-foreground)" strokeOpacity="0.85" />
        <path
          d="M 412 264 L 314 218"
          stroke="var(--foreground-subtle)"
          strokeDasharray="3 4"
          strokeOpacity="0.75"
        />
      </g>

      {/* Packet nodes */}
      <circle cx="198" cy="180" r="3.5" fill="var(--success-foreground)" />
      <circle cx="206" cy="237" r="3.5" fill="var(--warning-foreground)" />
      <circle cx="364" cy="180" r="3.5" fill="var(--success-foreground)" />

      {/* Authoritative PostgreSQL Core (center elevated isometric stack) */}
      <g transform="translate(280, 198)">
        <polygon
          points="0,28 54,0 0,-28 -54,0"
          fill="var(--surface-elevated)"
          stroke="var(--border-strong)"
          strokeWidth="1.2"
        />
        <polygon
          points="-54,0 0,28 0,56 -54,28"
          fill="var(--surface)"
          stroke="var(--border-strong)"
          strokeWidth="1.2"
        />
        <polygon
          points="54,0 0,28 0,56 54,28"
          fill="var(--sidebar)"
          stroke="var(--border-strong)"
          strokeWidth="1.2"
        />
        {/* Upper authoritative layer */}
        <polygon
          points="0,-6 54,-34 0,-62 -54,-34"
          fill="var(--background)"
          stroke="var(--foreground)"
          strokeWidth="1.25"
        />
        <polygon
          points="-54,-34 0,-6 0,12 -54,-16"
          fill="var(--surface-hover)"
          stroke="var(--border-strong)"
          strokeWidth="1.2"
        />
        <polygon
          points="54,-34 0,-6 0,12 54,-16"
          fill="var(--surface)"
          stroke="var(--border-strong)"
          strokeWidth="1.2"
        />
        <circle cx="0" cy="-34" r="7" fill="none" stroke="var(--foreground)" strokeWidth="1.3" />
        <circle cx="0" cy="-34" r="2.2" fill="var(--success-foreground)" />
        <text
          x="0"
          y="-78"
          textAnchor="middle"
          fill="var(--foreground-muted)"
          fontSize="10"
          fontFamily="var(--font-mono)"
          letterSpacing="0.08em"
        >
          POSTGRES · RLS 57/57
        </text>
        <text
          x="0"
          y="78"
          textAnchor="middle"
          fill="var(--foreground-subtle)"
          fontSize="9.5"
          fontFamily="var(--font-mono)"
        >
          RECEIPTS + CHANGE_LOG
        </text>
      </g>

      {/* Replica A (Online / Synced) */}
      <g transform="translate(114, 146)">
        <polygon
          points="0,-24 40,-4 0,16 -40,-4"
          fill="var(--surface)"
          stroke="var(--border-strong)"
          strokeWidth="1.2"
        />
        <polygon
          points="-40,-4 0,16 0,34 -40,14"
          fill="var(--sidebar)"
          stroke="var(--border-strong)"
          strokeWidth="1.2"
        />
        <polygon
          points="40,-4 0,16 0,34 40,14"
          fill="var(--surface-hover)"
          stroke="var(--border-strong)"
          strokeWidth="1.2"
        />
        <circle cx="20" cy="-4" r="3" fill="var(--success-foreground)" />
        <text
          x="0"
          y="-34"
          textAnchor="middle"
          fill="var(--foreground)"
          fontSize="9.5"
          fontFamily="var(--font-mono)"
        >
          device-a
        </text>
        <text
          x="0"
          y="50"
          textAnchor="middle"
          fill="var(--foreground-subtle)"
          fontSize="8.5"
          fontFamily="var(--font-mono)"
        >
          SQLite · synced
        </text>
      </g>

      {/* Replica B (Offline / Pending) */}
      <g transform="translate(114, 266)">
        <polygon
          points="0,-24 40,-4 0,16 -40,-4"
          fill="var(--surface)"
          stroke="var(--warning-foreground)"
          strokeOpacity="0.65"
          strokeWidth="1.2"
        />
        <polygon
          points="-40,-4 0,16 0,34 -40,14"
          fill="var(--sidebar)"
          stroke="var(--border-strong)"
          strokeWidth="1.2"
        />
        <polygon
          points="40,-4 0,16 0,34 40,14"
          fill="var(--surface-hover)"
          stroke="var(--border-strong)"
          strokeWidth="1.2"
        />
        <circle cx="20" cy="-4" r="3" fill="var(--warning-foreground)" />
        <text
          x="0"
          y="-34"
          textAnchor="middle"
          fill="var(--foreground)"
          fontSize="9.5"
          fontFamily="var(--font-mono)"
        >
          device-b
        </text>
        <text
          x="0"
          y="50"
          textAnchor="middle"
          fill="var(--warning-foreground)"
          fontSize="8.5"
          fontFamily="var(--font-mono)"
        >
          outbox · pending
        </text>
      </g>

      {/* Replica C (Online / Converged) */}
      <g transform="translate(446, 146)">
        <polygon
          points="0,-24 40,-4 0,16 -40,-4"
          fill="var(--surface)"
          stroke="var(--border-strong)"
          strokeWidth="1.2"
        />
        <polygon
          points="-40,-4 0,16 0,34 -40,14"
          fill="var(--sidebar)"
          stroke="var(--border-strong)"
          strokeWidth="1.2"
        />
        <polygon
          points="40,-4 0,16 0,34 40,14"
          fill="var(--surface-hover)"
          stroke="var(--border-strong)"
          strokeWidth="1.2"
        />
        <circle cx="-20" cy="-4" r="3" fill="var(--success-foreground)" />
        <text
          x="0"
          y="-34"
          textAnchor="middle"
          fill="var(--foreground)"
          fontSize="9.5"
          fontFamily="var(--font-mono)"
        >
          device-c
        </text>
        <text
          x="0"
          y="50"
          textAnchor="middle"
          fill="var(--foreground-subtle)"
          fontSize="8.5"
          fontFamily="var(--font-mono)"
        >
          SQLite · synced
        </text>
      </g>

      {/* Fault Gate / Replay Node */}
      <g transform="translate(446, 266)">
        <polygon
          points="0,-24 40,-4 0,16 -40,-4"
          fill="var(--surface)"
          stroke="var(--border-strong)"
          strokeWidth="1.2"
        />
        <polygon
          points="-40,-4 0,16 0,34 -40,14"
          fill="var(--sidebar)"
          stroke="var(--border-strong)"
          strokeWidth="1.2"
        />
        <polygon
          points="40,-4 0,16 0,34 40,14"
          fill="var(--surface-hover)"
          stroke="var(--border-strong)"
          strokeWidth="1.2"
        />
        <circle cx="-20" cy="-4" r="3" fill="var(--danger-foreground)" />
        <text
          x="0"
          y="-34"
          textAnchor="middle"
          fill="var(--foreground)"
          fontSize="9.5"
          fontFamily="var(--font-mono)"
        >
          fault-gate
        </text>
        <text
          x="0"
          y="50"
          textAnchor="middle"
          fill="var(--foreground-subtle)"
          fontSize="8.5"
          fontFamily="var(--font-mono)"
        >
          loss / dup / lag
        </text>
      </g>

      {/* Legend */}
      <g transform="translate(24, 376)" fontFamily="var(--font-mono)" fontSize="9.5">
        <circle cx="0" cy="-3" r="3" fill="var(--success-foreground)" />
        <text x="9" y="0" fill="var(--foreground-muted)">
          Synchronized
        </text>
        <circle cx="104" cy="-3" r="3" fill="var(--warning-foreground)" />
        <text x="113" y="0" fill="var(--foreground-muted)">
          Pending outbox
        </text>
        <circle cx="218" cy="-3" r="3" fill="var(--danger-foreground)" />
        <text x="227" y="0" fill="var(--foreground-muted)">
          Injected fault
        </text>
      </g>
    </svg>
  );
}

export function ExplodedStorageIllustration({ className }: IllustrationProps) {
  const layers = [
    { y: 46, label: 'LOCAL RECORDS', sub: 'typed domain rows', accent: 'var(--foreground)' },
    {
      y: 98,
      label: 'REVISION HISTORY',
      sub: 'causal versions + tombstones',
      accent: 'var(--border-strong)',
    },
    {
      y: 150,
      label: 'DURABLE OUTBOX',
      sub: 'immutable op_id + payload',
      accent: 'var(--warning-foreground)',
    },
    {
      y: 202,
      label: 'SQLITE WAL JOURNAL',
      sub: 'crash-safe single commit',
      accent: 'var(--success-foreground)',
    },
  ];

  return (
    <svg
      viewBox="0 0 420 278"
      fill="none"
      role="img"
      aria-label="Exploded isometric layers of the local SQLite database committed inside one atomic transaction"
      className={cn('h-auto w-full select-none', className)}
    >
      {/* Vertical atomic transaction bracket */}
      <path
        d="M 42 52 L 32 52 L 32 216 L 42 216"
        stroke="var(--success-foreground)"
        strokeWidth="1.2"
        strokeDasharray="3 3"
      />
      <text
        x="22"
        y="138"
        transform="rotate(-90 22 138)"
        textAnchor="middle"
        fill="var(--success-foreground)"
        fontSize="8.5"
        fontFamily="var(--font-mono)"
        letterSpacing="0.08em"
      >
        SINGLE TX
      </text>

      {layers.map((layer) => (
        <g key={layer.label} transform={`translate(178, ${layer.y})`}>
          <polygon
            points="0,-24 102,-2 0,20 -102,-2"
            fill="var(--surface)"
            stroke={layer.accent}
            strokeOpacity="0.85"
            strokeWidth="1.2"
          />
          <polygon
            points="-102,-2 0,20 0,32 -102,10"
            fill="var(--sidebar)"
            stroke="var(--border-strong)"
            strokeWidth="1"
          />
          <polygon
            points="102,-2 0,20 0,32 102,10"
            fill="var(--surface-hover)"
            stroke="var(--border-strong)"
            strokeWidth="1"
          />
          <line x1="106" y1="-2" x2="132" y2="-2" stroke="var(--border-strong)" strokeWidth="1" />
          <text
            x="138"
            y="-4"
            fill="var(--foreground)"
            fontSize="9.5"
            fontFamily="var(--font-mono)"
            fontWeight="600"
          >
            {layer.label}
          </text>
          <text
            x="138"
            y="10"
            fill="var(--foreground-subtle)"
            fontSize="8.5"
            fontFamily="var(--font-mono)"
          >
            {layer.sub}
          </text>
        </g>
      ))}
      <text
        x="178"
        y="264"
        textAnchor="middle"
        fill="var(--foreground-muted)"
        fontSize="9.5"
        fontFamily="var(--font-mono)"
      >
        Prepared statement cache · LRU 64 · 3.27× faster inserts
      </text>
    </svg>
  );
}

export function IdempotencyFunnelIllustration({ className }: IllustrationProps) {
  return (
    <svg
      viewBox="0 0 380 180"
      fill="none"
      role="img"
      aria-label="Three duplicate retry requests converging through a receipt gate into a single authoritative database effect"
      className={cn('h-auto w-full select-none', className)}
    >
      {[36, 90, 144].map((y, idx) => (
        <g key={y}>
          <rect
            x="16"
            y={y - 16}
            width="104"
            height="32"
            rx="6"
            fill="var(--surface)"
            stroke={idx === 0 ? 'var(--foreground)' : 'var(--warning-foreground)'}
            strokeOpacity={idx === 0 ? 0.9 : 0.65}
            strokeWidth="1.2"
          />
          <text
            x="68"
            y={y + 4}
            textAnchor="middle"
            fill="var(--foreground)"
            fontSize="9.5"
            fontFamily="var(--font-mono)"
          >
            op_a (#{idx + 1})
          </text>
          <path
            d={`M 120 ${y} C 154 ${y}, 154 90, 186 90`}
            stroke={idx === 0 ? 'var(--success-foreground)' : 'var(--warning-foreground)'}
            strokeDasharray={idx === 0 ? undefined : '4 4'}
            strokeWidth="1.3"
          />
        </g>
      ))}

      <rect
        x="186"
        y="50"
        width="76"
        height="80"
        rx="8"
        fill="var(--surface-elevated)"
        stroke="var(--border-strong)"
        strokeWidth="1.3"
      />
      <text
        x="224"
        y="84"
        textAnchor="middle"
        fill="var(--foreground)"
        fontSize="9"
        fontFamily="var(--font-mono)"
        fontWeight="600"
      >
        RECEIPT
      </text>
      <text
        x="224"
        y="100"
        textAnchor="middle"
        fill="var(--foreground-subtle)"
        fontSize="8.5"
        fontFamily="var(--font-mono)"
      >
        SHA-256
      </text>

      <path d="M 262 90 L 292 90" stroke="var(--success-foreground)" strokeWidth="1.5" />
      <rect
        x="292"
        y="62"
        width="74"
        height="56"
        rx="8"
        fill="var(--surface)"
        stroke="var(--success-foreground)"
        strokeWidth="1.3"
      />
      <text
        x="329"
        y="87"
        textAnchor="middle"
        fill="var(--success-foreground)"
        fontSize="10"
        fontFamily="var(--font-mono)"
        fontWeight="600"
      >
        1 EFFECT
      </text>
      <text
        x="329"
        y="103"
        textAnchor="middle"
        fill="var(--foreground-muted)"
        fontSize="8.5"
        fontFamily="var(--font-mono)"
      >
        stock = 70
      </text>
    </svg>
  );
}

export function ThreeWayDiffIllustration({ className }: IllustrationProps) {
  return (
    <svg
      viewBox="0 0 380 180"
      fill="none"
      role="img"
      aria-label="Three-way conflict diagram showing common ancestor, local edit, and authoritative edit converging into a merged draft"
      className={cn('h-auto w-full select-none', className)}
    >
      <rect
        x="140"
        y="14"
        width="100"
        height="34"
        rx="6"
        fill="var(--surface)"
        stroke="var(--border-strong)"
      />
      <text
        x="190"
        y="35"
        textAnchor="middle"
        fill="var(--foreground-muted)"
        fontSize="9.5"
        fontFamily="var(--font-mono)"
      >
        BASE · rev 4
      </text>

      <path d="M 164 48 L 88 76" stroke="var(--border-strong)" strokeWidth="1.2" />
      <path d="M 216 48 L 292 76" stroke="var(--border-strong)" strokeWidth="1.2" />

      <rect
        x="24"
        y="76"
        width="126"
        height="42"
        rx="6"
        fill="var(--surface)"
        stroke="var(--warning-foreground)"
        strokeOpacity="0.75"
      />
      <text
        x="87"
        y="94"
        textAnchor="middle"
        fill="var(--foreground)"
        fontSize="9"
        fontFamily="var(--font-mono)"
      >
        LOCAL (device-a)
      </text>
      <text
        x="87"
        y="108"
        textAnchor="middle"
        fill="var(--warning-foreground)"
        fontSize="8.5"
        fontFamily="var(--font-mono)"
      >
        title: &quot;Spec v2&quot;
      </text>

      <rect
        x="230"
        y="76"
        width="126"
        height="42"
        rx="6"
        fill="var(--surface)"
        stroke="var(--danger-foreground)"
        strokeOpacity="0.75"
      />
      <text
        x="293"
        y="94"
        textAnchor="middle"
        fill="var(--foreground)"
        fontSize="9"
        fontFamily="var(--font-mono)"
      >
        REMOTE (server)
      </text>
      <text
        x="293"
        y="108"
        textAnchor="middle"
        fill="var(--danger-foreground)"
        fontSize="8.5"
        fontFamily="var(--font-mono)"
      >
        priority: &quot;high&quot;
      </text>

      <path d="M 88 118 L 164 136" stroke="var(--success-foreground)" strokeWidth="1.2" />
      <path d="M 292 118 L 216 136" stroke="var(--success-foreground)" strokeWidth="1.2" />

      <rect
        x="114"
        y="134"
        width="152"
        height="34"
        rx="6"
        fill="var(--surface-elevated)"
        stroke="var(--success-foreground)"
      />
      <text
        x="190"
        y="155"
        textAnchor="middle"
        fill="var(--success-foreground)"
        fontSize="9.5"
        fontFamily="var(--font-mono)"
      >
        MERGED · rev 5
      </text>
    </svg>
  );
}

export function CrdtMergeIllustration({ className }: IllustrationProps) {
  return (
    <svg
      viewBox="0 0 380 180"
      fill="none"
      role="img"
      aria-label="State-based G-Counter merge using componentwise maximum across replicas"
      className={cn('h-auto w-full select-none', className)}
    >
      <rect
        x="18"
        y="22"
        width="142"
        height="50"
        rx="6"
        fill="var(--surface)"
        stroke="var(--border-strong)"
      />
      <text x="32" y="42" fill="var(--foreground-muted)" fontSize="9" fontFamily="var(--font-mono)">
        REPLICA A
      </text>
      <text x="32" y="60" fill="var(--foreground)" fontSize="11" fontFamily="var(--font-mono)">
        &#123; a: 4, b: 1 &#125;
      </text>

      <rect
        x="220"
        y="22"
        width="142"
        height="50"
        rx="6"
        fill="var(--surface)"
        stroke="var(--border-strong)"
      />
      <text
        x="234"
        y="42"
        fill="var(--foreground-muted)"
        fontSize="9"
        fontFamily="var(--font-mono)"
      >
        REPLICA B
      </text>
      <text x="234" y="60" fill="var(--foreground)" fontSize="11" fontFamily="var(--font-mono)">
        &#123; a: 2, b: 5 &#125;
      </text>

      <text
        x="190"
        y="53"
        textAnchor="middle"
        fill="var(--foreground)"
        fontSize="16"
        fontFamily="var(--font-mono)"
      >
        ⊔
      </text>

      <path d="M 89 72 L 160 112" stroke="var(--border-strong)" strokeWidth="1.2" />
      <path d="M 291 72 L 220 112" stroke="var(--border-strong)" strokeWidth="1.2" />

      <rect
        x="86"
        y="112"
        width="208"
        height="52"
        rx="8"
        fill="var(--surface-elevated)"
        stroke="var(--success-foreground)"
      />
      <text
        x="190"
        y="133"
        textAnchor="middle"
        fill="var(--success-foreground)"
        fontSize="9"
        fontFamily="var(--font-mono)"
      >
        max() SEMILATTICE MERGE
      </text>
      <text
        x="190"
        y="152"
        textAnchor="middle"
        fill="var(--foreground)"
        fontSize="11.5"
        fontFamily="var(--font-mono)"
      >
        &#123; a: 4, b: 5 &#125; → total 9
      </text>
    </svg>
  );
}

export function ChaosFaultIllustration({ className }: IllustrationProps) {
  return (
    <svg
      viewBox="0 0 380 180"
      fill="none"
      role="img"
      aria-label="Network fault injection plane showing latency, dropped packets, duplicates, and partition recovery"
      className={cn('h-auto w-full select-none', className)}
    >
      <line
        x1="28"
        y1="90"
        x2="352"
        y2="90"
        stroke="var(--border-strong)"
        strokeWidth="1.2"
        strokeDasharray="4 4"
      />
      <rect
        x="22"
        y="70"
        width="64"
        height="40"
        rx="6"
        fill="var(--surface)"
        stroke="var(--border-strong)"
      />
      <text
        x="54"
        y="94"
        textAnchor="middle"
        fill="var(--foreground)"
        fontSize="9"
        fontFamily="var(--font-mono)"
      >
        CLIENT
      </text>

      {/* Fault chips */}
      <g transform="translate(114, 34)">
        <rect
          width="74"
          height="26"
          rx="13"
          fill="var(--surface)"
          stroke="var(--warning-foreground)"
        />
        <text
          x="37"
          y="16.5"
          textAnchor="middle"
          fill="var(--warning-foreground)"
          fontSize="8.5"
          fontFamily="var(--font-mono)"
        >
          +240ms lag
        </text>
      </g>
      <g transform="translate(198, 120)">
        <rect
          width="74"
          height="26"
          rx="13"
          fill="var(--surface)"
          stroke="var(--danger-foreground)"
        />
        <text
          x="37"
          y="16.5"
          textAnchor="middle"
          fill="var(--danger-foreground)"
          fontSize="8.5"
          fontFamily="var(--font-mono)"
        >
          ACK drop
        </text>
      </g>
      <g transform="translate(148, 77)">
        <rect
          width="84"
          height="26"
          rx="13"
          fill="var(--surface-elevated)"
          stroke="var(--foreground)"
        />
        <text
          x="42"
          y="16.5"
          textAnchor="middle"
          fill="var(--foreground)"
          fontSize="8.5"
          fontFamily="var(--font-mono)"
        >
          seed: 2026
        </text>
      </g>

      <rect
        x="294"
        y="70"
        width="64"
        height="40"
        rx="6"
        fill="var(--surface)"
        stroke="var(--success-foreground)"
      />
      <text
        x="326"
        y="94"
        textAnchor="middle"
        fill="var(--success-foreground)"
        fontSize="9"
        fontFamily="var(--font-mono)"
      >
        API
      </text>
    </svg>
  );
}

export function TimeMachineIllustration({ className }: IllustrationProps) {
  return (
    <svg
      viewBox="0 0 380 180"
      fill="none"
      role="img"
      aria-label="Deterministic replay timeline with snapshots and an isolated fork branch"
      className={cn('h-auto w-full select-none', className)}
    >
      <line x1="36" y1="76" x2="344" y2="76" stroke="var(--border-strong)" strokeWidth="2" />
      {[56, 126, 196, 266, 330].map((x, idx) => (
        <g key={x}>
          <circle
            cx={x}
            cy="76"
            r={idx === 2 ? 7 : 5}
            fill={idx === 2 ? 'var(--foreground)' : 'var(--surface)'}
            stroke={idx === 3 ? 'var(--warning-foreground)' : 'var(--border-strong)'}
            strokeWidth="1.5"
          />
          <text
            x={x}
            y="58"
            textAnchor="middle"
            fill="var(--foreground-subtle)"
            fontSize="8.5"
            fontFamily="var(--font-mono)"
          >
            t{idx + 1}
          </text>
        </g>
      ))}
      {/* Isolated fork */}
      <path
        d="M 196 83 C 206 122, 224 128, 256 128 L 326 128"
        stroke="var(--success-foreground)"
        strokeWidth="1.5"
        strokeDasharray="4 3"
      />
      <circle cx="266" cy="128" r="5" fill="var(--surface)" stroke="var(--success-foreground)" />
      <circle cx="326" cy="128" r="5" fill="var(--success-foreground)" />
      <text
        x="296"
        y="148"
        textAnchor="middle"
        fill="var(--success-foreground)"
        fontSize="8.5"
        fontFamily="var(--font-mono)"
      >
        isolated fork · checksum ok
      </text>
      <text
        x="196"
        y="34"
        textAnchor="middle"
        fill="var(--foreground)"
        fontSize="9.5"
        fontFamily="var(--font-mono)"
      >
        snapshot seek (O log n)
      </text>
    </svg>
  );
}

export function ConvergenceIllustration({ className }: IllustrationProps) {
  return (
    <svg
      viewBox="0 0 360 120"
      fill="none"
      role="img"
      aria-label="Three replicas producing identical Merkle root checksums"
      className={cn('h-auto w-full select-none', className)}
    >
      {['A', 'B', 'C'].map((label, idx) => {
        const x = 44 + idx * 136;
        return (
          <g key={label}>
            <rect
              x={x - 36}
              y="14"
              width="72"
              height="34"
              rx="6"
              fill="var(--surface)"
              stroke="var(--success-foreground)"
              strokeOpacity="0.85"
            />
            <text
              x={x}
              y="35"
              textAnchor="middle"
              fill="var(--foreground)"
              fontSize="10"
              fontFamily="var(--font-mono)"
            >
              dev-{label.toLowerCase()}
            </text>
            <path d={`M ${x} 48 L 180 78`} stroke="var(--success-foreground)" strokeWidth="1.2" />
          </g>
        );
      })}
      <rect
        x="82"
        y="76"
        width="196"
        height="34"
        rx="17"
        fill="var(--surface-elevated)"
        stroke="var(--success-foreground)"
      />
      <text
        x="180"
        y="97"
        textAnchor="middle"
        fill="var(--success-foreground)"
        fontSize="10"
        fontFamily="var(--font-mono)"
      >
        sha256 parity · converged
      </text>
    </svg>
  );
}
