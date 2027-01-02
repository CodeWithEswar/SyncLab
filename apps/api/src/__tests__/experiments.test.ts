import { afterEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../app.js';
import { loadApiConfig } from '../env.js';
import type { TokenVerifier } from '../modules/auth/authentication/token-verifier.js';
import type { ExperimentDbExecutor } from '../modules/experiments/routes.js';
import { InMemoryGovernanceRepository } from '../modules/workspaces/memory-governance-repository.js';

const config = loadApiConfig({
  NODE_ENV: 'test',
  HOST: '127.0.0.1',
  PORT: '4000',
  LOG_LEVEL: 'silent',
  CORS_ORIGINS: 'http://localhost:5173',
});

const USERS = {
  alice: {
    token: 'alice-chaos-token-12345678',
    id: '00000000-0000-4000-8000-000000000aa1',
    email: 'alice@example.test',
    name: 'Alice Owner',
  },
  carol: {
    token: 'carol-chaos-token-12345678',
    id: '00000000-0000-4000-8000-000000000cc3',
    email: 'carol@example.test',
    name: 'Carol Outsider',
  },
} as const;

const FINGERPRINT = 'a'.repeat(64);

function createVerifier(): TokenVerifier {
  return {
    verifyAccessToken: async (token) => {
      const match = Object.values(USERS).find((u) => u.token === token);
      if (!match) return { ok: false, reason: 'invalid_token' };
      return {
        ok: true,
        identity: {
          userId: match.id,
          identityProvider: 'google',
          displayNameHint: match.name,
          avatarUrlHint: null,
          email: match.email,
        },
      };
    },
  };
}

function createFakeExperimentsDb() {
  const reports: Record<string, unknown>[] = [];
  const assertions: Record<string, unknown>[] = [];
  const audits: { action: string; resourceId: string }[] = [];

  const query = async <T = Record<string, unknown>>(
    sql: string,
    params: readonly unknown[] = [],
  ): Promise<{ rows: T[]; rowCount: number }> => {
    const normalized = sql.replace(/\s+/g, ' ').trim();
    if (
      normalized === 'BEGIN' ||
      normalized === 'COMMIT' ||
      normalized === 'ROLLBACK' ||
      normalized.startsWith('SET TRANSACTION')
    ) {
      return { rows: [], rowCount: 0 };
    }
    if (normalized.startsWith('INSERT INTO public.experiment_reports')) {
      reports.push({
        run_id: params[0],
        workspace_id: params[1],
        project_id: params[2],
        scenario_id: params[3],
        scenario_revision: params[4],
        plan_fingerprint: params[5],
        execution_mode: params[6],
        lifecycle: params[7],
        verdict: params[8],
        report: JSON.parse(String(params[9])),
        created_by: params[10],
        completed_at: new Date('2027-01-02T04:00:00.000Z'),
      });
      return { rows: [], rowCount: 1 };
    }
    if (normalized.startsWith('INSERT INTO public.experiment_assertion_results')) {
      assertions.push({
        run_id: params[2],
        assertion_id: params[3],
        assertion_type: params[4],
        status: params[6],
      });
      return { rows: [], rowCount: 1 };
    }
    if (normalized.startsWith('INSERT INTO public.workspace_audit_events')) {
      audits.push({
        action: 'chaos.experiment.saved',
        resourceId: String(params[2]),
      });
      return { rows: [], rowCount: 1 };
    }
    if (normalized.startsWith('SELECT run_id, scenario_id')) {
      return { rows: reports as unknown as T[], rowCount: reports.length };
    }
    return { rows: [], rowCount: 0 };
  };

  const executor: ExperimentDbExecutor = {
    query,
    connect: async () => ({
      query,
      release: () => undefined,
    }),
  };

  return { executor, reports, assertions, audits };
}

describe('@synclab/api Phase 24 chaos experiment routes', () => {
  let app: FastifyInstance | undefined;
  afterEach(async () => {
    if (app) {
      await app.close();
      app = undefined;
    }
  });

  it('enforces auth, conceals non-member workspaces/projects with 404, serves flagship scenarios, and returns honest 503 when DB absent', async () => {
    const gov = new InMemoryGovernanceRepository();
    const ws = await gov.createWorkspace(USERS.alice.token, {
      name: 'Chaos Lab',
      slug: 'chaos-lab',
      description: null,
      type: 'team',
      actorId: USERS.alice.id,
      requestId: '00000000-0000-4000-8000-000000000241',
    });
    const proj = await gov.createProject(USERS.alice.token, {
      workspaceId: ws.id,
      name: 'Inventory Chaos',
      slug: 'inventory-chaos',
      description: null,
      createdBy: USERS.alice.id,
      requestId: '00000000-0000-4000-8000-000000000242',
    });

    app = await buildApp(config, {
      tokenVerifier: createVerifier(),
      governanceRepository: gov,
      experimentsDb: null,
    });

    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/v1/projects/${proj.id}/scenarios?workspaceId=${ws.id}`,
        })
      ).statusCode,
    ).toBe(401);

    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/v1/projects/${proj.id}/scenarios?workspaceId=${ws.id}`,
          headers: { authorization: `Bearer ${USERS.carol.token}` },
        })
      ).statusCode,
    ).toBe(404);

    const list = await app.inject({
      method: 'GET',
      url: `/v1/projects/${proj.id}/scenarios?workspaceId=${ws.id}`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
    });
    expect(list.statusCode).toBe(200);
    expect(list.json().scenarios.length).toBe(2);

    const getEmpty = await app.inject({
      method: 'GET',
      url: `/v1/projects/${proj.id}/experiments?workspaceId=${ws.id}`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
    });
    expect(getEmpty.statusCode).toBe(200);
    expect(getEmpty.json().storageStatus).toBe('not_enabled_live');

    const run = await app.inject({
      method: 'POST',
      url: `/v1/projects/${proj.id}/experiments`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: {
        workspaceId: ws.id,
        scenarioId: 'scn-network-partition-challenge',
        scenarioRevision: 1,
        planFingerprint: FINGERPRINT,
        executionMode: 'deterministic_simulation',
        lifecycle: 'completed',
        verdict: 'passed',
        report: {},
        assertionResults: [],
      },
    });
    expect(run.statusCode).toBe(503);
  });

  it('persists saved experiment reports, assertion results, and audit events atomically', async () => {
    const gov = new InMemoryGovernanceRepository();
    const ws = await gov.createWorkspace(USERS.alice.token, {
      name: 'Chaos Live',
      slug: 'chaos-live',
      description: null,
      type: 'team',
      actorId: USERS.alice.id,
      requestId: '00000000-0000-4000-8000-000000000251',
    });
    const proj = await gov.createProject(USERS.alice.token, {
      workspaceId: ws.id,
      name: 'Inventory Live',
      slug: 'inventory-live',
      description: null,
      createdBy: USERS.alice.id,
      requestId: '00000000-0000-4000-8000-000000000252',
    });
    const fakeDb = createFakeExperimentsDb();

    app = await buildApp(config, {
      tokenVerifier: createVerifier(),
      governanceRepository: gov,
      experimentsDb: fakeDb.executor,
    });

    const save = await app.inject({
      method: 'POST',
      url: `/v1/projects/${proj.id}/experiments`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: {
        workspaceId: ws.id,
        scenarioId: 'scn-network-partition-challenge',
        scenarioRevision: 1,
        planFingerprint: FINGERPRINT,
        executionMode: 'deterministic_simulation',
        lifecycle: 'completed',
        verdict: 'passed',
        report: { finalInventory: 70 },
        assertionResults: [
          {
            assertionId: 'as-no-dup',
            type: 'no_duplicate_effects',
            severity: 'critical',
            status: 'passed',
            expected: 'true',
            actual: 'true',
            reason: 'No duplicate authoritative effects.',
          },
        ],
      },
    });
    expect(save.statusCode).toBe(201);
    expect(save.json().storageStatus).toBe('live');
    expect(fakeDb.reports).toHaveLength(1);
    expect(fakeDb.assertions).toHaveLength(1);
    expect(fakeDb.audits).toHaveLength(1);

    const list = await app.inject({
      method: 'GET',
      url: `/v1/projects/${proj.id}/experiments?workspaceId=${ws.id}`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
    });
    expect(list.statusCode).toBe(200);
    expect(list.json().storageStatus).toBe('live');
    expect(list.json().runs).toHaveLength(1);
  });
});
