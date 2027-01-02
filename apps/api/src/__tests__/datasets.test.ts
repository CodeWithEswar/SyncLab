import { randomUUID } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../app.js';
import { loadApiConfig } from '../env.js';
import type { TokenVerifier } from '../modules/auth/authentication/token-verifier.js';
import type { DatasetDbExecutor } from '../modules/datasets/routes.js';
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
    token: 'alice-dataset-token-12345678',
    id: '00000000-0000-4000-8000-000000000aa1',
    email: 'alice@example.test',
    name: 'Alice Owner',
  },
  carol: {
    token: 'carol-dataset-token-12345678',
    id: '00000000-0000-4000-8000-000000000cc3',
    email: 'carol@example.test',
    name: 'Carol Outsider',
  },
} as const;

const COLLECTION_ID = '00000000-0000-4000-8000-0000000000c1';
const FOREIGN_COLLECTION_ID = '00000000-0000-4000-8000-0000000000c9';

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

interface FakeState {
  collections: { id: string; workspace_id: string; project_id: string; name: string; slug: string }[];
  generationRuns: Record<string, unknown>[];
  importJobs: Record<string, unknown>[];
  inventoryMovements: Record<string, unknown>[];
  ledgerAccounts: Record<string, unknown>[];
  journalTransactions: Record<string, unknown>[];
  journalEntries: Record<string, unknown>[];
}

