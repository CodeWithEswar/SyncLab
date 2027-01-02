import { useMemo } from 'react';
import {
  Accordion,
  Alert,
  FieldError,
  FieldLabel,
  FormField,
  Input,
  Select,
  Textarea,
} from '@synclab/ui';
import type { ProtocolValidationResult } from '@synclab/protocol';

export interface ProtocolFieldsEditorProps {
  readonly jsonText: string;
  readonly onChangeJson: (nextJson: string) => void;
  readonly readOnly: boolean;
  readonly validationResult: ProtocolValidationResult | null;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Structured Fields editor operating directly against the single `jsonText` draft source
 * of truth. Falls back honestly without discarding invalid JSON or unsupported message shapes.
 */
export function ProtocolFieldsEditor({
  jsonText,
  onChangeJson,
  readOnly,
  validationResult,
}: ProtocolFieldsEditorProps) {
  const parsed = useMemo(() => {
    try {
      const value: unknown = JSON.parse(jsonText);
      return { ok: true as const, value };
    } catch {
      return { ok: false as const, value: null };
    }
  }, [jsonText]);

  const issueByPath = useMemo(() => {
    const map = new Map<string, string>();
    if (validationResult && !validationResult.valid) {
      for (const issue of validationResult.issues) {
        if (!map.has(issue.path)) map.set(issue.path, issue.message);
      }
    }
    return map;
  }, [validationResult]);

  if (!parsed.ok) {
    return (
      <Alert
        tone="warning"
        title="JSON syntax needs attention"
        description="Switch to JSON view to fix formatting. Your draft text has been preserved."
      />
    );
  }

  if (!isPlainRecord(parsed.value)) {
    return (
      <Alert
        tone="info"
        title="Use JSON view for this input"
        description="Structured fields require a top-level JSON object."
      />
    );
  }

  const obj = parsed.value;
  const isOperationEnvelope = !('messageType' in obj) && isPlainRecord(obj['operation']);

  if (!isOperationEnvelope) {
    return (
      <Alert
        tone="info"
        title={`Switch to JSON view to edit ${typeof obj['messageType'] === 'string' ? obj['messageType'] : 'this message'}`}
        description="Structured field editing supports operation envelopes (create, update, delete). Full editing for handshake, push, pull, and checkpoint messages is available in JSON view."
      />
    );
  }

  const op = obj['operation'] as Record<string, unknown>;
  const opType =
    op['type'] === 'create' || op['type'] === 'update' || op['type'] === 'delete'
      ? op['type']
      : 'update';

  const updateRoot = (patch: Record<string, unknown>) => {
    onChangeJson(JSON.stringify({ ...obj, ...patch }, null, 2));
  };

  const updateOperationType = (nextType: 'create' | 'update' | 'delete') => {
    if (nextType === 'delete') {
      updateRoot({
        operation: { type: 'delete' },
        baseRevision: obj['baseRevision'] ?? '1',
      });
    } else if (nextType === 'create') {
      const nextPayload = isPlainRecord(op['payload']) ? op['payload'] : {};
      updateRoot({
        operation: { type: 'create', payload: nextPayload },
        baseRevision: null,
      });
    } else {
      const nextPayload = isPlainRecord(op['payload']) ? op['payload'] : {};
      updateRoot({
        operation: { type: 'update', payload: nextPayload },
        baseRevision: obj['baseRevision'] ?? '1',
      });
    }
  };

  const payloadText =
    opType === 'delete' ? '' : JSON.stringify(isPlainRecord(op['payload']) ? op['payload'] : {}, null, 2);

  return (
    <div className="space-y-3.5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <FormField>
          <FieldLabel htmlFor="pf-op-type">Operation type</FieldLabel>
          <Select
            id="pf-op-type"
            disabled={readOnly}
            value={opType}
            onValueChange={(v) => updateOperationType(v as 'create' | 'update' | 'delete')}
            options={[
              { value: 'create', label: 'Create' },
              { value: 'update', label: 'Update (full replace)' },
              { value: 'delete', label: 'Delete (tombstone)' },
            ]}
          />
        </FormField>

        <FormField>
          <FieldLabel htmlFor="pf-protocol-version">Protocol version</FieldLabel>
          <Input
            id="pf-protocol-version"
            type="number"
            disabled={readOnly}
            value={typeof obj['protocolVersion'] === 'number' ? String(obj['protocolVersion']) : ''}
            onChange={(e) => {
              const raw = e.target.value.trim();
              updateRoot({ protocolVersion: raw === '' ? null : Number(raw) });
            }}
            className="font-mono text-xs"
          />
          {issueByPath.has('protocolVersion') ? (
            <FieldError>{issueByPath.get('protocolVersion')}</FieldError>
          ) : null}
        </FormField>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <FormField>
          <FieldLabel htmlFor="pf-op-id">Operation ID</FieldLabel>
          <Input
            id="pf-op-id"
            disabled={readOnly}
            value={typeof obj['operationId'] === 'string' ? obj['operationId'] : ''}
            onChange={(e) => updateRoot({ operationId: e.target.value })}
            className="font-mono text-xs"
          />
          {issueByPath.has('operationId') ? (
            <FieldError>{issueByPath.get('operationId')}</FieldError>
          ) : null}
        </FormField>

        <FormField>
          <FieldLabel htmlFor="pf-base-rev">Base revision</FieldLabel>
          <Input
            id="pf-base-rev"
            disabled={readOnly}
            placeholder={opType === 'create' ? 'null (required for create)' : 'e.g. 1'}
            value={obj['baseRevision'] === null || obj['baseRevision'] === undefined ? '' : String(obj['baseRevision'])}
            onChange={(e) => {
              const trimmed = e.target.value.trim();
              updateRoot({ baseRevision: trimmed === '' ? null : trimmed });
            }}
            className="font-mono text-xs"
          />
          {issueByPath.has('baseRevision') ? (
            <FieldError>{issueByPath.get('baseRevision')}</FieldError>
          ) : null}
        </FormField>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <FormField>
          <FieldLabel htmlFor="pf-record-id">Record ID</FieldLabel>
          <Input
            id="pf-record-id"
            disabled={readOnly}
            value={typeof obj['recordId'] === 'string' ? obj['recordId'] : ''}
            onChange={(e) => updateRoot({ recordId: e.target.value })}
            className="font-mono text-xs"
          />
          {issueByPath.has('recordId') ? (
            <FieldError>{issueByPath.get('recordId')}</FieldError>
          ) : null}
        </FormField>

        <FormField>
          <FieldLabel htmlFor="pf-collection-id">Collection ID</FieldLabel>
          <Input
            id="pf-collection-id"
            disabled={readOnly}
            value={typeof obj['collectionId'] === 'string' ? obj['collectionId'] : ''}
            onChange={(e) => updateRoot({ collectionId: e.target.value })}
            className="font-mono text-xs"
          />
          {issueByPath.has('collectionId') ? (
            <FieldError>{issueByPath.get('collectionId')}</FieldError>
          ) : null}
        </FormField>
      </div>

      {opType !== 'delete' ? (
        <FormField>
          <FieldLabel htmlFor="pf-payload">Payload (JSON object)</FieldLabel>
          <Textarea
            id="pf-payload"
            rows={5}
            disabled={readOnly}
            value={payloadText}
            onChange={(e) => {
              try {
                const nextPayload: unknown = JSON.parse(e.target.value);
                if (isPlainRecord(nextPayload)) {
                  updateRoot({ operation: { ...op, payload: nextPayload } });
                }
              } catch {
                // Keep previous valid structured payload; switch to JSON view for arbitrary drafts.
              }
            }}
            spellCheck={false}
            className="font-mono text-xs"
          />
          {issueByPath.has('operation.payload') ? (
            <FieldError>{issueByPath.get('operation.payload')}</FieldError>
          ) : null}
        </FormField>
      ) : null}

      <Accordion title="Scope & metadata fields" variant="settings">
        <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
          <FormField>
            <FieldLabel htmlFor="pf-workspace-id">Workspace ID</FieldLabel>
            <Input
              id="pf-workspace-id"
              disabled={readOnly}
              value={typeof obj['workspaceId'] === 'string' ? obj['workspaceId'] : ''}
              onChange={(e) => updateRoot({ workspaceId: e.target.value })}
              className="font-mono text-xs"
            />
          </FormField>
          <FormField>
            <FieldLabel htmlFor="pf-project-id">Project ID</FieldLabel>
            <Input
              id="pf-project-id"
              disabled={readOnly}
              value={typeof obj['projectId'] === 'string' ? obj['projectId'] : ''}
              onChange={(e) => updateRoot({ projectId: e.target.value })}
              className="font-mono text-xs"
            />
          </FormField>
          <FormField>
            <FieldLabel htmlFor="pf-device-id">Device ID</FieldLabel>
            <Input
              id="pf-device-id"
              disabled={readOnly}
              value={typeof obj['deviceId'] === 'string' ? obj['deviceId'] : ''}
              onChange={(e) => updateRoot({ deviceId: e.target.value })}
              className="font-mono text-xs"
            />
          </FormField>
          <FormField>
            <FieldLabel htmlFor="pf-schema-version">Schema version</FieldLabel>
            <Input
              id="pf-schema-version"
              type="number"
              disabled={readOnly}
              value={typeof obj['schemaVersion'] === 'number' ? String(obj['schemaVersion']) : ''}
              onChange={(e) => {
                const raw = e.target.value.trim();
                updateRoot({ schemaVersion: raw === '' ? null : Number(raw) });
              }}
              className="font-mono text-xs"
            />
          </FormField>
          <FormField className="sm:col-span-2">
            <FieldLabel htmlFor="pf-created-at">Created timestamp (ISO-8601)</FieldLabel>
            <Input
              id="pf-created-at"
              disabled={readOnly}
              value={typeof obj['createdAt'] === 'string' ? obj['createdAt'] : ''}
              onChange={(e) => updateRoot({ createdAt: e.target.value })}
              className="font-mono text-xs"
            />
          </FormField>
        </div>
      </Accordion>
    </div>
  );
}
