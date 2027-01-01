import { CASE_STUDIES_MANIFEST } from './case-studies-manifest.generated';
import type { CaseStudyItem, CaseStudyPlaybackProgress, CaseStudiesManifestData } from './types';

const PROGRESS_STORAGE_KEY = 'synclab.case-studies.progress.v1';

/**
 * Resolves the media base URL for recordings, posters, and WebVTT captions.
 * Defaults to `/case-studies-media` (served with HTTP Range support in dev/preview).
 * Set `VITE_CASE_STUDIES_MEDIA_BASE_URL` in production for Cloudflare R2 / Supabase Storage / CDN.
 */
export function getCaseStudiesMediaBaseUrl(): string {
  const configured = import.meta.env.VITE_CASE_STUDIES_MEDIA_BASE_URL as string | undefined;
  const trimmed = configured?.trim();
  if (trimmed && /^https?:\/\//i.test(trimmed)) {
    return trimmed.replace(/\/+$/, '');
  }
  return '/case-studies-media';
}

export function resolveCaseStudyMediaUrl(relativePath: string): string {
  const clean = relativePath.replace(/^\/+/, '');
  return `${getCaseStudiesMediaBaseUrl()}/${clean}`;
}

export function getCaseStudiesManifest(): CaseStudiesManifestData {
  return CASE_STUDIES_MANIFEST;
}

export function getAllCaseStudies(): readonly CaseStudyItem[] {
  return CASE_STUDIES_MANIFEST.items;
}

export function getCaseStudyBySlug(slug: string | undefined): CaseStudyItem | undefined {
  if (!slug) return undefined;
  return CASE_STUDIES_MANIFEST.items.find((item) => item.slug === slug);
}

export function getAdjacentCaseStudies(slug: string): {
  readonly previous: CaseStudyItem | null;
  readonly next: CaseStudyItem | null;
} {
  const items = CASE_STUDIES_MANIFEST.items;
  const index = items.findIndex((item) => item.slug === slug);
  if (index === -1) return { previous: null, next: null };
  return {
    previous: index > 0 ? (items[index - 1] ?? null) : null,
    next: index < items.length - 1 ? (items[index + 1] ?? null) : null,
  };
}

export function getRelatedCaseStudies(item: CaseStudyItem, limit = 3): readonly CaseStudyItem[] {
  const moduleSet = new Set(item.modules.map((m) => m.toLowerCase()));
  const algoSet = new Set(item.algorithms.map((a) => a.toLowerCase()));

  return CASE_STUDIES_MANIFEST.items
    .filter((candidate) => candidate.slug !== item.slug)
    .map((candidate) => {
      let score = 0;
      if (candidate.category === item.category) score += 2;
      for (const m of candidate.modules) {
        if (moduleSet.has(m.toLowerCase())) score += 3;
      }
      for (const a of candidate.algorithms) {
        if (algoSet.has(a.toLowerCase())) score += 4;
      }
      return { candidate, score };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.candidate.id.localeCompare(b.candidate.id))
    .slice(0, limit)
    .map((entry) => entry.candidate);
}

export function formatTimeSeconds(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatBytesMiB(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`;
}

export interface ModuleResourceLink {
  readonly label: string;
  readonly to: string;
  readonly kind: 'Studio' | 'Docs';
}

const MODULE_ROUTE_MAP: Readonly<Record<string, readonly ModuleResourceLink[]>> = {
  workspaces: [{ label: 'Workspaces', to: '/workspaces', kind: 'Studio' }],
  projects: [{ label: 'Workspaces & Projects', to: '/workspaces', kind: 'Studio' }],
  storage: [
    { label: 'Local Storage Studio', to: '/storage', kind: 'Studio' },
    { label: 'Local Persistence Docs', to: '/docs/core/local-persistence', kind: 'Docs' },
  ],
  devices: [{ label: 'Device Studio', to: '/devices', kind: 'Studio' }],
  datasets: [{ label: 'Dataset Studio', to: '/datasets', kind: 'Studio' }],
  queues: [
    { label: 'Queue Studio', to: '/queues', kind: 'Studio' },
    { label: 'Operation Queues Docs', to: '/docs/core/operation-queues', kind: 'Docs' },
  ],
  sync: [
    { label: 'Push Sync Studio', to: '/sync', kind: 'Studio' },
    { label: 'Push & Pull Docs', to: '/docs/core/push-pull-sync', kind: 'Docs' },
  ],
  conflicts: [
    { label: 'Conflict Studio', to: '/conflicts', kind: 'Studio' },
    { label: 'Conflict Resolution Docs', to: '/docs/core/conflict-resolution', kind: 'Docs' },
  ],
  chaos: [{ label: 'Chaos Studio', to: '/chaos', kind: 'Studio' }],
  convergence: [
    { label: 'Convergence Studio', to: '/convergence', kind: 'Studio' },
    { label: 'Replica Convergence Docs', to: '/docs/core/replica-convergence', kind: 'Docs' },
  ],
  topology: [{ label: 'Topology Playground', to: '/playground', kind: 'Studio' }],
  benchmarks: [{ label: 'Benchmarks Studio', to: '/benchmarks', kind: 'Studio' }],
  monitoring: [{ label: 'Public Status Page', to: '/status', kind: 'Studio' }],
  recovery: [{ label: 'Recovery Studio', to: '/recovery', kind: 'Studio' }],
  causality: [{ label: 'Causality Studio', to: '/causality', kind: 'Studio' }],
  crdt: [{ label: 'CRDT Studio', to: '/crdt', kind: 'Studio' }],
};

export function getResourcesForCaseStudy(item: CaseStudyItem): readonly ModuleResourceLink[] {
  const seen = new Set<string>();
  const links: ModuleResourceLink[] = [];

  for (const mod of item.modules) {
    const entries = MODULE_ROUTE_MAP[mod.toLowerCase()];
    if (!entries) continue;
    for (const entry of entries) {
      if (seen.has(entry.to)) continue;
      seen.add(entry.to);
      links.push(entry);
    }
  }

  if (!seen.has('/docs')) {
    links.push({ label: 'Documentation Portal', to: '/docs', kind: 'Docs' });
  }
  return links;
}

/** Reads browser-local playback progress (never claims cross-device sync). */
export function loadLocalPlaybackProgress(): Readonly<Record<string, CaseStudyPlaybackProgress>> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(PROGRESS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {};
    return parsed as Record<string, CaseStudyPlaybackProgress>;
  } catch {
    return {};
  }
}

export function saveLocalPlaybackProgress(entry: CaseStudyPlaybackProgress): void {
  if (typeof window === 'undefined') return;
  try {
    const current = { ...loadLocalPlaybackProgress() };
    current[entry.slug] = entry;
    window.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(current));
  } catch {
    // Ignore storage quota or private-mode errors gracefully.
  }
}
