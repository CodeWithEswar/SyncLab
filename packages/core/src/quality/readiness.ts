/**
 * Evidence-based quality readiness gates, Phase 01–38 traceability matrix,
 * runtime compatibility matrix, and educational duplicate-delivery simulator.
 * Never fabricates quality scores or treats skipped/blocked/unknown as passing (QA-002, QA-028).
 */

export type QualityGateStatus = 'pass' | 'fail' | 'blocked' | 'unknown' | 'not_applicable';

export type QualityReadinessVerdict =
  'release_ready_for_review' | 'failed' | 'blocked' | 'incomplete';

export interface QualityGateDefinition {
  readonly id: string;
  readonly label: string;
  readonly releaseBlocking: boolean;
}

export const QUALITY_RELEASE_GATES: readonly QualityGateDefinition[] = [
  { id: 'core-unit-pbt', label: 'Core unit, algorithm & fast-check PBT', releaseBlocking: true },
  {
    id: 'sync-idempotency',
    label: 'Sync, idempotency & duplicate prevention',
    releaseBlocking: true,
  },
  {
    id: 'sqlite-durability',
    label: 'SQLite WAL durability & 3-device restart',
    releaseBlocking: true,
  },
  {
    id: 'pg-rls-live',
    label: 'Live PostgreSQL migrations & RLS (Phases 16–25)',
    releaseBlocking: true,
  },
  { id: 'security-regression', label: 'Phase 36 security scan & audit', releaseBlocking: true },
  { id: 'perf-budgets', label: 'Phase 37 bundle & SQLite budgets', releaseBlocking: true },
  { id: 'accessibility', label: 'WCAG 2.2 AA (axe-core & keyboard)', releaseBlocking: true },
  { id: 'sdk-cli-pack', label: 'SDK, CLI & React packed artifact checks', releaseBlocking: true },
  { id: 'docs-validation', label: 'Docs integrity & internal links', releaseBlocking: true },
  {
    id: 'playwright-e2e',
    label: 'Real browser E2E (Chromium/Firefox/WebKit)',
    releaseBlocking: true,
  },
  { id: 'remote-ci', label: 'Remote GitHub Actions CI on release commit', releaseBlocking: true },
] as const;

export interface QualityReadinessSummary {
  readonly verdict: QualityReadinessVerdict;
  readonly passed: number;
  readonly failed: number;
  readonly blocked: number;
  readonly unknown: number;
  readonly notApplicable: number;
}

export function evaluateQualityReadiness(
  statuses: Readonly<Record<string, QualityGateStatus>>,
): QualityReadinessSummary {
  let passed = 0;
  let failed = 0;
  let blocked = 0;
  let unknown = 0;
  let notApplicable = 0;

  for (const gate of QUALITY_RELEASE_GATES) {
    const status = statuses[gate.id] ?? 'unknown';
    if (status === 'pass') passed += 1;
    else if (status === 'fail') failed += 1;
    else if (status === 'blocked') blocked += 1;
    else if (status === 'not_applicable') notApplicable += 1;
    else unknown += 1;
  }

  let verdict: QualityReadinessVerdict = 'release_ready_for_review';
  if (failed > 0) verdict = 'failed';
  else if (blocked > 0) verdict = 'blocked';
  else if (unknown > 0) verdict = 'incomplete';

  return { verdict, passed, failed, blocked, unknown, notApplicable };
}

export type TraceabilityStatus = 'VERIFIED' | 'PARTIAL' | 'BLOCKED';

export interface PhaseTraceabilityRow {
  readonly phases: string;
  readonly domain: string;
  readonly packages: string;
  readonly status: TraceabilityStatus;
  readonly evidence: string;
}

