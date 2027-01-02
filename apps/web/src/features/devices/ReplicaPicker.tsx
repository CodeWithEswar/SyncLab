import { useSearchParams } from 'react-router';
import { Badge, Button, Card, Icon, Select, cn } from '@synclab/ui';
import { DeviceArtwork } from './DeviceArtwork';
import { LabOperations } from './LabOperations';
import { useDeviceRegistry, type DeviceRegistryScopeOverride } from './registry';

function runtimeTone(runtime: string): 'success' | 'warning' | 'neutral' {
  if (runtime === 'running') return 'success';
  if (runtime === 'paused') return 'warning';
  return 'neutral';
}

export function useReplicaPicker(override?: DeviceRegistryScopeOverride) {
  const registry = useDeviceRegistry(override);
  const { query } = registry;
  const [params, setParams] = useSearchParams();
  const requested = params.get('replica');
  const devices = query.isError ? [] : (query.data?.devices ?? []);
  const selected = devices.find((d) => d.identity.deviceId === requested);
  const deviceId = selected?.identity.deviceId ?? 'browser-primary';
  const blocked = Boolean(requested && !selected);

  const picker = (
    <Card className="flex w-full min-w-0 flex-col gap-2.5 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3 sm:flex-row sm:flex-nowrap sm:items-center sm:justify-between sm:gap-3 sm:px-3.5 sm:py-2.5">
      <div className="flex w-full min-w-0 flex-1 items-center gap-2.5">
        {selected ? (
          <div className="flex h-9 w-11 shrink-0 items-center justify-center rounded-[var(--radius-navigation)] border border-[var(--border)] bg-[var(--surface-elevated)]/50 p-1">
            <DeviceArtwork profile={selected.config.profile} className="h-7 w-9" />
          </div>
        ) : (
          <div className="flex size-9 shrink-0 items-center justify-center rounded-[var(--radius-navigation)] border border-[var(--border)] bg-[var(--surface-elevated)]/40 text-[var(--foreground-muted)]">
            <Icon name="device" size={16} />
          </div>
        )}

        <div className="min-w-0 flex-1 sm:max-w-xs">
          <Select
            aria-label="Local replica"
            value={deviceId}
            options={[
              { label: 'Browser primary', value: 'browser-primary' },
              ...devices.map((d) => ({
                label: d.config.displayName + ' · ' + d.identity.replicaId.slice(-6),
                value: d.identity.deviceId,
              })),
            ]}
            onValueChange={(v) =>
              setParams(
                (old) => {
                  const next = new URLSearchParams(old);
                  if (v === 'browser-primary') next.delete('replica');
                  else next.set('replica', v);
                  return next;
                },
                { replace: true },
              )
            }
          />
        </div>
      </div>

      {blocked ? (
        <div className="flex w-full shrink-0 flex-wrap items-center justify-between gap-2 sm:w-auto sm:justify-end">
          <Badge tone="warning" size="compact" className="whitespace-nowrap">
            Replica unavailable
          </Badge>
          <Button
            type="button"
            variant="outline"
            size="compact"
            className="whitespace-nowrap"
            onClick={() =>
              setParams(
                (old) => {
                  const next = new URLSearchParams(old);
                  next.delete('replica');
                  return next;
                },
                { replace: true },
              )
            }
          >
            Return to browser
          </Button>
        </div>
      ) : selected ? (
        <div className="flex w-full min-w-0 shrink-0 flex-wrap items-center gap-1.5 sm:w-auto sm:justify-end">
          <Badge
            tone={runtimeTone(selected.dimensions.runtime)}
            size="compact"
            dot
            className={cn('capitalize whitespace-nowrap')}
          >
            {selected.dimensions.runtime}
          </Badge>
          <Badge
            tone={selected.dimensions.transport === 'isolated' ? 'warning' : 'neutral'}
            size="compact"
            className="capitalize whitespace-nowrap"
          >
            {selected.dimensions.transport}
          </Badge>
          <Badge tone="outline" size="compact" className="whitespace-nowrap">
            Isolated lab
          </Badge>
        </div>
      ) : query.isError ? (
        <Badge
          tone="danger"
          size="compact"
          className="shrink-0 self-start whitespace-nowrap sm:self-auto"
        >
          Device registry unavailable
        </Badge>
      ) : null}
    </Card>
  );

  const panel = selected ? (
    <LabOperations registry={registry} key={deviceId} device={selected} />
  ) : null;

  return {
    hasDevices: devices.length > 0 || blocked,
    panel,
    deviceId,
    picker,
    blocked,
    selected,
    lab: Boolean(requested),
  };
}
