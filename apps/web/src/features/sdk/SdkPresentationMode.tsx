import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import {
  Badge,
  Button,
  Card,
  CodeBlock,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Icon,
  Select,
  Tooltip,
} from '@synclab/ui';
import { SdkInteractiveTutorial } from './SdkInteractiveTutorial';

interface Slide {
  readonly id: string;
  readonly minutes: string;
  readonly title: string;
  readonly subtitle: string;
  readonly bullets: readonly string[];
  readonly code?: string;
  readonly liveTutorial?: boolean;
  readonly notes: string;
}

const SLIDES: readonly Slide[] = [
  {
    id: 'intro',
    minutes: '1 min',
    title: '01 · What is SyncLab SDK?',
    subtitle: 'Offline by design. Consistent by engineering.',
    bullets: [
      'Framework-independent, SSR-safe TypeScript SDK (@synclab/sdk@0.1.0-alpha.1, private prerelease).',
      'Composes SyncLab’s existing @synclab/core engines, @synclab/protocol, @synclab/algorithms, and @synclab/sqlite-adapter.',
      '5 modular entry points: root (.), /testing, /sqlite, /node, and /crdt.',
    ],
    notes: 'Set expectations early: private prerelease ready for integration and demonstration, not yet published to npm.',
  },
  {
    id: 'problem',
    minutes: '1 min',
    title: '02 · The Connectivity Problem',
    subtitle: 'Why naive network-dependent apps lose trust offline.',
    bullets: [
      'Lost HTTP responses tempt users to click Save again — creating duplicate records.',
      'Silent fallback from durable storage to memory hides data loss until reload.',
      'Account switches or logout can bleed cached data from the previous user.',
    ],
    notes: 'Use the Traditional vs. offline-first comparison on /sdk if presenting live.',
  },
  {
    id: 'solution',
    minutes: '1 min',
    title: '03 · Offline-First Architecture',
    subtitle: 'The server stays authoritative — local storage absorbs network faults.',
    bullets: [
      'Every write validates with Zod and commits record + outbox entry in one local transaction.',
      'At-least-once delivery paired with immutable operation IDs and SHA-256 fingerprints.',
      'Auth state changes automatically dispose the client and fence late responses.',
    ],
    notes: 'Emphasize that SyncLab never claims "exactly-once network delivery."',
  },
  {
    id: 'architecture',
    minutes: '2 min',
    title: '04 · Dependency & Data Flow',
    subtitle: 'Clean unidirectional layering with zero UI or Fastify coupling in core SDK.',
    bullets: [
      'App / React SDK → @synclab/sdk → @synclab/sqlite-adapter + @synclab/core → HTTP → Fastify → PostgreSQL (RLS).',
      'Realtime wakeups only trigger coalesced pulls (10,000 wakeups → 1 pull) — never receipts.',
      'Zero TODO/FIXME/as any/.skip matches across SDK, React, CLI, and sqlite-adapter.',
    ],
    notes: 'Point reviewers to /sdk/architecture for the interactive React Flow dependency map.',
  },
  {
    id: 'quickstart',
    minutes: '2 min',
    title: '05 · Try It Live (Interactive Step)',
    subtitle: 'Run real @synclab/sdk code directly inside this slide.',
    bullets: [
      'Uses createSyncClient() with the non-durable in-memory adapter and mock receipts.',
      'Walk step by step: initialize → start → create → query → pause/offline → outbox → sync → dispose.',
    ],
    liveTutorial: true,
    notes: 'Clarify to the audience that this embedded tutorial uses memory + mock receipts.',
  },
  {
    id: 'multi-device',
    minutes: '3 min',
    title: '06 · Multi-Device Synchronization',
    subtitle: 'Numeric sequence cursors and atomic checkpoint advancement.',
    bullets: [
      'Incremental pull checks strict BigInt sequence monotonicity (fixes "10" < "9" text sort bugs).',
      'Expired cursors trigger SnapshotBootstrapEngine (up to 10,000 rows on a stable boundary; HTTP 409 on concurrent write).',
      'Active outbox bounded to 10,000 ops or 16 MiB via SQLite TEMP triggers.',
    ],
    code: `const summary = await client.sync();\n// { pushedCount, acknowledgedCount, conflictedCount, rejectedCount, unknownCount, pulledCount, checkpoint }`,
    notes: 'For live demo, jump to /sdk/offline-sync and run Device A offline → push → Device B pull.',
  },
  {
    id: 'reliability',
    minutes: '2 min',
    title: '07 · Conflicts & Crash Recovery',
    subtitle: 'Fail loudly and preserve operation identity.',
    bullets: [
      'Lost push responses enter outcome_unknown — never blindly replayed as new mutations.',
      'CircuitBreaker opens after 5 service failures in 30s; 401/403 denials never trip it.',
      'Persistent SQLite path requires conflictPolicy: "manual" for explicit resolution.',
    ],
    notes: 'Reference /sdk/conflicts and /sdk/recovery for live hands-on execution.',
  },
  {
    id: 'security',
    minutes: '2 min',
    title: '08 · Security & Isolation',
    subtitle: 'Defense-in-depth at every boundary (TM-229–TM-236).',
    bullets: [
      'HTTPS-only (or localhost HTTP), redirect: "error", single token refresh on 401.',
      'SdkError redacts SQL, tokens, and payloads — only safe recovery actions and UUID correlation IDs.',
      'Live read-only Supabase DB check: 69/69 public tables have RLS enabled.',
    ],
    notes: 'Be transparent: local SQLite files are NOT encrypted by the SDK yet.',
  },
  {
    id: 'performance',
    minutes: '1 min',
    title: '09 · Measured Evidence',
    subtitle: 'Verified local microbenchmarks & consumer packaging.',
    bullets: [
      'TEMP trigger capacity tracking improved 10k SQLite writes from 74 ops/s → 697 ops/s (quieter baseline; 257 ops/s under concurrent audit load).',
      'Local PG 17 loopback: push 1,000 in 11.95s, pull 1,000 in 389 ms, bootstrap 1,002 in 209 ms.',
      '9-tarball packed consumer install verifies zero workspace: refs, strict NodeNext, SSR, SQLite reopen, and CLI scaffold.',
    ],
    notes: 'Warn against extrapolating single-machine timings into internet SLAs.',
  },
  {
    id: 'readiness',
    minutes: '1 min',
    title: '10 · Readiness Verdict & Next Steps',
    subtitle: 'Private integration: READY (12/12). Public rollout: BLOCKED.',
    bullets: [
      'Pending before public release: local DB encryption, multi-day offline soak, physical disk-full & mobile tests, Google OAuth, CI-automated evidence.json.',
      'Companion packages: @synclab/react (11 hooks, StrictMode-safe) and @synclab/cli (11 commands).',
      'Explore full reports under docs/reports/sdk/.',
    ],
    notes: 'Invite Q&A — 42 verified answers are ready in docs/reports/sdk/SDK_TECHNICAL_QA.md.',
  },
];

