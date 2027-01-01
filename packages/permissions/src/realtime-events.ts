/**
 * Framework-independent typed realtime event contracts, table allowlist,
 * minimal signal mappers, bounded event deduplicator, and safe cross-tab
 * message validation shared across SyncLab (`RT-02`).
 *
 * Security & Correctness Guarantees:
 * - Realtime events are minimal invalidation / wake-up signals, NEVER
 *   authoritative mutations or direct SQLite record writes.
 * - Cross-tab messages never carry credentials, tokens, or raw record payloads.
 * - Bounded deduplication prevents unbounded memory growth and rebroadcast loops.
 */

export const REALTIME_SCHEMA_VERSION = 1 as const;

export const REALTIME_EVENT_TYPES = [
  'auth.session.changed',
  'profile.updated',
  'notification.created',
  'notification.read',
  'notification.updated',
  'workspace.updated',
  'workspace.archived',
  'workspace.restored',
  'membership.changed',
  'membership.revoked',
  'invitation.changed',
  'project.created',
  'project.updated',
  'project.archived',
  'project.restored',
  'project.deleted',
  'collection.changed',
  'device.registered',
  'device.updated',
  'device.removed',
  'sync.receipt.committed',
  'sync.changes.available',
  'sync.checkpoint.updated',
  'conflict.detected',
  'conflict.resolved',
  'simulation.updated',
  'settings.updated',
  'audit.created',
  'activity.created',
  'monitoring.updated',
] as const;

export type RealtimeEventType = (typeof REALTIME_EVENT_TYPES)[number];

export const REALTIME_SCOPES = ['user', 'workspace', 'project', 'monitoring'] as const;
export type RealtimeEventScope = (typeof REALTIME_SCOPES)[number];

export const REALTIME_EXECUTION_SCOPES = ['live', 'simulation', 'local'] as const;
export type RealtimeExecutionScope = (typeof REALTIME_EXECUTION_SCOPES)[number];

export const REALTIME_CONNECTION_STATES = [
  'idle',
  'connecting',
  'connected',
  'reconnecting',
  'offline',
  'degraded',
  'unauthorized',
] as const;
export type RealtimeConnectionState = (typeof REALTIME_CONNECTION_STATES)[number];

export const REALTIME_ALLOWED_TABLES = [
  'notifications',
  'profiles',
  'workspaces',
  'workspace_members',
  'workspace_invitations',
  'projects',
  'collections',
  'devices',
  'operation_receipts',
  'change_log',
  'sync_checkpoints',
  'sync_conflicts',
  'simulation_sessions',
  'simulation_runs',
  'project_settings',
  'workspace_settings',
  'workspace_audit_events',
] as const;
export type RealtimeAllowedTable = (typeof REALTIME_ALLOWED_TABLES)[number];

const ALLOWED_TABLE_SET: ReadonlySet<string> = new Set(REALTIME_ALLOWED_TABLES);
const EVENT_TYPE_SET: ReadonlySet<string> = new Set(REALTIME_EVENT_TYPES);
const SCOPE_SET: ReadonlySet<string> = new Set(REALTIME_SCOPES);
const EXEC_SCOPE_SET: ReadonlySet<string> = new Set(REALTIME_EXECUTION_SCOPES);

const FORBIDDEN_CROSS_TAB_KEYS: ReadonlySet<string> = new Set([
  'token',
  'accessToken',
  'access_token',
  'refreshToken',
  'refresh_token',
  'idToken',
  'id_token',
  'authorization',
  'Authorization',
  'cookie',
  'secret',
  'password',
  'serviceRoleKey',
  'service_role_key',
  'apiKey',
  'api_key',
]);

export interface RealtimeSignalEnvelope {
  readonly eventId: string;
  readonly eventType: RealtimeEventType;
  readonly schemaVersion: typeof REALTIME_SCHEMA_VERSION;
  readonly scope: RealtimeEventScope;
  readonly userId?: string;
  readonly workspaceId?: string;
  readonly projectId?: string;
  readonly entityType: string;
  readonly entityId?: string;
  readonly entityRevision?: number;
  readonly sequence?: string;
  readonly actorId?: string;
  readonly originTabId: string;
  readonly correlationId?: string;
  readonly occurredAt: string;
  readonly executionScope: RealtimeExecutionScope;
}

