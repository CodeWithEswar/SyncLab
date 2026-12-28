import { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  Badge,
  Button,
  CopyableValue,
  FieldError,
  FieldLabel,
  FormField,
  KeyValueList,
  PanelBody,
  PanelHeader,
  SearchInput,
  Select,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
} from '@synclab/ui';
import {
  CAPABILITY_REGISTRY,
  DEFAULT_PROTOCOL_LIMITS,
  FINGERPRINT_EXCLUDED_FIELDS,
  FINGERPRINT_INCLUDED_FIELDS,
  PROTOCOL_COMPATIBILITY_MATRIX,
  PROTOCOL_ERROR_CATALOG,
  PROTOCOL_VERSION,
  computeJsonSha256,
  validateProtocolMessage,
  type ProtocolValidationResult,
} from '@synclab/protocol';
import { ContentPanel, PageHeader, PageLayout } from '../../layouts/page-layout/PageLayout';

type ExampleKind = 'update' | 'create' | 'delete' | 'handshake' | 'push' | 'pull' | 'checkpoint';

const SYNTHETIC_IDS = {
  ws: '00000000-0000-4000-8000-0000000000a1',
  proj: '00000000-0000-4000-8000-0000000000b1',
  dev: '00000000-0000-4000-8000-0000000000c1',
  col: '00000000-0000-4000-8000-0000000000d1',
  rec: '00000000-0000-4000-8000-0000000000e1',
  op1: '00000000-0000-4000-8000-0000000000f1',
  batch: '00000000-0000-4000-8000-000000000099',
} as const;

function buildSyntheticExample(kind: ExampleKind): string {
  const baseOp = {
    protocolVersion: PROTOCOL_VERSION,
    operationId: SYNTHETIC_IDS.op1,
    workspaceId: SYNTHETIC_IDS.ws,
    projectId: SYNTHETIC_IDS.proj,
    deviceId: SYNTHETIC_IDS.dev,
    collectionId: SYNTHETIC_IDS.col,
    recordId: SYNTHETIC_IDS.rec,
    schemaVersion: 1,
    createdAt: '2026-12-28T07:00:00.000Z',
  };

  let obj: unknown;
  switch (kind) {
    case 'create':
      obj = {
        ...baseOp,
        operation: { type: 'create', payload: { product: 'Rice', qty: 100 } },
        baseRevision: null,
      };
      break;
    case 'delete':
      obj = { ...baseOp, operation: { type: 'delete' }, baseRevision: '2' };
      break;
    case 'handshake':
      obj = {
        messageType: 'handshake.request',
        protocolVersion: PROTOCOL_VERSION,
        requestId: 'req-synthetic-1',
        deviceId: SYNTHETIC_IDS.dev,
        projectId: SYNTHETIC_IDS.proj,
        supportedVersions: [1],
        capabilities: ['protocol-validation', 'operation-fingerprints'],
      };
      break;
    case 'push':
      obj = {
        messageType: 'sync.push.request',
        protocolVersion: PROTOCOL_VERSION,
        requestId: 'req-synthetic-push',
        batchId: SYNTHETIC_IDS.batch,
        workspaceId: SYNTHETIC_IDS.ws,
        projectId: SYNTHETIC_IDS.proj,
        deviceId: SYNTHETIC_IDS.dev,
        operations: [
          {
            ...baseOp,
            operation: { type: 'update', payload: { product: 'Rice', qty: 80 } },
            baseRevision: '1',
          },
        ],
      };
      break;
    case 'pull':
      obj = {
        messageType: 'sync.pull.request',
        protocolVersion: PROTOCOL_VERSION,
        requestId: 'req-synthetic-pull',
        workspaceId: SYNTHETIC_IDS.ws,
        projectId: SYNTHETIC_IDS.proj,
        deviceId: SYNTHETIC_IDS.dev,
        streamId: 'default',
        cursor: null,
        limit: 50,
      };
      break;
    case 'checkpoint':
      obj = {
        messageType: 'sync.checkpoint.ack',
        protocolVersion: PROTOCOL_VERSION,
        requestId: 'req-synthetic-ack',
        workspaceId: SYNTHETIC_IDS.ws,
        projectId: SYNTHETIC_IDS.proj,
        deviceId: SYNTHETIC_IDS.dev,
        streamId: 'default',
        appliedCursor: `${SYNTHETIC_IDS.ws}:${SYNTHETIC_IDS.proj}:1`,
      };
      break;
    case 'update':
    default:
      obj = {
        ...baseOp,
        operation: { type: 'update', payload: { product: 'Rice', qty: 80 } },
        baseRevision: '1',
      };
  }
  return JSON.stringify(obj, null, 2);
}

