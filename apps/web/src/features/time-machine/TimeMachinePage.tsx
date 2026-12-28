import { useEffect, useMemo, useState } from 'react';
import {
  SIM_0028_EVENTS,
  SIM_0028_MANIFEST,
  createReplaySnapshot,
  forkExperiment,
  formatVirtualTime,
  reconstructStateAtSequence,
  verifySnapshotIntegrity,
  type ReplayManifestV1,
  type ReplaySnapshotV1,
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
} from '@synclab/ui';
import { ContentPanel, PageHeader, PageLayout } from '../../layouts/page-layout/PageLayout';

export default function TimeMachinePage() {
  const [sequence, setSequence] = useState(1);
  const [playing, setPlaying] = useState(false);
  const [snapshots, setSnapshots] = useState<readonly ReplaySnapshotV1[]>([]);
  const [verification, setVerification] = useState<string>('pending');
  const [forked, setForked] = useState<ReplayManifestV1 | null>(null);

  useEffect(() => {
    let cancelled = false;
    const ev1 = SIM_0028_EVENTS[0];
    const ev5 = SIM_0028_EVENTS[4];
    if (!ev1 || !ev5) return;
    void Promise.all([
      createReplaySnapshot({
        snapshotId: 'snap-01',
        experimentId: SIM_0028_MANIFEST.experimentId,
        sequence: 1,
        virtualTimeMs: ev1.virtualTimeMs,
        state: ev1.stateAfter,
      }),
      createReplaySnapshot({
        snapshotId: 'snap-05',
        experimentId: SIM_0028_MANIFEST.experimentId,
        sequence: 5,
        virtualTimeMs: ev5.virtualTimeMs,
        state: ev5.stateAfter,
      }),
    ]).then(async (list) => {
      if (cancelled) return;
      setSnapshots(list);
      const status = list[1] ? await verifySnapshotIntegrity(list[1]) : 'unavailable';
      if (!cancelled) setVerification(status);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      setSequence((curr) => {
        if (curr >= SIM_0028_EVENTS.length) {
          setPlaying(false);
          return curr;
        }
        return curr + 1;
      });
    }, 650);
    return () => window.clearInterval(id);
  }, [playing]);

  const reconstructed = useMemo(
    () => reconstructStateAtSequence(SIM_0028_EVENTS, snapshots, sequence),
    [snapshots, sequence],
  );

  const active = reconstructed.activeEvent ?? SIM_0028_EVENTS[0];
  const state = reconstructed.state ?? active?.stateAfter;

  const handleFork = () => {
    const res = forkExperiment({
      parent: SIM_0028_MANIFEST,
      forkExperimentId: `SIM-0028-FORK-${sequence}`,
      forkName: `Fork @ event ${sequence}`,
      forkBoundarySequence: sequence,
      events: SIM_0028_EVENTS,
      createdAt: '2026-12-28T13:00:00.000Z',
    });
    setForked(res.manifest);
  };

  return (
    <PageLayout>
      <PageHeader
        title="Deterministic Time Machine"
        description="Travel through recorded experiment history, verify SHA-256 snapshots, and fork isolated alternative runs."
        status={
          <div className="flex flex-wrap gap-2">
            <Badge tone="warning">Historical mode</Badge>
            <Badge tone={verification === 'verified' ? 'success' : 'info'}>
              Snapshot: {verification}
            </Badge>
          </div>
        }
      />

      <Alert
        tone="info"
        title="Historical state — Replay sandbox (TIME-001, TIME-017)"
        description="Live workspace records are unaffected. Backward navigation restores verified snapshots inside an isolated sandbox and never reverses live transactions."
      />

      <ContentPanel>
        <PanelHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-medium text-[var(--foreground)]">
                Experiment SIM-0028 — Inventory failure recovery
              </h2>
              <p className="font-mono text-xs text-[var(--foreground-muted)]">
                {`Virtual time ${formatVirtualTime(active?.virtualTimeMs ?? 0)} · Event ${sequence} / ${SIM_0028_EVENTS.length}`}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => setSequence(1)}>
                Start
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={sequence <= 1}
                onClick={() => setSequence((s) => Math.max(1, s - 1))}
              >
                Previous
              </Button>
              <Button size="sm" onClick={() => setPlaying((p) => !p)}>
                {playing ? 'Pause' : 'Play'}
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={sequence >= SIM_0028_EVENTS.length}
                onClick={() => setSequence((s) => Math.min(SIM_0028_EVENTS.length, s + 1))}
              >
                Next
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setSequence(SIM_0028_EVENTS.length)}
              >
                End
              </Button>
              <Button size="sm" variant="outline" onClick={handleFork}>
                Fork experiment
              </Button>
            </div>
          </div>
        </PanelHeader>
        <PanelBody className="space-y-4">
          <div className="space-y-1">
            <label
              htmlFor="tm-scrubber"
              className="text-xs font-medium text-[var(--foreground-muted)]"
            >
              Timeline scrubber (event sequence)
            </label>
            <input
              id="tm-scrubber"
              type="range"
              min={1}
              max={SIM_0028_EVENTS.length}
              value={sequence}
              onChange={(e) => {
                setPlaying(false);
                setSequence(Number(e.target.value));
              }}
              className="w-full"
            />
          </div>

          <div className="grid gap-3 md:grid-cols-4">
            <div className="rounded border border-[var(--border)] bg-[var(--surface)] p-3">
              <span className="text-xs text-[var(--foreground-muted)]">Device Alpha</span>
              <p className="font-mono text-2xl font-semibold text-[var(--foreground)]">
                {state?.alpha ?? 100}
              </p>
            </div>
            <div className="rounded border border-[var(--border)] bg-[var(--surface)] p-3">
              <span className="text-xs text-[var(--foreground-muted)]">Device Beta</span>
              <p className="font-mono text-2xl font-semibold text-[var(--foreground)]">
                {state?.beta ?? 100}
              </p>
            </div>
            <div className="rounded border border-[var(--border)] bg-[var(--surface)] p-3">
              <span className="text-xs text-[var(--foreground-muted)]">Server</span>
              <p className="font-mono text-2xl font-semibold text-[var(--foreground)]">
                {state?.server ?? 100}
              </p>
            </div>
            <div className="rounded border border-[var(--border)] bg-[var(--surface)] p-3">
              <span className="text-xs text-[var(--foreground-muted)]">Pending ops</span>
              <p className="font-mono text-2xl font-semibold text-[var(--foreground)]">
                {state?.pendingOps ?? 0}
              </p>
            </div>
          </div>

          {active ? (
            <div className="rounded border border-[var(--border)] bg-[var(--surface)] p-3 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={active.stateAfter.lostAckPending ? 'danger' : 'info'}>
                  {active.category}
                </Badge>
                <span className="font-medium text-[var(--foreground)]">{active.title}</span>
              </div>
              <p className="mt-1 text-[var(--foreground-muted)]">{active.description}</p>
              <p className="mt-1 font-mono text-[11px] text-[var(--foreground-muted)]">
                {`Snapshot restored: ${reconstructed.snapshotUsed?.snapshotId ?? 'none'} · Applied forward events: ${reconstructed.appliedEventCount} · Status: ${state?.note ?? '—'}`}
              </p>
            </div>
          ) : null}

          {forked ? (
            <Alert
              tone="success"
              title={`Isolated fork created: ${forked.experimentId}`}
              description={`Parent ${forked.parentExperimentId} remains immutable. Fork shares events 1..${forked.forkBoundarySequence} in a separate execution namespace.`}
            />
          ) : null}
        </PanelBody>
      </ContentPanel>

      <ContentPanel>
        <PanelHeader>
          <div>
            <h2 className="text-sm font-medium text-[var(--foreground)]">
              Recorded Event Stream (Accessible Alternative)
            </h2>
            <p className="text-xs text-[var(--foreground-muted)]">
              Select any recorded boundary to jump immediately in the isolated replay sandbox.
            </p>
          </div>
        </PanelHeader>
        <PanelBody>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Seq</TableHead>
                <TableHead>Virtual Time</TableHead>
                <TableHead>Source</TableHead>
                <TableHead>Event</TableHead>
                <TableHead>Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {SIM_0028_EVENTS.map((ev) => (
                <TableRow key={ev.eventId}>
                  <TableCell className="font-mono text-xs">{ev.sequence}</TableCell>
                  <TableCell className="font-mono text-xs">
                    {formatVirtualTime(ev.virtualTimeMs)}
                  </TableCell>
                  <TableCell className="text-xs">{ev.source}</TableCell>
                  <TableCell className="text-xs">{ev.title}</TableCell>
                  <TableCell>
                    <Button size="sm" variant="outline" onClick={() => setSequence(ev.sequence)}>
                      Seek
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </PanelBody>
      </ContentPanel>
    </PageLayout>
  );
}