function createFakeDatasetDb(initialCollections: FakeState['collections']): {
  db: DatasetDbExecutor;
  state: FakeState;
  rollbacks: () => number;
} {
  let state: FakeState = {
    collections: [...initialCollections],
    generationRuns: [],
    importJobs: [],
    inventoryMovements: [],
    ledgerAccounts: [],
    journalTransactions: [],
    journalEntries: [],
  };
  let rollbackCount = 0;

  const cloneState = (s: FakeState): FakeState => structuredClone(s);

  const runQuery = async <T = Record<string, unknown>>(
    target: FakeState,
    rawSql: string,
    values: readonly unknown[] = [],
  ): Promise<{ rows: readonly T[]; rowCount: number | null }> => {
    const sql = rawSql.replace(/\s+/g, ' ').trim().toLowerCase();

    if (sql.startsWith('begin') || sql.startsWith('commit') || sql.startsWith('rollback') || sql.startsWith('set local') || sql.includes('pg_advisory_xact_lock')) {
      return { rows: [], rowCount: 0 };
    }

    if (sql.startsWith('select id from public.collections')) {
      const [wsId, projId, colId] = values;
      const found = target.collections.filter(
        (c) => c.workspace_id === wsId && c.project_id === projId && c.id === colId,
      );
      return { rows: found as unknown as T[], rowCount: found.length };
    }

    if (sql.includes('from public.dataset_generation_runs r')) {
      const [wsId, projId] = values;
      const rows = target.generationRuns
        .filter((r) => r['workspace_id'] === wsId && r['project_id'] === projId)
        .map((r) => {
          const col = target.collections.find((c) => c.id === r['collection_id']);
          return { ...r, collection_name: col?.name ?? null, collection_slug: col?.slug ?? null };
        });
      return { rows: rows as unknown as T[], rowCount: rows.length };
    }

    if (sql.includes('from public.dataset_import_jobs j')) {
      const [wsId, projId] = values;
      const rows = target.importJobs
        .filter((r) => r['workspace_id'] === wsId && r['project_id'] === projId)
        .map((r) => {
          const col = target.collections.find((c) => c.id === r['collection_id']);
          return { ...r, collection_name: col?.name ?? null, collection_slug: col?.slug ?? null };
        });
      return { rows: rows as unknown as T[], rowCount: rows.length };
    }

    if (sql.startsWith('insert into public.dataset_generation_runs')) {
      const row = {
        run_id: randomUUID(),
        workspace_id: values[0],
        project_id: values[1],
        collection_id: values[2],
        generator_id: values[3],
        generator_version: values[4],
        seed: values[5],
        schema_version: values[6],
        config_fingerprint: values[7],
        requested_count: values[8],
        actual_count: values[9],
        created_at: new Date(),
      };
      target.generationRuns.unshift(row);
      return { rows: [row as unknown as T], rowCount: 1 };
    }

    if (sql.startsWith('insert into public.dataset_import_jobs')) {
      const now = new Date();
      const row = {
        job_id: randomUUID(),
        workspace_id: values[0],
        project_id: values[1],
        collection_id: values[2],
        atomicity_mode: values[3],
        duplicate_policy: values[4],
        lifecycle: values[5],
        total_items: values[6],
        committed_count: values[7],
        rejected_count: values[8],
        created_at: now,
        updated_at: now,
      };
      target.importJobs.unshift(row);
      return { rows: [row as unknown as T], rowCount: 1 };
    }

    if (sql.includes('from public.inventory_movements where workspace_id = $1 and project_id = $2 and operation_id = $3')) {
      const [wsId, projId, opId] = values;
      const rows = target.inventoryMovements.filter(
        (m) => m['workspace_id'] === wsId && m['project_id'] === projId && m['operation_id'] === opId,
      );
      return { rows: rows as unknown as T[], rowCount: rows.length };
    }

    if (sql.includes('select coalesce(sum(quantity_delta), 0)::bigint as on_hand')) {
      const [wsId, projId, productId, whId] = values;
      const sum = target.inventoryMovements
        .filter(
          (m) =>
            m['workspace_id'] === wsId &&
            m['project_id'] === projId &&
            m['product_id'] === productId &&
            m['warehouse_id'] === whId,
        )
        .reduce((acc, m) => acc + BigInt(String(m['quantity_delta'])), 0n);
      return { rows: [{ on_hand: sum.toString() } as unknown as T], rowCount: 1 };
    }

    if (sql.startsWith('insert into public.inventory_movements')) {
      const row = {
        movement_id: randomUUID(),
        workspace_id: values[0],
        project_id: values[1],
        operation_id: values[2],
        command_type: values[3],
        product_id: values[4],
        warehouse_id: values[5],
        quantity_delta: values[6],
        transfer_group_id: values[7],
        reverses_movement_id: null,
        reason: values[8],
        created_at: new Date(),
      };
      target.inventoryMovements.push(row);
      return { rows: [row as unknown as T], rowCount: 1 };
    }

    if (sql.includes('select product_id, warehouse_id, sum(quantity_delta)::bigint as on_hand')) {
      const [wsId, projId] = values;
      const map = new Map<string, { product_id: string; warehouse_id: string; on_hand: bigint }>();
      for (const m of target.inventoryMovements) {
        if (m['workspace_id'] !== wsId || m['project_id'] !== projId) continue;
        const key = `${String(m['product_id'])}::${String(m['warehouse_id'])}`;
        const cur = map.get(key) ?? {
          product_id: String(m['product_id']),
          warehouse_id: String(m['warehouse_id']),
          on_hand: 0n,
        };
        cur.on_hand += BigInt(String(m['quantity_delta']));
        map.set(key, cur);
      }
      const rows = [...map.values()].map((r) => ({ ...r, on_hand: r.on_hand.toString() }));
      return { rows: rows as unknown as T[], rowCount: rows.length };
    }

    if (sql.includes('from public.inventory_movements where workspace_id = $1 and project_id = $2 order by')) {
      const [wsId, projId] = values;
      const rows = target.inventoryMovements.filter(
        (m) => m['workspace_id'] === wsId && m['project_id'] === projId,
      );
      return { rows: rows as unknown as T[], rowCount: rows.length };
    }

    if (sql.includes('select count(*)::text as neg_count')) {
      const [wsId, projId] = values;
      const map = new Map<string, bigint>();
      for (const m of target.inventoryMovements) {
        if (m['workspace_id'] !== wsId || m['project_id'] !== projId) continue;
        const key = `${String(m['product_id'])}::${String(m['warehouse_id'])}`;
        map.set(key, (map.get(key) ?? 0n) + BigInt(String(m['quantity_delta'])));
      }
      const neg = [...map.values()].filter((v) => v < 0n).length;
      return { rows: [{ neg_count: String(neg) } as unknown as T], rowCount: 1 };
    }

    if (sql.includes('from public.journal_transactions where workspace_id = $1 and project_id = $2 and operation_id = $3')) {
      const [wsId, projId, opId] = values;
      const rows = target.journalTransactions.filter(
        (t) => t['workspace_id'] === wsId && t['project_id'] === projId && t['operation_id'] === opId,
      );
      return { rows: rows as unknown as T[], rowCount: rows.length };
    }

    if (sql.startsWith('insert into public.ledger_accounts')) {
      const [wsId, projId, code, name, currency, kind, allowNeg] = values;
      const exists = target.ledgerAccounts.some(
        (a) => a['workspace_id'] === wsId && a['project_id'] === projId && a['account_code'] === code,
      );
      if (!exists) {
        target.ledgerAccounts.push({
          account_id: randomUUID(),
          workspace_id: wsId,
          project_id: projId,
          account_code: code,
          name,
          currency,
          kind,
          allow_negative_balance: allowNeg,
          balance_minor: '0',
        });
      }
      return { rows: [], rowCount: exists ? 0 : 1 };
    }

    if (sql.includes('from public.ledger_accounts where workspace_id = $1 and project_id = $2 and account_code = $3 for update')) {
      const [wsId, projId, code] = values;
      const rows = target.ledgerAccounts.filter(
        (a) => a['workspace_id'] === wsId && a['project_id'] === projId && a['account_code'] === code,
      );
      return { rows: rows as unknown as T[], rowCount: rows.length };
    }

    if (sql.startsWith('update public.ledger_accounts set balance_minor')) {
      const [wsId, projId, acctId, nextBal] = values;
      const acct = target.ledgerAccounts.find(
        (a) => a['workspace_id'] === wsId && a['project_id'] === projId && a['account_id'] === acctId,
      );
      if (acct) acct['balance_minor'] = String(nextBal);
      return { rows: [], rowCount: acct ? 1 : 0 };
    }

    if (sql.startsWith('insert into public.journal_transactions')) {
      const row = {
        transaction_id: randomUUID(),
        workspace_id: values[0],
        project_id: values[1],
        operation_id: values[2],
        currency: values[3],
        description: values[4],
        status: 'posted',
        reverses_transaction_id: null,
        posted_at: new Date(),
      };
      target.journalTransactions.push(row);
      return { rows: [row as unknown as T], rowCount: 1 };
    }

    if (sql.startsWith('insert into public.journal_entries')) {
      const row = {
        entry_id: randomUUID(),
        transaction_id: values[0],
        workspace_id: values[1],
        project_id: values[2],
        account_id: values[3],
        direction: values[4],
        amount_minor: String(values[5]),
        created_at: new Date(),
      };
      target.journalEntries.push(row);
      return { rows: [row as unknown as T], rowCount: 1 };
    }

    if (sql.includes('from public.journal_transactions t join public.journal_entries e')) {
      const [wsId, projId] = values;
      const byCurrency = new Map<string, { currency: string; debits: bigint; credits: bigint }>();
      for (const tx of target.journalTransactions) {
        if (tx['workspace_id'] !== wsId || tx['project_id'] !== projId) continue;
        const cur = String(tx['currency']);
        const acc = byCurrency.get(cur) ?? { currency: cur, debits: 0n, credits: 0n };
        for (const e of target.journalEntries) {
          if (e['transaction_id'] !== tx['transaction_id']) continue;
          const amt = BigInt(String(e['amount_minor']));
          if (e['direction'] === 'debit') acc.debits += amt;
          else acc.credits += amt;
        }
        byCurrency.set(cur, acc);
      }
      const rows = [...byCurrency.values()].map((r) => ({
        currency: r.currency,
        debits: r.debits.toString(),
        credits: r.credits.toString(),
      }));
      return { rows: rows as unknown as T[], rowCount: rows.length };
    }

    if (sql.includes('from public.journal_transactions where workspace_id = $1 and project_id = $2 order by')) {
      const [wsId, projId] = values;
      const rows = target.journalTransactions.filter(
        (t) => t['workspace_id'] === wsId && t['project_id'] === projId,
      );
      return { rows: rows as unknown as T[], rowCount: rows.length };
    }

    if (sql.includes('from public.journal_entries e join public.ledger_accounts a')) {
      const [wsId, projId] = values;
      const rows = target.journalEntries
        .filter((e) => e['workspace_id'] === wsId && e['project_id'] === projId)
        .map((e) => {
          const acct = target.ledgerAccounts.find((a) => a['account_id'] === e['account_id']);
          return { ...e, account_code: acct?.['account_code'] ?? 'unknown' };
        });
      return { rows: rows as unknown as T[], rowCount: rows.length };
    }

    if (sql.includes('from public.ledger_accounts where workspace_id = $1 and project_id = $2 order by')) {
      const [wsId, projId] = values;
      const rows = target.ledgerAccounts.filter(
        (a) => a['workspace_id'] === wsId && a['project_id'] === projId,
      );
      return { rows: rows as unknown as T[], rowCount: rows.length };
    }

    throw new Error(`Unhandled fake SQL: ${rawSql}`);
  };

  const db: DatasetDbExecutor = {
    query: (text, values) => runQuery(state, text, values),
    connect: async () => {
      let txSnapshot: FakeState | null = null;
      let working: FakeState = state;
      return {
        query: async <T = Record<string, unknown>>(text: string, values?: readonly unknown[]) => {
          const lower = text.trim().toLowerCase();
          if (lower.startsWith('begin')) {
            txSnapshot = cloneState(state);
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

  return { db, get state() { return state; }, rollbacks: () => rollbackCount };
}

describe('@synclab/api Phase 25 dataset & transaction routes', () => {
  let app: FastifyInstance | undefined;
  afterEach(async () => {
    if (app) {
      await app.close();
      app = undefined;
    }
  });

  it('enforces auth, tenant & project isolation, validates CSV imports, and returns honest 503 without DB', async () => {
    const gov = new InMemoryGovernanceRepository();
    const ws = await gov.createWorkspace(USERS.alice.token, {
      name: 'Dataset Lab',
      slug: 'dataset-lab',
      description: null,
      type: 'team',
      actorId: USERS.alice.id,
      requestId: '00000000-0000-4000-8000-000000000251',
    });
    const proj = await gov.createProject(USERS.alice.token, {
      workspaceId: ws.id,
      name: 'Inventory Project',
      slug: 'inventory-project',
      description: null,
      createdBy: USERS.alice.id,
      requestId: '00000000-0000-4000-8000-000000000252',
    });
    const foreignProjectId = '00000000-0000-4000-8000-0000000000ff';

    app = await buildApp(config, {
      tokenVerifier: createVerifier(),
      governanceRepository: gov,
      datasetsDb: null,
    });

    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/v1/projects/${proj.id}/datasets/templates?workspaceId=${ws.id}`,
        })
      ).statusCode,
    ).toBe(401);

    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/v1/projects/${proj.id}/datasets/templates?workspaceId=${ws.id}`,
          headers: { authorization: `Bearer ${USERS.carol.token}` },
        })
      ).statusCode,
    ).toBe(404);

    // Cross-project mismatch must be concealed with 404.
    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/v1/projects/${foreignProjectId}/datasets/templates?workspaceId=${ws.id}`,
          headers: { authorization: `Bearer ${USERS.alice.token}` },
        })
      ).statusCode,
    ).toBe(404);

    const templates = await app.inject({
      method: 'GET',
      url: `/v1/projects/${proj.id}/datasets/templates?workspaceId=${ws.id}`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
    });
    expect(templates.statusCode).toBe(200);
    expect(templates.json().templates.length).toBe(7);

    const csvOk = await app.inject({
      method: 'POST',
      url: `/v1/projects/${proj.id}/imports/validate`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: { workspaceId: ws.id, csv: 'sku,name\nSKU-01,"Router, Pro"' },
    });
    expect(csvOk.statusCode).toBe(200);
    expect(csvOk.json().rowCount).toBe(1);

    const csvProto = await app.inject({
      method: 'POST',
      url: `/v1/projects/${proj.id}/imports/validate`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: { workspaceId: ws.id, csv: '__proto__,name\nx,y' },
    });
    expect(csvProto.statusCode).toBe(200);
    expect(csvProto.json().ok).toBe(false);

    const invariants = await app.inject({
      method: 'GET',
      url: `/v1/projects/${proj.id}/invariants?workspaceId=${ws.id}`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
    });
    expect(invariants.statusCode).toBe(200);
    expect(invariants.json().storageStatus).toBe('not_enabled_live');
    expect(invariants.json().supportedActions.length).toBe(11);

    const txMut = await app.inject({
      method: 'POST',
      url: `/v1/projects/${proj.id}/transactions`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: { workspaceId: ws.id },
    });
    expect(txMut.statusCode).toBe(503);
  });

  it('persists generation runs, import jobs, atomic inventory movements, and exact BigInt double-entry ledger with rollback & idempotency', async () => {
    const gov = new InMemoryGovernanceRepository();
    const ws = await gov.createWorkspace(USERS.alice.token, {
      name: 'Dataset Persistent Lab',
      slug: 'dataset-persistent-lab',
      description: null,
      type: 'team',
      actorId: USERS.alice.id,
      requestId: '00000000-0000-4000-8000-000000000261',
    });
    const proj = await gov.createProject(USERS.alice.token, {
      workspaceId: ws.id,
      name: 'Live Persistence Project',
      slug: 'live-persistence-project',
      description: null,
      createdBy: USERS.alice.id,
      requestId: '00000000-0000-4000-8000-000000000262',
    });

    const fake = createFakeDatasetDb([
      { id: COLLECTION_ID, workspace_id: ws.id, project_id: proj.id, name: 'Inventory', slug: 'inventory' },
    ]);
    app = await buildApp(config, {
      tokenVerifier: createVerifier(),
      governanceRepository: gov,
      datasetsDb: fake.db,
    });
    const headers = { authorization: `Bearer ${USERS.alice.token}` };

    // Reject foreign collectionId on generation run
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/v1/projects/${proj.id}/datasets/generation-runs`,
          headers,
          payload: {
            workspaceId: ws.id,
            collectionId: FOREIGN_COLLECTION_ID,
            generatorId: 'synthetic-inventory',
            generatorVersion: 1,
            seed: 'seed-1',
            schemaVersion: 1,
            configFingerprint: 'a'.repeat(64),
            requestedCount: 10,
            actualCount: 10,
          },
        })
      ).statusCode,
    ).toBe(404);

    // Record generation run & import job metadata
    const genRes = await app.inject({
      method: 'POST',
      url: `/v1/projects/${proj.id}/datasets/generation-runs`,
      headers,
      payload: {
        workspaceId: ws.id,
        collectionId: COLLECTION_ID,
        generatorId: 'synthetic-inventory',
        generatorVersion: 1,
        seed: 'synclab-2026',
        schemaVersion: 1,
        configFingerprint: 'b'.repeat(64),
        requestedCount: 100,
        actualCount: 100,
      },
    });
    expect(genRes.statusCode).toBe(201);

    const impRes = await app.inject({
      method: 'POST',
      url: `/v1/projects/${proj.id}/datasets/import-jobs`,
      headers,
      payload: {
        workspaceId: ws.id,
        collectionId: COLLECTION_ID,
        atomicityMode: 'per_record',
        duplicatePolicy: 'skip',
        lifecycle: 'committed',
        totalItems: 2,
        committedCount: 2,
        rejectedCount: 0,
      },
    });
    expect(impRes.statusCode).toBe(201);

    const runsList = await app.inject({
      method: 'GET',
      url: `/v1/projects/${proj.id}/datasets/runs?workspaceId=${ws.id}`,
      headers,
    });
    expect(runsList.statusCode).toBe(200);
    expect(runsList.json().storageStatus).toBe('live');
    expect(runsList.json().generationRuns.length).toBe(1);
    expect(runsList.json().importJobs.length).toBe(1);

    // Inventory: receive 100, sell 10, sell 20 -> 70, replay sell 10 -> 70, oversell 90 -> 409 rollback
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/v1/projects/${proj.id}/datasets/inventory/execute`,
          headers,
          payload: {
            workspaceId: ws.id,
            operationId: 'inv-open-1',
            commandType: 'inventory.receive',
            productId: 'SKU-SENSOR-01',
            warehouseId: 'wh_main',
            quantity: 100,
          },
        })
      ).statusCode,
    ).toBe(201);

    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/v1/projects/${proj.id}/datasets/inventory/execute`,
          headers,
          payload: {
            workspaceId: ws.id,
            operationId: 'inv-sell-1',
            commandType: 'inventory.sell',
            productId: 'SKU-SENSOR-01',
            warehouseId: 'wh_main',
            quantity: 10,
          },
        })
      ).statusCode,
    ).toBe(201);

    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/v1/projects/${proj.id}/datasets/inventory/execute`,
          headers,
          payload: {
            workspaceId: ws.id,
            operationId: 'inv-sell-2',
            commandType: 'inventory.sell',
            productId: 'SKU-SENSOR-01',
            warehouseId: 'wh_main',
            quantity: 20,
          },
        })
      ).statusCode,
    ).toBe(201);

    // Duplicate replay returns 200 duplicate without deducting twice
    const replay = await app.inject({
      method: 'POST',
      url: `/v1/projects/${proj.id}/datasets/inventory/execute`,
      headers,
      payload: {
        workspaceId: ws.id,
        operationId: 'inv-sell-1',
        commandType: 'inventory.sell',
        productId: 'SKU-SENSOR-01',
        warehouseId: 'wh_main',
        quantity: 10,
      },
    });
    expect(replay.statusCode).toBe(200);
    expect(replay.json().status).toBe('duplicate');

    // Oversell rejects atomically with rollback
    const oversell = await app.inject({
      method: 'POST',
      url: `/v1/projects/${proj.id}/datasets/inventory/execute`,
      headers,
      payload: {
        workspaceId: ws.id,
        operationId: 'inv-oversell',
        commandType: 'inventory.sell',
        productId: 'SKU-SENSOR-01',
        warehouseId: 'wh_main',
        quantity: 90,
      },
    });
    expect(oversell.statusCode).toBe(409);
    expect(fake.rollbacks()).toBe(1);

    // Atomic warehouse transfer 30: wh_main = 40, wh_reserve = 30
    const trf = await app.inject({
      method: 'POST',
      url: `/v1/projects/${proj.id}/datasets/inventory/execute`,
      headers,
      payload: {
        workspaceId: ws.id,
        operationId: 'inv-trf-1',
        commandType: 'inventory.transfer',
        productId: 'SKU-SENSOR-01',
        warehouseId: 'wh_main',
        destinationWarehouseId: 'wh_reserve',
        quantity: 30,
      },
    });
    expect(trf.statusCode).toBe(201);

    const invList = await app.inject({
      method: 'GET',
      url: `/v1/projects/${proj.id}/datasets/inventory/movements?workspaceId=${ws.id}`,
      headers,
    });
    expect(invList.statusCode).toBe(200);
    expect(invList.json().positions).toEqual([
      { productId: 'SKU-SENSOR-01', warehouseId: 'wh_main', onHand: 40 },
      { productId: 'SKU-SENSOR-01', warehouseId: 'wh_reserve', onHand: 30 },
    ]);

    // Financial Ledger: reject unbalanced 400
    const unbalanced = await app.inject({
      method: 'POST',
      url: `/v1/projects/${proj.id}/transactions`,
      headers,
      payload: {
        workspaceId: ws.id,
        operationId: 'led-bad',
        currency: 'INR',
        description: 'Unbalanced test',
        entries: [
          { accountCode: 'cash', accountKind: 'asset', direction: 'debit', amountMinor: '100' },
          { accountCode: 'equity', accountKind: 'equity', direction: 'credit', amountMinor: '99' },
        ],
      },
    });
    expect(unbalanced.statusCode).toBe(400);

    // Opening balance INR 10,000.00
    const open = await app.inject({
      method: 'POST',
      url: `/v1/projects/${proj.id}/transactions`,
      headers,
      payload: {
        workspaceId: ws.id,
        operationId: 'led-open',
        currency: 'INR',
        description: 'Opening INR 10000.00',
        entries: [
          { accountCode: 'cash', accountName: 'Operating Cash', accountKind: 'asset', direction: 'debit', amountMinor: '1000000' },
          { accountCode: 'equity', accountName: 'Opening Equity', accountKind: 'equity', allowNegativeBalance: true, direction: 'credit', amountMinor: '1000000' },
        ],
      },
    });
    expect(open.statusCode).toBe(201);

    // Transfer INR 1,000.00
    const trfTx = await app.inject({
      method: 'POST',
      url: `/v1/projects/${proj.id}/transactions`,
      headers,
      payload: {
        workspaceId: ws.id,
        operationId: 'led-trf-1',
        currency: 'INR',
        description: 'Transfer INR 1000.00',
        entries: [
          { accountCode: 'escrow', accountName: 'Settlement Escrow', accountKind: 'asset', direction: 'debit', amountMinor: '100000' },
          { accountCode: 'cash', accountName: 'Operating Cash', accountKind: 'asset', direction: 'credit', amountMinor: '100000' },
        ],
      },
    });
    expect(trfTx.statusCode).toBe(201);

    // Duplicate replay returns 200 duplicate without double posting
    const trfDup = await app.inject({
      method: 'POST',
      url: `/v1/projects/${proj.id}/transactions`,
      headers,
      payload: {
        workspaceId: ws.id,
        operationId: 'led-trf-1',
        currency: 'INR',
        description: 'Transfer INR 1000.00',
        entries: [
          { accountCode: 'escrow', accountName: 'Settlement Escrow', accountKind: 'asset', direction: 'debit', amountMinor: '100000' },
          { accountCode: 'cash', accountName: 'Operating Cash', accountKind: 'asset', direction: 'credit', amountMinor: '100000' },
        ],
      },
    });
    expect(trfDup.statusCode).toBe(200);
    expect(trfDup.json().status).toBe('duplicate');

    // Insufficient funds rejects 409 and rolls back cleanly
    const badDebit = await app.inject({
      method: 'POST',
      url: `/v1/projects/${proj.id}/transactions`,
      headers,
      payload: {
        workspaceId: ws.id,
        operationId: 'led-overdraw',
        currency: 'INR',
        description: 'Overdraw attempt',
        entries: [
          { accountCode: 'escrow', accountKind: 'asset', direction: 'debit', amountMinor: '9999999' },
          { accountCode: 'cash', accountKind: 'asset', direction: 'credit', amountMinor: '9999999' },
        ],
      },
    });
    expect(badDebit.statusCode).toBe(409);
    expect(fake.rollbacks()).toBe(2);

    const txList = await app.inject({
      method: 'GET',
      url: `/v1/projects/${proj.id}/transactions?workspaceId=${ws.id}`,
      headers,
    });
    expect(txList.statusCode).toBe(200);
    expect(txList.json().storageStatus).toBe('live');
    expect(txList.json().transactions.length).toBe(2);
    const cash = txList.json().accounts.find((a: { accountCode: string }) => a.accountCode === 'cash');
    const escrow = txList.json().accounts.find((a: { accountCode: string }) => a.accountCode === 'escrow');
    expect(cash.balanceMinor).toBe('900000');
    expect(escrow.balanceMinor).toBe('100000');

    const invariants = await app.inject({
      method: 'GET',
      url: `/v1/projects/${proj.id}/invariants?workspaceId=${ws.id}`,
      headers,
    });
    expect(invariants.statusCode).toBe(200);
    expect(invariants.json().storageStatus).toBe('live');
    expect(invariants.json().evaluations.every((e: { status: string }) => e.status === 'PASS')).toBe(true);
  });
});