export function SdkPresentationMode() {
  const [index, setIndex] = useState(0);
  const [showNotes, setShowNotes] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const prev = useCallback(() => setIndex((i) => Math.max(0, i - 1)), []);
  const next = useCallback(() => setIndex((i) => Math.min(SLIDES.length - 1, i + 1)), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'ArrowRight') next();
      if (e.key === 'ArrowLeft') prev();
      if (e.key === 'Escape' && fullscreen) setFullscreen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fullscreen, next, prev]);

  const slide = SLIDES[index];
  if (!slide) return null;
  const progress = Math.round(((index + 1) / SLIDES.length) * 100);

  return (
    <div
      id="tour"
      ref={containerRef}
      className={
        fullscreen
          ? 'fixed inset-0 z-50 flex flex-col justify-between overflow-y-auto bg-[var(--background)] p-4 sm:p-8'
          : 'space-y-4'
      }
    >
      <div className="flex flex-nowrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <Badge size="sm" tone="info" className="shrink-0">
            Slide {index + 1} / {SLIDES.length}
          </Badge>
          <span className="hidden truncate text-xs text-[var(--foreground-muted)] sm:inline">
            {slide.minutes} · ~16 min total
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <div className="hidden w-48 sm:block">
            <Select
              aria-label="Jump to slide"
              value={String(index)}
              onValueChange={(v) => setIndex(Number(v))}
              className="h-8 text-xs"
              options={SLIDES.map((s, i) => ({ value: String(i), label: s.title }))}
            />
          </div>
          <Button
            size="sm"
            variant={showNotes ? 'secondary' : 'ghost'}
            className="hidden sm:inline-flex"
            onClick={() => setShowNotes((v) => !v)}
          >
            {showNotes ? 'Hide notes' : 'Presenter notes'}
          </Button>
          <Tooltip content={fullscreen ? 'Exit fullscreen' : 'Fullscreen'}>
            <Button
              size="sm"
              variant="secondary"
              aria-label={fullscreen ? 'Exit fullscreen' : 'Fullscreen'}
              className="size-8 shrink-0 px-0 sm:w-auto sm:px-2.5"
              onClick={() => setFullscreen((v) => !v)}
            >
              <Icon name={fullscreen ? 'close' : 'expand'} size={14} />
              <span className="hidden sm:inline">{fullscreen ? 'Exit' : 'Fullscreen'}</span>
            </Button>
          </Tooltip>
          <div className="sm:hidden">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="compact" variant="icon" aria-label="More tour actions" className="size-8 rounded-full p-0">
                  <Icon name="more" size={16} />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-[12rem]">
                <DropdownMenuItem onSelect={() => setShowNotes((v) => !v)}>
                  <Icon name="book" size={14} className="text-[var(--foreground-muted)]" />
                  <span>{showNotes ? 'Hide notes' : 'Presenter notes'}</span>
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setIndex(0)}>
                  <Icon name="refresh" size={14} className="text-[var(--foreground-muted)]" />
                  <span>Restart tour</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </div>

      {/* Mobile slide switcher */}
      <div className="sm:hidden">
        <Select
          aria-label="Jump to slide"
          value={String(index)}
          onValueChange={(v) => setIndex(Number(v))}
          options={SLIDES.map((s, i) => ({ value: String(i), label: s.title }))}
        />
      </div>

      <div
        aria-label={`Presentation progress ${progress}%`}
        className="h-1 w-full overflow-hidden rounded-full bg-[var(--border)]"
      >
        <div
          className="h-full origin-left rounded-full bg-[var(--interactive-outline)] motion-safe:transition-transform motion-safe:duration-200"
          style={{ transform: `scaleX(${progress / 100})` }}
        />
      </div>

      <Card className="min-w-0 space-y-5 p-4 sm:p-8">
        <div className="space-y-2">
          <h2 className="text-xl font-bold tracking-tight text-[var(--foreground)] sm:text-3xl">
            {slide.title}
          </h2>
          <p className="text-sm text-[var(--foreground-muted)] sm:text-base">{slide.subtitle}</p>
        </div>

        <ul className="list-disc space-y-2.5 pl-5 text-sm leading-relaxed text-[var(--foreground)] sm:text-base">
          {slide.bullets.map((b) => (
            <li key={b}>{b}</li>
          ))}
        </ul>

        {slide.code && <CodeBlock language="ts" code={slide.code} />}
        {slide.liveTutorial && <SdkInteractiveTutorial compact />}
      </Card>

      {showNotes && (
        <aside className="rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--sidebar)] p-4 text-sm text-[var(--foreground-secondary)]">
          <p className="mb-1 text-xs font-bold uppercase tracking-wide text-[var(--foreground-muted)]">
            Presenter notes (audience-hidden)
          </p>
          <p>{slide.notes}</p>
        </aside>
      )}

      <div className="flex flex-nowrap items-center justify-between gap-2">
        <Button size="sm" variant="secondary" disabled={index === 0} onClick={prev}>
          <Icon name="arrowLeft" size={14} />
          Previous
        </Button>
        <Button asChild size="sm" variant="ghost">
          <Link to="/sdk">Exit tour</Link>
        </Button>
        <Button size="sm" variant="primary" disabled={index === SLIDES.length - 1} onClick={next}>
          Next
          <Icon name="arrowRight" size={14} />
        </Button>
      </div>
    </div>
  );
}