const EXAMPLE_OPTIONS = [
  { value: 'update', label: 'Operation: Update (synthetic)' },
  { value: 'create', label: 'Operation: Create (synthetic)' },
  { value: 'delete', label: 'Operation: Delete (synthetic)' },
  { value: 'handshake', label: 'Handshake Request (synthetic)' },
  { value: 'push', label: 'Push Batch Request (synthetic)' },
  { value: 'pull', label: 'Pull Request (synthetic)' },
  { value: 'checkpoint', label: 'Checkpoint Ack (synthetic)' },
] as const;

export default function ProtocolStudioPage() {
  const [exampleKind, setExampleKind] = useState<ExampleKind>('update');
  const [jsonText, setJsonText] = useState<string>(() => buildSyntheticExample('update'));
  const [syntaxError, setSyntaxError] = useState<string | null>(null);
  const [result, setResult] = useState<ProtocolValidationResult | null>(null);

  const [leftJson, setLeftJson] = useState('{\n  "product": "Rice",\n  "quantity": 80\n}');
  const [rightJson, setRightJson] = useState('{\n  "quantity": 80,\n  "product": "Rice"\n}');
  const [fpState, setFpState] = useState<{
    leftCanonical: string;
    leftHash: string;
    rightCanonical: string;
    rightHash: string;
    error: string | null;
  } | null>(null);

  const [errorSearch, setErrorSearch] = useState('');

  const handleLoadExample = (kind: ExampleKind) => {
    setExampleKind(kind);
    setJsonText(buildSyntheticExample(kind));
    setSyntaxError(null);
    setResult(null);
  };

  const handleValidate = useCallback(() => {
    setSyntaxError(null);
    let parsed: unknown;
    try {
      parsed = JSON.parse(jsonText);
    } catch {
      setSyntaxError('Invalid JSON syntax. Fix formatting before protocol validation.');
      setResult(null);
      return;
    }
    setResult(validateProtocolMessage(parsed, DEFAULT_PROTOCOL_LIMITS));
  }, [jsonText]);

  const handleCompareFingerprints = useCallback(async () => {
    try {
      const leftParsed: unknown = JSON.parse(leftJson);
      const rightParsed: unknown = JSON.parse(rightJson);
      const [left, right] = await Promise.all([
        computeJsonSha256(leftParsed, DEFAULT_PROTOCOL_LIMITS),
        computeJsonSha256(rightParsed, DEFAULT_PROTOCOL_LIMITS),
      ]);
      setFpState({
        leftCanonical: left.canonical,
        leftHash: left.sha256,
        rightCanonical: right.canonical,
        rightHash: right.sha256,
        error: null,
      });
    } catch (err) {
      setFpState({
        leftCanonical: '',
        leftHash: '',
        rightCanonical: '',
        rightHash: '',
        error: err instanceof Error ? err.message : 'Unable to canonicalize inputs.',
      });
    }
  }, [leftJson, rightJson]);

  const filteredErrors = useMemo(() => {
    const q = errorSearch.trim().toLowerCase();
    return Object.values(PROTOCOL_ERROR_CATALOG).filter(
      (entry) =>
        !q ||
        entry.code.toLowerCase().includes(q) ||
        entry.summary.toLowerCase().includes(q) ||
        entry.retry.toLowerCase().includes(q),
    );
  }, [errorSearch]);

  return (
    <PageLayout variant="wide">
      <PageHeader
        title="Protocol Studio"
        description="Build, validate, canonicalize, and fingerprint SyncLab protocol v1 messages using the real @synclab/protocol engine."
        status={
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="info" className="font-mono">
              sync/v{PROTOCOL_VERSION}
            </Badge>
            <Badge tone="outline">Validation only</Badge>
          </div>
        }
      />

      <Alert
        tone="info"
        title="Synthetic contract tooling only"
        description="Examples use synthetic identifiers and never touch real workspace data. Schema validity does NOT prove authorization or database execution (PRO-024, PRO-026)."
      />

      <Tabs defaultValue="validator">
        <TabsList>
          <TabsTrigger value="validator">Builder & Validator</TabsTrigger>
          <TabsTrigger value="serialization">Canonical & Fingerprint Lab</TabsTrigger>
          <TabsTrigger value="compatibility">Compatibility</TabsTrigger>
          <TabsTrigger value="errors">Error Reference</TabsTrigger>
        </TabsList>

        <TabsContent value="validator" className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <FormField className="w-full max-w-xs">
              <FieldLabel htmlFor="proto-example">Synthetic message example</FieldLabel>
              <Select
                id="proto-example"
                value={exampleKind}
                onValueChange={(v) => handleLoadExample(v as ExampleKind)}
                options={EXAMPLE_OPTIONS}
              />
            </FormField>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => handleLoadExample(exampleKind)}>
                Reset example
              </Button>
              <Button size="sm" onClick={handleValidate}>
                Validate message
              </Button>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <ContentPanel>
              <PanelHeader>
                <span className="text-xs font-medium text-[var(--foreground)]">
                  Protocol JSON input
                </span>
              </PanelHeader>
              <PanelBody className="space-y-2">
                <FormField>
                  <FieldLabel htmlFor="proto-json-editor">Message JSON</FieldLabel>
                  <Textarea
                    id="proto-json-editor"
                    rows={16}
                    value={jsonText}
                    onChange={(e) => setJsonText(e.target.value)}
                    spellCheck={false}
                    className="font-mono text-xs leading-relaxed"
                  />
                </FormField>
                {syntaxError ? <FieldError>{syntaxError}</FieldError> : null}
              </PanelBody>
            </ContentPanel>

            <ContentPanel>
              <PanelHeader>
                <span className="text-xs font-medium text-[var(--foreground)]">
                  Validation result
                </span>
              </PanelHeader>
              <PanelBody className="space-y-4">
                {!result ? (
                  <p className="text-xs text-[var(--foreground-muted)]">
                    Click &ldquo;Validate message&rdquo; to execute runtime schema, limit, scope,
                    and prototype-pollution checks.
                  </p>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={result.valid ? 'success' : 'danger'}>
                        {result.valid ? 'Schema Valid' : 'Invalid'}
                      </Badge>
                      <Badge tone="neutral">Executed: false</Badge>
                    </div>
                    <KeyValueList
                      items={[
                        {
                          label: 'Message type',
                          value: result.messageType ?? 'Unknown',
                          mono: true,
                        },
                        {
                          label: 'Protocol version',
                          value:
                            result.protocolVersion !== null
                              ? `v${result.protocolVersion}`
                              : 'Missing',
                          mono: true,
                        },
                        {
                          label: 'Encoded UTF-8 size',
                          value: `${result.encodedBytes} bytes`,
                          mono: true,
                        },
                        {
                          label: 'Validation duration',
                          value: `${result.durationMs} ms`,
                          mono: true,
                        },
                        { label: 'Authorization', value: 'Not verified (local studio)' },
                      ]}
                    />
                    {!result.valid ? (
                      <div className="space-y-2">
                        <p className="font-mono text-xs text-[var(--danger-foreground)]">
                          {result.errorCode}
                        </p>
                        <ul className="space-y-1.5 text-xs">
                          {result.issues.map((issue, idx) => (
                            <li
                              key={`${issue.path}-${idx}`}
                              className="rounded-[var(--radius-xs)] border border-[var(--danger-border)] bg-[var(--danger-subtle)] p-2"
                            >
                              <span className="font-mono text-[var(--foreground)]">
                                {issue.path}
                              </span>
                              {' — '}
                              <span className="text-[var(--foreground-muted)]">
                                {issue.message}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                  </>
                )}
              </PanelBody>
            </ContentPanel>
          </div>
        </TabsContent>

        <TabsContent value="serialization" className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <FormField>
              <FieldLabel htmlFor="fp-left">Payload A</FieldLabel>
              <Textarea
                id="fp-left"
                rows={6}
                value={leftJson}
                onChange={(e) => setLeftJson(e.target.value)}
                spellCheck={false}
                className="font-mono text-xs"
              />
            </FormField>
            <FormField>
              <FieldLabel htmlFor="fp-right">Payload B</FieldLabel>
              <Textarea
                id="fp-right"
                rows={6}
                value={rightJson}
                onChange={(e) => setRightJson(e.target.value)}
                spellCheck={false}
                className="font-mono text-xs"
              />
            </FormField>
          </div>

          <Button size="sm" onClick={() => void handleCompareFingerprints()}>
            Canonicalize & compare SHA-256
          </Button>

          {fpState?.error ? <FieldError>{fpState.error}</FieldError> : null}

          {fpState && !fpState.error ? (
            <ContentPanel>
              <PanelHeader>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium text-[var(--foreground)]">Comparison</span>
                  <Badge tone={fpState.leftHash === fpState.rightHash ? 'success' : 'warning'}>
                    {fpState.leftHash === fpState.rightHash ? 'Identical fingerprint' : 'Different'}
                  </Badge>
                </div>
              </PanelHeader>
              <PanelBody className="space-y-3">
                <div>
                  <p className="text-xs text-[var(--foreground-muted)]">Canonical A</p>
                  <CopyableValue value={fpState.leftCanonical} className="mt-1 w-full break-all" />
                  <p className="mt-1 font-mono text-[0.6875rem] text-[var(--foreground-subtle)] break-all">
                    SHA-256: {fpState.leftHash}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[var(--foreground-muted)]">Canonical B</p>
                  <CopyableValue value={fpState.rightCanonical} className="mt-1 w-full break-all" />
                  <p className="mt-1 font-mono text-[0.6875rem] text-[var(--foreground-subtle)] break-all">
                    SHA-256: {fpState.rightHash}
                  </p>
                </div>
              </PanelBody>
            </ContentPanel>
          ) : null}

          <ContentPanel>
            <PanelBody>
              <KeyValueList
                items={[
                  {
                    label: 'Included immutable fields',
                    value: FINGERPRINT_INCLUDED_FIELDS.join(', '),
                    mono: true,
                  },
                  {
                    label: 'Excluded volatile fields',
                    value: FINGERPRINT_EXCLUDED_FIELDS.join(', '),
                    mono: true,
                  },
                ]}
              />
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="compatibility" className="space-y-4">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Version</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Update Semantics</TableHead>
                <TableHead>Notes</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {PROTOCOL_COMPATIBILITY_MATRIX.map((row) => (
                <TableRow key={row.version}>
                  <TableCell className="font-mono text-xs">v{row.version}</TableCell>
                  <TableCell>
                    <Badge tone="success" className="capitalize">
                      {row.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="font-mono text-xs">{row.updateSemantics}</TableCell>
                  <TableCell className="text-xs text-[var(--foreground-muted)]">
                    {row.notes}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>

          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Capability</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Target Phase</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {CAPABILITY_REGISTRY.map((cap) => (
                <TableRow key={cap.capability}>
                  <TableCell className="font-mono text-xs text-[var(--foreground)]">
                    {cap.capability}
                  </TableCell>
                  <TableCell>
                    <Badge tone={cap.status === 'implemented' ? 'success' : 'outline'}>
                      {cap.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="font-mono text-xs">{cap.phase}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TabsContent>

        <TabsContent value="errors" className="space-y-4">
          <SearchInput
            placeholder="Filter protocol error codes…"
            value={errorSearch}
            onChange={(e) => setErrorSearch(e.target.value)}
            onClear={() => setErrorSearch('')}
            className="max-w-sm"
          />
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Error Code</TableHead>
                <TableHead>Retry Disposition</TableHead>
                <TableHead>Meaning</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredErrors.map((entry) => (
                <TableRow key={entry.code}>
                  <TableCell className="font-mono text-xs text-[var(--foreground)]">
                    {entry.code}
                  </TableCell>
                  <TableCell className="font-mono text-xs">{entry.retry}</TableCell>
                  <TableCell className="text-xs text-[var(--foreground-muted)]">
                    {entry.summary}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TabsContent>
      </Tabs>
    </PageLayout>
  );
}
