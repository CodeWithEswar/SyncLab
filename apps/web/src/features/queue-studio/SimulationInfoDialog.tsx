import { Badge, Dialog, DialogContent, KeyValueList } from '@synclab/ui';
import { formatReadableBytes } from '../local-storage/schema-parser';
import { SANDBOX_CAPACITY_POLICY } from './scenarios';

export interface SimulationInfoDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly clockIso: string;
}

export function SimulationInfoDialog({ open, onOpenChange, clockIso }: SimulationInfoDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Simulation mode details"
        description="This interactive environment runs real SyncLab queue algorithms in complete isolation from cloud project data."
        className="w-[calc(100vw-2rem)] max-w-lg"
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="info" size="compact">
              Isolated sandbox
            </Badge>
            <Badge tone="outline" size="compact">
              Zero network writes
            </Badge>
          </div>

          <KeyValueList
            items={[
              {
                label: 'Queue engine',
                value: '@synclab/core PersistentQueueEngine',
                mono: true,
              },
              {
                label: 'Storage adapter',
                value: 'MemoryQueueStore (atomic snapshot rollback)',
                mono: true,
              },
              {
                label: 'Persistence',
                value: 'In-memory only — resets on reload or Reset action',
              },
              {
                label: 'Scheduler',
                value: 'Deterministic Kahn topological sort + priority heap',
              },
              {
                label: 'Network transport',
                value: 'Simulated locally (no Fastify or Supabase requests)',
              },
              {
                label: 'Simulation clock',
                value: clockIso,
                mono: true,
              },
              {
                label: 'Capacity limits',
                value: `${SANDBOX_CAPACITY_POLICY.maxPendingOperations} ops / ${formatReadableBytes(SANDBOX_CAPACITY_POLICY.maxPendingBytes)} (sandbox cap)`,
                mono: true,
              },
              {
                label: 'Live persistence',
                value: 'Use Live project mode to inspect real PostgreSQL & OPFS SQLite state',
              },
            ]}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}