export type PostgresChangeVerb = 'INSERT' | 'UPDATE' | 'DELETE';

export interface PostgresChangeInput {
  readonly table: string;
  readonly eventType: PostgresChangeVerb;
  readonly newRow: Readonly<Record<string, unknown>> | null | undefined;
  readonly oldRow: Readonly<Record<string, unknown>> | null | undefined;
  readonly commitTimestamp?: string;
  readonly scopeWorkspaceId?: string;
  readonly scopeProjectId?: string;
  readonly scopeUserId?: string;
  readonly originTabId: string;
}

function readString(
  row: Readonly<Record<string, unknown>> | null | undefined,
  key: string,
): string | undefined {
  if (!row) return undefined;
  const value = row[key];
  return typeof value === 'string' && value.length > 0 && value.length <= 200 ? value : undefined;
}

function readRevision(
  row: Readonly<Record<string, unknown>> | null | undefined,
  key: string,
): number | undefined {
  if (!row) return undefined;
  const value = row[key];
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) return value;
  return undefined;
}

function readSequence(
  row: Readonly<Record<string, unknown>> | null | undefined,
  key: string,
): string | undefined {
  if (!row) return undefined;
  const value = row[key];
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (typeof value === 'string' && /^[0-9]{1,30}$/.test(value)) return value;
  return undefined;
}

export function isAllowedRealtimeTable(table: string): table is RealtimeAllowedTable {
  return ALLOWED_TABLE_SET.has(table);
}

/**
 * Pure mapper from a Supabase `postgres_changes` signal into a minimal,
 * non-sensitive `RealtimeSignalEnvelope`.
 *
 * Returns `null` for disallowed tables or unrecognized shapes.
 * Works safely under PostgreSQL `DEFAULT` replica identity where `DELETE`
 * rows may only contain the primary key (falling back to the active
 * subscription scope IDs).
 */
