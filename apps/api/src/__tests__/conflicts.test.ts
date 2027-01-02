import { afterEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../app.js';
import { loadApiConfig } from '../env.js';
import type { TokenVerifier } from '../modules/auth/authentication/token-verifier.js';
import type { ConflictDbExecutor } from '../modules/conflicts/routes.js';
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
    token: 'alice-conflict-token-12345678',
    id: '00000000-0000-4000-8000-000000000aa1',
    email: 'alice@example.test',
    name: 'Alice Owner',
  },
  carol: {
    token: 'carol-conflict-token-12345678',
    id: '00000000-0000-4000-8000-000000000cc3',
    email: 'carol@example.test',
    name: 'Carol Outsider',
  },
} as const;

const CONFLICT_ID = '00000000-0000-4000-8000-000000000cf1';
const COLLECTION_ID = '00000000-0000-4000-8000-0000000000c1';
const RECORD_ID = '00000000-0000-4000-8000-0000000000d1';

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

interface FakeConflictState {
  conflicts: Record<string, unknown>[];
  records: Record<string, unknown>[];
  operations: Record<string, unknown>[];
  changeLog: Record<string, unknown>[];
  seq: number;
}

function createFakeConflictDb(initial: FakeConflictState): {
  db: ConflictDbExecutor;
  getState: () => FakeConflictState;
  rollbacks: () => number;
} {
  let state = structuredClone(initial);
  let rollbackCount = 0;

  const runQuery = async <T = Record<string, unknown>>(
    target: FakeConflictState,
    rawSql: string,
    values: readonly unknown[] = [],
  ): Promise<{ rows: readonly T[]; rowCount: number | null }> => {
    const sql = rawSql.replace(/\s+/g, ' ').trim().toLowerCase();

    if (sql.includes('count(*)::text as total')) {
      const [wsId, projId] = values;
      const scoped = target.conflicts.filter(
        (c) => c['workspace_id'] === wsId && c['project_id'] === projId,
      );
      return {
        rows: [
          {
            total: String(scoped.length),
            open: String(scoped.filter((c) => c['status'] === 'open').length),
            resolved: String(scoped.filter((c) => c['status'] === 'resolved').length),
            dismissed: String(scoped.filter((c) => c['status'] === 'dismissed').length),
          } as unknown as T,
        ],
        rowCount: 1,
      };
    }

    if (sql.includes('from public.sync_conflicts c')) {
      const [wsId, projId] = values;
      const rows = target.conflicts
        .filter((c) => c['workspace_id'] === wsId && c['project_id'] === projId)
        .filter((c) => (sql.includes('and c.status =') ? c['status'] === values[2] : true))
        .map((c) => ({ ...c, collection_name: 'Tasks', collection_slug: 'tasks', device_name: 'Field Tablet' }));
      return { rows: rows as unknown as T[], rowCount: rows.length };
    }

    if (sql.includes('from public.sync_conflicts where workspace_id = $1 and project_id = $2 and id = $3 for update')) {
      const [wsId, projId, id] = values;
      const rows = target.conflicts.filter(
        (c) => c['workspace_id'] === wsId && c['project_id'] === projId && c['id'] === id,
      );
      return { rows: rows as unknown as T[], rowCount: rows.length };
    }

    if (sql.startsWith('update public.records')) {
      const [wsId, projId, colId, recId, payloadJson] = values;
      const rec = target.records.find(
        (r) =>
          r['workspace_id'] === wsId &&
          r['project_id'] === projId &&
          r['collection_id'] === colId &&
          r['id'] === recId,
      );
      if (!rec) return { rows: [], rowCount: 0 };
      rec['payload'] = JSON.parse(String(payloadJson));
      rec['revision'] = Number(rec['revision']) + 1;
      return {
        rows: [
          {
            revision: String(rec['revision']),
            schema_version: Number(rec['schema_version']),
          } as unknown as T,
        ],
        rowCount: 1,
      };
    }

    if (sql.includes('private.next_project_change_sequence')) {
      target.seq += 1;
      return { rows: [{ seq: String(target.seq) } as unknown as T], rowCount: 1 };
    }

    if (sql.startsWith('insert into public.change_log')) {
      target.changeLog.push({
        workspace_id: values[0],
        project_id: values[1],
        sequence: String(values[2]),
        collection_id: values[3],
        record_id: values[4],
        operation_id: values[5],
        record_revision: Number(values[6]),
        payload: JSON.parse(String(values[7])),
        schema_version: Number(values[8]),
      });
      return { rows: [], rowCount: 1 };
    }

    if (sql.startsWith('update public.sync_operations')) {
      const [wsId, projId, opId, status, resultRev] = values;
      const op = target.operations.find(
        (o) =>
          o['workspace_id'] === wsId &&
          o['project_id'] === projId &&
          o['operation_id'] === opId,
      );
      if (op) {
        op['status'] = status;
        if (resultRev !== null && resultRev !== undefined) {
          op['result_revision'] = Number(resultRev);
        }
      }
      return { rows: [], rowCount: op ? 1 : 0 };
    }

    if (sql.startsWith('update public.sync_conflicts')) {
      const [wsId, projId, id, status, strategy, userId] = values;
      const c = target.conflicts.find(
        (x) => x['workspace_id'] === wsId && x['project_id'] === projId && x['id'] === id,
      );
      if (!c) return { rows: [], rowCount: 0 };
      c['status'] = status;
      c['resolution_strategy'] = strategy;
      c['resolved_by'] = userId;
      c['resolved_at'] = new Date();
      return { rows: [c as unknown as T], rowCount: 1 };
    }

    throw new Error(`Unhandled fake SQL: ${rawSql}`);
  };

  const db: ConflictDbExecutor = {
    query: (text, values) => runQuery(state, text, values),
    connect: async () => {
      let txSnapshot: FakeConflictState | null = null;
      let working: FakeConflictState = state;
      return {
        query: async <T = Record<string, unknown>>(text: string, values?: readonly unknown[]) => {
          const lower = text.trim().toLowerCase();
          if (lower.startsWith('begin')) {
            txSnapshot = structuredClone(state);
            working = txSnapshot;
            return { rows: [], rowCount: 0 };
          }
          if (lower.startsWith('commit')) {
            if (txSnapshot) {
              state = working;
              txSnapshot = null;
            }
            return { rows: [], rowCount: 0 };
          }
          if (lower.startsWith('rollback')) {
            if (txSnapshot) {
              rollbackCount += 1;
              txSnapshot = null;
              working = state;
            }
            return { rows: [], rowCount: 0 };
          }
          return runQuery<T>(working, text, values);
        },
        release: () => undefined,
      };
    },
  };

  return { db, getState: () => state, rollbacks: () => rollbackCount };
}

