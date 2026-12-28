import type { DomainType } from '../datasets/contracts.js';

export type DomainInvariantStatus = 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'BLOCKED' | 'NOT_EVALUATED';

export type DomainInvariantSeverity = 'critical' | 'required' | 'informational';

export interface DomainCommand<TPayload = unknown> {
  readonly commandId: string;
  readonly operationId: string;
  readonly workspaceId: string;
  readonly projectId: string;
  readonly deviceId: string;
  readonly collectionId: string;
  readonly domainType: DomainType;
  readonly commandType: string;
  readonly schemaVersion: number;
  readonly payload: TPayload;
  readonly createdAt: string;
}

export interface DomainTransactionReceipt {
  readonly receiptId: string;
  readonly operationId: string;
  readonly commandId: string;
  readonly domainType: DomainType;
  readonly commandType: string;
  readonly status: 'accepted' | 'duplicate' | 'rejected';
  readonly reason: string | null;
  readonly affectedRecordIds: readonly string[];
  readonly committedAt: string;
  readonly authoritative: boolean;
}

export interface DomainInvariantResult {
  readonly invariantId: string;
  readonly domainType: DomainType;
  readonly severity: DomainInvariantSeverity;
  readonly status: DomainInvariantStatus;
  readonly expected: string;
  readonly actual: string;
  readonly evaluationBoundary: string;
  readonly evidenceRefs: readonly string[];
}

export interface DomainTemplateV1 {
  readonly templateId: DomainType;
  readonly version: number;
  readonly name: string;
  readonly description: string;
  readonly requiredCollections: readonly string[];
  readonly supportedCommands: readonly string[];
  readonly conflictStrategy: string;
  readonly supportedAssertions: readonly string[];
  readonly laboratoryOnlyNotice: string;
}
