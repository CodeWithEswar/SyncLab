// Opt-in server-side integration test. Use a dedicated nonproduction target.
// Never log raw errors, credentials, payloads, project references or user IDs.
import { randomBytes, randomUUID as uuid } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { createClient } from '@supabase/supabase-js';
import { PostgresClientManager } from '@synclab/postgres-adapter';
import { defineCollection } from '@synclab/sdk';
import { createNodeSyncClient } from '@synclab/sdk/node';
import { z } from 'zod';
import { buildApp } from '../dist/app.js';
import { loadApiConfig } from '../dist/env.js';

function check(condition, label) {
  if (!condition) throw new Error(label);
}
function safeError(error) {
  const code = error?.code;
  return [
    error?.name,
    typeof code === 'string' && /^[A-Z0-9_]{1,42}$/.test(code) ? code : '',
    error?.status,
    error?.stack
      ?.split('\n')
      .find((s) => s.includes('verify-sdk-supabase.mjs:'))
      ?.match(/mjs:\d+/)?.[0],
  ]
    .filter(Boolean)
    .join(' ');
}
async function until(fn) {
  for (let n = 0; n < 100; n++) {
    if (await fn()) return;
    await sleep(200);
  }
  throw new Error('Timeout');
}

export async function verify(env) {
  const {
    SUPABASE_URL: url,
    SUPABASE_PUBLISHABLE_KEY: key,
    SUPABASE_SECRET_KEY: adminKey,
    DATABASE_URL: connectionString,
  } = env;
  const local = url === 'http://127.0.0.1:8077';
  const endpoint = new URL(url);
  const pg = new URL(connectionString);
  const ref = endpoint.hostname.split('.')[0];
  check(env.SYNCLAB_VERIFY_TARGET === endpoint.hostname, 'Explicit test target required');
  check(
    local
      ? pg.hostname === '127.0.0.1'
      : /^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(url) &&
          (pg.hostname === 'db.' + ref + '.supabase.co' ||
            (pg.hostname.endsWith('.pooler.supabase.com') && pg.username === 'postgres.' + ref)) &&
          ![...pg.searchParams.keys()].some((k) => k.startsWith('ssl')),
    'Unexpected database target',
  );
  const ca = env.DATABASE_SSL_CA_PATH ? readFileSync(env.DATABASE_SSL_CA_PATH, 'utf8') : undefined;
  const db = new PostgresClientManager({ connectionString, ssl: !local, sslCa: ca });
  const opts = {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  };
  const admin = local ? null : createClient(url, adminKey, opts);
  const run = uuid().replaceAll('-', '').slice(0, 18);
  console.log('Testing', local ? 'isolated' : 'hosted', 'run', run);
  const users = [],
    scopes = [],
    clients = [],
    sessions = [];
  const rootDir = mkdtempSync(join(tmpdir(), 'sdk-auth-'));
  let app,
    stage = 'preflight';
  const step = (name) => {
    stage = name;
    console.log('Checking', name);
  };
  async function account(index) {
    const email = 'sdk-' + run + '-' + index + '@example.invalid',
      password = randomBytes(30).toString('base64url') + 'Aa1!';
    const client = createClient(url, key, opts);
    sessions.push(client);
    const credentials = { email, password };
    const result = admin
      ? await admin.auth.admin.createUser({ ...credentials, email_confirm: true })
      : await client.auth.signUp(credentials);
    if (result.error) throw result.error;
    const user = result.data.user;
    check(user?.id && user.email === email, 'Identity mismatch');
    users.push(user.id);
    const { data, error } = await client.auth.signInWithPassword(credentials);
    if (error) throw error;
    check(data.user.id === user.id && data.session, 'Missing verified session');
    const renewed = await client.auth.refreshSession();
    check(
      !renewed.error &&
        renewed.data.user?.id === user.id &&
        renewed.data.session?.refresh_token !== data.session.refresh_token,
      'Refresh rotation missing',
    );
    check((await client.auth.getUser()).data.user?.id === user.id, 'Invalid session');
    return { id: user.id, client, token: renewed.data.session.access_token };
  }
  async function seed(owner, index) {
    const w = uuid(),
      p = uuid(),
      c = uuid(),
      device = uuid(),
      other = uuid(),
      slug = 'sdk-' + run + '-' + index;
    const scope = { w, p, c, device, other, slug, owner: owner.id };
    scopes.push(scope);
    const conn = await db.connect();
    try {
      await conn.query('begin');
      await conn.query(
        "insert into public.workspaces(id,name,slug,created_by) values ($1,'SDK integration test',$2,$3)",
        [w, slug, owner.id],
      );
      await conn.query(
        "insert into public.workspace_members(workspace_id,user_id,role) values ($1,$2,'owner')",
        [w, owner.id],
      );
      await conn.query(
        "insert into public.projects(id,workspace_id,name,slug,created_by) values ($1,$2,'SDK verification','sdk-check',$3)",
        [p, w, owner.id],
      );
      await conn.query(
        "insert into public.collections(id,workspace_id,project_id,name,slug,created_by) values ($1,$2,$3,'Tasks','tasks',$4)",
        [c, w, p, owner.id],
      );
      for (const d of [device, other])
        await conn.query(
          "insert into public.devices(id,workspace_id,project_id,name,created_by) values ($1,$2,$3,'Test replica',$4)",
          [d, w, p, owner.id],
        );
      await conn.query('commit');
    } catch (error) {
      await conn.query('rollback');
      throw error;
    } finally {
      conn.release();
    }
    return scope;
  }
  async function cleanup() {
    const conn = await db.connect();
    try {
      await conn.query('begin');
      for (const { w, owner, slug, p } of scopes) {
        const owned = await conn.query(
          'select 1 from public.workspaces where id=$1 and created_by=$2 and slug=$3 for update',
          [w, owner, slug],
        );
        if (!owned.rowCount) continue;
        for (const table of [
          'sync_conflicts',
          'record_versions',
          'sync_operations',
          'change_log',
          'operation_receipts',
          'records',
          'sync_snapshots',
        ]) {
          await conn.query(
            'delete from public.' + table + ' where workspace_id=$1 and project_id=$2',
            [w, p],
          );
        }
        await conn.query(
          'delete from public.workspaces where id=$1 and created_by=$2 and slug=$3',
          [w, owner, slug],
        );
      }
      await conn.query('commit');
    } catch (error) {
      await conn.query('rollback');
      throw error;
    } finally {
      conn.release();
    }
    for (const uid of users) {
      if (admin) {
        const result = await admin.auth.admin.deleteUser(uid);
        if (result.error) throw result.error;
      } else
        await db.query('delete from auth.users where id=$1 and email like $2', [
          uid,
          'sdk-' + run + '-%@example.invalid',
        ]);
    }
    const ws = scopes.map((s) => s.w);
    for (const table of [
      'workspaces',
      'projects',
      'workspace_members',
      'devices',
      'collections',
      'records',
      'record_versions',
      'operation_receipts',
      'change_log',
      'sync_operations',
      'sync_snapshots',
      'sync_conflicts',
      'workspace_audit_events',
    ]) {
      const column = table === 'workspaces' ? 'id' : 'workspace_id';
      check(
        (
          await db.query(
            'select 1 from public.' + table + ' where ' + column + '=any($1::uuid[]) limit 1',
            [ws],
          )
        ).rowCount === 0,
        'Residual test data',
      );
    }
    check(
      (
        await db.query('select 1 from auth.users where id=any($1::uuid[]) or email like $2', [
          users,
          'sdk-' + run + '-%@example.invalid',
        ])
      ).rowCount === 0,
      'Residual identities',
    );
    console.log('PASS cleanup verified');
  }
  try {
    const probe = await db.connect();
    try {
      if (!local)
        check(
          probe.connection.stream.encrypted && probe.connection.stream.authorized,
          'Verified TLS required',
        );
      check(
        (
          await probe.query(
            "select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='change_log'",
          )
        ).rowCount === 1,
        'Missing publication',
      );
    } finally {
      probe.release();
    }
    step('two verified users and session refresh');
    const a = await account(1),
      b = await account(2);
    step('isolated workspace setup');
    const first = await seed(a, 1),
      second = await seed(b, 2);
    const config = loadApiConfig({
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      SUPABASE_URL: url,
      SUPABASE_PUBLISHABLE_KEY: key,
      DATABASE_URL: connectionString,
      DATABASE_SSL: local ? 'false' : 'true',
      DATABASE_SSL_CA: ca,
    });
    app = await buildApp(config);
    const baseUrl = await app.listen({ host: '127.0.0.1', port: 0 });
    const tasks = defineCollection({
      name: 'tasks',
      schemaVersion: 1,
      conflictPolicy: 'manual',
      schema: z.strictObject({ id: z.uuid(), title: z.string() }),
    });
    function replica(who, scope, replicaId, subscribeWakeups) {
      const auth = {
        getAccessToken: async () =>
          (await who.client.auth.getSession()).data.session?.access_token ?? null,
        subscribe(listener) {
          const { data } = who.client.auth.onAuthStateChange((_event, s) =>
            listener({ accountId: s?.user.id ?? null, accessToken: s?.access_token ?? null }),
          );
          return () => data.subscription.unsubscribe();
        },
      };
      const client = createNodeSyncClient({
        rootDir,
        timeoutMs: 60000,
        workspaceId: scope.w,
        projectId: scope.p,
        accountId: who.id,
        replicaId,
        collections: [tasks],
        collectionIds: { tasks: scope.c },
        policy: () => ({ role: 'editor', authState: 'cached' }),
        connection: { baseUrl, auth },
        subscribeWakeups,
      });
      clients.push(client);
      return client;
    }
    let invalidEvents = 0;
    async function watch(who, scope, fn) {
      const channel = who.client.channel('sdk-' + uuid()).on(
        'postgres_changes',
        {
          schema: 'public',
          table: 'change_log',
          event: 'INSERT',
          filter: 'project_id=eq.' + scope.p,
        },
        (event) => {
          if (event.new.workspace_id !== scope.w || event.new.project_id !== scope.p)
            invalidEvents++;
          fn();
        },
      );
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Realtime timeout')), 18000);
        channel.subscribe((status) => {
          if (status === 'SUBSCRIBED') {
            clearTimeout(timer);
            resolve();
          }
          if (['CHANNEL_ERROR', 'TIMED_OUT'].includes(status)) {
            clearTimeout(timer);
            reject(new Error('Realtime unavailable'));
          }
        });
      });
      return channel;
    }
    const denied = async (fn) => {
      try {
        await fn();
      } catch (e) {
        if (e.code === 'AUTHORIZATION_DENIED') return;
        throw e;
      }
      throw new Error('Access was allowed');
    };
    step('bidirectional API isolation');
    const writer = replica(a, first, first.device),
      secondOwner = replica(b, second, second.device),
      foreign = replica(b, first, first.other),
      reverse = replica(a, second, second.other);
    for (const c of clients) await c.initialize();
    await denied(() => foreign.pull());
    await denied(() => reverse.pull());
    await foreign.collection('tasks').create({ id: uuid(), title: 'Must stay local' });
    await denied(() => foreign.push());
    step('Realtime subscriptions');
    let signals = 0,
      sharedEvents = 0,
      control = 0,
      notify;
    const reader = replica(a, first, first.other, (fn) => {
      notify = fn;
      return () => {
        notify = undefined;
      };
    });
    await reader.initialize();
    const main = await watch(a, first, () => {
      signals++;
      notify?.();
    });
    await watch(b, first, () => {
      sharedEvents++;
    });
    await watch(b, second, () => {
      control++;
    });
    await reader.start();
    await sleep(2000);
    const id = uuid();
    async function push(client, recordId, title) {
      await client.collection('tasks').create({ id: recordId, title });
      const result = await client.push();
      check(result.acknowledgedCount === 1, 'Missing push receipt');
    }
    step('committed Realtime signal and SDK pull');
    await push(writer, id, 'First workspace');
    await push(secondOwner, uuid(), 'Second workspace');
    await until(
      async () =>
        signals > 0 &&
        control > 0 &&
        (await reader.collection('tasks').get(id))?.data.title === 'First workspace',
    );
    check(invalidEvents === 0 && sharedEvents === 0, 'Cross-tenant Realtime event');
    step('authenticated RLS on records, receipts and changes');
    async function verifyRows(who, scope, count) {
      for (const table of ['records', 'change_log', 'operation_receipts']) {
        const result = await who.client
          .from(table)
          .select('workspace_id')
          .eq('workspace_id', scope.w)
          .limit(3);
        if (result.error) throw result.error;
        check(result.data.length === count, 'Unexpected row count');
      }
    }
    await verifyRows(a, first, 1);
    await verifyRows(b, second, 1);
    await verifyRows(a, second, 0);
    await verifyRows(b, first, 0);
    step('membership grant and removal');
    await db.query(
      "insert into public.workspace_members(workspace_id,user_id,role) values ($1,$2,'editor')",
      [first.w, b.id],
    );
    await foreign.pull();
    check(await foreign.collection('tasks').get(id), 'Granted member could not pull');
    const shared = uuid();
    await push(writer, shared, 'Visible during membership');
    await until(async () => sharedEvents === 1 && !!(await reader.collection('tasks').get(shared)));
    await db.query(
      "update public.workspace_members set status='removed' where workspace_id=$1 and user_id=$2",
      [first.w, b.id],
    );
    await denied(() => foreign.pull());
    await verifyRows(b, first, 0);
    step('missed-event recovery and revoked device');
    await a.client.removeChannel(main);
    const missed = uuid();
    await push(writer, missed, 'Missed during disconnect');
    await sleep(700);
    check(!(await reader.collection('tasks').get(missed)), 'Unexpected delivery during disconnect');
    let reconnectedSignals = 0;
    await watch(a, first, () => {
      reconnectedSignals++;
      notify?.();
    });
    notify?.();
    await until(async () => !!(await reader.collection('tasks').get(missed)));
    step('post-reconnect burst and numeric checkpoint ordering');
    const ids = Array.from({ length: 12 }, () => uuid());
    for (const [i, recordId] of ids.entries()) {
      await writer.collection('tasks').create({ id: recordId, title: 'After reconnect ' + i });
    }
    const started = performance.now();
    const batch = await writer.push();
    console.log(
      'Checking burst result',
      batch.pushedCount,
      batch.acknowledgedCount,
      batch.unknownCount,
      Math.round(performance.now() - started),
      'ms',
    );
    check(batch.acknowledgedCount === ids.length, 'Incomplete burst');
    await until(
      async () => reconnectedSignals > 0 && (await reader.getStatus()).checkpoint === '15',
    );
    for (const [i, recordId] of ids.entries()) {
      check(
        (await reader.collection('tasks').get(recordId))?.data.title === 'After reconnect ' + i,
        'Missing operation after reconnect',
      );
    }
    await verifyRows(b, first, 0);
    await sleep(1200);
    check(invalidEvents === 0 && sharedEvents === 1, 'Revoked session got an event');
    await db.query(
      "update public.devices set status='decommissioned' where workspace_id=$1 and id=$2",
      [first.w, first.other],
    );
    await denied(() => reader.pull());
    step('logout, listener cleanup and revoked token');
    const { error } = await a.client.auth.signOut();
    if (error) throw error;
    await until(async () => (await reader.getStatus()).lifecycle === 'disposed' && !notify);
    const response = await fetch(baseUrl + '/v1/sync/pull', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + a.token },
      body: JSON.stringify({
        messageType: 'sync.pull.request',
        protocolVersion: 1,
        requestId: uuid(),
        workspaceId: first.w,
        projectId: first.p,
        deviceId: first.device,
        streamId: 'default',
        cursor: null,
        limit: 1,
      }),
    });
    console.log('Signed-out API status', response.status);
    check(response.status === 401, 'Revoked access token accepted');
    console.log('PASS Auth refresh, API, SDK, Realtime and RLS');
  } catch (error) {
    console.error('FAILED', stage, safeError(error));
    process.exitCode = 1;
  } finally {
    await Promise.allSettled(clients.map((c) => c.dispose()));
    await Promise.allSettled(sessions.map((c) => c.removeAllChannels()));
    for (const c of sessions) c.realtime.disconnect();
    try {
      await app?.close();
    } catch (error) {
      console.error('FAILED shutdown', safeError(error));
      process.exitCode = 1;
    }
    try {
      await cleanup();
    } catch (error) {
      console.error('CLEANUP FAILED', run, safeError(error));
      process.exitCode = 1;
    } finally {
      await db.close();
      rmSync(rootDir, { recursive: true, force: true, maxRetries: 4 });
    }
  }
}
if (process.argv.includes('--run-live'))
  await verify(process.env).catch((error) => {
    console.error('Preflight failed', safeError(error));
    process.exitCode = 1;
  });
