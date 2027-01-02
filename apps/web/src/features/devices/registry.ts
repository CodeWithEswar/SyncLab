import { persistLocalRuntimeEvents } from './activity-log';
import { simulationStore } from './checkpoint';
import { createLab, createLedger } from './lab';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useOutletContext, useParams } from 'react-router';
import { z } from 'zod';
import {
  VirtualDeviceRuntimeManager,
  allocateDeviceIdentity,
  validateDeviceConfiguration,
  type DeviceConfigurationV1,
} from '@synclab/core';
import { roleHasPermission, type Permission } from '@synclab/permissions';
import type { ShellOutletContext } from '../../layouts/application-shell/ApplicationShell';
import { crossTabBus } from '../../lib/realtime/cross-tab-bus';
import { queryKeys } from '../../lib/realtime/query-keys';
import { useAuth } from '../auth/providers/AuthProvider';
import { apiRequest } from '../workspaces/workspace-api';
import { useWorkspaceQuery, useProjectQuery } from '../workspaces/useWorkspaceQueries';

const row = z.object({
  id: z.string().uuid(),
  workspace_id: z.string(),
  project_id: z.string(),
  name: z.string(),
  device_profile: z.string(),
  replica_id: z.string().min(1),
  incarnation_id: z.string().uuid(),
  created_at: z.string().datetime({ offset: true }),
  created_by: z.string(),
  metadata: z.object({
    initialTransportMode: z.enum(['enabled', 'isolated']).default('enabled'),
    maxQueuedOperations: z.number().int().default(500),
    autoSyncEnabled: z.boolean().default(false),
    description: z.string().default(''),
  }),
});
type Row = z.infer<typeof row>;
const result = z.object({ devices: z.array(row), storageStatus: z.literal('postgres') });
export interface DeviceRegistryScopeOverride {
  readonly workspaceSlug?: string | undefined;
  readonly projectSlug?: string | undefined;
  readonly cloud?: boolean | undefined;
}

