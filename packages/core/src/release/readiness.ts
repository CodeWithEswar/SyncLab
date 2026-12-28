/**
 * Deployment readiness gates, environment variable classification registry,
 * public package inventory, and editable INR infrastructure budget planner.
 * Never fabricates live deployment URLs, uptime, or published versions (DEPLOY-022).
 */

export type DeploymentGateStatus = 'pass' | 'fail' | 'blocked' | 'unknown';

export type DeploymentVerdict = 'ready_for_approval' | 'failed' | 'blocked' | 'incomplete';

export interface DeploymentGateDefinition {
  readonly id: string;
  readonly label: string;
  readonly category: 'artifact' | 'infra' | 'approval' | 'security';
}

export const DEPLOYMENT_READINESS_GATES: readonly DeploymentGateDefinition[] = [
  {
    id: 'ci-local-gates',
    label: 'Local build, tests, security & perf gates',
    category: 'artifact',
  },
  {
    id: 'release-manifest',
    label: 'Secret-free release manifest & SHA-256 digests',
    category: 'artifact',
  },
  { id: 'pack-artifacts', label: 'SDK/CLI/React pack --dry-run checks', category: 'artifact' },
  { id: 'docker-build', label: 'Docker image build & container smoke test', category: 'infra' },
  {
    id: 'supabase-staging',
    label: 'Supabase staging migrations & RLS (Phases 16–25)',
    category: 'infra',
  },
  { id: 'oauth-prod', label: 'Production Google OAuth origins & callbacks', category: 'security' },
  {
    id: 'backup-restore-drill',
    label: 'Isolated backup & restore drill (recovery epoch)',
    category: 'infra',
  },
  {
    id: 'owner-cost-approval',
    label: 'Owner approves hosting provider & budget',
    category: 'approval',
  },
  {
    id: 'owner-deploy-approval',
    label: 'Explicit owner production deployment approval',
    category: 'approval',
  },
  {
    id: 'owner-npm-approval',
    label: 'Separate approval for npm publishing + license',
    category: 'approval',
  },
] as const;

export interface DeploymentReadinessSummary {
  readonly verdict: DeploymentVerdict;
  readonly passed: number;
  readonly failed: number;
  readonly blocked: number;
  readonly unknown: number;
}

export function evaluateDeploymentReadiness(
  statuses: Readonly<Record<string, DeploymentGateStatus>>,
): DeploymentReadinessSummary {
  let passed = 0;
  let failed = 0;
  let blocked = 0;
  let unknown = 0;

  for (const gate of DEPLOYMENT_READINESS_GATES) {
    const status = statuses[gate.id] ?? 'unknown';
    if (status === 'pass') passed += 1;
    else if (status === 'fail') failed += 1;
    else if (status === 'blocked') blocked += 1;
    else unknown += 1;
  }

  let verdict: DeploymentVerdict = 'ready_for_approval';
  if (failed > 0) verdict = 'failed';
  else if (blocked > 0) verdict = 'blocked';
  else if (unknown > 0) verdict = 'incomplete';

  return { verdict, passed, failed, blocked, unknown };
}

export interface PublicPackageRecord {
  readonly name: string;
  readonly localVersion: string;
  readonly privateFlag: boolean;
  readonly publishStatus: 'not_published' | 'published';
  readonly packedFiles: number;
  readonly unpackedSize: string;
  readonly channel: 'alpha' | 'beta' | 'latest';
}

export const PUBLIC_PACKAGE_INVENTORY: readonly PublicPackageRecord[] = [
  {
    name: '@synclab/sdk',
    localVersion: '0.1.0-alpha.1',
    privateFlag: true,
    publishStatus: 'not_published',
    packedFiles: 26,
    unpackedSize: '126.4 kB',
    channel: 'alpha',
  },
  {
    name: '@synclab/cli',
    localVersion: '0.1.0-alpha.1',
    privateFlag: true,
    publishStatus: 'not_published',
    packedFiles: 14,
    unpackedSize: '61.5 kB',
    channel: 'alpha',
  },
  {
    name: '@synclab/react',
    localVersion: '0.1.0-alpha.1',
    privateFlag: true,
    publishStatus: 'not_published',
    packedFiles: 18,
    unpackedSize: '53.2 kB',
    channel: 'alpha',
  },
] as const;

export interface EnvironmentVariableMeta {
  readonly name: string;
  readonly app: 'apps/web' | 'apps/api';
  readonly visibility: 'public' | 'server_only';
  readonly secret: boolean;
  readonly purpose: string;
}

/** Metadata only — never stores runtime or secret values (DEPLOY-003, DEPLOY-004). */
export const ENVIRONMENT_REGISTRY: readonly EnvironmentVariableMeta[] = [
  {
    name: 'VITE_APP_URL',
    app: 'apps/web',
    visibility: 'public',
    secret: false,
    purpose: 'Canonical browser origin for OAuth callback redirects',
  },
  {
    name: 'VITE_API_BASE_URL',
    app: 'apps/web',
    visibility: 'public',
    secret: false,
    purpose: 'Fastify API base URL',
  },
  {
    name: 'VITE_SUPABASE_URL',
    app: 'apps/web',
    visibility: 'public',
    secret: false,
    purpose: 'Public Supabase project URL',
  },
  {
    name: 'VITE_SUPABASE_PUBLISHABLE_KEY',
    app: 'apps/web',
    visibility: 'public',
    secret: false,
    purpose: 'Public anon/publishable client key (protected by RLS)',
  },
  {
    name: 'CORS_ORIGINS',
    app: 'apps/api',
    visibility: 'server_only',
    secret: false,
    purpose: 'Explicit origin allowlist (wildcards rejected)',
  },
  {
    name: 'DATABASE_URL',
    app: 'apps/api',
    visibility: 'server_only',
    secret: true,
    purpose: 'PostgreSQL connection string (never exposed to clients)',
  },
  {
    name: 'SUPABASE_SERVICE_ROLE_KEY',
    app: 'apps/api',
    visibility: 'server_only',
    secret: true,
    purpose: 'Privileged server key (strictly server-side only)',
  },
] as const;

export interface InfrastructureBudgetInput {
  readonly frontendDocsMonthlyInr: number;
  readonly backendApiMonthlyInr: number;
  readonly databaseMonthlyInr: number;
  readonly monitoringBackupsMonthlyInr: number;
  readonly domainYearlyInr: number;
  readonly annualBudgetInr: number;
}

export interface InfrastructureBudgetResult {
  readonly monthlyRecurringInr: number;
  readonly estimatedAnnualInr: number;
  readonly remainingAnnualInr: number;
  readonly withinBudget: boolean;
}

/**
 * Editable planning calculator in INR (excludes taxes, usage overages, and FX shifts).
 */
export function calculateInfrastructureBudget(
  input: InfrastructureBudgetInput,
): InfrastructureBudgetResult {
  const safe = (v: number) => (Number.isFinite(v) && v >= 0 ? v : 0);
  const monthlyRecurringInr =
    safe(input.frontendDocsMonthlyInr) +
    safe(input.backendApiMonthlyInr) +
    safe(input.databaseMonthlyInr) +
    safe(input.monitoringBackupsMonthlyInr);
  const estimatedAnnualInr = monthlyRecurringInr * 12 + safe(input.domainYearlyInr);
  const remainingAnnualInr = safe(input.annualBudgetInr) - estimatedAnnualInr;

  return {
    monthlyRecurringInr,
    estimatedAnnualInr,
    remainingAnnualInr,
    withinBudget: remainingAnnualInr >= 0,
  };
}
