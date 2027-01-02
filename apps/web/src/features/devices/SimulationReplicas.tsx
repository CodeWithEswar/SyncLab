import { useSearchParams } from 'react-router';
import {
  Badge,
  Button,
  Card,
  Icon,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Select,
} from '@synclab/ui';
import { DeviceArtwork } from './DeviceArtwork';
import { useDeviceRegistry, type DeviceRegistryScopeOverride } from './registry';

/** Only bind identities. Scenario payloads and checkpoints remain isolated fixtures. */
export function useSimulationReplicas(override?: DeviceRegistryScopeOverride) {
  const registry = useDeviceRegistry(override);
  const [params, setParams] = useSearchParams();
  const devices = registry.query.isError ? [] : (registry.query.data?.devices ?? []);
  const a = devices.find((d) => d.identity.deviceId === params.get('source'));
  const b = devices.find((d) => d !== a && d.identity.deviceId === params.get('peer'));

  const updateReplica = (key: 'source' | 'peer', value: string) => {
    setParams(
      (old) => {
        const next = new URLSearchParams(old);
        if (value === 'fixture') next.delete(key);
        else next.set(key, value);
        return next;
      },
      { replace: true },
    );
  };

  const picker = (
    <Card className="flex w-full min-w-0 flex-col gap-2.5 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3">
      <div className="grid w-full min-w-0 grid-cols-1 gap-2 sm:flex sm:w-auto sm:flex-1 sm:flex-wrap sm:items-center sm:gap-2.5">
        {(['source', 'peer'] as const).map((key) => {
          const selected = key === 'source' ? a : b;
          const other = key === 'source' ? b : a;
          const fixtureLabel = key === 'source' ? 'Example source' : 'Example peer';
          const options = [
            { label: fixtureLabel, value: 'fixture' },
            ...devices
              .filter((d) => d !== other)
              .map((d) => ({
                label: `${d.config.displayName} · ${d.dimensions.runtime}/${d.dimensions.transport}`,
                value: d.identity.deviceId,
              })),
          ];

          return (
            <div key={key} className="flex min-w-0 items-center gap-2 sm:w-56">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-navigation)] border border-[var(--border)] bg-[var(--surface-elevated)]/45 p-0.5 text-[var(--foreground-muted)]">
                {selected ? (
                  <DeviceArtwork profile={selected.config.profile} className="h-6 w-7" />
                ) : (
                  <Icon name="device" size={14} />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <Select
                  aria-label={'Scenario ' + key}
                  value={selected?.identity.deviceId ?? 'fixture'}
                  options={options}
                  onValueChange={(value) => updateReplica(key, value)}
                />
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex shrink-0 items-center justify-between gap-2 sm:justify-end">
        <Badge
          tone={a || b ? 'info' : 'neutral'}
          size="compact"
          dot
          className="whitespace-nowrap"
        >
          {a || b
            ? 'Project replicas bound'
            : registry.cloud && devices.length > 0
              ? 'Laboratory fixture'
              : 'Laboratory mode'}
        </Badge>
        <Popover>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="icon"
              size="compact"
              aria-label="Laboratory simulation details"
              className="size-7 min-h-0 shrink-0 rounded-full p-0 text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
            >
              <Icon name="info" size={14} />
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-80 space-y-2 p-3.5 text-xs">
            <p className="font-semibold text-[var(--foreground)]">Isolated Laboratory Execution</p>
            <p className="leading-relaxed text-[var(--foreground-muted)]">
              Dynamic schemas, immutable inventory movements, exact BigInt double-entry ledger, and
              synthetic imports run in an isolated laboratory context — no live project records,
              SQLite tables, or checkpoints are modified (DATA-033).
            </p>
          </PopoverContent>
        </Popover>
      </div>
    </Card>
  );

  return {
    registry,
    a,
    b,
    devices,
    picker,
    workspaceId: registry.workspaceId,
    projectId: registry.projectId,
  };
}
