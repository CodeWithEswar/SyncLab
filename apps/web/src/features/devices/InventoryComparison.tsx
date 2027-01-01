import { useQuery } from '@tanstack/react-query';
import {
  buildMerkleTree,
  compareMerkleTrees,
  computeRecordFingerprint,
  classifyRecordStateKind,
} from '@synclab/algorithms';
import type { ManagedDeviceRecord } from '@synclab/core';
import { Card } from '@synclab/ui';
import type { useDeviceRegistry } from './registry';
import type { createLab } from './lab';

export async function compareInventory(
  left: ReturnType<typeof createLab>,
  right: ReturnType<typeof createLab>,
) {
  if (left.serverLedger !== right.serverLedger) throw new Error('Different simulation sessions.');
  const boundary = String(left.serverLedger.changeSeq);
  for (const lab of [left, right]) {
    const snap = lab.qEngine.getSnapshot();
    if (
      lab.busy ||
      snap.totalOutbox !== snap.countsByStatus.acknowledged ||
      lab.pullCursor !== boundary
    )
      return 'Unsettled · sync both replicas and resolve outstanding operations.';
  }
  const comparisonMode = 'authoritative-replica-state';
  async function tree(lab: ReturnType<typeof createLab>) {
    const { workspaceId, projectId } = lab.context;
    const records = await Promise.all(
      lab.mutStore.listRecords(lab.collectionId).map((record) =>
        computeRecordFingerprint(comparisonMode, {
          workspaceId,
          projectId,
          recordId: record.id,
          collectionId: record.collectionId,
          recordIncarnation: record.lastOperationId ?? record.id,
          schemaVersion: record.schemaVersion,
          revision: String(record.serverRevision),
          payload: record.payload,
          deletedAt: null,
          stateKind: classifyRecordStateKind({
            exists: true,
            deletedAt: null,
            payload: record.payload,
          }),
        }),
      ),
    );
    return buildMerkleTree({
      workspaceId,
      projectId,
      comparisonMode,
      comparisonBoundary: boundary,
      records,
    });
  }
  const [a, b] = await Promise.all([tree(left), tree(right)]);
  return 'Inventory at cursor ' + boundary + ' · ' + compareMerkleTrees(a, b).status;
}
export function InventoryComparison({
  a,
  b,
  registry,
}: {
  a: ManagedDeviceRecord;
  b: ManagedDeviceRecord;
  registry: ReturnType<typeof useDeviceRegistry>;
}) {
  const { data } = registry.query;
  const result = useQuery({
    queryKey: [
      'inventory-comparison',
      registry.accountId,
      registry.workspaceId,
      registry.projectId,
      ...[a, b].map((d) => [d.identity.deviceId, d.executionGeneration]),
      registry.query.dataUpdatedAt,
    ],
    gcTime: 0,
    retry: false,
    queryFn: async () => {
      const left = data?.labs.get(a.identity.deviceId),
        right = data?.labs.get(b.identity.deviceId);
      if (!left || !right) throw new Error('Replica unavailable.');
      return compareInventory(left, right);
    },
  });
  return (
    <Card className="flex w-full min-w-0 flex-col gap-2 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-center gap-2.5">
        <span
          className="size-2 shrink-0 rounded-full bg-[var(--accent-outline)]"
          aria-hidden="true"
        />
        <div className="min-w-0">
          <p className="truncate font-semibold text-[var(--foreground)]">
            Registered inventory · {a.config.displayName} vs {b.config.displayName}
          </p>
          <p className="text-[var(--foreground-muted)]">
            Live session records only. Scenario controls below run on isolated fixtures.
          </p>
        </div>
      </div>
      <p role="status" className="shrink-0 font-mono text-xs font-medium text-[var(--foreground)]">
        {result.isError ? 'Comparison unavailable' : (result.data ?? 'Comparing records…')}
      </p>
    </Card>
  );
}
