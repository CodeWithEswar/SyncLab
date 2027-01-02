import { rgba, contrast } from './contrast';
import { useLayoutEffect, useRef, useState } from 'react';
import {
  ALL_SYNC_STATES,
  BREAKPOINTS,
  Badge,
  Button,
  Card,
  Icon,
  ICONS,
  SearchInput,
  StatusIndicator,
  SYNC_STATE_META,
  TYPOGRAPHY_SCALE,
  cn,
  useCopyToClipboard,
  type SyncLabIconName,
} from '@synclab/ui';
import catalog from 'virtual:design-system';
type Palette = Record<string, string>;
function themeValues(node: HTMLElement) {
  const style = getComputedStyle(node);
  return Object.fromEntries(
    catalog.tokens.map((name) => [name, style.getPropertyValue(name).trim()]),
  );
}

function pairing(name: string) {
  const stem = name.replace(/-(bg|soft|foreground)$/, '');
  if (name === '--primary-hover') return ['--primary-foreground', name, 'Primary hover'];
  if (name === '--danger-solid') return ['--destructive-foreground', name, 'Destructive fill'];
  if (name.startsWith('--surface-dark')) return ['--destructive-foreground', name, 'Dark surface'];
  if (name === '--interactive-foreground') return [name, '--selected-background', 'Active text'];
  if (name === '--selected-background')
    return ['--interactive-foreground', name, 'Current selection'];
  if (/-(foreground|bg|soft)$/.test(name) && catalog.tokens.includes(stem + '-bg'))
    return [
      stem + '-foreground',
      name.endsWith('-foreground') ? stem + '-bg' : name,
      stem.slice(2) + ' status',
    ];
  if (name.endsWith('-foreground') && catalog.tokens.includes(stem))
    return [name, stem, 'Text on ' + stem.slice(2)];
  if (/border|outline|ring|focus|input|edge/.test(name))
    return [name, '--background', 'Boundary or focus indicator'];
  if (/foreground|text|link|chart|signal|ink/.test(name))
    return [name, '--background', name.includes('chart') ? 'Chart series' : 'Text or glyph'];
  if (
    /background|canvas|sidebar|surface|card|popover|secondary|primary|accent|muted|selected|disabled|hover|active|overlay|scrim|fill|gradient|destructive/.test(
      name,
    )
  )
    return [
      catalog.tokens.includes(name + '-foreground') ? name + '-foreground' : '--foreground',
      name,
      'Surface or fill',
    ];
  return [name, '--background', 'State indicator'];
}
function contrastMeta(ratio: number | null): {
  label: string;
  tier: string;
  tone: 'success' | 'warning' | 'danger' | 'neutral';
} {
  if (ratio === null) {
    return { label: 'N/A', tier: 'Unresolved', tone: 'neutral' };
  }
  if (ratio >= 7) {
    return { label: 'AAA', tier: 'Normal text', tone: 'success' };
  }
  if (ratio >= 4.5) {
    return { label: 'AA', tier: 'Normal text', tone: 'success' };
  }
  if (ratio >= 3) {
    return { label: 'AA Large', tier: 'Large text / UI', tone: 'warning' };
  }
  return { label: 'Low', tier: 'Below 3:1', tone: 'danger' };
}

function CopyTokenName({ name }: { name: string }) {
  const { copy, status } = useCopyToClipboard();
  const [pending, setPending] = useState(false);

  return (
    <button
      type="button"
      disabled={pending}
      aria-busy={pending}
      aria-label={`Copy token name ${name}`}
      onClick={async () => {
        setPending(true);
        try {
          await copy(`var(${name})`);
        } finally {
          setPending(false);
        }
      }}
      className="group inline-flex min-w-0 max-w-full cursor-pointer items-center gap-1.5 rounded-[var(--radius-inline-code)] text-left font-mono text-sm font-semibold text-[var(--foreground)] transition-colors hover:text-[var(--interactive-foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
    >
      <span className="truncate">{name}</span>
      <Icon
        name={pending ? 'loading' : status === 'copied' ? 'check' : 'copy'}
        size={13}
        className={cn(
          'shrink-0 text-[var(--foreground-muted)] transition-opacity',
          pending
            ? 'opacity-100 motion-safe:animate-spin'
            : status === 'copied'
              ? 'text-[var(--success)] opacity-100'
              : 'opacity-50 group-hover:opacity-100',
        )}
      />
      <span className="sr-only" aria-live="polite">
        {pending
          ? 'Copying token name…'
          : status === 'copied'
            ? 'Token name copied'
            : status === 'error'
              ? 'Copy failed'
              : ''}
      </span>
    </button>
  );
}

