import type { SyncLabIconName } from '@synclab/ui';

export type ProjectSettingsSectionId =
  | 'general'
  | 'access'
  | 'sync'
  | 'storage'
  | 'devices'
  | 'queues'
  | 'data'
  | 'simulation'
  | 'benchmarks'
  | 'notifications'
  | 'audit'
  | 'danger';

export type ProjectSettingsGroupId =
  'project' | 'engineering' | 'quality' | 'governance' | 'lifecycle';

export type ProjectSettingsSourceKind = 'postgres' | 'rbac' | 'defaults' | 'browser' | 'personal';

export interface ProjectSettingsSectionMeta {
  readonly id: ProjectSettingsSectionId;
  readonly label: string;
  readonly group: ProjectSettingsGroupId;
  readonly icon: SyncLabIconName;
  readonly description: string;
  readonly sourceKind: ProjectSettingsSourceKind;
  readonly sourceLabel: string;
  readonly destructive?: boolean;
}

export const PROJECT_SETTINGS_GROUPS: readonly {
  readonly id: ProjectSettingsGroupId;
  readonly label: string;
}[] = [
  { id: 'project', label: 'Project' },
  { id: 'engineering', label: 'Engineering defaults' },
  { id: 'quality', label: 'Lab & quality' },
  { id: 'governance', label: 'Governance' },
  { id: 'lifecycle', label: 'Lifecycle' },
];

/**
 * Single source of truth for Project Settings navigation, deep-link validation,
 * and honest persistence-source labeling.
 */
export const DEFAULT_SETTINGS_SECTION: ProjectSettingsSectionMeta = {
  id: 'general',
  label: 'General',
  group: 'project',
  icon: 'settings',
  description: 'Project identity, name, URL slug, description, and timestamps.',
  sourceKind: 'postgres',
  sourceLabel: 'PostgreSQL',
};

export const PROJECT_SETTINGS_SECTIONS: readonly ProjectSettingsSectionMeta[] = [
  DEFAULT_SETTINGS_SECTION,
  {
    id: 'access',
    label: 'Access & permissions',
    group: 'project',
    icon: 'shield',
    description: 'Your effective role and canonical workspace RBAC policy matrix.',
    sourceKind: 'rbac',
    sourceLabel: 'RBAC + RLS',
  },
  {
    id: 'sync',
    label: 'Synchronization',
    group: 'engineering',
    icon: 'syncArrows',
    description: 'Protocol payload caps and adaptive batching defaults for push/pull sync.',
    sourceKind: 'defaults',
    sourceLabel: 'Engine defaults',
  },
  {
    id: 'storage',
    label: 'Local storage',
    group: 'engineering',
    icon: 'storage',
    description: 'Browser-origin SQLite/OPFS capabilities, quota estimate, and local limits.',
    sourceKind: 'browser',
    sourceLabel: 'Browser local',
  },
  {
    id: 'devices',
    label: 'Devices',
    group: 'engineering',
    icon: 'device',
    description: 'Registered virtual replica count and runtime resource limits.',
    sourceKind: 'defaults',
    sourceLabel: 'Registry + policy',
  },
  {
    id: 'queues',
    label: 'Queues',
    group: 'engineering',
    icon: 'queueStack',
    description: 'PersistentQueueEngine capacity, byte budget, and warning threshold.',
    sourceKind: 'defaults',
    sourceLabel: 'Engine defaults',
  },
  {
    id: 'data',
    label: 'Data & conflicts',
    group: 'engineering',
    icon: 'database',
    description: 'Conservative conflict resolution policy and allowed merge strategies.',
    sourceKind: 'defaults',
    sourceLabel: 'Policy defaults',
  },
  {
    id: 'simulation',
    label: 'Simulation',
    group: 'quality',
    icon: 'chaos',
    description: 'Chaos experiment safety budgets and laboratory isolation boundaries.',
    sourceKind: 'defaults',
    sourceLabel: 'Lab defaults',
  },
  {
    id: 'benchmarks',
    label: 'Benchmarks',
    group: 'quality',
    icon: 'speed',
    description: 'Execution budgets, regression thresholds, and local browser history.',
    sourceKind: 'browser',
    sourceLabel: 'Policy + local',
  },
  {
    id: 'notifications',
    label: 'Notifications',
    group: 'governance',
    icon: 'bell',
    description: 'Your in-app notification categories shared across workspaces.',
    sourceKind: 'personal',
    sourceLabel: 'Personal prefs',
  },
  {
    id: 'audit',
    label: 'Audit & activity',
    group: 'governance',
    icon: 'activity',
    description: 'Immutable audit trail for project lifecycle and configuration changes.',
    sourceKind: 'postgres',
    sourceLabel: 'PostgreSQL',
  },
  {
    id: 'danger',
    label: 'Danger zone',
    group: 'lifecycle',
    icon: 'alert',
    description: 'Archive, restore, or permanently delete this project.',
    sourceKind: 'postgres',
    sourceLabel: 'PostgreSQL',
    destructive: true,
  },
];

const SECTION_ID_SET = new Set<string>(PROJECT_SETTINGS_SECTIONS.map((s) => s.id));

export function parseSettingsSection(value: string | null | undefined): ProjectSettingsSectionId {
  if (value && SECTION_ID_SET.has(value)) {
    return value as ProjectSettingsSectionId;
  }
  return 'general';
}

export function getSettingsSectionMeta(id: ProjectSettingsSectionId): ProjectSettingsSectionMeta {
  return PROJECT_SETTINGS_SECTIONS.find((s) => s.id === id) ?? DEFAULT_SETTINGS_SECTION;
}

export function getSectionsByGroup(
  groupId: ProjectSettingsGroupId,
): readonly ProjectSettingsSectionMeta[] {
  return PROJECT_SETTINGS_SECTIONS.filter((s) => s.group === groupId);
}

export function getGroupForSection(sectionId: ProjectSettingsSectionId): ProjectSettingsGroupId {
  return getSettingsSectionMeta(sectionId).group;
}

export function formatByteLimit(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) {
    const gb = bytes / (1024 * 1024 * 1024);
    return `${Number.isInteger(gb) ? gb : gb.toFixed(1)} GiB`;
  }
  if (bytes >= 1024 * 1024) {
    const mb = bytes / (1024 * 1024);
    return `${Number.isInteger(mb) ? mb : mb.toFixed(1)} MiB`;
  }
  if (bytes >= 1024) {
    const kb = bytes / 1024;
    return `${Number.isInteger(kb) ? kb : kb.toFixed(1)} KiB`;
  }
  return `${bytes.toLocaleString()} B`;
}
