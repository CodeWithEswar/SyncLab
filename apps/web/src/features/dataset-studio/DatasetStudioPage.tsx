import { useMemo, useState } from 'react';
import {
  DOMAIN_CHAOS_ACTIONS,
  DOMAIN_CHAOS_ASSERTIONS,
  DOMAIN_TEMPLATES_V1,
  type DomainTemplateV1,
  type DomainType,
} from '@synclab/core';
import {
  Badge,
  Button,
  Card,
  Dialog,
  DialogContent,
  Icon,
  Input,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  type SyncLabIconName,
} from '@synclab/ui';
import { PageHeader, PageLayout } from '../../layouts/page-layout/PageLayout';
import { useSimulationReplicas } from '../devices/SimulationReplicas';
import { FinancialLedgerPanel, type LedgerLabState } from './FinancialLedgerPanel';
import { InventoryLabPanel, type InventoryLabState } from './InventoryLabPanel';
import { SyntheticImportPanel } from './SyntheticImportPanel';

function templateIcon(templateId: DomainType): SyncLabIconName {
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

export default function DatasetStudioPage() {
  const { picker, a, b, workspaceId, projectId } = useSimulationReplicas();
  const [tab, setTab] = useState('inventory');
  const [templateSearch, setTemplateSearch] = useState('');
  const [selectedTemplate, setSelectedTemplate] = useState<DomainTemplateV1 | null>(null);
  const [invResult, setInvResult] = useState<InventoryLabState | null>(null);
  const [ledgerResult, setLedgerResult] = useState<LedgerLabState | null>(null);
  const [syntheticDomain, setSyntheticDomain] = useState<DomainType>('inventory');

  const filteredTemplates = useMemo(() => {
    const q = templateSearch.trim().toLowerCase();
    if (!q) return DOMAIN_TEMPLATES_V1;
    return DOMAIN_TEMPLATES_V1.filter((t) =>
      `${t.name} ${t.description} ${t.conflictStrategy} ${t.templateId}`.toLowerCase().includes(q),
    );
  }, [templateSearch]);

  const handleUseTemplate = (tpl: DomainTemplateV1) => {
    setSelectedTemplate(null);
    if (tpl.templateId === 'inventory') {
      setTab('inventory');
    } else if (tpl.templateId === 'financial-ledger') {
      setTab('ledger');
    } else {
      setSyntheticDomain(tpl.templateId);
      setTab('synthetic');
    }
  };

  return (
    <PageLayout variant="wide">
      <PageHeader
        title="Dataset & Transaction Studio"
        description="Dynamic schemas, immutable inventory movements, exact BigInt double-entry ledger, synthetic datasets, and domain invariants."
      />

      {picker}

      <Tabs value={tab} onValueChange={setTab} className="w-full min-w-0">
        <div className="scrollbar-none overflow-x-auto pb-1">
          <TabsList aria-label="Dataset Studio sections" className="inline-flex flex-nowrap">
            <TabsTrigger value="overview" className="whitespace-nowrap">
              Templates
            </TabsTrigger>
            <TabsTrigger value="inventory" className="whitespace-nowrap">
              Inventory Lab
            </TabsTrigger>
            <TabsTrigger value="ledger" className="whitespace-nowrap">
              Financial Ledger
            </TabsTrigger>
            <TabsTrigger value="synthetic" className="whitespace-nowrap">
              Synthetic &amp; Import
            </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="overview" className="min-w-0 space-y-4 pt-2">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <Input
              aria-label="Search templates"
              placeholder="Search templates or conflict strategies…"
              value={templateSearch}
              onChange={(e) => setTemplateSearch(e.target.value)}
              className="h-9 sm:max-w-xs"
            />
            <span className="text-xs text-[var(--foreground-muted)] tabular-nums">
              {filteredTemplates.length} template{filteredTemplates.length === 1 ? '' : 's'}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            {filteredTemplates.map((tpl) => (
              <Card
                key={tpl.templateId}
                className="flex min-w-0 flex-col gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div className="flex size-9 shrink-0 items-center justify-center rounded-[var(--radius-navigation)] border border-[var(--border)] bg-[var(--surface-elevated)]/45 text-[var(--foreground)]">
                      <Icon name={templateIcon(tpl.templateId)} size={16} />
                    </div>
                    <div className="min-w-0">
                      <h2 className="truncate text-sm font-bold text-[var(--foreground)]">
                        {tpl.name}
                      </h2>
                      <p className="truncate font-mono text-[0.6875rem] text-[var(--foreground-muted)]">
                        v{tpl.version} · {tpl.templateId}
                      </p>
                    </div>
                  </div>
                </div>

                <p className="text-xs leading-relaxed text-[var(--foreground-muted)]">
                  {tpl.description}
                </p>

                <div className="flex flex-wrap gap-1">
                  {tpl.supportedCommands.slice(0, 3).map((cmd) => (
                    <Badge key={cmd} tone="neutral" size="compact">
                      {cmd}
                    </Badge>
                  ))}
                </div>

                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="mt-auto w-full rounded-full"
                  onClick={() => setSelectedTemplate(tpl)}
                >
                  Use template
                </Button>
              </Card>
            ))}
          </div>

          <Card className="space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[var(--foreground)]">
                Chaos Studio &amp; Playground assertions
              </h2>
              <span className="font-mono text-xs text-[var(--foreground-muted)] tabular-nums">
                {DOMAIN_CHAOS_ACTIONS.length} actions · {DOMAIN_CHAOS_ASSERTIONS.length} assertions
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {DOMAIN_CHAOS_ASSERTIONS.map((assertion) => (
                <Badge key={assertion} tone="info" size="compact">
                  {assertion}
                </Badge>
              ))}
            </div>
          </Card>
        </TabsContent>

        <TabsContent value="inventory" className="min-w-0 pt-2">
          <InventoryLabPanel
            workspaceId={workspaceId}
            projectId={projectId}
            sourceDevice={a}
            peerDevice={b}
            result={invResult}
            onResultChange={setInvResult}
          />
        </TabsContent>

        <TabsContent value="ledger" className="min-w-0 pt-2">
          <FinancialLedgerPanel
            workspaceId={workspaceId}
            projectId={projectId}
            sourceDevice={a}
            result={ledgerResult}
            onResultChange={setLedgerResult}
          />
        </TabsContent>

        <TabsContent value="synthetic" className="min-w-0 pt-2">
          <SyntheticImportPanel domain={syntheticDomain} onDomainChange={setSyntheticDomain} />
        </TabsContent>
      </Tabs>

      {/* Template preview & open dialog */}
      <Dialog
        open={selectedTemplate !== null}
        onOpenChange={(open) => !open && setSelectedTemplate(null)}
      >
        <DialogContent
          title={selectedTemplate?.name ?? 'Template'}
          description={selectedTemplate?.description ?? ''}
          className="max-h-[90dvh] w-[calc(100vw-1.5rem)] max-w-md"
          footer={
            selectedTemplate ? (
              <div className="flex w-full justify-end gap-2">
                <Button variant="ghost" size="sm" onClick={() => setSelectedTemplate(null)}>
                  Cancel
                </Button>
                <Button size="sm" onClick={() => handleUseTemplate(selectedTemplate)}>
                  Open in studio
                </Button>
              </div>
            ) : null
          }
        >
          {selectedTemplate ? (
            <div className="space-y-3 text-xs">
              <dl className="divide-y divide-[var(--border)] rounded-[var(--radius-panel)] border border-[var(--border)] px-3">
                <div className="flex items-center justify-between gap-2 py-2">
                  <dt className="text-[var(--foreground-muted)]">Conflict strategy</dt>
                  <dd className="min-w-0 truncate font-mono text-[var(--foreground)]">
                    {selectedTemplate.conflictStrategy}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2 py-2">
                  <dt className="text-[var(--foreground-muted)]">Collections</dt>
                  <dd className="font-mono text-[var(--foreground)]">
                    {selectedTemplate.requiredCollections.join(', ')}
                  </dd>
                </div>
              </dl>
              <div className="space-y-1">
                <p className="font-medium text-[var(--foreground)]">Supported commands</p>
                <div className="flex flex-wrap gap-1">
                  {selectedTemplate.supportedCommands.map((cmd) => (
                    <Badge key={cmd} tone="neutral" size="compact">
                      {cmd}
                    </Badge>
                  ))}
                </div>
              </div>
              <p className="leading-relaxed text-[var(--foreground-muted)]">
                {selectedTemplate.laboratoryOnlyNotice}
              </p>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </PageLayout>
  );
}
