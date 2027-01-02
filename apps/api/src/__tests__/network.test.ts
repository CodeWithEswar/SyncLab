import { afterEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../app.js';
import { loadApiConfig } from '../env.js';
import type { TokenVerifier } from '../modules/auth/authentication/token-verifier.js';
import type { NetworkDbExecutor } from '../modules/network/routes.js';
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
    token: 'alice-net-token-12345678',
    id: '00000000-0000-4000-8000-000000000aa1',
    email: 'alice@example.test',
    name: 'Alice Owner',
  },
  carol: {
    token: 'carol-net-token-12345678',
    id: '00000000-0000-4000-8000-000000000cc3',
    email: 'carol@example.test',
    name: 'Carol Outsider',
  },
} as const;

const DEVICE_ID = '00000000-0000-4000-8000-000000000d01';
const POLICY_ID = '00000000-0000-4000-8000-000000000e01';
const OTHER_PROJECT_ID = '00000000-0000-4000-8000-0000000000f9';

const SAMPLE_DIR = {
  baseLatencyMs: 250,
  jitterMs: 100,
  lossProbability: 0.1,
  duplicateProbability: 0,
  maxAdditionalCopies: 0,
  reorderProbability: 0,
  reorderWindowMs: 0,
  bandwidthKbps: 1024,
};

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

function createFakeNetworkDb() {
  const saved = new Map<string, Record<string, unknown>>();
  const auditEvents: { action: string; resourceId: string; metadata: string }[] = [];
  const validDevices = new Set<string>([DEVICE_ID]);

  const query = async <T = Record<string, unknown>>(
    sql: string,
    params: readonly unknown[] = [],
  ): Promise<{ rows: T[]; rowCount: number }> => {
    const normalized = sql.replace(/\s+/g, ' ').trim();
    if (normalized === 'BEGIN' || normalized === 'COMMIT' || normalized === 'ROLLBACK') {
      return { rows: [], rowCount: 0 };
    }
    if (normalized.startsWith('SET TRANSACTION')) {
      return { rows: [], rowCount: 0 };
    }
    if (normalized.startsWith('SELECT id FROM public.devices')) {
      const devId = String(params[2]);
      return validDevices.has(devId)
        ? { rows: [{ id: devId } as unknown as T], rowCount: 1 }
        : { rows: [], rowCount: 0 };
    }
    if (normalized.startsWith('SELECT policy_id, revision FROM public.network_condition_policies')) {
      const row = saved.get(String(params[2]));
      return row
        ? {
            rows: [
              { policy_id: row['policy_id'], revision: row['revision'] } as unknown as T,
            ],
            rowCount: 1,
          }
        : { rows: [], rowCount: 0 };
    }
    if (normalized.startsWith('INSERT INTO public.network_condition_policies')) {
      const row: Record<string, unknown> = {
        policy_id: POLICY_ID,
        workspace_id: params[0],
        project_id: params[1],
        device_id: params[2],
        version: 1,
        revision: 1,
        name: params[3],
        enabled: params[4],
        blackout: params[5],
        seed: params[6],
        conditions: JSON.parse(String(params[7])),
        created_by: params[8],
        created_at: new Date('2027-01-02T00:00:00.000Z'),
        updated_at: new Date('2027-01-02T00:00:00.000Z'),
      };
      saved.set(String(params[2]), row);
      return { rows: [row as unknown as T], rowCount: 1 };
    }
    if (normalized.startsWith('UPDATE public.network_condition_policies SET name =')) {
      const key = String(params[2]);
      const existing = saved.get(key);
      if (!existing) return { rows: [], rowCount: 0 };
      const updated: Record<string, unknown> = {
        ...existing,
        name: params[3],
        enabled: params[4],
        blackout: params[5],
        seed: params[6],
        conditions: JSON.parse(String(params[7])),
        revision: Number(existing['revision']) + 1,
        updated_at: new Date('2027-01-02T00:01:00.000Z'),
      };
      saved.set(key, updated);
      return { rows: [updated as unknown as T], rowCount: 1 };
    }
    if (normalized.startsWith('UPDATE public.network_condition_policies SET enabled = false')) {
      const disabled: T[] = [];
      for (const [k, row] of saved.entries()) {
        if (row['enabled'] === true || row['blackout'] === true) {
          saved.set(k, {
            ...row,
            enabled: false,
            blackout: false,
            revision: Number(row['revision']) + 1,
            updated_at: new Date('2027-01-02T00:02:00.000Z'),
          });
          disabled.push({ policy_id: row['policy_id'] } as unknown as T);
        }
      }
      return { rows: disabled, rowCount: disabled.length };
    }
    if (normalized.startsWith('SELECT policy_id, workspace_id, project_id, device_id')) {
      return {
        rows: Array.from(saved.values()) as unknown as T[],
        rowCount: saved.size,
      };
    }
    if (normalized.startsWith('INSERT INTO public.workspace_audit_events')) {
      const isEmergency = normalized.includes("'network.policy.emergency_disable'");
      auditEvents.push({
        action: isEmergency ? 'network.policy.emergency_disable' : String(params[2]),
        resourceId: String(isEmergency ? params[2] : params[3]),
        metadata: String(isEmergency ? params[3] : params[4]),
      });
      return { rows: [], rowCount: 1 };
    }
    return { rows: [], rowCount: 0 };
  };

  const executor: NetworkDbExecutor = {
    query,
    connect: async () => ({
      query,
      release: () => undefined,
    }),
  };

  return { executor, saved, auditEvents };
}

