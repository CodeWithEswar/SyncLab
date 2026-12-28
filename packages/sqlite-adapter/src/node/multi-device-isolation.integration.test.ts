import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { BUILTIN_DEVICE_TEMPLATES, VirtualDeviceRuntimeManager } from '@synclab/core';
import { NodeSqliteAdapter } from './node-sqlite-adapter.js';
import { NodeSqliteDeviceRegistryStore } from './node-device-registry-store.js';

const WS = '00000000-0000-4000-8000-000000000001';
const PROJ = '00000000-0000-4000-8000-000000000002';
const ACCT = '00000000-0000-4000-8000-000000000010';

describe('Phase 21: multi-device SQLite WAL isolation & restoration', () => {
  const dirs: string[] = [];
  function makeDir() {
    const d = mkdtempSync(join(tmpdir(), 'synclab-dev21-'));
    dirs.push(d);
    return d;
  }

  afterEach(() => {
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  });

  it('persists independent device DBs, isolates records/outboxes, and restores registry across reload', () => {
    const regDir = makeDir();
    const devADir = makeDir();
    const devBDir = makeDir();

    const mgr = new VirtualDeviceRuntimeManager({ workspaceId: WS, projectId: PROJ });
    const tpl = BUILTIN_DEVICE_TEMPLATES[0];
    if (!tpl) throw new Error('Expected built-in template');
    const [devA, devB] = mgr.provisionFromTemplate(tpl, 2);
    if (!devA || !devB) throw new Error('Expected two devices');

    // Persist registry metadata
    const regAdapter = new NodeSqliteAdapter({
      mode: 'node-file',
      rootDir: regDir,
      scope: {
        accountId: ACCT,
        workspaceId: WS,
        projectId: PROJ,
        deviceId: 'registry',
        isGuest: false,
      },
    });
    regAdapter.open();
    try {
      const regStore = new NodeSqliteDeviceRegistryStore(regAdapter, () =>
        regAdapter.createMutationStore(),
      );
      regStore.upsertDevice({
        identity: devA.identity,
        config: devA.config,
        registrationStatus: devA.dimensions.registration,
        transportMode: devA.dimensions.transport,
        executionGeneration: devA.executionGeneration,
        createdAt: devA.createdAt,
        updatedAt: devA.updatedAt,
        retiredAt: null,
      });
      regStore.upsertDevice({
        identity: devB.identity,
        config: devB.config,
        registrationStatus: devB.dimensions.registration,
        transportMode: 'isolated',
        executionGeneration: devB.executionGeneration,
        createdAt: devB.createdAt,
        updatedAt: devB.updatedAt,
        retiredAt: null,
      });
      const evt = mgr.listEvents(1)[0];
      if (evt) regStore.appendEvent(evt);
    } finally {
      regAdapter.close();
    }

    // Independent WAL DBs per device (DEV-003..DEV-005)
    const dbA = new NodeSqliteAdapter({
      mode: 'node-file',
      rootDir: devADir,
      scope: {
        accountId: ACCT,
        workspaceId: WS,
        projectId: PROJ,
        deviceId: devA.identity.deviceId,
        isGuest: false,
      },
    });
    const dbB = new NodeSqliteAdapter({
      mode: 'node-file',
      rootDir: devBDir,
      scope: {
        accountId: ACCT,
        workspaceId: WS,
        projectId: PROJ,
        deviceId: devB.identity.deviceId,
        isGuest: false,
      },
    });
    dbA.open();
    dbB.open();
    try {
      dbA.createCollection({
        id: 'col-1',
        name: 'Tasks',
        slug: 'tasks',
      });
      dbA.insertRecord({
        id: 'rec-only-on-a',
        collectionId: 'col-1',
        payload: { title: 'Isolated A' },
      });
      dbB.createCollection({
        id: 'col-1',
        name: 'Tasks',
        slug: 'tasks',
      });
      expect(dbA.listRecords('col-1').length).toBe(1);
      expect(dbB.listRecords('col-1').length).toBe(0);
    } finally {
      dbA.close();
      dbB.close();
    }

    // Reopen registry and verify restoration preserves identities & transport mode
    const reopened = new NodeSqliteAdapter({
      mode: 'node-file',
      rootDir: regDir,
      scope: {
        accountId: ACCT,
        workspaceId: WS,
        projectId: PROJ,
        deviceId: 'registry',
        isGuest: false,
      },
    });
    reopened.open();
    try {
      const store = new NodeSqliteDeviceRegistryStore(reopened, () =>
        reopened.createMutationStore(),
      );
      const list = store.listDevices();
      expect(list.length).toBe(2);
      const restoredB = list.find((d) => d.identity.deviceId === devB.identity.deviceId);
      expect(restoredB?.transportMode).toBe('isolated');
      expect(restoredB?.identity.incarnationId).toBe(devB.identity.incarnationId);
      expect(store.listEvents().length).toBeGreaterThanOrEqual(1);
    } finally {
      reopened.close();
    }
  });
});
