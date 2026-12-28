export type SecurityGateStatus = 'pass' | 'fail' | 'blocked' | 'unknown' | 'not_applicable';

export interface SecurityGateDefinition {
  readonly id: string;
  readonly label: string;
  readonly critical: boolean;
}

export const SECURITY_RELEASE_GATES: readonly SecurityGateDefinition[] = [
  { id: 'auth', label: 'Authentication verification', critical: true },
  { id: 'authz', label: 'Authorization verification', critical: true },
  { id: 'tenant_isolation', label: 'Cross-workspace isolation', critical: true },
  { id: 'supabase_rls', label: 'Supabase RLS verification', critical: true },
  { id: 'api_validation', label: 'API security validation', critical: true },
  { id: 'sync_integrity', label: 'Synchronization integrity', critical: true },
  { id: 'domain_integrity', label: 'Financial and inventory integrity', critical: true },
  { id: 'secret_scanning', label: 'Secret scanning', critical: true },
  { id: 'dependency_security', label: 'Dependency security', critical: true },
  { id: 'privacy_redaction', label: 'Privacy and redaction', critical: false },
  { id: 'simulation_isolation', label: 'Simulation isolation', critical: false },
  { id: 'security_regressions', label: 'Security regression tests', critical: true },
];

export type SecurityReadinessVerdict =
  'ready_for_review' | 'blocked' | 'failed' | 'verification_incomplete';

export interface SecurityReadinessSummary {
  readonly verdict: SecurityReadinessVerdict;
  readonly passed: number;
  readonly failed: number;
  readonly blocked: number;
  readonly unknown: number;
  readonly notApplicable: number;
}

/**
 * Evaluates security release readiness honestly (`SEC-028`, `SEC-030`).
 * Unknown and blocked gates NEVER count as passing.
 */
export function evaluateSecurityReadiness(
  statuses: Readonly<Record<string, SecurityGateStatus>>,
): SecurityReadinessSummary {
  let passed = 0;
  let failed = 0;
  let blocked = 0;
  let unknown = 0;
  let notApplicable = 0;

  for (const gate of SECURITY_RELEASE_GATES) {
    const s = statuses[gate.id] ?? 'unknown';
    if (s === 'pass') passed += 1;
    else if (s === 'fail') failed += 1;
    else if (s === 'blocked') blocked += 1;
    else if (s === 'not_applicable') notApplicable += 1;
    else unknown += 1;
  }

  const verdict: SecurityReadinessVerdict =
    failed > 0
      ? 'failed'
      : blocked > 0
        ? 'blocked'
        : unknown > 0
          ? 'verification_incomplete'
          : 'ready_for_review';

  return { verdict, passed, failed, blocked, unknown, notApplicable };
}