export function useDeviceRegistry(override?: DeviceRegistryScopeOverride) {
  const params = useParams();
  const workspaceSlug = override?.workspaceSlug ?? params.workspaceSlug;
  const projectSlug = override?.projectSlug ?? params.projectSlug;
  const { config } = useOutletContext<ShellOutletContext>();
  const { identity, getAccessToken, accessMode } = useAuth();
  const accountId = accessMode === 'authenticated' ? identity?.userId : 'guest-local';
  const workspaceQuery = useWorkspaceQuery(workspaceSlug);
  const workspace = workspaceQuery.data;
  const projectQuery = useProjectQuery(workspace?.id, projectSlug);
  const project = projectQuery.data;
  const cloud = override?.cloud ?? Boolean(projectSlug);
  const workspaceId = cloud ? (workspace?.id ?? '') : '00000000-0000-4000-8000-000000000001';
  const projectId = cloud ? (project?.id ?? '') : '00000000-0000-4000-8000-000000000002';
  const key = ['device-registry', accountId, workspaceId, projectId];
  const localKey = 'synclab.devices.v1.' + accountId;
  const client = useQueryClient();
  const path = '/v1/projects/' + projectId + '/devices';
  async function request(suffix: string, init: RequestInit = {}) {
    const token = await getAccessToken();
    if (!token) throw new Error('Sign in to load devices.');
    return apiRequest<unknown>(config.VITE_API_BASE_URL, path + suffix, token, init);
  }
  function readLocal() {
    const rows = row.array().parse(JSON.parse(localStorage.getItem(localKey) ?? '[]'));
    if (rows.some((r) => r.created_by !== accountId))
      throw new Error('Local registration belongs to another account.');
    return rows;
  }
  function assemble(
    rows: Row[],
    prior?: {
      manager: VirtualDeviceRuntimeManager;
      ledger: ReturnType<typeof createLedger>;
      store: ReturnType<typeof simulationStore>;
      labs: Map<string, ReturnType<typeof createLab>>;
    },
  ) {
    const previous = prior?.manager;
    const manager =
      previous &&
      previous
        .listDevices()
        .every((d) =>
          rows.some(
            (r) => r.id === d.identity.deviceId && r.incarnation_id === d.identity.incarnationId,
          ),
        )
        ? previous
        : new VirtualDeviceRuntimeManager({ workspaceId, projectId });
    const devices = rows.map((r) =>
      manager.attachRegistration(
        {
          deviceId: r.id,
          workspaceId: r.workspace_id,
          projectId: r.project_id,
          replicaId: r.replica_id,
          incarnationId: r.incarnation_id,
        },
        validateDeviceConfiguration({
          ...r.metadata,
          displayName: r.name,
          profile: r.device_profile,
        }),
        r.created_at,
      ),
    );
    const ledger = prior?.ledger ?? createLedger();
    const labs = new Map<string, ReturnType<typeof createLab>>();
    for (const d of devices) {
      const deviceId = d.identity.deviceId;
      const existing =
        previous?.getDevice(deviceId)?.identity.incarnationId === d.identity.incarnationId
          ? prior?.labs.get(deviceId)
          : undefined;
      labs.set(
        deviceId,
        existing ??
          createLab(
            {
              accountId: accountId ?? 'guest-local',
              workspaceId,
              projectId,
              deviceId,
              isGuest: !cloud,
            },
            { current: 'normal' },
            ledger,
          ),
      );
    }
    const store =
      prior?.store ??
      simulationStore({
        accountId: accountId ?? 'guest-local',
        workspaceId,
        projectId,
        studioId: 'virtual-devices',
      });
    return { manager, devices, rows, ledger, labs, store };
  }
  type Registry = ReturnType<typeof assemble>;
  const current = () => client.getQueryData<Registry>(key);
  const query = useQuery({
    queryKey: key,
    enabled: Boolean(accountId && projectId && workspaceId),
    structuralSharing: false,
    retry: false,
    gcTime: Infinity,
    queryFn: async ({ signal }) => {
      const rows = cloud
        ? result.parse(await request('?workspaceId=' + workspaceId, { signal })).devices
        : readLocal();
      signal.throwIfAborted();
      const prior = current();
      const data = assemble(rows, prior);
      if (!prior) {
        await data.store.restore(data);
        signal.throwIfAborted();
        for (const [id, lab] of data.labs)
          data.manager.restoreExecutionGeneration(id, lab.generation);
        return { ...data, devices: data.manager.listDevices() };
      }
      return data;
    },
  });
  const refresh = () => {
    const data = current();
    if (data) {
      if (accountId && workspaceId && projectId) {
        persistLocalRuntimeEvents(accountId, workspaceId, projectId, data.manager.listEvents(100));
      }
      client.setQueryData(key, { ...data, devices: data.manager.listDevices() });
    }
  };
  async function save(input: DeviceConfigurationV1, registrationKey: string, id?: string) {
    const data = current();
    if (!data || !accountId) throw new Error('Registry unavailable.');
    const valid = validateDeviceConfiguration(input);
    const {
      displayName,
      profile,
      description,
      initialTransportMode,
      maxQueuedOperations,
      autoSyncEnabled,
    } = valid;
    const metadata = { description, initialTransportMode, maxQueuedOperations, autoSyncEnabled };
    let rows = cloud ? data.rows : readLocal();
    if (cloud) {
      const saved = z.object({ device: row }).parse(
        await request(id ? '/' + id : '', {
          method: id ? 'PATCH' : 'POST',
          body: JSON.stringify(
            id
              ? { workspaceId, displayName, profile }
              : { workspaceId, displayName, profile, registrationKey, ...metadata },
          ),
        }),
      ).device;
      rows = [...rows.filter((r) => r.id !== saved.id), saved];
    } else {
      if (id)
        rows = rows.map((r) =>
          r.id === id ? { ...r, name: displayName, device_profile: profile } : r,
        );
      else {
        if (rows.length >= data.manager.getPolicy().maxRegisteredDevices)
          throw new Error('Device quota reached.');
        const allocated = allocateDeviceIdentity({ workspaceId, projectId });
        rows.push({
          id: allocated.deviceId,
          workspace_id: workspaceId,
          project_id: projectId,
          name: displayName,
          device_profile: profile,
          replica_id: allocated.replicaId,
          incarnation_id: allocated.incarnationId,
          created_by: accountId,
          created_at: new Date().toISOString(),
          metadata,
        });
      }
      localStorage.setItem(localKey, JSON.stringify(rows));
    }
    await client.cancelQueries({ queryKey: key });
    if (!current()) return;
    client.setQueryData(key, assemble(rows, data));
    if (cloud) {
      void client.invalidateQueries({ queryKey: key });
      void client.invalidateQueries({
        queryKey: queryKeys.projects.summaryPrefix(accountId, workspaceId),
      });
      void client.invalidateQueries({
        queryKey: queryKeys.audit.workspacePrefix(accountId, workspaceId),
      });
      void client.invalidateQueries({
        queryKey: queryKeys.devices.activityPrefix(accountId, workspaceId),
      });
      const savedEntityId = id ?? rows[rows.length - 1]?.id;
      crossTabBus.publish({
        eventType: id ? 'device.updated' : 'device.registered',
        scope: 'project',
        entityType: 'device',
        accountId,
        workspaceId,
        projectId,
        ...(savedEntityId ? { entityId: savedEntityId } : {}),
        executionScope: 'live',
      });
    }
  }
  return {
    query,
    save,
    refresh,
    persist: async () => {
      const data = current();
      if (data) await data.store.save({ ...data, devices: data.manager.listDevices() });
    },
    cloud,
    workspaceId,
    projectId,
    workspaceSlug: workspace?.slug ?? workspaceSlug ?? null,
    projectSlug: project?.slug ?? projectSlug ?? null,
    workspaceName: workspace?.name ?? null,
    projectName: project?.name ?? null,
    accountId,
    request,
    role: workspace?.role ?? null,
    can: (permission: Permission) =>
      !cloud ||
      Boolean(
        workspace &&
        project?.status === 'active' &&
        workspace.status === 'active' &&
        roleHasPermission(workspace.role, permission),
      ),
  };
}