export const PHASE_TRACEABILITY_SUMMARY: readonly PhaseTraceabilityRow[] = [
  {
    phases: '01–03',
    domain: 'Monorepo, Graphite UI Design System & App Shell',
    packages: '@synclab/config, @synclab/ui, @synclab/web',
    status: 'VERIFIED',
    evidence: '16-project build, boundary check, UI & shell tests',
  },
  {
    phases: '04–06',
    domain: 'Auth, Multi-Tenant Workspaces, RBAC & PG Foundation',
    packages: '@synclab/permissions, @synclab/postgres-adapter, @synclab/api',
    status: 'PARTIAL',
    evidence: 'Local + live DB through Phase 13; Phases 16–25 SQL migrations local-only',
  },
  {
    phases: '07–10',
    domain: 'Offline SQLite, Protocol, Atomic Mutations & Queues',
    packages: '@synclab/storage-contracts, @synclab/protocol, @synclab/sqlite-adapter',
    status: 'VERIFIED',
    evidence: 'WAL persistence, JCS fingerprints, outbox/inbox tests + 3-device restart test',
  },
  {
    phases: '11–15',
    domain: 'Push/Pull Sync, Idempotency, Retry & Crash Recovery',
    packages: '@synclab/core, @synclab/api, @synclab/sqlite-adapter',
    status: 'VERIFIED',
    evidence: 'Receipts, backoff/jitter, circuit breakers, startup reconciler tests',
  },
  {
    phases: '16–20',
    domain: 'Clocks, Conflict Detection/Resolution, CRDTs & Convergence',
    packages: '@synclab/algorithms, @synclab/core',
    status: 'VERIFIED',
    evidence: 'fast-check CRDT algebraic law & state-machine model tests + Merkle tests',
  },
  {
    phases: '21–25',
    domain: 'Virtual Devices, React Flow, Network Faults, Chaos & Domains',
    packages: '@synclab/core, @synclab/web',
    status: 'PARTIAL',
    evidence: 'Local engines & UI verified; PG Phase 25 migration pending live push',
  },
  {
    phases: '26–30',
    domain: 'Visual Merge, Ops Inspector, Time Machine, Obs & Benchmarks',
    packages: '@synclab/core, @synclab/api, @synclab/web',
    status: 'VERIFIED',
    evidence: '4-way diff, redaction, binary-search replay, SLO budgets & Algorithm Arena',
  },
  {
    phases: '31–34',
    domain: 'Public SDK, Developer CLI, React SDK & Case Studies',
    packages: '@synclab/sdk, @synclab/cli, @synclab/react, @synclab/core',
    status: 'VERIFIED',
    evidence: 'pack --dry-run artifact checks, SSR-safe imports, Inventory/Ledger/Tasks/Notes',
  },
  {
    phases: '35–38',
    domain: 'Docs, Security, Performance & QA/Reliability Readiness',
    packages: 'scripts/check-*.mjs, @synclab/core, @synclab/web',
    status: 'PARTIAL',
    evidence: 'All local gates PASS; live DAST, Playwright E2E & remote CI honestly BLOCKED',
  },
] as const;

export interface CompatibilityRow {
  readonly target: string;
  readonly category: 'runtime' | 'storage' | 'browser' | 'package';
  readonly status: 'supported' | 'untested' | 'blocked';
  readonly evidence: string;
}

export const COMPATIBILITY_MATRIX: readonly CompatibilityRow[] = [
  {
    target: 'Node.js v24.18.0 (Windows x64)',
    category: 'runtime',
    status: 'supported',
    evidence: 'All 16 workspace builds, CLI, API inject, and test suites executed locally',
  },
  {
    target: 'node:sqlite (WAL + memory)',
    category: 'storage',
    status: 'supported',
    evidence: 'Verified via NodeSqliteAdapter tests + 3-device file-backed WAL restart test',
  },
  {
    target: 'ESM Packages (@synclab/sdk, cli, react)',
    category: 'package',
    status: 'supported',
    evidence: 'Verified via pnpm pack --dry-run (zero secrets/private files)',
  },
  {
    target: 'Chromium / Firefox / WebKit (Playwright E2E & OPFS)',
    category: 'browser',
    status: 'untested',
    evidence: 'Playwright browser binaries not installed locally (BLOCKED)',
  },
  {
    target: 'Live Supabase PG 16–25 migrations + pgTAP',
    category: 'storage',
    status: 'blocked',
    evidence: 'Pending explicit owner push authorization & pgTAP/Docker runner',
  },
] as const;

export interface DuplicateDeliverySimInput {
  readonly initialInventory: number;
  readonly deviceASale: number;
  readonly deviceBSale: number;
  readonly duplicateDeliveriesOfA: number;
  readonly idempotencyEnabled: boolean;
}

export interface DuplicateDeliverySimResult {
  readonly expectedStock: number;
  readonly actualStock: number;
  readonly duplicateEffects: number;
  readonly invariantViolated: boolean;
}

/**
 * Educational simulation of duplicate network delivery (does NOT execute SQLite/Fastify/PG
 * and intentionally omits authoritative stock-floor enforcement to illustrate duplicate effects).
 */
export function simulateDuplicateDeliveryInventory(
  input: DuplicateDeliverySimInput,
): DuplicateDeliverySimResult {
  const initial = Math.max(0, Math.trunc(input.initialInventory));
  const saleA = Math.max(0, Math.trunc(input.deviceASale));
  const saleB = Math.max(0, Math.trunc(input.deviceBSale));
  const dupCount = Math.max(0, Math.trunc(input.duplicateDeliveriesOfA));

  const expectedStock = initial - saleA - saleB;
  const appliedACount = input.idempotencyEnabled ? 1 : 1 + dupCount;
  const actualStock = initial - appliedACount * saleA - saleB;
  const duplicateEffects = input.idempotencyEnabled ? 0 : dupCount;

  return {
    expectedStock,
    actualStock,
    duplicateEffects,
    invariantViolated: actualStock !== expectedStock,
  };
}
