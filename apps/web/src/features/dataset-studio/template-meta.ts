import type { DomainTemplateV1, DomainType } from '@synclab/core';
import type { SyncLabIconName } from '@synclab/ui';

export function getTemplateIcon(templateId: DomainType): SyncLabIconName {
  switch (templateId) {
    case 'inventory':
      return 'package';
    case 'financial-ledger':
      return 'analytics';
    case 'task-management':
      return 'queue';
    case 'notes':
      return 'book';
    case 'contacts':
      return 'user';
    case 'distributed-counter':
      return 'convergence';
    default:
      return 'layers';
  }
}

export function formatConflictStrategy(strategy: string): string {
  switch (strategy) {
    case 'operation_merge_with_authoritative_constraint':
      return 'Authoritative constraint merge';
    case 'authoritative_double_entry_immutable':
      return 'Immutable double-entry ledger';
    case 'three_way_field_merge':
      return '3-way field merge';
    case 'manual_or_conservative_three_way':
      return 'Conservative 3-way merge';
    case 'field_level_merge_manual_dedup':
      return 'Field merge & manual dedup';
    case 'crdt_semilattice_merge':
      return 'CRDT semilattice merge';
    case 'configurable_registered_policy':
      return 'Configurable registered policy';
    default:
      return strategy.replace(/_/g, ' ');
  }
}

export function getTemplateTargetStudio(templateId: DomainType): {
  readonly tab: 'inventory' | 'ledger' | 'synthetic';
  readonly label: string;
} {
  if (templateId === 'inventory') {
    return { tab: 'inventory', label: 'Inventory Lab' };
  }
  if (templateId === 'financial-ledger') {
    return { tab: 'ledger', label: 'Financial Ledger' };
  }
  return { tab: 'synthetic', label: 'Synthetic & Import' };
}

export function getTemplateSummaryLabel(template: DomainTemplateV1): string {
  const c = template.requiredCollections.length;
  const cmd = template.supportedCommands.length;
  return `${c} collection${c === 1 ? '' : 's'} · ${cmd} command${cmd === 1 ? '' : 's'}`;
}
