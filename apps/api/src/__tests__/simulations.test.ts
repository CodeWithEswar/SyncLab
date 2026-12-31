import { afterEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../app.js';
import { loadApiConfig } from '../env.js';
import type { TokenVerifier } from '../modules/auth/authentication/token-verifier.js';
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
    token: 'alice-sim-token-12345678',
    id: '00000000-0000-4000-8000-000000000aa1',
    email: 'alice@example.test',
    name: 'Alice Owner',
  },
  carol: {
    token: 'carol-sim-token-12345678',
    id: '00000000-0000-4000-8000-000000000cc3',
    email: 'carol@example.test',
    name: 'Carol Outsider',
  },
} as const;

const SESSION_ID = '00000000-0000-4000-8000-000000000f50';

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

describe('@synclab/api centralized simulation persistence routes', () => {
  let app: FastifyInstance | undefined;
  afterEach(async () => {
    if (app) {
      await app.close();
      app = undefined;
    }
  });

  it('enforces auth, 404 cross-tenant concealment, optimistic concurrency 409, and idempotent checkpoints', async () => {
    const gov = new InMemoryGovernanceRepository();
    const ws = await gov.createWorkspace(USERS.alice.token, {
      name: 'Sim Lab',
      slug: 'sim-lab',
      description: null,
      type: 'team',
      actorId: USERS.alice.id,
      requestId: '00000000-0000-4000-8000-000000000501',
    });
    const project = await gov.createProject(USERS.alice.token, {
      workspaceId: ws.id,
      name: 'Offline Queue Lab',
      slug: 'offline-queue-lab',
      description: null,
      createdBy: USERS.alice.id,
      requestId: '00000000-0000-4000-8000-000000000502',
    });

    const fakeDb = {
      query: async <T = Record<string, unknown>>(text: string, values?: readonly unknown[]) => {
        if (text.startsWith('INSERT INTO public.simulation_sessions')) {
          return {
            rows: [
              {
                id: SESSION_ID,
                workspace_id: values?.[0],
                project_id: values?.[1],
                studio_id: values?.[2],
                name: values?.[3],
                description: values?.[4],
                scenario_id: values?.[5],
                persistence_mode: 'cloud',
                status: values?.[6],
                engine_version: values?.[7],
                state_schema_version: values?.[8],
                revision: 1,
                config: {},
                latest_checkpoint_seq: values?.[10],
                created_by: USERS.alice.id,
                updated_by: USERS.alice.id,
                created_at: new Date('2026-12-31T10:00:00.000Z'),
                updated_at: new Date('2026-12-31T10:00:00.000Z'),
                archived_at: null,
              },
            ] as unknown as readonly T[],
            rowCount: 1,
          };
        }
        if (
          text.startsWith('UPDATE public.simulation_sessions') &&
          text.includes('revision = $10')
        ) {
          // Simulate optimistic concurrency mismatch when expectedRevision != 1
          if (values?.[9] !== 1) return { rows: [] as readonly T[], rowCount: 0 };
          return {
            rows: [
              {
                id: SESSION_ID,
                workspace_id: values?.[0],
                project_id: values?.[1],
                studio_id: 'queue-studio',
                name: values?.[3] ?? 'Lease Lab',
                description: null,
                scenario_id: 'lease-expiration',
                persistence_mode: 'cloud',
                status: 'paused',
                engine_version: '1.0.0',
                state_schema_version: 1,
                revision: 2,
                config: {},
                latest_checkpoint_seq: 1,
                created_by: USERS.alice.id,
                updated_by: USERS.alice.id,
                created_at: new Date('2026-12-31T10:00:00.000Z'),
                updated_at: new Date('2026-12-31T10:01:00.000Z'),
                archived_at: null,
              },
            ] as unknown as readonly T[],
            rowCount: 1,
          };
        }
        if (text.startsWith('SELECT id FROM public.simulation_sessions')) {
          return { rows: [{ id: SESSION_ID }] as unknown as readonly T[], rowCount: 1 };
        }
        if (text.startsWith('INSERT INTO public.simulation_checkpoints')) {
          return { rows: [] as readonly T[], rowCount: 0 };
        }
        return { rows: [] as readonly T[], rowCount: 0 };
      },
    };

    app = await buildApp(config, {
      tokenVerifier: createVerifier(),
      governanceRepository: gov,
      simulationsDb: fakeDb,
    });

    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/v1/projects/${project.id}/simulations?workspaceId=${ws.id}`,
        })
      ).statusCode,
    ).toBe(401);

    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/v1/projects/${project.id}/simulations?workspaceId=${ws.id}`,
          headers: { authorization: `Bearer ${USERS.carol.token}` },
        })
      ).statusCode,
    ).toBe(404);

    const created = await app.inject({
      method: 'POST',
      url: `/v1/projects/${project.id}/simulations`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: {
        workspaceId: ws.id,
        studioId: 'queue-studio',
        name: 'Lease Lab',
        scenarioId: 'lease-expiration',
        initialCheckpoint: {
          sequenceNumber: 1,
          simulationClockIso: '2026-12-31T10:00:00.000Z',
          engineVersion: '1.0.0',
          stateSchemaVersion: 1,
          checksum: 'a'.repeat(64),
          statePayload: { operations: [] },
        },
      },
    });
    expect(created.statusCode).toBe(201);
    expect(created.json().session.persistenceMode).toBe('cloud');

    // Optimistic concurrency rejection
    const stale = await app.inject({
      method: 'PATCH',
      url: `/v1/projects/${project.id}/simulations/${SESSION_ID}`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: { workspaceId: ws.id, expectedRevision: 99, name: 'Stale write' },
    });
    expect(stale.statusCode).toBe(409);

    // Duplicate checkpoint sequence returns 200 deduplicated
    const dupCp = await app.inject({
      method: 'POST',
      url: `/v1/projects/${project.id}/simulations/${SESSION_ID}/checkpoints`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: {
        workspaceId: ws.id,
        checkpoint: {
          sequenceNumber: 1,
          simulationClockIso: '2026-12-31T10:00:00.000Z',
          engineVersion: '1.0.0',
          stateSchemaVersion: 1,
          checksum: 'a'.repeat(64),
          statePayload: { operations: [] },
        },
      },
    });
    expect(dupCp.statusCode).toBe(200);
    expect(dupCp.json().deduplicated).toBe(true);
  });
});