function ColorSwatch({ name, palette, theme }: { name: string; palette: Palette; theme: string }) {
  const { copy, status } = useCopyToClipboard();
  const [pending, setPending] = useState(false);
  const [fg = '--foreground', bg = '--background', use] = pairing(name);
  const ratio = contrast(palette[fg] ?? '', palette[bg] ?? '', palette['--background'] ?? '');
  const meta = contrastMeta(ratio);
  const value = palette[name];
  const isSurface = use === 'Surface or fill' || use === 'Dark surface' || use === 'Current selection';
  const swatchFg = palette[fg];

  if (!value) {
    return (
      <div className="flex min-w-0 items-center justify-between rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/30 p-3 text-xs text-[var(--foreground-muted)]">
        <span>{theme}</span>
        <span className="font-mono">undefined</span>
      </div>
    );
  }

  const parsedRgba = rgba(value);
  const hasAlpha = parsedRgba.length === 4 && (parsedRgba[3] ?? 1) < 1;

  return (
    <button
      type="button"
      className="group flex min-w-0 w-full cursor-pointer flex-col gap-2 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/25 p-2.5 text-left transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--surface-elevated)]/45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
      aria-label={'Copy ' + theme + ' ' + name + ' ' + value}
      disabled={pending}
      aria-busy={pending}
      onClick={async () => {
        setPending(true);
        try {
          await copy(value);
        } finally {
          setPending(false);
        }
      }}
    >
      {/* Swatch color bar with checkerboard hint for translucent tokens */}
      <div
        className={cn(
          'relative h-14 w-full overflow-hidden rounded-[var(--radius-navigation)] border border-[var(--border-strong)]/60',
          hasAlpha &&
            'bg-[linear-gradient(45deg,var(--surface-elevated)_25%,transparent_25%),linear-gradient(-45deg,var(--surface-elevated)_25%,transparent_25%),linear-gradient(45deg,transparent_75%,var(--surface-elevated)_75%),linear-gradient(-45deg,transparent_75%,var(--surface-elevated)_75%)] bg-[length:12px_12px] bg-[position:0_0,0_6px,6px_-6px,-6px_0]',
        )}
      >
        <div
          style={{ backgroundColor: value }}
          className="flex h-full w-full items-end justify-end px-2.5 py-1.5"
        >
          {isSurface && swatchFg && ratio !== null && ratio >= 3 ? (
            <span
              style={{ color: swatchFg }}
              className="select-none text-xs font-semibold leading-none tracking-tight opacity-80"
              aria-hidden="true"
            >
              Aa
            </span>
          ) : null}
        </div>
      </div>

      {/* Theme label + live copy indicator + contrast tier badge */}
      <div className="flex min-w-0 items-center justify-between gap-1.5">
        <span className="inline-flex min-w-0 items-center gap-1 text-xs font-medium text-[var(--foreground)]">
          <Icon
            name={theme === 'Light' ? 'sun' : 'moon'}
            size={12}
            className="shrink-0 text-[var(--foreground-muted)]"
          />
          <span className="truncate">{theme}</span>
          <Icon
            name={pending ? 'loading' : status === 'copied' ? 'check' : 'copy'}
            size={11}
            className={cn(
              'shrink-0 transition-opacity',
              pending
                ? 'text-[var(--foreground-muted)] opacity-100 motion-safe:animate-spin'
                : status === 'copied'
                  ? 'text-[var(--success)] opacity-100'
                  : 'text-[var(--foreground-muted)] opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100',
            )}
          />
        </span>
        <Badge tone={meta.tone} size="sm" className="shrink-0 whitespace-nowrap">
          {meta.label}
        </Badge>
      </div>

      {/* Monospace CSS value + ratio */}
      <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 text-[11px]">
        <span className="min-w-0 truncate font-mono text-[var(--foreground)]" title={value}>
          {value}
        </span>
        <span className="shrink-0 font-mono text-[var(--foreground-muted)] tabular-nums">
          {ratio === null ? '—' : `${ratio.toFixed(2)}:1`}
        </span>
      </div>

      <span className="sr-only" aria-live="polite">
        {pending
          ? 'Copying…'
          : status === 'copied'
            ? 'Copied'
            : status === 'error'
              ? 'Copy failed'
              : `${meta.tier}`}
      </span>
    </button>
  );
}

