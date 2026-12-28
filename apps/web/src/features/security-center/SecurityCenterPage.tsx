import { useMemo, useState } from 'react';
import {
  SECURITY_RELEASE_GATES,
  evaluateSecurityReadiness,
  type SecurityGateStatus,
} from '@synclab/core';
import {
  Alert,
  Badge,
  Button,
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

const STATUS_CYCLE: readonly SecurityGateStatus[] = ['unknown', 'pass', 'blocked', 'fail'];

const AUDIT_HIGHLIGHTS = [
  {
    id: 'P36-RLS-01',
    severity: 'P1',
    status: 'resolved',
    area: 'supabase/migrations/20261228270000_phase25_datasets_and_domains.sql',
    detail:
      'Enabled Row Level Security, revoked anon/write grants, and added authenticated SELECT policy on public.dataset_templates (local-only migration).',
  },
  {
    id: 'P36-SINK-01',
    severity: 'P4',
    status: 'resolved',
    area: 'packages/ui/src/components/technical/index.tsx',
    detail:
      'Verified the raw-HTML sink keyword appeared only inside a JSX comment; 0 executable dynamic-eval, raw-HTML injection, or shell-mode process sinks across production source.',
  },
  {
    id: 'P36-DEP-01',
    severity: 'P4',
    status: 'verified_local',
    area: 'pnpm audit --prod',
    detail:
      '0 known vulnerabilities (info/low/moderate/high/critical = 0) across 16 workspace projects.',
  },
  {
    id: 'P36-LIVE-01',
    severity: 'P2',
    status: 'blocked',
    area: 'Live PostgreSQL RLS / OWASP ZAP / Security Email',
    detail:
      'Remote PostgreSQL Phase 16–25 migrations, dynamic ZAP baseline, and SECURITY.md contact email remain pending owner authorization/infra.',
  },
] as const;

function gateTone(status: SecurityGateStatus): 'success' | 'danger' | 'warning' | 'neutral' {
  if (status === 'pass') return 'success';
  if (status === 'fail') return 'danger';
  if (status === 'blocked') return 'warning';
  return 'neutral';
}

export default function SecurityCenterPage() {
  const [statuses, setStatuses] = useState<Record<string, SecurityGateStatus>>({});

  const summary = useMemo(() => evaluateSecurityReadiness(statuses), [statuses]);

  const cycleGate = (gateId: string) => {
    setStatuses((prev) => {
      const current = prev[gateId] ?? 'unknown';
      const idx = STATUS_CYCLE.indexOf(current);
      const next = STATUS_CYCLE[(idx + 1) % STATUS_CYCLE.length] ?? 'unknown';
      return { ...prev, [gateId]: next };
    });
  };

  const resetGates = () => setStatuses({});

  const verdictLabel = summary.verdict.replace(/_/g, ' ');

  return (
    <PageLayout>
      <PageHeader
        title="Security Command Center"
        description="Manual security release readiness assessment, verified static audit findings, and defense-in-depth control boundaries. No fabricated security scores."
        status={
          <Badge
            tone={
              summary.verdict === 'ready_for_review'
                ? 'success'
                : summary.verdict === 'failed'
                  ? 'danger'
                  : 'warning'
            }
          >
            {verdictLabel}
          </Badge>
        }
      />

      <Alert
        tone="warning"
        title="Manual educational assessment only"
        description="Passing these selected gates does not constitute an independent security audit, formal compliance certification, or production release approval. Unknown and blocked gates never count as passing."
      />

      <Tabs defaultValue="readiness" className="space-y-4">
        <TabsList aria-label="Security Command Center sections">
          <TabsTrigger value="readiness">Release Readiness</TabsTrigger>
          <TabsTrigger value="findings">Verified Audit Log</TabsTrigger>
          <TabsTrigger value="privacy">Privacy &amp; Boundaries</TabsTrigger>
        </TabsList>

        <TabsContent value="readiness" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[var(--foreground)]">
                  Manual Security Release Readiness Gate
                </h2>
                <Button variant="ghost" size="compact" onClick={resetGates}>
                  Reset assessment
                </Button>
              </div>
            </PanelHeader>
            <PanelBody className="space-y-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="text-xs text-[var(--foreground-muted)]">Passed</div>
                  <div className="mt-1 font-mono text-2xl font-semibold text-[var(--foreground)]">
                    {summary.passed}
                  </div>
                </div>
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="text-xs text-[var(--foreground-muted)]">Failed</div>
                  <div className="mt-1 font-mono text-2xl font-semibold text-[var(--foreground)]">
                    {summary.failed}
                  </div>
                </div>
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="text-xs text-[var(--foreground-muted)]">Blocked</div>
                  <div className="mt-1 font-mono text-2xl font-semibold text-[var(--foreground)]">
                    {summary.blocked}
                  </div>
                </div>
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="text-xs text-[var(--foreground-muted)]">Unknown</div>
                  <div className="mt-1 font-mono text-2xl font-semibold text-[var(--foreground)]">
                    {summary.unknown}
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Security Gate</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {SECURITY_RELEASE_GATES.map((gate) => {
                      const status = statuses[gate.id] ?? 'unknown';
                      return (
                        <TableRow key={gate.id}>
                          <TableCell className="text-xs font-medium">{gate.label}</TableCell>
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

        <TabsContent value="findings" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <h2 className="text-sm font-semibold text-[var(--foreground)]">
                Phase 36 Static Audit Findings (Sanitized)
              </h2>
            </PanelHeader>
            <PanelBody className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>ID</TableHead>
                    <TableHead>Severity</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Component</TableHead>
                    <TableHead>Evidence</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {AUDIT_HIGHLIGHTS.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell className="font-mono text-xs">{item.id}</TableCell>
                      <TableCell>
                        <Badge
                          tone={
                            item.severity === 'P1'
                              ? 'danger'
                              : item.severity === 'P2'
                                ? 'warning'
                                : 'neutral'
                          }
                        >
                          {item.severity}
                        </Badge>
                      </TableCell>
                      <TableCell className="font-mono text-xs">{item.status}</TableCell>
                      <TableCell className="font-mono text-xs">{item.area}</TableCell>
                      <TableCell className="text-xs">{item.detail}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="privacy" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <h2 className="text-sm font-semibold text-[var(--foreground)]">
                Privacy, Redaction &amp; Browser Storage Limitations
              </h2>
            </PanelHeader>
            <PanelBody className="space-y-3 text-xs text-[var(--foreground-secondary)]">
              <p>
                Local OPFS/SQLite databases are origin-isolated by the browser but{' '}
                <strong>not application-layer encrypted at rest</strong>. Never store server
                service-role credentials or OAuth secrets in browser storage.
              </p>
              <p>
                Sensitive fields (tokens, cookies, authorization headers, keys) are redacted prior
                to structured API logging and Operation Studio diagnostic exports.
              </p>
              <p>
                No private disclosure email is configured in SECURITY.md yet — this must be resolved
                before any public production launch.
              </p>
            </PanelBody>
          </ContentPanel>
        </TabsContent>
      </Tabs>
    </PageLayout>
  );
}
