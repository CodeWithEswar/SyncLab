import { useEffect, useMemo, useRef, useState } from 'react';
import {
  hierarchy,
  treemap,
  treemapSquarify,
  type HierarchyRectangularNode,
} from 'd3-hierarchy';
import { scaleLinear } from 'd3-scale';
import { Badge, Button, Card, CardContent, CardHeader, cn } from '@synclab/ui';
import {
  BUNDLE_MANIFEST,
  VERIFIED_BENCHMARK_COMPARISONS,
  computeSpeedupLabel,
  formatKb,
  scopeLabel,
  type BaselineMetricRecord,
  type BundleAssetRecord,
} from './performance-data';

function useContainerWidth(defaultWidth = 720): [React.RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(() => {
    if (typeof window !== 'undefined' && Number.isFinite(window.innerWidth) && window.innerWidth > 0) {
      return Math.min(defaultWidth, Math.max(220, window.innerWidth - 64));
    }
    return defaultWidth;
  });

  useEffect(() => {
    const node = ref.current;
    if (!node) return;

    const measure = () => {
      const next = Math.round(node.getBoundingClientRect().width);
      if (next > 0) {
        setWidth((prev) => (Math.abs(prev - next) >= 2 ? next : prev));
      }
    };

    measure();
    const rafId = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(measure) : 0;

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver === 'function') {
      ro = new ResizeObserver((entries) => {
        const next = Math.round(entries[0]?.contentRect.width ?? 0);
        if (next > 0) {
          setWidth((prev) => (Math.abs(prev - next) >= 2 ? next : prev));
        }
      });
      ro.observe(node);
    }

    window.addEventListener('resize', measure);
    return () => {
      if (rafId && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId);
      ro?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  return [ref, width];
}

/* =========================================================================
   1. D3 Connected-Dot Dumbbell Comparison Plot (Baseline vs Candidate)
   ========================================================================= */
type ComparisonCategory = 'all' | 'bundle' | 'sqlite';

interface DumbbellDatum {
  readonly record: BaselineMetricRecord;
  readonly ratioPct: number;
  readonly deltaLabel: string;
  readonly improved: boolean;
  readonly regressed: boolean;
  readonly periodLabel: string;
}

function buildDumbbellRows(): readonly DumbbellDatum[] {
  const comparableIds = [
    'entry-raw',
    'entry-gz',
    'sqlite-tx-inserts',
    'sqlite-indexed-reads',
    'dist-total-raw',
  ];
  const rows: DumbbellDatum[] = [];
  for (const id of comparableIds) {
    const rec = VERIFIED_BENCHMARK_COMPARISONS.find((r) => r.id === id);
    if (
      !rec ||
      rec.baselineValue === null ||
      rec.candidateValue === null ||
      rec.baselineValue <= 0
    ) {
      continue;
    }
    const ratioPct = Math.round((rec.candidateValue / rec.baselineValue) * 1000) / 10;
    const relPct = ((rec.candidateValue - rec.baselineValue) / rec.baselineValue) * 100;
    const improved = rec.lowerIsBetter ? relPct < -0.5 : relPct > 0.5;
    const regressed = rec.lowerIsBetter ? relPct > 0.5 : relPct < -0.5;
    const speedup = computeSpeedupLabel(rec.baselineValue, rec.candidateValue, rec.lowerIsBetter);
    const deltaLabel =
      rec.unit === 'ms' && speedup
        ? speedup
        : `${relPct > 0 ? '+' : ''}${relPct.toFixed(1)}%`;
    rows.push({
      record: rec,
      ratioPct,
      deltaLabel,
      improved,
      regressed,
      periodLabel: '2026-12-28 run',
    });
  }
  return rows;
}

function compactDumbbellLabel(id: string, fallback: string): string {
  switch (id) {
    case 'entry-raw':
      return 'Entry JS (raw)';
    case 'entry-gz':
      return 'Entry JS (gzip)';
    case 'sqlite-tx-inserts':
      return 'SQLite 2k inserts';
    case 'sqlite-indexed-reads':
      return 'Indexed 500 reads';
    case 'dist-total-raw':
      return 'Dist assets (raw)';
    default:
      return fallback;
  }
}

export function PerformanceDumbbellPlot() {
  const [category, setCategory] = useState<ComparisonCategory>('all');
  const allRows = useMemo(() => buildDumbbellRows(), []);
  const rows = useMemo(() => {
    if (category === 'bundle') return allRows.filter((r) => r.record.unit === 'kB');
    if (category === 'sqlite') return allRows.filter((r) => r.record.unit === 'ms');
    return allRows;
  }, [allRows, category]);

  const [selectedId, setSelectedId] = useState<string>(allRows[2]?.record.id ?? 'entry-gz');
  const [containerRef, containerWidth] = useContainerWidth(720);

  const selected = rows.find((r) => r.record.id === selectedId) ?? rows[0] ?? null;

  const isNarrow = containerWidth < 520;
  const xScale = useMemo(() => {
    const maxPct = Math.max(112, ...rows.map((r) => r.ratioPct + 10));
    return scaleLinear().domain([0, maxPct]).range([0, 100]);
  }, [rows]);

  const ticks = useMemo(() => {
    const domainMax = xScale.domain()[1] ?? 120;
    return [0, 25, 50, 75, 100].filter((t) => t <= domainMax);
  }, [xScale]);

  return (
    <Card className="min-w-0 overflow-hidden p-0">
      <CardHeader className="flex flex-col gap-3 border-b border-[var(--border)] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:py-4">
        <div className="flex min-w-0 items-center justify-between gap-2 sm:justify-start">
          <h2 className="min-w-0 truncate text-base font-semibold tracking-[-0.02em] text-[var(--foreground)]">
            Performance comparison
          </h2>
          <Badge size="compact" tone="neutral" className="shrink-0 whitespace-nowrap">
            2026-12-28
          </Badge>
        </div>
        <div
          className="grid w-full grid-cols-3 items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--sidebar)] p-0.5 sm:flex sm:w-auto sm:shrink-0"
          role="group"
          aria-label="Filter comparison metrics"
        >
          {(
            [
              ['all', 'All'],
              ['bundle', 'Bundle'],
              ['sqlite', 'SQLite'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={category === key}
              onClick={() => setCategory(key)}
              className={cn(
                'h-7 cursor-pointer rounded-full px-3 text-center text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]',
                category === key
                  ? 'bg-[var(--surface-elevated)] text-[var(--foreground)]'
                  : 'text-[var(--foreground-muted)] hover:text-[var(--foreground)]',
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </CardHeader>

      <CardContent className="space-y-3.5 px-4 pt-4 pb-4 sm:px-6 sm:pt-5 sm:pb-5">
        <div ref={containerRef} className="space-y-3.5">
          {/* Compact legend */}
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 text-[11px] text-[var(--foreground-muted)]">
            <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <span className="size-2.5 shrink-0 rounded-full border-2 border-[var(--foreground-muted)] bg-[var(--card)]" />
                Baseline
              </span>
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <span className="size-2.5 shrink-0 rounded-full bg-[var(--success-foreground)]" />
                Improved
              </span>
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <span className="size-2.5 shrink-0 rounded-full bg-[var(--warning-foreground)]" />
                Higher
              </span>
            </div>
            <span className="hidden font-mono text-[11px] text-[var(--foreground-muted)] sm:inline">
              Baseline = 100%
            </span>
          </div>

          {/* Interactive per-metric dumbbell lanes (D3 linear scale, React-owned DOM) */}
          <div className="space-y-1.5" role="list" aria-label="Baseline versus candidate metric lanes">
            {rows.map((row) => {
              const isSelected = selected?.record.id === row.record.id;
              const baselinePct = xScale(100);
              const candidatePct = xScale(row.ratioPct);
              const leftPct = Math.min(baselinePct, candidatePct);
              const spanPct = Math.abs(baselinePct - candidatePct);
              const dotColor = row.improved
                ? 'var(--success-foreground)'
                : row.regressed
                  ? 'var(--warning-foreground)'
                  : 'var(--interactive-outline)';

              return (
                <button
                  key={row.record.id}
                  type="button"
                  role="listitem"
                  onClick={() => setSelectedId(row.record.id)}
                  onMouseEnter={() => setSelectedId(row.record.id)}
                  className={cn(
                    'group grid w-full cursor-pointer items-center rounded-[var(--radius-navigation)] border px-3 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]',
                    isNarrow
                      ? 'grid-cols-1 gap-2'
                      : 'grid-cols-[minmax(150px,190px)_1fr_minmax(86px,104px)] gap-3',
                    isSelected
                      ? 'border-[var(--border-strong)] bg-[var(--surface-elevated)]/55'
                      : 'border-transparent hover:bg-[var(--surface-hover)]/50',
                  )}
                >
                  {/* Metric label */}
                  <div className="flex min-w-0 items-center justify-between gap-2 sm:justify-start">
                    <span className="truncate text-xs font-medium text-[var(--foreground)]">
                      {isNarrow
                        ? compactDumbbellLabel(row.record.id, row.record.label)
                        : row.record.label}
                    </span>
                    {isNarrow ? (
                      <span
                        className={cn(
                          'shrink-0 font-mono text-[11px] font-semibold tabular-nums',
                          row.improved
                            ? 'text-[var(--success-foreground)]'
                            : row.regressed
                              ? 'text-[var(--warning-foreground)]'
                              : 'text-[var(--foreground-muted)]',
                        )}
                      >
                        {row.deltaLabel}
                      </span>
                    ) : null}
                  </div>

                  {/* D3-scaled horizontal dumbbell track */}
                  <div className="relative h-7 w-full min-w-0">
                    {/* Improvement zone (< 100%) */}
                    <div
                      className="pointer-events-none absolute inset-y-1 left-0 rounded-l-[4px] bg-[var(--success-foreground)]/6"
                      style={{ width: `${baselinePct}%` }}
                    />
                    {/* Calibrated grid ticks */}
                    {[25, 50, 75].map((t) => (
                      <div
                        key={t}
                        className="pointer-events-none absolute inset-y-1.5 w-px bg-[var(--border)]/60"
                        style={{ left: `${xScale(t)}%` }}
                      />
                    ))}
                    {/* Center axis line */}
                    <div className="pointer-events-none absolute top-1/2 right-0 left-0 h-px -translate-y-1/2 bg-[var(--border)]" />
                    {/* 100% Baseline dashed marker */}
                    <div
                      className="pointer-events-none absolute inset-y-0 w-px border-l border-dashed border-[var(--border-strong)]"
                      style={{ left: `${baselinePct}%` }}
                    />
                    {/* Connecting line segment */}
                    <div
                      className="pointer-events-none absolute top-1/2 h-[3px] -translate-y-1/2 rounded-full transition-all"
                      style={{
                        left: `${leftPct}%`,
                        width: `${Math.max(spanPct, 0.4)}%`,
                        backgroundColor: dotColor,
                        opacity: isSelected ? 0.95 : 0.72,
                      }}
                    />
                    {/* Baseline hollow dot */}
                    <div
                      className="pointer-events-none absolute top-1/2 z-10 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[var(--foreground-muted)] bg-[var(--card)]"
                      style={{ left: `${baselinePct}%` }}
                    />
                    {/* Candidate dot */}
                    <div
                      className="pointer-events-none absolute top-1/2 z-20 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-[var(--card)] transition-transform group-hover:scale-110"
                      style={{
                        left: `${candidatePct}%`,
                        backgroundColor: dotColor,
                      }}
                    />
                  </div>

                  {/* Direct inline label (desktop) */}
                  {!isNarrow ? (
                    <span
                      className={cn(
                        'text-right font-mono text-xs font-semibold whitespace-nowrap tabular-nums',
                        row.improved
                          ? 'text-[var(--success-foreground)]'
                          : row.regressed
                            ? 'text-[var(--warning-foreground)]'
                            : 'text-[var(--foreground-muted)]',
                      )}
                    >
                      {row.deltaLabel}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          {/* Axis tick labels aligned exactly with track padding */}
          <div
            className={cn(
              'relative h-4 text-[10px] font-mono text-[var(--foreground-muted)] tabular-nums',
              isNarrow ? 'mx-3' : 'ml-[calc(190px+1.5rem)] mr-[calc(104px+1.5rem)]',
            )}
          >
            {ticks.map((tick) => (
              <span
                key={tick}
                className={cn(
                  'absolute top-0 whitespace-nowrap',
                  tick === 0 ? 'translate-x-0' : '-translate-x-1/2',
                )}
                style={{ left: `${xScale(tick)}%` }}
              >
                {tick}%
              </span>
            ))}
          </div>

          {/* Persistent selected-metric inspector (hover, tap, and keyboard) */}
          {selected ? (
            <div className="flex flex-col gap-3 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/35 p-3.5 text-xs sm:flex-row sm:items-center sm:justify-between sm:px-4">
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold text-[var(--foreground)]">
                    {selected.record.label}
                  </span>
                  <Badge size="compact" tone="neutral">
                    {scopeLabel(selected.record.scope)}
                  </Badge>
                  <Badge
                    size="compact"
                    tone={selected.improved ? 'success' : selected.regressed ? 'warning' : 'neutral'}
                  >
                    {selected.deltaLabel}
                  </Badge>
                </div>
                <p className="text-[11px] leading-relaxed text-[var(--foreground-muted)]">
                  Candidate is{' '}
                  <strong className="font-mono text-[var(--foreground)]">
                    {selected.ratioPct.toFixed(1)}%
                  </strong>{' '}
                  of baseline. {selected.record.notes}
                </p>
              </div>
              <div className="inline-flex w-fit shrink-0 items-center gap-2 rounded-[var(--radius-navigation)] border border-[var(--border)] bg-[var(--surface)]/70 px-3 py-1.5 font-mono text-xs whitespace-nowrap tabular-nums">
                <span className="text-[var(--foreground-muted)]">
                  {selected.record.baselineDisplay}
                </span>
                <span aria-hidden="true" className="text-[var(--foreground-muted)]">
                  →
                </span>
                <span className="font-bold text-[var(--foreground)]">
                  {selected.record.candidateDisplay}
                </span>
              </div>
            </div>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}

/* =========================================================================
   2. D3 Interactive Bundle Composition Treemap (d3-hierarchy)
   ========================================================================= */
type SizeMode = 'gz' | 'raw';

interface CategoryGroup {
  readonly category: BundleAssetRecord['category'];
  readonly label: string;
  readonly bytes: number;
  readonly rawBytes: number;
  readonly gzBytes: number;
  readonly assetCount: number;
  readonly topAssets: readonly BundleAssetRecord[];
  readonly color: string;
}

const TREEMAP_CATEGORY_META: Readonly<
  Record<BundleAssetRecord['category'], { readonly label: string; readonly color: string }>
> = {
  worker: { label: 'Workers', color: 'var(--interactive-outline)' },
  route: { label: 'Lazy routes', color: 'var(--chart-1)' },
  wasm: { label: 'SQLite WASM', color: 'var(--chart-2)' },
  shell: { label: 'App shell', color: 'var(--conflict-foreground)' },
  vendor: { label: 'Vendor', color: 'var(--information)' },
  css: { label: 'Stylesheets', color: 'var(--chart-5)' },
  entry: { label: 'Entry chunk', color: 'var(--success-foreground)' },
};

interface TreemapDatum {
  readonly name: string;
  readonly value?: number;
  readonly group?: CategoryGroup;
  readonly children?: readonly TreemapDatum[];
}

export function BundleTreemapCard() {
  const [sizeMode, setSizeMode] = useState<SizeMode>('gz');
  const [containerRef, width] = useContainerWidth(760);
  const height = width < 480 ? 280 : 250;

  const groups = useMemo<readonly CategoryGroup[]>(() => {
    const byCat = new Map<BundleAssetRecord['category'], BundleAssetRecord[]>();
    for (const asset of BUNDLE_MANIFEST.assets) {
      const list = byCat.get(asset.category) ?? [];
      list.push(asset);
      byCat.set(asset.category, list);
    }
    const items: CategoryGroup[] = [];
    for (const [category, assets] of byCat.entries()) {
      const rawBytes = assets.reduce((s, a) => s + a.raw, 0);
      const gzBytes = assets.reduce((s, a) => s + a.gz, 0);
      const meta = TREEMAP_CATEGORY_META[category];
      items.push({
        category,
        label: meta.label,
        bytes: sizeMode === 'gz' ? gzBytes : rawBytes,
        rawBytes,
        gzBytes,
        assetCount: assets.length,
        topAssets: [...assets].sort((a, b) => b[sizeMode] - a[sizeMode]).slice(0, 4),
        color: meta.color,
      });
    }
    return items.sort((a, b) => b.bytes - a.bytes);
  }, [sizeMode]);

  const [selectedCat, setSelectedCat] = useState<BundleAssetRecord['category']>('worker');
  const selectedGroup = groups.find((g) => g.category === selectedCat) ?? groups[0] ?? null;
  const totalBytes = groups.reduce((s, g) => s + g.bytes, 0);

  const leaves = useMemo<readonly HierarchyRectangularNode<TreemapDatum>[]>(() => {
    if (groups.length === 0 || width <= 0) return [];
    const rootData: TreemapDatum = {
      name: 'bundle',
      children: groups.map((group) => ({
        name: group.label,
        value: Math.max(group.bytes, 1),
        group,
      })),
    };
    const root = hierarchy<TreemapDatum>(rootData)
      .sum((d) => d.value ?? 0)
      .sort((a, b) => (b.value ?? 0) - (a.value ?? 0));

    const layoutRoot = treemap<TreemapDatum>()
      .tile(treemapSquarify.ratio(1.35))
      .size([width, height])
      .paddingInner(4)
      .round(true)(root);

    return layoutRoot.leaves().filter((leaf) => leaf.data.group !== undefined);
  }, [groups, width, height]);

  const isCompactTreemap = width < 520;

  return (
    <Card className="min-w-0 overflow-hidden p-0">
      <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 border-b border-[var(--border)] px-4 py-3.5 sm:px-6 sm:py-4">
        <div className="flex min-w-0 items-center gap-2">
          <h2 className="min-w-0 truncate text-sm font-semibold tracking-[-0.02em] text-[var(--foreground)] sm:text-base">
            Asset composition treemap
          </h2>
          <Badge size="compact" tone="neutral" className="hidden shrink-0 sm:inline-flex">
            Top {BUNDLE_MANIFEST.assets.length} assets
          </Badge>
        </div>
        <div
          className="flex shrink-0 items-center gap-0.5 rounded-full border border-[var(--border)] bg-[var(--sidebar)] p-0.5"
          role="group"
          aria-label="Treemap byte mode"
        >
          {(['gz', 'raw'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              aria-pressed={sizeMode === mode}
              onClick={() => setSizeMode(mode)}
              className={cn(
                'h-7 cursor-pointer rounded-full px-2.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)] sm:px-3',
                sizeMode === mode
                  ? 'bg-[var(--surface-elevated)] text-[var(--foreground)]'
                  : 'text-[var(--foreground-muted)] hover:text-[var(--foreground)]',
              )}
            >
              {mode === 'gz' ? 'Gzip' : 'Raw'}
            </button>
          ))}
        </div>
      </CardHeader>

      <CardContent className="space-y-4 px-4 pt-4 pb-4 sm:px-6 sm:pt-5 sm:pb-5">
        <div ref={containerRef} className="w-full min-w-0">
          {isCompactTreemap ? (
            /* Mobile-friendly stacked proportion bars (no clipped narrow strips) */
            <div className="space-y-2" role="group" aria-label="Bundle category breakdown">
              {groups.map((group) => {
                const pct = totalBytes > 0 ? (group.bytes / totalBytes) * 100 : 0;
                const isSelected = selectedGroup?.category === group.category;
                return (
                  <button
                    key={group.category}
                    type="button"
                    onClick={() => setSelectedCat(group.category)}
                    aria-label={`${group.label}: ${formatKb(group.bytes)} (${pct.toFixed(1)}%)`}
                    className={cn(
                      'flex w-full cursor-pointer flex-col gap-1.5 rounded-[var(--radius-navigation)] border p-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]',
                      isSelected ? 'bg-[var(--surface-elevated)]/45' : 'bg-[var(--surface)]/30 hover:bg-[var(--surface-hover)]/45',
                    )}
                    style={{
                      borderColor: `color-mix(in srgb, ${group.color} ${isSelected ? '72%' : '26%'}, transparent)`,
                    }}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="inline-flex min-w-0 items-center gap-2 font-semibold text-[var(--foreground)]">
                        <span
                          className="size-2 shrink-0 rounded-full"
                          style={{ backgroundColor: group.color }}
                        />
                        <span className="truncate">{group.label}</span>
                      </span>
                      <span className="shrink-0 font-mono text-[11px] text-[var(--foreground-secondary)] tabular-nums">
                        {formatKb(group.bytes)} · {pct.toFixed(1)}%
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-elevated)]">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.max(2, Math.min(100, pct))}%`,
                          backgroundColor: group.color,
                        }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div
              className="relative w-full overflow-hidden rounded-[var(--radius-panel)]"
              style={{ height }}
              role="group"
              aria-label="Bundle category treemap"
            >
              {leaves.map((leaf) => {
                const group = leaf.data.group;
                if (!group) return null;
                const w = Math.max(0, leaf.x1 - leaf.x0);
                const h = Math.max(0, leaf.y1 - leaf.y0);
                const pct = totalBytes > 0 ? (group.bytes / totalBytes) * 100 : 0;
                const isSelected = selectedGroup?.category === group.category;
                const showLabel = w >= 66 && h >= 44;
                const showSize = w >= 88 && h >= 62;

                return (
                  <button
                    key={group.category}
                    type="button"
                    onClick={() => setSelectedCat(group.category)}
                    aria-label={`${group.label}: ${formatKb(group.bytes)} (${pct.toFixed(1)}%)`}
                    className={cn(
                      'absolute flex cursor-pointer flex-col items-start justify-start overflow-hidden rounded-[var(--radius-navigation)] border p-2.5 text-left transition-all focus-visible:z-20 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]',
                      isSelected ? 'z-10' : 'hover:brightness-110',
                    )}
                    style={{
                      left: leaf.x0,
                      top: leaf.y0,
                      width: w,
                      height: h,
                      borderColor: `color-mix(in srgb, ${group.color} ${isSelected ? '78%' : '32%'}, transparent)`,
                      backgroundImage: `linear-gradient(145deg, color-mix(in srgb, ${group.color} ${isSelected ? '26%' : '18%'}, var(--surface)), color-mix(in srgb, ${group.color} ${isSelected ? '12%' : '7%'}, var(--surface)))`,
                      boxShadow: isSelected
                        ? `inset 0 0 0 1px color-mix(in srgb, ${group.color} 38%, transparent)`
                        : 'none',
                    }}
                  >
                    {showLabel ? (
                      <span className="max-w-full truncate text-xs font-semibold text-[var(--foreground)]">
                        {group.label}
                      </span>
                    ) : null}
                    {showSize ? (
                      w >= 145 ? (
                        <span className="mt-0.5 whitespace-nowrap font-mono text-[11px] text-[var(--foreground-secondary)] tabular-nums">
                          {formatKb(group.bytes)} · {pct.toFixed(1)}%
                        </span>
                      ) : (
                        <span className="mt-0.5 flex flex-col font-mono text-[10px] leading-tight text-[var(--foreground-secondary)] tabular-nums">
                          <span>{formatKb(group.bytes)}</span>
                          <span className="text-[var(--foreground-muted)]">{pct.toFixed(1)}%</span>
                        </span>
                      )
                    ) : null}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Selected category inspector */}
        {selectedGroup ? (
          <div className="space-y-2.5 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/30 p-3.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span
                  className="size-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: selectedGroup.color }}
                />
                <span className="font-semibold text-[var(--foreground)]">
                  {selectedGroup.label}
                </span>
                <Badge size="compact" tone="neutral">
                  {selectedGroup.assetCount} asset{selectedGroup.assetCount === 1 ? '' : 's'}
                </Badge>
              </div>
              <span className="font-mono text-xs font-semibold text-[var(--foreground)] tabular-nums">
                {formatKb(selectedGroup.gzBytes)} gz / {formatKb(selectedGroup.rawBytes)} raw
              </span>
            </div>
            <ul className="divide-y divide-[var(--border)] border-t border-[var(--border)] pt-1">
              {selectedGroup.topAssets.map((asset) => (
                <li
                  key={asset.file}
                  className="flex items-center justify-between gap-3 py-1.5 font-mono text-[11px]"
                >
                  <span className="min-w-0 truncate text-[var(--foreground-secondary)]">
                    {asset.file}
                  </span>
                  <span className="shrink-0 text-[var(--foreground)] tabular-nums">
                    {formatKb(sizeMode === 'gz' ? asset.gz : asset.raw)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

/* =========================================================================
   3. Regression Status Heatmap (Verified Runs vs Current Build Manifest)
   ========================================================================= */
type HeatmapCellState = 'improved' | 'tolerance' | 'regressed' | 'baseline' | 'unavailable';

interface HeatmapRow {
  readonly id: string;
  readonly metric: string;
  readonly cells: readonly {
    readonly column: string;
    readonly state: HeatmapCellState;
    readonly value: string;
    readonly note: string;
  }[];
}

const HEATMAP_COLUMNS = ['2026-12-28 Base', '2026-12-28 Cand', 'Current dist'] as const;

const HEATMAP_ROWS: readonly HeatmapRow[] = [
  {
    id: 'entry-gz',
    metric: 'Entry JS (gzip)',
    cells: [
      {
        column: HEATMAP_COLUMNS[0],
        state: 'baseline',
        value: '251.66 kB',
        note: 'Initial single-chunk build before vendor splitting.',
      },
      {
        column: HEATMAP_COLUMNS[1],
        state: 'improved',
        value: '92.41 kB',
        note: '-63.3% vs 251.66 kB baseline via vendor splitting.',
      },
      {
        column: HEATMAP_COLUMNS[2],
        state: 'tolerance',
        value: formatKb(BUNDLE_MANIFEST.entryChunk?.gz ?? 0),
        note: `Entry shrank further because app code moved into App shell (${formatKb(BUNDLE_MANIFEST.shellChunk?.gz ?? 0)} gz).`,
      },
    ],
  },
  {
    id: 'sqlite-inserts',
    metric: 'SQLite 2k inserts',
    cells: [
      {
        column: HEATMAP_COLUMNS[0],
        state: 'baseline',
        value: '14.35 ms',
        note: 'Un-cached prepared statement baseline.',
      },
      {
        column: HEATMAP_COLUMNS[1],
        state: 'improved',
        value: '4.39 ms',
        note: '3.27× faster via BoundedStatementCache.',
      },
      {
        column: HEATMAP_COLUMNS[2],
        state: 'unavailable',
        value: 'Not re-run',
        note: 'No automated Node SQLite benchmark run attached to current build manifest.',
      },
    ],
  },
  {
    id: 'sqlite-reads',
    metric: 'Indexed 500 reads',
    cells: [
      {
        column: HEATMAP_COLUMNS[0],
        state: 'baseline',
        value: '21.41 ms',
        note: 'Baseline indexed read microbenchmark.',
      },
      {
        column: HEATMAP_COLUMNS[1],
        state: 'improved',
        value: '16.76 ms',
        note: '1.28× faster hitting idx_bench_col_upd.',
      },
      {
        column: HEATMAP_COLUMNS[2],
        state: 'unavailable',
        value: 'Not re-run',
        note: 'Requires Node v24 microbenchmark runner.',
      },
    ],
  },
  {
    id: 'total-dist',
    metric: 'Total dist (raw)',
    cells: [
      {
        column: HEATMAP_COLUMNS[0],
        state: 'baseline',
        value: '2.13 MB',
        note: 'Pre-worker build footprint.',
      },
      {
        column: HEATMAP_COLUMNS[1],
        state: 'tolerance',
        value: '2.15 MB',
        note: '+0.95% after vendor split and /performance route.',
      },
      {
        column: HEATMAP_COLUMNS[2],
        state: 'regressed',
        value: formatKb(BUNDLE_MANIFEST.totalRawBytes),
        note: 'Growth reflects lazy Monaco language workers & SQLite WASM added since 2026-12-28.',
      },
    ],
  },
  {
    id: 'pg-explain',
    metric: 'Live PG EXPLAIN',
    cells: HEATMAP_COLUMNS.map((column) => ({
      column,
      state: 'unavailable' as const,
      value: 'Unavailable',
      note: 'No isolated read-only PostgreSQL profiling runner configured.',
    })),
  },
];

function cellSurfaceClass(state: HeatmapCellState): string {
  switch (state) {
    case 'improved':
      return 'border-[var(--success-border)] bg-[var(--success-bg)]/60 text-[var(--success-foreground)]';
    case 'tolerance':
      return 'border-[var(--information-border)] bg-[var(--information-bg)]/50 text-[var(--information-foreground)]';
    case 'regressed':
      return 'border-[var(--warning-border)] bg-[var(--warning-bg)]/60 text-[var(--warning-foreground)]';
    case 'baseline':
      return 'border-[var(--border-strong)] bg-[var(--surface-elevated)]/60 text-[var(--foreground)]';
    default:
      return 'border-dashed border-[var(--border)] bg-[var(--surface)]/40 text-[var(--foreground-muted)]';
  }
}

export function RegressionHeatmapCard() {
  const [selectedCell, setSelectedCell] = useState<{
    readonly metric: string;
    readonly column: string;
    readonly value: string;
    readonly state: HeatmapCellState;
    readonly note: string;
  }>({
    metric: HEATMAP_ROWS[0]?.metric ?? '',
    column: HEATMAP_COLUMNS[2],
    value: HEATMAP_ROWS[0]?.cells[2]?.value ?? '',
    state: 'tolerance',
    note: HEATMAP_ROWS[0]?.cells[2]?.note ?? '',
  });

  return (
    <Card className="min-w-0 overflow-hidden p-0">
      <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 border-b border-[var(--border)] px-4 py-3.5 sm:px-6 sm:py-4">
        <h2 className="min-w-0 truncate text-base font-semibold tracking-[-0.02em] text-[var(--foreground)]">
          Comparison matrix
        </h2>
        <div className="hidden flex-wrap items-center gap-3 text-[11px] text-[var(--foreground-muted)] sm:flex">
          <span className="inline-flex items-center gap-1">
            <span className="size-2 rounded-[2px] bg-[var(--success-foreground)]" />
            Improved
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="size-2 rounded-[2px] bg-[var(--information-foreground)]" />
            Shifted / OK
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="size-2 rounded-[2px] bg-[var(--warning-foreground)]" />
            Increased
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="size-2 rounded-[2px] bg-[var(--border-strong)]" />
            Unavailable
          </span>
        </div>
      </CardHeader>

      <CardContent className="space-y-4 p-4 sm:p-5">
        <div className="overflow-x-auto">
          <div className="min-w-[520px] space-y-1.5">
            <div className="grid grid-cols-[150px_repeat(3,1fr)] gap-1.5 px-1 text-[11px] font-medium text-[var(--foreground-muted)]">
              <span>Metric</span>
              {HEATMAP_COLUMNS.map((col) => (
                <span key={col} className="text-center">
                  {col}
                </span>
              ))}
            </div>
            {HEATMAP_ROWS.map((row) => (
              <div
                key={row.id}
                className="grid grid-cols-[150px_repeat(3,1fr)] items-center gap-1.5"
              >
                <span className="truncate px-1 text-xs font-medium text-[var(--foreground)]">
                  {row.metric}
                </span>
                {row.cells.map((cell) => {
                  const isActive =
                    selectedCell.metric === row.metric && selectedCell.column === cell.column;
                  return (
                    <Button
                      key={cell.column}
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        setSelectedCell({
                          metric: row.metric,
                          column: cell.column,
                          value: cell.value,
                          state: cell.state,
                          note: cell.note,
                        })
                      }
                      className={cn(
                        'h-9 w-full justify-center rounded-[var(--radius-navigation)] border font-mono text-[11px] font-medium tabular-nums',
                        cellSurfaceClass(cell.state),
                        isActive && 'ring-2 ring-[var(--focus-ring)]',
                      )}
                    >
                      {cell.value}
                    </Button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-1.5 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/30 px-3.5 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <span className="font-semibold text-[var(--foreground)]">
              {selectedCell.metric}
            </span>
            <span className="mx-1.5 text-[var(--foreground-muted)]">·</span>
            <span className="text-[var(--foreground-muted)]">{selectedCell.column}</span>
            <p className="mt-0.5 text-[11px] text-[var(--foreground-muted)]">
              {selectedCell.note}
            </p>
          </div>
          <span className="shrink-0 font-mono font-semibold text-[var(--foreground)] tabular-nums">
            {selectedCell.value}
          </span>
        </div>
      </CardContent>
    </Card>
  );
}