export function mapPostgresChangeToRealtimeEvent(
  input: PostgresChangeInput,
): RealtimeSignalEnvelope | null {
  if (!isAllowedRealtimeTable(input.table)) return null;

  const primaryRow = input.eventType === 'DELETE' ? input.oldRow : input.newRow;
  const fallbackRow = input.eventType === 'DELETE' ? input.newRow : input.oldRow;
  const entityId = readString(primaryRow, 'id') ?? readString(fallbackRow, 'id');
  const workspaceId =
    readString(primaryRow, 'workspace_id') ??
    (input.table === 'workspaces' ? entityId : undefined) ??
    input.scopeWorkspaceId;
  const projectId =
    readString(primaryRow, 'project_id') ??
    (input.table === 'projects' ? entityId : undefined) ??
    input.scopeProjectId;
  const userId =
    readString(primaryRow, 'recipient_user_id') ??
    readString(primaryRow, 'user_id') ??
    (input.table === 'profiles' ? entityId : undefined) ??
    input.scopeUserId;
  const actorId = readString(primaryRow, 'actor_id') ?? readString(primaryRow, 'created_by');
  const occurredAt =
    typeof input.commitTimestamp === 'string' && input.commitTimestamp.length > 0
      ? input.commitTimestamp
      : new Date().toISOString();

  let eventType: RealtimeEventType;
  let scope: RealtimeEventScope;
  let entityType: string = input.table;
  let entityRevision: number | undefined;
  let sequence: string | undefined;
  let executionScope: RealtimeExecutionScope = 'live';

  switch (input.table) {
    case 'notifications': {
      scope = 'user';
      entityType = 'notification';
      eventType =
        input.eventType === 'INSERT'
          ? 'notification.created'
          : input.eventType === 'UPDATE' && readString(primaryRow, 'read_at')
            ? 'notification.read'
            : 'notification.updated';
      break;
    }
    case 'profiles': {
      scope = 'user';
      entityType = 'profile';
      eventType = 'profile.updated';
      break;
    }
    case 'workspaces': {
      scope = 'workspace';
      entityType = 'workspace';
      const status = readString(primaryRow, 'status');
      eventType =
        status === 'archived'
          ? 'workspace.archived'
          : status === 'active' && readString(fallbackRow, 'status') === 'archived'
            ? 'workspace.restored'
            : 'workspace.updated';
      break;
    }
    case 'workspace_members': {
      scope = 'workspace';
      entityType = 'member';
      const status = readString(primaryRow, 'status');
      eventType =
        input.eventType === 'DELETE' || status === 'removed'
          ? 'membership.revoked'
          : 'membership.changed';
      break;
    }
    case 'workspace_invitations': {
      scope = 'workspace';
      entityType = 'invitation';
      eventType = 'invitation.changed';
      break;
    }
    case 'projects': {
      scope = 'workspace';
      entityType = 'project';
      const status = readString(primaryRow, 'status');
      eventType =
        input.eventType === 'INSERT'
          ? 'project.created'
          : input.eventType === 'DELETE'
            ? 'project.deleted'
            : status === 'archived'
              ? 'project.archived'
              : status === 'active' && readString(fallbackRow, 'status') === 'archived'
                ? 'project.restored'
                : 'project.updated';
      break;
    }
    case 'collections': {
      scope = 'project';
      entityType = 'collection';
      eventType = 'collection.changed';
      break;
    }
    case 'devices': {
      scope = 'project';
      entityType = 'device';
      eventType =
        input.eventType === 'INSERT'
          ? 'device.registered'
          : input.eventType === 'DELETE'
            ? 'device.removed'
            : 'device.updated';
      break;
    }
    case 'operation_receipts': {
      scope = 'project';
      entityType = 'receipt';
      eventType = 'sync.receipt.committed';
      sequence = readSequence(primaryRow, 'change_sequence');
      break;
    }
    case 'change_log': {
      scope = 'project';
      entityType = 'change_log';
      eventType = 'sync.changes.available';
      sequence = readSequence(primaryRow, 'sequence');
      break;
    }
    case 'sync_checkpoints': {
      scope = 'project';
      entityType = 'checkpoint';
      eventType = 'sync.checkpoint.updated';
      sequence = readSequence(primaryRow, 'last_sequence');
      break;
    }
    case 'sync_conflicts': {
      scope = 'project';
      entityType = 'conflict';
      const status = readString(primaryRow, 'status');
      eventType = status === 'resolved' ? 'conflict.resolved' : 'conflict.detected';
      break;
    }
    case 'simulation_sessions':
    case 'simulation_runs': {
      scope = 'project';
      entityType = input.table;
      eventType = 'simulation.updated';
      executionScope = 'simulation';
      break;
    }
    case 'project_settings':
    case 'workspace_settings': {
      scope = input.table === 'project_settings' ? 'project' : 'workspace';
      entityType = input.table;
      eventType = 'settings.updated';
      entityRevision = readRevision(primaryRow, 'schema_version');
      break;
    }
    case 'workspace_audit_events': {
      scope = 'workspace';
      entityType = 'audit_event';
      eventType = 'audit.created';
      break;
    }
  }

  const eventId = `${input.table}:${input.eventType}:${entityId ?? 'scope'}:${sequence ?? occurredAt}`;

  return {
    eventId,
    eventType,
    schemaVersion: REALTIME_SCHEMA_VERSION,
    scope,
    ...(userId ? { userId } : {}),
    ...(workspaceId ? { workspaceId } : {}),
    ...(projectId ? { projectId } : {}),
    entityType,
    ...(entityId ? { entityId } : {}),
    ...(entityRevision !== undefined ? { entityRevision } : {}),
    ...(sequence !== undefined ? { sequence } : {}),
    ...(actorId ? { actorId } : {}),
    originTabId: input.originTabId,
    occurredAt,
    executionScope,
  };
}

/**
 * Validates an incoming cross-tab `BroadcastChannel` message.
 * Rejects forged shapes, forbidden secret/token keys, wrong schema versions,
 * and self-originated echoes (`originTabId === localTabId`) to prevent loops.
 */
