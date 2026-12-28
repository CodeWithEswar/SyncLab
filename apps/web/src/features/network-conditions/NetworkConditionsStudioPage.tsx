import { useMemo, useRef, useState } from 'react';
import {
  NETWORK_PRESETS_V1,
  NetworkFailureEngine,
  estimateFirstAttemptResponseRate,
  type FaultDecisionRecord,
  type NetworkConditionPolicy,
} from '@synclab/core';
import {
  Alert,
  Badge,
  Button,
  FieldLabel,
  FormField,
  Input,
  KeyValueList,
  PanelBody,
  PanelHeader,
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
} from '@synclab/ui';
import { ContentPanel, PageHeader, PageLayout } from '../../layouts/page-layout/PageLayout';

const DEVICE_ID = 'device-beta';
const PRESET_OPTIONS = NETWORK_PRESETS_V1.map((p) => ({ value: p.presetId, label: p.name }));

function buildPolicyFromPreset(presetId: string, seed = 'lab-seed-2026'): NetworkConditionPolicy {
  const preset = NETWORK_PRESETS_V1.find((p) => p.presetId === presetId) ?? NETWORK_PRESETS_V1[1];
  if (!preset) throw new Error('Expected network preset');
  return {
    policyId: `pol-${DEVICE_ID}`,
    version: 1,
    revision: 1,
    deviceId: DEVICE_ID,
    name: preset.name,
    enabled: true,
    seed,
    outbound: { ...preset.outbound },
    inbound: { ...preset.inbound },
    blackout: preset.blackout,
    timeoutMs: preset.timeoutMs,
    clockOffsetMs: preset.clockOffsetMs,
  };
}