export function Tokens({ kind = 'all' }: { kind?: string }) {
  const light = useRef<HTMLSpanElement>(null),
    dark = useRef<HTMLSpanElement>(null);
  const [themes, setThemes] = useState<Palette[]>([]);
  const [query, setQuery] = useState('');
  useLayoutEffect(() => {
    if (light.current && dark.current)
      setThemes([themeValues(light.current), themeValues(dark.current)]);
  }, []);
  const names = catalog.tokens.filter((name) => {
    const color = themes.some((t) => rgba(t[name] ?? '').length);
    return (
      (kind === 'all' || (kind === 'colors' ? color : name.includes(kind))) &&
      [name, ...themes.map((t) => t[name])].join(' ').toLowerCase().includes(query.toLowerCase())
    );
  });
  const totalForKind = catalog.tokens.filter((name) => {
    const color = themes.some((t) => rgba(t[name] ?? '').length);
    return kind === 'all' || (kind === 'colors' ? color : name.includes(kind));
  }).length;

  return (
    <div className="space-y-4">
      <span hidden ref={light} data-theme="light" />
      <span hidden ref={dark} data-theme="dark" />
      {['colors', 'all'].includes(kind) && (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 flex-1">
            <SearchInput
              aria-label="Filter tokens"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter by name or value"
              onClear={() => setQuery('')}
            />
          </div>
          <Badge
            tone="neutral"
            size="compact"
            className="w-fit shrink-0 whitespace-nowrap font-mono tabular-nums"
          >
            {query.trim()
              ? `${names.length} of ${totalForKind}`
              : `${names.length} token${names.length === 1 ? '' : 's'}`}
          </Badge>
        </div>
      )}

      {!names.length && (
        <Card className="flex flex-col items-center justify-center gap-2 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] px-6 py-10 text-center">
          <Icon name="search" size={18} className="text-[var(--foreground-muted)]" />
          <p className="text-sm font-medium text-[var(--foreground)]">No matching tokens</p>
          <p className="text-xs text-[var(--foreground-muted)]">
            Try searching by CSS variable name or hex value.
          </p>
        </Card>
      )}

      {names.length > 0 && kind === 'colors' ? (
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
          {names.map((name) => {
            const [fg, bg, use] = pairing(name);
            return (
              <Card
                key={name}
                className="flex min-w-0 flex-col gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-4"
              >
                <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 space-y-0.5">
                    <CopyTokenName name={name} />
                    <p className="truncate font-mono text-[11px] text-[var(--foreground-muted)]">
                      {fg} on {bg}
                    </p>
                  </div>
                  <Badge tone="neutral" size="sm" className="shrink-0 whitespace-nowrap">
                    {use}
                  </Badge>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  {themes.map((palette, i) => (
                    <ColorSwatch
                      key={i}
                      name={name}
                      theme={i ? 'Dark' : 'Light'}
                      palette={palette}
                    />
                  ))}
                </div>
              </Card>
            );
          })}
        </div>
      ) : names.length > 0 ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {names.map((name) => (
            <Card
              key={name}
              className="flex min-w-0 items-center gap-3.5 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--card)] p-3.5"
            >
              {kind !== 'all' ? (
                <div
                  className="h-12 w-16 shrink-0 bg-[var(--surface-elevated)]/60"
                  style={{
                    borderRadius:
                      kind === 'radius' ? 'var(' + name + ')' : 'var(--radius-navigation)',
                    border:
                      '1px solid var(' + (kind === 'border' ? name : '--border-strong') + ')',
                    boxShadow: kind === 'shadow' ? 'var(' + name + ')' : undefined,
                  }}
                />
              ) : null}
              <div className="min-w-0 flex-1 space-y-1">
                <CopyTokenName name={name} />
                <p className="font-mono text-[11px] text-[var(--foreground-muted)] [overflow-wrap:anywhere]">
                  {themes
                    .map((p, i) => (i ? 'Dark ' : 'Light ') + (p[name] || 'undefined'))
                    .join(' · ')}
                </p>
              </div>
            </Card>
          ))}
        </div>
      ) : null}
    </div>
  );
}
export function TypeScale() {
  return (
    <div className="grid gap-5">
      {Object.entries(TYPOGRAPHY_SCALE).map(([key, t]) => (
        <div key={key}>
          <div
            style={{ fontSize: t.size, lineHeight: t.lineHeight, letterSpacing: t.tracking }}
            className={
              key === 'technical'
                ? 'font-mono tabular-nums'
                : /Title|display/.test(key)
                  ? 'font-bold'
                  : ''
            }
          >
            {key === 'technical' ? 'revision_04 · 38 ms' : 'Local changes'}
          </div>
          <span className="font-mono text-xs text-[var(--foreground-muted)]">
            {key} · {t.size} / {t.lineHeight} · {t.tracking}
          </span>
        </div>
      ))}
    </div>
  );
}
export function Spacing() {
  return (
    <div className="grid gap-2">
      {[1, 2, 3, 4, 6, 8, 10, 12, 24, 36].map((n) => (
        <div key={n} className="flex items-center gap-3 text-xs font-mono">
          <span className="w-20">{n} × unit</span>
          <span
            className="h-3 rounded-[var(--radius-pill)] bg-[var(--primary)]"
            style={{ width: 'calc(' + n + ' * var(--space-unit))' }}
          />
        </div>
      ))}
    </div>
  );
}
export function Breakpoints() {
  return (
    <div className="flex flex-wrap gap-4">
      {Object.entries(BREAKPOINTS).map(([name, size]) => (
        <span key={name} className="font-mono text-sm">
          {name} · {size}px
        </span>
      ))}
    </div>
  );
}
function isIcon(name: string): name is SyncLabIconName {
  return Object.hasOwn(ICONS, name);
}
export function IconGallery() {
  const [query, setQuery] = useState('');
  const { copy, status } = useCopyToClipboard();
  const [pending, setPending] = useState('');
  const names = Object.keys(ICONS)
    .filter(isIcon)
    .filter((name) => name.toLowerCase().includes(query.toLowerCase()));
  return (
    <div className="space-y-3">
      <SearchInput
        aria-label="Find an icon"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onClear={() => setQuery('')}
        placeholder="Filter icons"
      />
      <div role="status" className="text-xs">
        {status === 'error'
          ? 'Clipboard unavailable'
          : status === 'copied'
            ? 'Name copied'
            : names.length + ' icons · Select to copy a name'}
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(7rem,1fr))] gap-2">
        {names.map((name) => (
          <Button
            variant="secondary"
            className="h-20 rounded-[var(--radius-panel)] text-xs"
            key={name}
            disabled={Boolean(pending)}
            loading={name === pending}
            loadingText="Copying…"
            onClick={async () => {
              setPending(name);
              try {
                await copy(name);
              } finally {
                setPending('');
              }
            }}
          >
            <span className="grid justify-items-center gap-2">
              <Icon name={name} size={20} />
              {name}
            </span>
          </Button>
        ))}
      </div>
    </div>
  );
}
export function StatusMap() {
  return (
    <div className="grid gap-4">
      {ALL_SYNC_STATES.map((state) => (
        <div key={state} className="grid gap-1 text-sm">
          <div>
            <StatusIndicator state={state} />
          </div>
          <span>{SYNC_STATE_META[state].description}</span>
        </div>
      ))}
    </div>
  );
}