describe('@synclab/api Phase 23 network routes', () => {
  let app: FastifyInstance | undefined;
  afterEach(async () => {
    if (app) {
      await app.close();
      app = undefined;
    }
  });

  it('enforces auth, conceals non-member workspaces/projects with 404, serves presets, and stays honest when DB absent', async () => {
    const gov = new InMemoryGovernanceRepository();
    const ws = await gov.createWorkspace(USERS.alice.token, {
      name: 'Network Lab',
      slug: 'network-lab',
      description: null,
      type: 'team',
      actorId: USERS.alice.id,
      requestId: '00000000-0000-4000-8000-000000000231',
    });
    const proj = await gov.createProject(USERS.alice.token, {
      workspaceId: ws.id,
      name: 'Inventory Sync',
      slug: 'inventory-sync',
      description: null,
      createdBy: USERS.alice.id,
      requestId: '00000000-0000-4000-8000-000000000232',
    });

    app = await buildApp(config, {
      tokenVerifier: createVerifier(),
      governanceRepository: gov,
      networkDb: null,
    });

    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/v1/projects/${proj.id}/network/presets?workspaceId=${ws.id}`,
        })
      ).statusCode,
    ).toBe(401);

    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/v1/projects/${proj.id}/network/presets?workspaceId=${ws.id}`,
          headers: { authorization: `Bearer ${USERS.carol.token}` },
        })
      ).statusCode,
    ).toBe(404);

    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/v1/projects/${OTHER_PROJECT_ID}/network/presets?workspaceId=${ws.id}`,
          headers: { authorization: `Bearer ${USERS.alice.token}` },
        })
      ).statusCode,
    ).toBe(404);

    const presets = await app.inject({
      method: 'GET',
      url: `/v1/projects/${proj.id}/network/presets?workspaceId=${ws.id}`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
    });
    expect(presets.statusCode).toBe(200);
    expect(presets.json().presets.length).toBe(5);

    const policies = await app.inject({
      method: 'GET',
      url: `/v1/projects/${proj.id}/network/policies?workspaceId=${ws.id}`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
    });
    expect(policies.statusCode).toBe(200);
    expect(policies.json().storageStatus).toBe('not_enabled_live');
  });

  it('persists policies atomically, enforces revision conflict (409), rejects foreign devices (404), logs audit, and executes emergency disable-all', async () => {
    const gov = new InMemoryGovernanceRepository();
    const ws = await gov.createWorkspace(USERS.alice.token, {
      name: 'Network Lab Live',
      slug: 'network-lab-live',
      description: null,
      type: 'team',
      actorId: USERS.alice.id,
      requestId: '00000000-0000-4000-8000-000000000241',
    });
    const proj = await gov.createProject(USERS.alice.token, {
      workspaceId: ws.id,
      name: 'Inventory Live',
      slug: 'inventory-live',
      description: null,
      createdBy: USERS.alice.id,
      requestId: '00000000-0000-4000-8000-000000000242',
    });
    const fakeDb = createFakeNetworkDb();

    app = await buildApp(config, {
      tokenVerifier: createVerifier(),
      governanceRepository: gov,
      networkDb: fakeDb.executor,
    });

    // Reject foreign device not in project
    const foreign = await app.inject({
      method: 'PUT',
      url: `/v1/projects/${proj.id}/network/policies/00000000-0000-4000-8000-000000000fff`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: {
        workspaceId: ws.id,
        name: 'Unstable Connection',
        enabled: true,
        blackout: false,
        seed: 'seed-1',
        outbound: SAMPLE_DIR,
        inbound: SAMPLE_DIR,
        timeoutMs: 5000,
        clockOffsetMs: 0,
      },
    });
    expect(foreign.statusCode).toBe(404);

    // Save new policy -> rev 1 + audit event
    const createRes = await app.inject({
      method: 'PUT',
      url: `/v1/projects/${proj.id}/network/policies/${DEVICE_ID}`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: {
        workspaceId: ws.id,
        name: 'Unstable Connection',
        enabled: true,
        blackout: false,
        seed: 'seed-1',
        outbound: SAMPLE_DIR,
        inbound: SAMPLE_DIR,
        timeoutMs: 5000,
        clockOffsetMs: 0,
      },
    });
    expect(createRes.statusCode).toBe(200);
    expect(createRes.json().policy.revision).toBe(1);
    expect(fakeDb.auditEvents[0]?.action).toBe('network.policy.created');

    // Update with matching expectedRevision -> rev 2
    const updateRes = await app.inject({
      method: 'PUT',
      url: `/v1/projects/${proj.id}/network/policies/${DEVICE_ID}`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: {
        workspaceId: ws.id,
        name: 'High Latency',
        enabled: true,
        blackout: false,
        seed: 'seed-2',
        outbound: { ...SAMPLE_DIR, baseLatencyMs: 900 },
        inbound: SAMPLE_DIR,
        timeoutMs: 10000,
        clockOffsetMs: 0,
        expectedRevision: 1,
      },
    });
    expect(updateRes.statusCode).toBe(200);
    expect(updateRes.json().policy.revision).toBe(2);

    // Stale expectedRevision -> 409 POLICY_REVISION_CONFLICT
    const conflictRes = await app.inject({
      method: 'PUT',
      url: `/v1/projects/${proj.id}/network/policies/${DEVICE_ID}`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: {
        workspaceId: ws.id,
        name: 'Stale Write',
        enabled: true,
        blackout: false,
        seed: 'seed-stale',
        outbound: SAMPLE_DIR,
        inbound: SAMPLE_DIR,
        timeoutMs: 5000,
        clockOffsetMs: 0,
        expectedRevision: 1,
      },
    });
    expect(conflictRes.statusCode).toBe(409);
    expect(conflictRes.json().error.code).toBe('POLICY_REVISION_CONFLICT');

    // Project-scoped emergency disable-all
    const disableAll = await app.inject({
      method: 'POST',
      url: `/v1/projects/${proj.id}/network/policies/disable-all`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: { workspaceId: ws.id },
    });
    expect(disableAll.statusCode).toBe(200);
    expect(disableAll.json().disabledCount).toBe(1);
    expect(fakeDb.auditEvents.some((e) => e.action === 'network.policy.emergency_disable')).toBe(
      true,
    );
  });
});
