import { useMemo, useState } from 'react';
import {
  DEPLOYMENT_READINESS_GATES,
  ENVIRONMENT_REGISTRY,
  PUBLIC_PACKAGE_INVENTORY,
  calculateInfrastructureBudget,
  evaluateDeploymentReadiness,
  type DeploymentGateStatus,
} from '@synclab/core';
import {
  Alert,
  Badge,
  Button,
  Input,
  PanelBody,
  PanelHeader,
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
} from '@synclab/ui';
import { ContentPanel, PageHeader, PageLayout } from '../../layouts/page-layout/PageLayout';

const STATUS_CYCLE: readonly DeploymentGateStatus[] = ['unknown', 'pass', 'blocked', 'fail'];

function gateTone(status: DeploymentGateStatus): 'success' | 'danger' | 'warning' | 'neutral' {
  if (status === 'pass') return 'success';
  if (status === 'fail') return 'danger';
  if (status === 'blocked') return 'warning';
  return 'neutral';
}

export default function ReleaseStudioPage() {
  const [statuses, setStatuses] = useState<Record<string, DeploymentGateStatus>>({});
  const [webDocsMonthly, setWebDocsMonthly] = useState(0);
  const [apiMonthly, setApiMonthly] = useState(150);
  const [dbMonthly, setDbMonthly] = useState(0);
  const [monitoringMonthly, setMonitoringMonthly] = useState(0);
  const [domainYearly, setDomainYearly] = useState(800);
  const [annualBudget, setAnnualBudget] = useState(3000);

  const summary = useMemo(() => evaluateDeploymentReadiness(statuses), [statuses]);

  const budget = useMemo(
    () =>
      calculateInfrastructureBudget({
        frontendDocsMonthlyInr: webDocsMonthly,
        backendApiMonthlyInr: apiMonthly,
        databaseMonthlyInr: dbMonthly,
        monitoringBackupsMonthlyInr: monitoringMonthly,
        domainYearlyInr: domainYearly,
        annualBudgetInr: annualBudget,
      }),
    [annualBudget, apiMonthly, dbMonthly, domainYearly, monitoringMonthly, webDocsMonthly],
  );

  const cycleGate = (id: string) => {
    setStatuses((prev) => {
      const current = prev[id] ?? 'unknown';
      const next = STATUS_CYCLE[(STATUS_CYCLE.indexOf(current) + 1) % STATUS_CYCLE.length];
      return { ...prev, [id]: next ?? 'unknown' };
    });
  };

  return (
    <PageLayout>
      <PageHeader
        title="Deployment & Release Studio"
        description="Local deployment readiness checklist, unpublished package inventory, public/server environment classification, and editable INR budget planner. No live deployments or published packages claimed."
        status={
          <Badge
            tone={
              summary.verdict === 'ready_for_approval'
                ? 'success'
                : summary.verdict === 'failed'
                  ? 'danger'
                  : 'warning'
            }
          >
            {summary.verdict.replace(/_/g, ' ')}
          </Badge>
        }
      />

      <Alert
        tone="warning"
        title="Prepared locally — not publicly deployed"
        description="No production hosting has been provisioned and zero npm packages have been published. Docker build, live Supabase staging/production migrations, OAuth prod origins, backup/restore drills, and owner sign-off remain required before launch."
      />

      <Tabs defaultValue="readiness" className="space-y-4">
        <TabsList aria-label="Deployment and Release Studio sections">
          <TabsTrigger value="readiness">Readiness Gates</TabsTrigger>
          <TabsTrigger value="budget">Budget Planner (INR)</TabsTrigger>
          <TabsTrigger value="packages">Packages &amp; Env</TabsTrigger>
        </TabsList>

        <TabsContent value="readiness" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[var(--foreground)]">
                  Phase 39 Deployment Readiness Checklist
                </h2>
                <Button variant="ghost" size="compact" onClick={() => setStatuses({})}>
                  Reset gates
                </Button>
              </div>
            </PanelHeader>
            <PanelBody className="space-y-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="text-xs text-[var(--foreground-muted)]">Passed</div>
                  <div className="mt-1 font-mono text-2xl font-semibold">{summary.passed}</div>
                </div>
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="text-xs text-[var(--foreground-muted)]">Failed</div>
                  <div className="mt-1 font-mono text-2xl font-semibold">{summary.failed}</div>
                </div>
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="text-xs text-[var(--foreground-muted)]">Blocked</div>
                  <div className="mt-1 font-mono text-2xl font-semibold">{summary.blocked}</div>
                </div>
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="text-xs text-[var(--foreground-muted)]">Unknown</div>
                  <div className="mt-1 font-mono text-2xl font-semibold">{summary.unknown}</div>
                </div>
              </div>

              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Gate</TableHead>
                      <TableHead>Category</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {DEPLOYMENT_READINESS_GATES.map((gate) => {
                      const status = statuses[gate.id] ?? 'unknown';
                      return (
                        <TableRow key={gate.id}>
                          <TableCell className="text-xs font-medium">{gate.label}</TableCell>
                          <TableCell className="font-mono text-xs">{gate.category}</TableCell>
                          <TableCell>
                            <Badge tone={gateTone(status)}>{status}</Badge>
                          </TableCell>
                          <TableCell>
                            <Button
                              variant="secondary"
                              size="compact"
                              aria-label={`Cycle ${gate.label}`}
                              onClick={() => cycleGate(gate.id)}
                            >
                              Toggle status
                            </Button>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="budget" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <h2 className="text-sm font-semibold text-[var(--foreground)]">
                Infrastructure Budget Planner (Editable Assumptions)
              </h2>
            </PanelHeader>
            <PanelBody className="space-y-4">
              <p className="text-xs text-[var(--foreground-secondary)]">
                Editable planning assumptions in INR — not verified hosting prices. Excludes taxes,
                usage overages, and exchange-rate fluctuations.
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <label className="space-y-1 text-xs">
                  <span className="text-[var(--foreground-muted)]">
                    Frontend &amp; docs / month
                  </span>
                  <Input
                    type="number"
                    min={0}
                    value={webDocsMonthly}
                    onChange={(e) => setWebDocsMonthly(Number(e.target.value) || 0)}
                  />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="text-[var(--foreground-muted)]">Backend API / month</span>
                  <Input
                    type="number"
                    min={0}
                    value={apiMonthly}
                    onChange={(e) => setApiMonthly(Number(e.target.value) || 0)}
                  />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="text-[var(--foreground-muted)]">Database / month</span>
                  <Input
                    type="number"
                    min={0}
                    value={dbMonthly}
                    onChange={(e) => setDbMonthly(Number(e.target.value) || 0)}
                  />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="text-[var(--foreground-muted)]">
                    Monitoring &amp; backups / month
                  </span>
                  <Input
                    type="number"
                    min={0}
                    value={monitoringMonthly}
                    onChange={(e) => setMonitoringMonthly(Number(e.target.value) || 0)}
                  />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="text-[var(--foreground-muted)]">Domain / year</span>
                  <Input
                    type="number"
                    min={0}
                    value={domainYearly}
                    onChange={(e) => setDomainYearly(Number(e.target.value) || 0)}
                  />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="text-[var(--foreground-muted)]">Annual budget cap</span>
                  <Input
                    type="number"
                    min={0}
                    value={annualBudget}
                    onChange={(e) => setAnnualBudget(Number(e.target.value) || 0)}
                  />
                </label>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="text-xs text-[var(--foreground-muted)]">Monthly recurring</div>
                  <div className="mt-1 font-mono text-2xl font-semibold">
                    ₹{budget.monthlyRecurringInr.toLocaleString('en-IN')}
                  </div>
                </div>
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="text-xs text-[var(--foreground-muted)]">Estimated annual</div>
                  <div className="mt-1 font-mono text-2xl font-semibold">
                    ₹{budget.estimatedAnnualInr.toLocaleString('en-IN')}
                  </div>
                </div>
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="text-xs text-[var(--foreground-muted)]">Remaining budget</div>
                  <div className="mt-1 font-mono text-2xl font-semibold">
                    ₹{budget.remainingAnnualInr.toLocaleString('en-IN')}
                  </div>
                </div>
              </div>
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="packages" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <h2 className="text-sm font-semibold text-[var(--foreground)]">
                Package Distribution Inventory (Not Published)
              </h2>
            </PanelHeader>
            <PanelBody className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Package</TableHead>
                    <TableHead>Local Version</TableHead>
                    <TableHead>Tarball</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {PUBLIC_PACKAGE_INVENTORY.map((pkg) => (
                    <TableRow key={pkg.name}>
                      <TableCell className="font-mono text-xs">{pkg.name}</TableCell>
                      <TableCell className="font-mono text-xs">{pkg.localVersion}</TableCell>
                      <TableCell className="font-mono text-xs">
                        {pkg.packedFiles} files · {pkg.unpackedSize}
                      </TableCell>
                      <TableCell>
                        <Badge tone="warning">{pkg.publishStatus}</Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </PanelBody>
          </ContentPanel>

          <ContentPanel>
            <PanelHeader>
              <h2 className="text-sm font-semibold text-[var(--foreground)]">
                Environment Classification Registry (Zero Secret Values)
              </h2>
            </PanelHeader>
            <PanelBody className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Variable</TableHead>
                    <TableHead>App</TableHead>
                    <TableHead>Scope</TableHead>
                    <TableHead>Purpose</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {ENVIRONMENT_REGISTRY.map((envVar) => (
                    <TableRow key={envVar.name}>
                      <TableCell className="font-mono text-xs">{envVar.name}</TableCell>
                      <TableCell className="font-mono text-xs">{envVar.app}</TableCell>
                      <TableCell>
                        <Badge tone={envVar.secret ? 'danger' : 'neutral'}>
                          {envVar.secret ? 'secret' : envVar.visibility}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs">{envVar.purpose}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </PanelBody>
          </ContentPanel>
        </TabsContent>
      </Tabs>
    </PageLayout>
  );
}