describe('@synclab/api Phase 26 conflict inspection & resolution routes', () => {
  let app: FastifyInstance | undefined;
  afterEach(async () => {
    if (app) {
      await app.close();
      app = undefined;
    }
  });

  it('enforces auth, tenant & project isolation, runs read-only comparison & bulk preview, and returns honest 503 without DB', async () => {
    const gov = new InMemoryGovernanceRepository();
    const ws = await gov.createWorkspace(USERS.alice.token, {
      name: 'Conflict Lab',
      slug: 'conflict-lab',
      description: null,
      type: 'team',
      actorId: USERS.alice.id,
      requestId: '00000000-0000-4000-8000-000000000261',
    });
    const proj = await gov.createProject(USERS.alice.token, {
      workspaceId: ws.id,
      name: 'Conflict Project',
      slug: 'conflict-project',
      description: null,
      createdBy: USERS.alice.id,
      requestId: '00000000-0000-4000-8000-000000000262',
    });
    const foreignProjectId = '00000000-0000-4000-8000-0000000000ff';

    app = await buildApp(config, {
      tokenVerifier: createVerifier(),
      governanceRepository: gov,
      conflictsDb: null,
    });

    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/v1/projects/${proj.id}/conflicts?workspaceId=${ws.id}`,
        })
      ).statusCode,
    ).toBe(401);

    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/v1/projects/${proj.id}/conflicts?workspaceId=${ws.id}`,
          headers: { authorization: `Bearer ${USERS.carol.token}` },
        })
      ).statusCode,
    ).toBe(404);

    // Cross-project mismatch must be concealed with 404.
    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/v1/projects/${foreignProjectId}/conflicts?workspaceId=${ws.id}`,
          headers: { authorization: `Bearer ${USERS.alice.token}` },
        })
      ).statusCode,
    ).toBe(404);

    const cmp = await app.inject({
      method: 'POST',
      url: `/v1/projects/${proj.id}/conflicts/compare`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: {
        workspaceId: ws.id,
        conflictId: 'CF-0082',
        base: { status: 'available', revision: 'v11', payload: { status: 'Pending' } },
        local: { status: 'available', revision: 'v12-l', payload: { status: 'In progress' } },
        remote: { status: 'available', revision: 'v12', payload: { status: 'Completed' } },
        currentAuthoritativeRevision: 'v12',
      },
    });
    expect(cmp.statusCode).toBe(200);
    expect(cmp.json().requiresManualDecision).toBe(true);

    const bulk = await app.inject({
      method: 'POST',
      url: `/v1/projects/${proj.id}/conflicts/bulk/preview`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: {
        workspaceId: ws.id,
        candidates: [
          {
            conflictId: 'c1',
            recordId: 'r1',
            domainType: 'tasks',
            expectedRevision: 'v2',
            currentRevision: 'v2',
            completeness: 'complete',
            authorized: true,
            requiresManualDecision: false,
          },
        ],
      },
    });
    expect(bulk.statusCode).toBe(200);
    expect(bulk.json().eligibleCount).toBe(1);

    const exec = await app.inject({
      method: 'POST',
      url: `/v1/projects/${proj.id}/conflicts/bulk/execute`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: { workspaceId: ws.id },
    });
    expect(exec.statusCode).toBe(503);
  });

  it('lists live conflicts with counts, rejects stale previews with 409 rollback, resolves atomically, and blocks duplicate resolves', async () => {
    const gov = new InMemoryGovernanceRepository();
    const ws = await gov.createWorkspace(USERS.alice.token, {
      name: 'Live Conflict WS',
      slug: 'live-conflict-ws',
      description: null,
      type: 'team',
      actorId: USERS.alice.id,
      requestId: '00000000-0000-4000-8000-000000000271',
    });
    const proj = await gov.createProject(USERS.alice.token, {
      workspaceId: ws.id,
      name: 'Live Conflict Project',
      slug: 'live-conflict-project',
      description: null,
      createdBy: USERS.alice.id,
      requestId: '00000000-0000-4000-8000-000000000272',
    });

    const fake = createFakeConflictDb({
      seq: 5,
      records: [
        {
          id: RECORD_ID,
          workspace_id: ws.id,
          project_id: proj.id,
          collection_id: COLLECTION_ID,
          payload: { title: 'Prepare report', status: 'Completed' },
          revision: 12,
          schema_version: 1,
        },
      ],
      conflicts: [
        {
          id: CONFLICT_ID,
          workspace_id: ws.id,
          project_id: proj.id,
          collection_id: COLLECTION_ID,
          record_id: RECORD_ID,
          operation_id: '00000000-0000-4000-8000-0000000000e1',
          device_id: null,
          conflict_type: 'concurrent_update',
          base_revision: 11,
          server_revision: 12,
          base_payload: { title: 'Prepare report', status: 'Pending' },
          local_payload: { title: 'Prepare report', status: 'In progress' },
          remote_payload: { title: 'Prepare report', status: 'Completed' },
          status: 'open',
          resolution_strategy: null,
          resolved_by: null,
          created_at: new Date(),
          resolved_at: null,
        },
      ],
      operations: [
        {
          workspace_id: ws.id,
          project_id: proj.id,
          operation_id: '00000000-0000-4000-8000-0000000000e1',
          status: 'conflicted',
          result_revision: null,
        },
      ],
      changeLog: [],
    });

    app = await buildApp(config, {
      tokenVerifier: createVerifier(),
      governanceRepository: gov,
      conflictsDb: fake.db,
    });
    const headers = { authorization: `Bearer ${USERS.alice.token}` };

    const listRes = await app.inject({
      method: 'GET',
      url: `/v1/projects/${proj.id}/conflicts?workspaceId=${ws.id}&status=open`,
      headers,
    });
    expect(listRes.statusCode).toBe(200);
    expect(listRes.json().storageStatus).toBe('live');
    expect(listRes.json().counts).toEqual({ total: 1, open: 1, resolved: 0, dismissed: 0 });
    expect(listRes.json().conflicts.length).toBe(1);

    // Stale preview revision rejected with 409 rollback
    const stale = await app.inject({
      method: 'POST',
      url: `/v1/projects/${proj.id}/conflicts/${CONFLICT_ID}/resolve`,
      headers,
      payload: {
        workspaceId: ws.id,
        status: 'resolved',
        strategy: 'manual',
        expectedServerRevision: 10,
        resolvedPayload: { title: 'Prepare report', status: 'In progress' },
      },
    });
    expect(stale.statusCode).toBe(409);
    expect(fake.rollbacks()).toBe(1);

    // Valid atomic resolution updates record, appends change_log, resolves conflict
    const resolved = await app.inject({
      method: 'POST',
      url: `/v1/projects/${proj.id}/conflicts/${CONFLICT_ID}/resolve`,
      headers,
      payload: {
        workspaceId: ws.id,
        status: 'resolved',
        strategy: 'manual',
        expectedServerRevision: 12,
        resolvedPayload: { title: 'Prepare report', status: 'In progress' },
      },
    });
    expect(resolved.statusCode).toBe(200);
    expect(resolved.json().appliedRevision).toBe(13);
    expect(resolved.json().changeLogSequence).toBe('6');
    expect(fake.getState().changeLog.length).toBe(1);
    expect(fake.getState().records[0]?.['revision']).toBe(13);
    expect(fake.getState().operations[0]?.['status']).toBe('applied');
    expect(fake.getState().operations[0]?.['result_revision']).toBe(13);

    // Duplicate/concurrent resolve blocked with 409
    const dup = await app.inject({
      method: 'POST',
      url: `/v1/projects/${proj.id}/conflicts/${CONFLICT_ID}/resolve`,
      headers,
      payload: {
        workspaceId: ws.id,
        status: 'resolved',
        strategy: 'server_wins',
        expectedServerRevision: 12,
      },
    });
    expect(dup.statusCode).toBe(409);
    expect(fake.rollbacks()).toBe(2);
  });
});
