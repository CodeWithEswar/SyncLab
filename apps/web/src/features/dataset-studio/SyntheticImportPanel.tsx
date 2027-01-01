import { useEffect, useMemo, useState } from 'react';
import {
  DOMAIN_TEMPLATES_V1,
  exportRecordsToCsv,
  generateSyntheticDataset,
  parseCsvSafe,
  type DomainType,
} from '@synclab/core';
import {
  Badge,
  Button,
  Card,
  CodeBlock,
  Dialog,
  DialogContent,
  FieldLabel,
  FormField,
  Icon,
  Input,
  Pagination,
  Select,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Textarea,
} from '@synclab/ui';
import { ExpandableTable } from '../local-storage/ExpandableTable';

export interface SyntheticImportPanelProps {
  readonly domain: DomainType;
  readonly onDomainChange: (domain: DomainType) => void;
}

export function SyntheticImportPanel({ domain, onDomainChange }: SyntheticImportPanelProps) {
  const [seed, setSeed] = useState('synclab-2026');
  const [count, setCount] = useState(6);
  const [edgeCases, setEdgeCases] = useState(true);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 6;
  const [csvInput, setCsvInput] = useState(
    'sku,name,qty\nSKU-01,"Sensor, Pro",15\nSKU-02,"=SUM(A1)",3',
  );
  const [importOpen, setImportOpen] = useState(false);
  const [inspectRecord, setInspectRecord] = useState<Record<string, unknown> | null>(null);
  const [generated, setGenerated] = useState<{
    readonly configFingerprint: string;
    readonly records: readonly Record<string, unknown>[];
  }>({ configFingerprint: '', records: [] });

  useEffect(() => {
    let cancelled = false;
    void generateSyntheticDataset({
      domainType: domain,
      seed,
      count: Math.max(1, Math.min(50, Math.floor(count || 1))),
      schemaVersion: 1,
      includeEdgeCases: edgeCases,
    }).then((res) => {
      if (!cancelled) {
        setGenerated({ configFingerprint: res.configFingerprint, records: res.records });
        setPage(1);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [domain, seed, count, edgeCases]);

  const filteredRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return generated.records;
    return generated.records.filter((r) => JSON.stringify(r).toLowerCase().includes(q));
  }, [generated.records, search]);

  const totalPages = Math.max(1, Math.ceil(filteredRecords.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageItems = filteredRecords.slice((safePage - 1) * pageSize, safePage * pageSize);

  const csvCheck = useMemo(() => parseCsvSafe(csvInput), [csvInput]);
  const csvSafeExport = useMemo(() => {
    const first = generated.records[0];
    return first ? exportRecordsToCsv(generated.records.slice(0, 3), Object.keys(first)) : '';
  }, [generated.records]);

  const handleDownloadCsv = () => {
    const first = generated.records[0];
    if (!first) return;
    const csv = exportRecordsToCsv(generated.records, Object.keys(first));
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `synclab-${domain}-${seed}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex w-full min-w-0 flex-col gap-4">
      {/* Compact toolbar */}
      <Card className="flex w-full min-w-0 flex-col gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:p-4">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <FormField className="col-span-2 lg:col-span-1">
            <FieldLabel htmlFor="gen-domain">Template domain</FieldLabel>
            <Select
              id="gen-domain"
              value={domain}
              onValueChange={(val) => onDomainChange(val as DomainType)}
              options={DOMAIN_TEMPLATES_V1.map((t) => ({
                value: t.templateId,
                label: t.name,
              }))}
            />
          </FormField>
          <FormField className="min-w-0">
            <FieldLabel htmlFor="gen-seed">Deterministic seed</FieldLabel>
            <Input
              id="gen-seed"
              value={seed}
              onChange={(e) => setSeed(e.target.value)}
              className="min-w-0"
            />
          </FormField>
          <FormField className="min-w-0">
            <FieldLabel htmlFor="gen-count">Count (1–50)</FieldLabel>
            <Input
              id="gen-count"
              type="number"
              min={1}
              max={50}
              value={count}
              onChange={(e) => setCount(Number(e.target.value))}
              className="min-w-0"
            />
          </FormField>
          <div className="col-span-2 flex items-center justify-between gap-2 pt-0.5 lg:col-span-1 lg:items-end lg:justify-start lg:pb-2">
            <label
              htmlFor="gen-edge"
              className="flex shrink-0 items-center gap-2 text-xs font-medium text-[var(--foreground)]"
            >
              <Switch id="gen-edge" checked={edgeCases} onCheckedChange={setEdgeCases} />
              Edge cases
            </label>
            <span className="truncate font-mono text-[0.6875rem] text-[var(--foreground-muted)] lg:hidden">
              {generated.configFingerprint ? `${generated.configFingerprint.slice(0, 12)}…` : '…'}
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-2.5 border-t border-[var(--border)] pt-3 sm:flex-row sm:items-center sm:justify-between">
          <span className="hidden truncate font-mono text-[0.6875rem] text-[var(--foreground-muted)] lg:inline">
            Fingerprint:{' '}
            {generated.configFingerprint ? `${generated.configFingerprint.slice(0, 16)}…` : '…'}
          </span>
          <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:shrink-0 sm:items-center sm:ml-auto">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setImportOpen(true)}
              className="w-full min-w-0 justify-center px-3 text-xs whitespace-nowrap sm:w-auto"
            >
              <Icon name="code" size={13} />
              <span className="truncate">Validate CSV</span>
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={!generated.records.length}
              onClick={handleDownloadCsv}
              className="w-full min-w-0 justify-center px-3 text-xs whitespace-nowrap sm:w-auto"
            >
              <Icon name="download" size={13} />
              <span className="truncate">Export CSV</span>
            </Button>
          </div>
        </div>
      </Card>

      {/* Preview metrics */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card className="flex flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
          <span className="text-xs text-[var(--foreground-muted)]">Generated rows</span>
          <span className="font-mono text-2xl font-bold text-[var(--foreground)] tabular-nums">
            {generated.records.length}
          </span>
        </Card>
        <Card className="flex flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
          <span className="text-xs text-[var(--foreground-muted)]">CSV validation</span>
          <div className="pt-0.5">
            <Badge tone={csvCheck.ok ? 'success' : 'danger'} size="compact">
              {csvCheck.ok ? `VALID (${csvCheck.rows.length} rows)` : 'REJECTED'}
            </Badge>
          </div>
        </Card>
        <Card className="flex flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
          <span className="text-xs text-[var(--foreground-muted)]">Email policy</span>
          <span className="font-mono text-xs font-semibold text-[var(--foreground)]">
            @example.invalid
          </span>
        </Card>
        <Card className="flex flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
          <span className="text-xs text-[var(--foreground-muted)]">Export guard</span>
          <span className="text-xs font-semibold text-[var(--foreground)]">
            Formula-safe RFC 4180
          </span>
        </Card>
      </div>

      {/* Preview table */}
      <Card className="space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-sm font-semibold text-[var(--foreground)]">Seeded dataset preview</h2>
          <Input
            aria-label="Filter generated rows"
            placeholder="Search generated records…"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className="h-8 sm:max-w-xs"
          />
        </div>
        <ExpandableTable title={`Synthetic preview (${filteredRecords.length})`}>
          <Table className="min-w-[34rem]">
            <TableHeader>
              <TableRow>
                <TableHead>ID</TableHead>
                <TableHead>Payload preview</TableHead>
                <TableHead className="text-right">Details</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pageItems.map((r) => (
                <TableRow key={String(r['id'])}>
                  <TableCell className="font-mono text-xs whitespace-nowrap">
                    {String(r['id']).slice(0, 12)}
                  </TableCell>
                  <TableCell className="max-w-[24rem] truncate font-mono text-xs text-[var(--foreground-secondary)]">
                    {JSON.stringify(r)}
                  </TableCell>
                  <TableCell className="text-right whitespace-nowrap">
                    <Button size="compact" variant="ghost" onClick={() => setInspectRecord(r)}>
                      Inspect
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </ExpandableTable>
        {totalPages > 1 ? (
          <Pagination page={safePage} totalPages={totalPages} onPageChange={setPage} />
        ) : null}
      </Card>

      {/* Formula-safe export preview */}
      <Card className="space-y-2 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
        <h2 className="text-sm font-semibold text-[var(--foreground)]">
          Formula-injection-safe CSV export preview (DATA-023)
        </h2>
        <CodeBlock language="text" code={csvSafeExport || 'No records generated.'} />
      </Card>

      {/* Safe CSV import validator dialog */}
      <Dialog open={importOpen} onOpenChange={setImportOpen}>
        <DialogContent
          title="Safe CSV import validator (RFC 4180)"
          description="Validates quoted cells, column counts, prototype keys, and file size limits without mutating project tables."
          className="max-h-[90dvh] w-[calc(100vw-1.5rem)] max-w-lg"
        >
          <div className="space-y-3">
            <FormField>
              <FieldLabel htmlFor="csv-import-text">CSV input sample</FieldLabel>
              <Textarea
                id="csv-import-text"
                rows={6}
                className="font-mono text-xs"
                value={csvInput}
                onChange={(e) => setCsvInput(e.target.value)}
              />
            </FormField>
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-[var(--foreground-muted)]">Validation result</span>
              <Badge tone={csvCheck.ok ? 'success' : 'danger'} size="compact">
                {csvCheck.ok ? `VALID (${csvCheck.rows.length} rows)` : 'REJECTED'}
              </Badge>
            </div>
            {csvCheck.issues.length > 0 ? (
              <ul className="space-y-1 rounded-[var(--radius-panel)] border border-[var(--danger-border)] bg-[var(--danger-bg)] p-3 text-xs text-[var(--danger-foreground)]">
                {csvCheck.issues.map((issue, idx) => (
                  <li key={`${issue.code}-${idx}`} className="font-mono">
                    {issue.path}: {issue.message}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={inspectRecord !== null} onOpenChange={(o) => !o && setInspectRecord(null)}>
        <DialogContent
          title="Synthetic record inspector"
          description="Deterministic seeded laboratory record."
          className="max-h-[90dvh] w-[calc(100vw-1.5rem)] max-w-lg"
        >
          {inspectRecord ? (
            <CodeBlock language="json" code={JSON.stringify(inspectRecord, null, 2)} />
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