export function parseCrossTabMessage(
  raw: unknown,
  expectedAccountId: string,
  localTabId: string,
): RealtimeSignalEnvelope | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const record = raw as Readonly<Record<string, unknown>>;

  for (const key of Object.keys(record)) {
    if (FORBIDDEN_CROSS_TAB_KEYS.has(key)) return null;
  }

  if (record.schemaVersion !== REALTIME_SCHEMA_VERSION) return null;
  if (
    typeof record.eventId !== 'string' ||
    record.eventId.length === 0 ||
    record.eventId.length > 260
  ) {
    return null;
  }
  if (typeof record.eventType !== 'string' || !EVENT_TYPE_SET.has(record.eventType)) return null;
  if (typeof record.scope !== 'string' || !SCOPE_SET.has(record.scope)) return null;
  if (typeof record.entityType !== 'string' || record.entityType.length === 0) return null;
  if (typeof record.originTabId !== 'string' || record.originTabId.length === 0) return null;
  if (record.originTabId === localTabId) return null;
  if (typeof record.occurredAt !== 'string' || record.occurredAt.length === 0) return null;
  if (typeof record.executionScope !== 'string' || !EXEC_SCOPE_SET.has(record.executionScope)) {
    return null;
  }

  // Strictly scope cross-tab signals to the active account ID.
  if (record.accountId !== expectedAccountId) return null;

  const userId = readString(record, 'userId');
  const workspaceId = readString(record, 'workspaceId');
  const projectId = readString(record, 'projectId');
  const entityId = readString(record, 'entityId');
  const actorId = readString(record, 'actorId');
  const correlationId = readString(record, 'correlationId');
  const entityRevision = readRevision(record, 'entityRevision');
  const sequence = readSequence(record, 'sequence');

  return {
    eventId: record.eventId,
    eventType: record.eventType as RealtimeEventType,
    schemaVersion: REALTIME_SCHEMA_VERSION,
    scope: record.scope as RealtimeEventScope,
    ...(userId ? { userId } : {}),
    ...(workspaceId ? { workspaceId } : {}),
    ...(projectId ? { projectId } : {}),
    entityType: record.entityType,
    ...(entityId ? { entityId } : {}),
    ...(entityRevision !== undefined ? { entityRevision } : {}),
    ...(sequence !== undefined ? { sequence } : {}),
    ...(actorId ? { actorId } : {}),
    originTabId: record.originTabId,
    ...(correlationId ? { correlationId } : {}),
    occurredAt: record.occurredAt,
    executionScope: record.executionScope as RealtimeExecutionScope,
  };
}

/**
 * Bounded TTL deduplication cache to guard against duplicate Realtime deliveries,
 * reconnect replays, and cross-tab rebroadcast loops without unbounded memory use.
 */
export class BoundedEventDeduplicator {
  private readonly seen = new Map<string, number>();

  constructor(
    private readonly maxEntries = 512,
    private readonly ttlMs = 30_000,
  ) {}

  /** Returns `true` when the event is new and recorded; `false` if duplicate. */
  public accept(eventId: string, nowMs = Date.now()): boolean {
    const existing = this.seen.get(eventId);
    if (existing !== undefined && nowMs - existing < this.ttlMs) {
      return false;
    }

    // Evict expired entries lazily when approaching capacity.
    if (this.seen.size >= this.maxEntries) {
      for (const [id, ts] of this.seen) {
        if (nowMs - ts >= this.ttlMs) {
          this.seen.delete(id);
        }
      }
      while (this.seen.size >= this.maxEntries) {
        const oldest = this.seen.keys().next();
        if (oldest.done) break;
        this.seen.delete(oldest.value);
      }
    }

    this.seen.set(eventId, nowMs);
    return true;
  }

  public size(): number {
    return this.seen.size;
  }

  public clear(): void {
    this.seen.clear();
  }
}

/**
 * Computes bounded exponential backoff with symmetric jitter for reconnect loops.
 */
export function computeReconnectBackoffMs(
  attempt: number,
  options?: {
    readonly baseMs?: number;
    readonly maxMs?: number;
    readonly random?: () => number;
  },
): number {
  const baseMs = options?.baseMs ?? 1_000;
  const maxMs = options?.maxMs ?? 30_000;
  const rand = options?.random ?? Math.random;
  const safeAttempt = Math.max(0, Math.min(attempt, 10));
  const raw = Math.min(maxMs, baseMs * 2 ** safeAttempt);
  const jitterFactor = 0.8 + rand() * 0.4;
  return Math.min(maxMs, Math.max(250, Math.round(raw * jitterFactor)));
}