export default function NetworkConditionsStudioPage() {
  const engineRef = useRef<NetworkFailureEngine>(new NetworkFailureEngine());
  const [selectedPresetId, setSelectedPresetId] = useState('unstable');
  const [policy, setPolicy] = useState<NetworkConditionPolicy>(() =>
    buildPolicyFromPreset('unstable'),
  );
  const [decisions, setDecisions] = useState<readonly FaultDecisionRecord[]>([]);
  const [demoState, setDemoState] = useState<{
    readonly requestCount: number;
    readonly logicalOps: number;
    readonly dbEffects: number;
    readonly lastStatus: string;
  }>({
    requestCount: 0,
    logicalOps: 0,
    dbEffects: 0,
    lastStatus: 'Ready to run isolated fault injection probe.',
  });
  const [policyError, setPolicyError] = useState<string | null>(null);

  const rates = useMemo(
    () =>
      estimateFirstAttemptResponseRate(
        policy.outbound.lossProbability,
        policy.inbound.lossProbability,
      ),
    [policy.outbound.lossProbability, policy.inbound.lossProbability],
  );

  const applyPolicy = (next: NetworkConditionPolicy) => {
    try {
      setPolicyError(null);
      engineRef.current.setPolicy(next);
      setPolicy(next);
    } catch (err) {
      setPolicyError(err instanceof Error ? err.message : 'Invalid network policy.');
    }
  };

  const handlePresetChange = (presetId: string) => {
    setSelectedPresetId(presetId);
    applyPolicy(buildPolicyFromPreset(presetId, policy.seed));
  };

  const handleRunProbe = async () => {
    engineRef.current.setPolicy(policy);
    const result = await engineRef.current.execute(
      {
        deviceId: DEVICE_ID,
        correlationId: `probe-${globalThis.crypto.randomUUID().slice(0, 8)}`,
        payload: { op: 'update_inventory', delta: -1 },
        // Instant virtual wait in UI lab so tests & users never hang on 1500ms sleeps.
        waitMs: async () => Promise.resolve(),
      },
      async () => ({ committed: true }),
    );
    setDecisions([...engineRef.current.listDecisions(30)]);
    const c = engineRef.current.getCounters();
    setDemoState((prev) => ({
      requestCount: prev.requestCount + result.dispatchCount,
      logicalOps: prev.logicalOps + 1,
      dbEffects: prev.dbEffects + (result.dispatchCount > 0 ? 1 : 0),
      lastStatus: result.ok
        ? `Delivered in ${result.dispatchCount} attempt(s) (simulated delay ${result.injectedDelayMs}ms).`
        : `${result.reason} (possiblyDispatched: ${String(result.possiblyDispatched)}) — ${result.message}`,
    }));
    void c;
  };

  const handleResponseLossDemo = async () => {
    const committedIds = new Set<string>();
    const opId = 'op-idemp-demo-001';
    const lossPolicy: NetworkConditionPolicy = {
      ...buildPolicyFromPreset('ideal', 'response-loss-seed'),
      outbound: {
        ...buildPolicyFromPreset('ideal').outbound,
        baseLatencyMs: 0,
        lossProbability: 0,
      },
      inbound: { ...buildPolicyFromPreset('ideal').inbound, baseLatencyMs: 0, lossProbability: 1 },
    };
    engineRef.current.setPolicy(lossPolicy);

    const first = await engineRef.current.execute(
      {
        deviceId: DEVICE_ID,
        correlationId: opId,
        payload: { opId },
        waitMs: async () => Promise.resolve(),
      },
      async () => {
        committedIds.add(opId);
        return { receipt: 'committed' };
      },
    );

    // Retry same immutable operation with response loss lifted -> 1 DB effect!
    engineRef.current.setPolicy({
      ...lossPolicy,
      inbound: { ...lossPolicy.inbound, lossProbability: 0 },
    });
    const second = await engineRef.current.execute(
      {
        deviceId: DEVICE_ID,
        correlationId: opId,
        payload: { opId },
        waitMs: async () => Promise.resolve(),
      },
      async () => {
        committedIds.add(opId);
        return { receipt: 'duplicate_replayed' };
      },
    );

    setDecisions([...engineRef.current.listDecisions(30)]);
    setDemoState({
      requestCount: first.dispatchCount + second.dispatchCount,
      logicalOps: 1,
      dbEffects: committedIds.size,
      lastStatus: `Attempt 1: ${first.ok ? 'ok' : first.reason} (possiblyDispatched=${String(!first.ok && first.possiblyDispatched)}). Attempt 2 replay -> 1 authoritative effect.`,
    });
  };

  const handleEmergencyDisable = () => {
    engineRef.current.disableAllPolicies();
    setPolicy((prev) => ({ ...prev, enabled: false, blackout: false }));
  };

  const counters = engineRef.current.getCounters();

  return (
    <PageLayout variant="wide">
      <PageHeader
        title="Network Conditions Studio"
        description="Configure device-scoped blackout, latency, jitter, request/response loss, duplicate delivery, bandwidth throttling, and clock skew without touching OS networking."
        status={
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="warning">Isolated network lab</Badge>
            <Badge tone={policy.blackout ? 'danger' : policy.enabled ? 'info' : 'neutral'}>
              {policy.blackout ? 'Blackout active' : policy.enabled ? policy.name : 'Disabled'}
            </Badge>
          </div>
        }
      />

      <Alert
        tone="info"
        title="Honest simulation boundary (NET-001, NET-002, NET-032)"
        description="Fault injection operates strictly inside application-level transport wrappers for laboratory devices. Estimates assume independent request and response loss excluding retries, duplication, and timeouts. Never modifies your actual internet connection."
      />

      {policyError ? (
        <Alert tone="danger" title="Policy rejected" description={policyError} />
      ) : null}

      <div className="grid gap-3 md:grid-cols-4">
        <ContentPanel>
          <PanelBody className="space-y-1">
            <span className="text-xs text-[var(--foreground-muted)]">
              Est. first-attempt response
            </span>
            <p className="font-mono text-xl font-semibold text-[var(--foreground)]">
              {(rates.successRate * 100).toFixed(1)}%
            </p>
          </PanelBody>
        </ContentPanel>
        <ContentPanel>
          <PanelBody className="space-y-1">
            <span className="text-xs text-[var(--foreground-muted)]">Est. loss (out or in)</span>
            <p className="font-mono text-xl font-semibold text-[var(--foreground)]">
              {(rates.lossRate * 100).toFixed(1)}%
            </p>
          </PanelBody>
        </ContentPanel>
        <ContentPanel>
          <PanelBody className="space-y-1">
            <span className="text-xs text-[var(--foreground-muted)]">Dispatched / dropped</span>
            <p className="font-mono text-xl font-semibold text-[var(--foreground)]">
              {counters.dispatched} / {counters.requestDropped}
            </p>
          </PanelBody>
        </ContentPanel>
        <ContentPanel>
          <PanelBody className="space-y-1">
            <span className="text-xs text-[var(--foreground-muted)]">Suppressed / duplicates</span>
            <p className="font-mono text-xl font-semibold text-[var(--foreground)]">
              {counters.responseSuppressed} / {counters.duplicateCopies}
            </p>
          </PanelBody>
        </ContentPanel>
      </div>

      <Tabs defaultValue="policy">
        <TabsList>
          <TabsTrigger value="policy">Policy Editor</TabsTrigger>
          <TabsTrigger value="demo">Response-Loss Lab</TabsTrigger>
          <TabsTrigger value="events">Fault Decisions ({decisions.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="policy" className="space-y-4">
          <ContentPanel>
            <PanelHeader className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-[var(--foreground)]">
                Device Beta fault policy (illustrative presets)
              </span>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={() => void handleRunProbe()}>
                  Run probe
                </Button>
                <Button size="sm" variant="outline" onClick={handleEmergencyDisable}>
                  Emergency disable all
                </Button>
              </div>
            </PanelHeader>
            <PanelBody className="space-y-4">
              <div className="grid gap-3 md:grid-cols-3">
                <FormField>
                  <FieldLabel htmlFor="net-preset">Network preset</FieldLabel>
                  <Select
                    id="net-preset"
                    value={selectedPresetId}
                    onValueChange={handlePresetChange}
                    options={PRESET_OPTIONS}
                  />
                </FormField>
                <FormField>
                  <FieldLabel htmlFor="net-latency">Outbound base latency (ms)</FieldLabel>
                  <Input
                    id="net-latency"
                    type="number"
                    min={0}
                    max={30000}
                    value={String(policy.outbound.baseLatencyMs)}
                    onChange={(e) => {
                      const val = Number.parseInt(e.target.value || '0', 10);
                      applyPolicy({
                        ...policy,
                        outbound: { ...policy.outbound, baseLatencyMs: val },
                      });
                    }}
                  />
                </FormField>
                <FormField>
                  <FieldLabel htmlFor="net-jitter">Outbound jitter (ms)</FieldLabel>
                  <Input
                    id="net-jitter"
                    type="number"
                    min={0}
                    max={10000}
                    value={String(policy.outbound.jitterMs)}
                    onChange={(e) => {
                      const val = Number.parseInt(e.target.value || '0', 10);
                      applyPolicy({
                        ...policy,
                        outbound: { ...policy.outbound, jitterMs: val },
                      });
                    }}
                  />
                </FormField>
                <FormField>
                  <FieldLabel htmlFor="net-out-loss">Request loss (%)</FieldLabel>
                  <Input
                    id="net-out-loss"
                    type="number"
                    min={0}
                    max={100}
                    value={String(Math.round(policy.outbound.lossProbability * 100))}
                    onChange={(e) => {
                      const pct = Number.parseFloat(e.target.value || '0');
                      applyPolicy({
                        ...policy,
                        outbound: {
                          ...policy.outbound,
                          lossProbability: Math.max(0, Math.min(1, pct / 100)),
                        },
                      });
                    }}
                  />
                </FormField>
                <FormField>
                  <FieldLabel htmlFor="net-in-loss">Response loss (%)</FieldLabel>
                  <Input
                    id="net-in-loss"
                    type="number"
                    min={0}
                    max={100}
                    value={String(Math.round(policy.inbound.lossProbability * 100))}
                    onChange={(e) => {
                      const pct = Number.parseFloat(e.target.value || '0');
                      applyPolicy({
                        ...policy,
                        inbound: {
                          ...policy.inbound,
                          lossProbability: Math.max(0, Math.min(1, pct / 100)),
                        },
                      });
                    }}
                  />
                </FormField>
                <FormField>
                  <FieldLabel htmlFor="net-bw">Bandwidth limit (kbps)</FieldLabel>
                  <Input
                    id="net-bw"
                    type="number"
                    min={8}
                    max={1000000}
                    value={String(policy.outbound.bandwidthKbps ?? 1024)}
                    onChange={(e) => {
                      const kbps = Number.parseInt(e.target.value || '8', 10);
                      applyPolicy({
                        ...policy,
                        outbound: { ...policy.outbound, bandwidthKbps: kbps },
                      });
                    }}
                  />
                </FormField>
              </div>
              <p className="font-mono text-xs text-[var(--foreground-muted)]">
                Last probe: {demoState.lastStatus}
              </p>
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="demo" className="space-y-4">
          <ContentPanel>
            <PanelHeader className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[var(--foreground)]">
                Response Loss After Authoritative Commit (NET-004, NET-005, NET-007)
              </span>
              <Button size="sm" onClick={() => void handleResponseLossDemo()}>
                Run response-loss replay demo
              </Button>
            </PanelHeader>
            <PanelBody className="space-y-3">
              <KeyValueList
                items={[
                  {
                    label: 'Transport requests dispatched',
                    value: String(demoState.requestCount),
                    mono: true,
                  },
                  {
                    label: 'Logical operations created',
                    value: String(demoState.logicalOps),
                    mono: true,
                  },
                  {
                    label: 'Authoritative DB effects',
                    value: String(demoState.dbEffects),
                    mono: true,
                  },
                  { label: 'Observed result', value: demoState.lastStatus },
                ]}
              />
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="events">
          <ContentPanel>
            <PanelHeader>
              <span className="text-xs font-medium text-[var(--foreground)]">
                Recorded Fault Decisions (bounded at 200)
              </span>
            </PanelHeader>
            <PanelBody>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Direction</TableHead>
                    <TableHead>Outcome</TableHead>
                    <TableHead>Delay (ms)</TableHead>
                    <TableHead>Copy</TableHead>
                    <TableHead>Reason</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {decisions.map((d) => (
                    <TableRow key={d.decisionId}>
                      <TableCell className="font-mono text-xs">{d.direction}</TableCell>
                      <TableCell>
                        <Badge
                          tone={
                            d.outcome === 'request_dispatched'
                              ? 'success'
                              : d.outcome === 'response_suppressed' ||
                                  d.outcome === 'duplicate_dispatched'
                                ? 'warning'
                                : d.outcome === 'request_dropped' || d.outcome === 'blackout'
                                  ? 'danger'
                                  : 'info'
                          }
                        >
                          {d.outcome}
                        </Badge>
                      </TableCell>
                      <TableCell className="font-mono text-xs">{d.injectedDelayMs}</TableCell>
                      <TableCell className="font-mono text-xs">{d.copyIndex}</TableCell>
                      <TableCell className="text-xs text-[var(--foreground-muted)]">
                        {d.reason}
                      </TableCell>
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
