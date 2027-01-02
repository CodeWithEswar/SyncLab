import type { DirectionalConditions, NetworkConditionPolicy } from '@synclab/core';
import { apiRequest } from '../workspaces/workspace-api';

export type NetworkPolicyStorageStatus = 'live' | 'not_enabled_live';

export interface PersistedNetworkPolicyDto {
  readonly policyId: string;
  readonly workspaceId: string;
  readonly projectId: string;
  readonly deviceId: string;
  readonly version: 1;
  readonly revision: number;
  readonly name: string;
  readonly enabled: boolean;
  readonly blackout: boolean;
  readonly seed: string;
  readonly outbound: DirectionalConditions;
  readonly inbound: DirectionalConditions;
  readonly timeoutMs: number | null;
  readonly clockOffsetMs: number;
  readonly createdBy: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ProjectNetworkPoliciesResponse {
  readonly projectId: string;
  readonly policies: readonly PersistedNetworkPolicyDto[];
  readonly storageStatus: NetworkPolicyStorageStatus;
}

export interface SaveNetworkPolicyResponse {
  readonly policy: PersistedNetworkPolicyDto;
  readonly storageStatus: 'live';
}

export interface DisableAllPoliciesResponse {
  readonly projectId: string;
  readonly disabledCount: number;
  readonly storageStatus: NetworkPolicyStorageStatus;
}

export function mapPersistedPolicyToCore(dto: PersistedNetworkPolicyDto): NetworkConditionPolicy {
  return {
    policyId: dto.policyId,
    version: 1,
    revision: dto.revision,
    deviceId: dto.deviceId,
    name: dto.name,
    enabled: dto.enabled,
    seed: dto.seed,
    outbound: { ...dto.outbound },
    inbound: { ...dto.inbound },
    blackout: dto.blackout,
    timeoutMs: dto.timeoutMs,
    clockOffsetMs: dto.clockOffsetMs,
  };
}

export function fetchProjectNetworkPolicies(
  apiBaseUrl: string,
  token: string,
  workspaceId: string,
  projectId: string,
  signal?: AbortSignal,
): Promise<ProjectNetworkPoliciesResponse> {
  const path = `/v1/projects/${encodeURIComponent(projectId)}/network/policies?workspaceId=${encodeURIComponent(workspaceId)}`;
  return apiRequest<ProjectNetworkPoliciesResponse>(apiBaseUrl, path, token, {
    method: 'GET',
    ...(signal ? { signal } : {}),
  });
}

export function saveProjectNetworkPolicy(
  apiBaseUrl: string,
  token: string,
  workspaceId: string,
  projectId: string,
  deviceId: string,
  policy: NetworkConditionPolicy,
  expectedRevision?: number,
): Promise<SaveNetworkPolicyResponse> {
  const path = `/v1/projects/${encodeURIComponent(projectId)}/network/policies/${encodeURIComponent(deviceId)}`;
  return apiRequest<SaveNetworkPolicyResponse>(apiBaseUrl, path, token, {
    method: 'PUT',
    body: JSON.stringify({
      workspaceId,
      name: policy.name,
      enabled: policy.enabled,
      blackout: policy.blackout,
      seed: policy.seed,
      outbound: policy.outbound,
      inbound: policy.inbound,
      timeoutMs: policy.timeoutMs,
      clockOffsetMs: policy.clockOffsetMs,
      ...(expectedRevision !== undefined ? { expectedRevision } : {}),
    }),
  });
}

export function disableAllProjectNetworkPolicies(
  apiBaseUrl: string,
  token: string,
  workspaceId: string,
  projectId: string,
): Promise<DisableAllPoliciesResponse> {
  const path = `/v1/projects/${encodeURIComponent(projectId)}/network/policies/disable-all`;
  return apiRequest<DisableAllPoliciesResponse>(apiBaseUrl, path, token, {
    method: 'POST',
    body: JSON.stringify({ workspaceId }),
  });
}
