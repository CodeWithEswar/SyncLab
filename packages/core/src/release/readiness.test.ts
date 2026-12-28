import { describe, expect, it } from 'vitest';
import {
  DEPLOYMENT_READINESS_GATES,
  ENVIRONMENT_REGISTRY,
  PUBLIC_PACKAGE_INVENTORY,
  calculateInfrastructureBudget,
  evaluateDeploymentReadiness,
} from './readiness.js';

describe('Phase 39 — Release Readiness, Package Inventory & Budget Planner', () => {
  it('defaults to incomplete and treats blocked/fail as non-ready', () => {
    const initial = evaluateDeploymentReadiness({});
    expect(initial.verdict).toBe('incomplete');
    expect(initial.unknown).toBe(DEPLOYMENT_READINESS_GATES.length);

    expect(evaluateDeploymentReadiness({ 'docker-build': 'blocked' }).verdict).toBe('blocked');
    expect(evaluateDeploymentReadiness({ 'docker-build': 'fail' }).verdict).toBe('failed');

    const allPass = Object.fromEntries(
      DEPLOYMENT_READINESS_GATES.map((g) => [g.id, 'pass' as const]),
    );
    expect(evaluateDeploymentReadiness(allPass).verdict).toBe('ready_for_approval');
  });

  it('keeps all public packages marked unpublished and never stores secret values in env registry', () => {
    expect(PUBLIC_PACKAGE_INVENTORY.every((p) => p.publishStatus === 'not_published')).toBe(true);
    expect(PUBLIC_PACKAGE_INVENTORY.every((p) => p.privateFlag)).toBe(true);
    expect(ENVIRONMENT_REGISTRY.every((v) => !v.name.startsWith('VITE_') || !v.secret)).toBe(true);
  });

  it('calculates default INR portfolio budget accurately (₹150/mo, ₹2,600/yr, ₹400 remaining)', () => {
    const res = calculateInfrastructureBudget({
      frontendDocsMonthlyInr: 0,
      backendApiMonthlyInr: 150,
      databaseMonthlyInr: 0,
      monitoringBackupsMonthlyInr: 0,
      domainYearlyInr: 800,
      annualBudgetInr: 3000,
    });
    expect(res.monthlyRecurringInr).toBe(150);
    expect(res.estimatedAnnualInr).toBe(2600);
    expect(res.remainingAnnualInr).toBe(400);
    expect(res.withinBudget).toBe(true);
  });
});
