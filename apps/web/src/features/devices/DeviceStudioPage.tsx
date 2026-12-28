import { useRef, useState } from 'react';
import {
  BUILTIN_DEVICE_TEMPLATES,
  DEFAULT_DEVICE_RESOURCE_POLICY,
  VirtualDeviceRuntimeManager,
  type DeviceProfile,
  type ManagedDeviceRecord,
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

const LAB_WORKSPACE_ID = '00000000-0000-4000-8000-000000000001';
const LAB_PROJECT_ID = '00000000-0000-4000-8000-000000000002';

const PROFILE_OPTIONS: { value: DeviceProfile; label: string }[] = [
  { value: 'desktop', label: 'Desktop' },
  { value: 'laptop', label: 'Laptop' },
  { value: 'mobile', label: 'Mobile' },
  { value: 'tablet', label: 'Tablet' },
  { value: 'server', label: 'Server' },
  { value: 'custom', label: 'Custom replica' },
];

function createInitialManager(): VirtualDeviceRuntimeManager {
  const mgr = new VirtualDeviceRuntimeManager({
    workspaceId: LAB_WORKSPACE_ID,
    projectId: LAB_PROJECT_ID,
  });
  const desktop = BUILTIN_DEVICE_TEMPLATES[0];
  const laptop = BUILTIN_DEVICE_TEMPLATES[1];
  const mobile = BUILTIN_DEVICE_TEMPLATES[2];
  if (desktop) {
    const d = mgr.registerDevice({
      configurationVersion: 1,
      displayName: 'Device Alpha',
      description: desktop.description,
      profile: desktop.profile,
      initialTransportMode: 'enabled',
      maxQueuedOperations: desktop.maxQueuedOperations,
      autoSyncEnabled: true,
    });
    mgr.start(d.identity.deviceId);
  }
  if (laptop) {
    const d = mgr.registerDevice({
      configurationVersion: 1,
      displayName: 'Device Beta',
      description: laptop.description,
      profile: laptop.profile,
      initialTransportMode: 'enabled',
      maxQueuedOperations: laptop.maxQueuedOperations,
      autoSyncEnabled: true,
    });
    mgr.start(d.identity.deviceId);
  }
  if (mobile) {
    const d = mgr.registerDevice({
      configurationVersion: 1,
      displayName: 'Device Gamma',
      description: mobile.description,
      profile: mobile.profile,
      initialTransportMode: 'isolated',
      maxQueuedOperations: mobile.maxQueuedOperations,
      autoSyncEnabled: true,
    });
    mgr.start(d.identity.deviceId);
  }
  return mgr;
}

function runtimeTone(state: string): 'success' | 'warning' | 'danger' | 'info' | 'neutral' {
  if (state === 'running' || state === 'ready') return 'success';
  if (state === 'paused' || state === 'recovering') return 'warning';
  if (state === 'failed' || state === 'retired') return 'danger';
  return 'neutral';
}

export default function DeviceStudioPage() {
  const managerRef = useRef<VirtualDeviceRuntimeManager>(createInitialManager());
  const [devices, setDevices] = useState<readonly ManagedDeviceRecord[]>(() =>
    managerRef.current.listDevices(),
  );
  const [events, setEvents] = useState(() => managerRef.current.listEvents(30));
  const [serverRecords, setServerRecords] = useState(0);
  const [actionError, setActionError] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const [newProfile, setNewProfile] = useState<DeviceProfile>('desktop');
  const [selectedId, setSelectedId] = useState<string | null>(
    () => managerRef.current.listDevices()[0]?.identity.deviceId ?? null,
  );

  const refresh = () => {
    setDevices([...managerRef.current.listDevices()]);
    setEvents([...managerRef.current.listEvents(30)]);
  };

  const runAction = (fn: () => void) => {
    try {
      setActionError(null);
      fn();
      refresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Device action failed.');
      refresh();
    }
  };

  const handleAddRecord = (dev: ManagedDeviceRecord) => {
    runAction(() => {
      managerRef.current.recordObservedMetrics(dev.identity.deviceId, dev.executionGeneration, {
        localRecordCount: dev.localRecordCount + 1,
        pendingOperationCount: dev.pendingOperationCount + 1,
        unknownOutcomeCount: dev.unknownOutcomeCount,
        unresolvedConflictCount: dev.unresolvedConflictCount,
        durableCheckpoint: dev.durableCheckpoint,
      });
    });
  };

  const handleSync = (dev: ManagedDeviceRecord) => {
    runAction(() => {
      if (dev.transportGate.getMode() === 'isolated') {
        throw new Error(
          `Cannot sync "${dev.config.displayName}": transport is intentionally isolated (DEV-020).`,
        );
      }
      if (dev.dimensions.runtime !== 'running') {
        throw new Error(
          `Cannot sync "${dev.config.displayName}": runtime is "${dev.dimensions.runtime}".`,
        );
      }
      const nextServer = serverRecords + dev.pendingOperationCount;
      setServerRecords(nextServer);
      managerRef.current.recordObservedMetrics(dev.identity.deviceId, dev.executionGeneration, {
        localRecordCount: Math.max(dev.localRecordCount, nextServer),
        pendingOperationCount: 0,
        unknownOutcomeCount: 0,
        unresolvedConflictCount: dev.unresolvedConflictCount,
        durableCheckpoint: String(nextServer),
      });
    });
  };

  const handleCreate = () => {
    runAction(() => {
      const created = managerRef.current.registerDevice({
        configurationVersion: 1,
        displayName: newName.trim() || `Replica ${devices.length + 1}`,
        description: 'Created from Device Studio laboratory.',
        profile: newProfile,
        initialTransportMode: 'enabled',
        maxQueuedOperations: 500,
        autoSyncEnabled: true,
      });
      setNewName('');
      setSelectedId(created.identity.deviceId);
    });
  };

  const registered = devices.filter((d) => d.dimensions.registration === 'registered');
  const activeCount = managerRef.current.getActiveRuntimeCount();
  const isolatedCount = registered.filter((d) => d.dimensions.transport === 'isolated').length;
  const totalPending = registered.reduce((acc, d) => acc + d.pendingOperationCount, 0);
  const selected = devices.find((d) => d.identity.deviceId === selectedId) ?? registered[0] ?? null;

  return (
    <PageLayout variant="wide">
      <PageHeader
        title="Device Studio"
        description="Manage independent virtual replicas with isolated lifecycles, transport gates, snapshot-based cloning, templates, and resource admission limits."
        status={
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="warning">Isolated device laboratory</Badge>
            <Badge tone="info">
              {activeCount}/{DEFAULT_DEVICE_RESOURCE_POLICY.maxActiveRuntimes} active runtimes
            </Badge>
          </div>
        }
      />

      <Alert
        tone="info"
        title="Runtime scope & honest guarantees (DEV-010, DEV-030, DEV-031)"
        description="Device profiles model independent SyncLab replica identities — not OS emulation. Runtime lifecycle (running/paused/stopped), storage readiness, and transport isolation are tracked separately. Laboratory mutations remain isolated from production datasets."
      />

      {actionError ? (
        <Alert tone="danger" title="Action blocked" description={actionError} />
      ) : null}

      <div className="grid gap-3 md:grid-cols-5">
        <ContentPanel>
          <PanelBody className="space-y-1">
            <span className="text-xs text-[var(--foreground-muted)]">Registered</span>
            <p className="font-mono text-lg font-semibold text-[var(--foreground)]">
              {registered.length}/{DEFAULT_DEVICE_RESOURCE_POLICY.maxRegisteredDevices}
            </p>
          </PanelBody>
        </ContentPanel>
        <ContentPanel>
          <PanelBody className="space-y-1">
            <span className="text-xs text-[var(--foreground-muted)]">Active runtimes</span>
            <p className="font-mono text-lg font-semibold text-[var(--foreground)]">
              {activeCount}/{DEFAULT_DEVICE_RESOURCE_POLICY.maxActiveRuntimes}
            </p>
          </PanelBody>
        </ContentPanel>
        <ContentPanel>
          <PanelBody className="space-y-1">
            <span className="text-xs text-[var(--foreground-muted)]">Isolated</span>
            <p className="font-mono text-lg font-semibold text-[var(--foreground)]">
              {isolatedCount}
            </p>
          </PanelBody>
        </ContentPanel>
        <ContentPanel>
          <PanelBody className="space-y-1">
            <span className="text-xs text-[var(--foreground-muted)]">Pending ops</span>
            <p className="font-mono text-lg font-semibold text-[var(--foreground)]">
              {totalPending}
            </p>
          </PanelBody>
        </ContentPanel>
        <ContentPanel>
          <PanelBody className="space-y-1">
            <span className="text-xs text-[var(--foreground-muted)]">Lab server records</span>
            <p className="font-mono text-lg font-semibold text-[var(--foreground)]">
              {serverRecords}
            </p>
          </PanelBody>
        </ContentPanel>
      </div>

      <Tabs defaultValue="devices">
        <TabsList>
          <TabsTrigger value="devices">Devices</TabsTrigger>
          <TabsTrigger value="templates">Templates</TabsTrigger>
          <TabsTrigger value="activity">Activity</TabsTrigger>
        </TabsList>

        <TabsContent value="devices" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <span className="text-xs font-medium text-[var(--foreground)]">
                Register new virtual device (quota enforced)
              </span>
            </PanelHeader>
            <PanelBody className="flex flex-wrap items-end gap-3">
              <div className="w-56">
                <FormField>
                  <FieldLabel htmlFor="new-device-name">Device name</FieldLabel>
                  <Input
                    id="new-device-name"
                    placeholder="e.g., QA Tablet"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                  />
                </FormField>
              </div>
              <div className="w-48">
                <FormField>
                  <FieldLabel htmlFor="new-device-profile">Device profile</FieldLabel>
                  <Select
                    id="new-device-profile"
                    value={newProfile}
                    onValueChange={(v) => setNewProfile(v as DeviceProfile)}
                    options={PROFILE_OPTIONS}
                  />
                </FormField>
              </div>
              <Button size="sm" onClick={handleCreate}>
                Register device
              </Button>
            </PanelBody>
          </ContentPanel>

          <div className="grid gap-3 md:grid-cols-3">
            {registered.map((dev) => {
              const id = dev.identity.deviceId;
              const isIsolated = dev.dimensions.transport === 'isolated';
              const isRunning = dev.dimensions.runtime === 'running';
              return (
                <ContentPanel key={id}>
                  <PanelHeader className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      className="text-left text-xs font-medium text-[var(--foreground)] hover:underline"
                      onClick={() => setSelectedId(id)}
                    >
                      {dev.config.displayName}
                    </button>
                    <Badge tone={runtimeTone(dev.dimensions.runtime)}>
                      {dev.dimensions.runtime}
                    </Badge>
                  </PanelHeader>
                  <PanelBody className="space-y-3">
                    <div className="flex flex-wrap gap-1.5">
                      <Badge tone="neutral">{dev.config.profile}</Badge>
                      <Badge tone={isIsolated ? 'warning' : 'info'}>
                        transport: {dev.dimensions.transport}
                      </Badge>
                    </div>
                    <KeyValueList
                      items={[
                        { label: 'Replica ID', value: dev.identity.replicaId, mono: true },
                        { label: 'Generation', value: String(dev.executionGeneration), mono: true },
                        { label: 'Local records', value: String(dev.localRecordCount), mono: true },
                        { label: 'Outbox', value: String(dev.pendingOperationCount), mono: true },
                        { label: 'Checkpoint', value: dev.durableCheckpoint, mono: true },
                      ]}
                    />
                    <div className="flex flex-wrap gap-1.5">
                      {isRunning ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => runAction(() => managerRef.current.pause(id))}
                        >
                          Pause
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => runAction(() => managerRef.current.start(id))}
                        >
                          Start
                        </Button>
                      )}
                      {dev.dimensions.runtime !== 'stopped' ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => runAction(() => managerRef.current.stop(id))}
                        >
                          Stop
                        </Button>
                      ) : null}
                      {isIsolated ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => runAction(() => managerRef.current.enableTransport(id))}
                        >
                          Enable transport
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => runAction(() => managerRef.current.isolateTransport(id))}
                        >
                          Isolate
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          runAction(() =>
                            managerRef.current.cloneDevice(id, 'authoritative-snapshot'),
                          )
                        }
                      >
                        Clone
                      </Button>
                      <Button size="sm" onClick={() => handleAddRecord(dev)}>
                        Add record
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => handleSync(dev)}>
                        Sync now
                      </Button>
                    </div>
                  </PanelBody>
                </ContentPanel>
              );
            })}
          </div>

          {selected ? (
            <ContentPanel>
              <PanelHeader>
                <span className="text-xs font-medium text-[var(--foreground)]">
                  Inspector: {selected.config.displayName} ({selected.identity.replicaId})
                </span>
              </PanelHeader>
              <PanelBody>
                <KeyValueList
                  items={[
                    { label: 'Device ID', value: selected.identity.deviceId, mono: true },
                    { label: 'Incarnation ID', value: selected.identity.incarnationId, mono: true },
                    { label: 'Registration', value: selected.dimensions.registration, mono: true },
                    { label: 'Runtime', value: selected.dimensions.runtime, mono: true },
                    { label: 'Storage', value: selected.dimensions.storage, mono: true },
                    { label: 'Transport', value: selected.dimensions.transport, mono: true },
                    { label: 'Reachability', value: selected.dimensions.reachability, mono: true },
                    {
                      label: 'Synchronization',
                      value: selected.dimensions.synchronization,
                      mono: true,
                    },
                    { label: 'Consistency', value: selected.dimensions.consistency, mono: true },
                  ]}
                />
              </PanelBody>
            </ContentPanel>
          ) : null}
        </TabsContent>

        <TabsContent value="templates" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <span className="text-xs font-medium text-[var(--foreground)]">
                Validated Device Templates (DEV-033, DEV-034)
              </span>
            </PanelHeader>
            <PanelBody>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Template</TableHead>
                    <TableHead>Profile</TableHead>
                    <TableHead>Initial Transport</TableHead>
                    <TableHead>Max Queue</TableHead>
                    <TableHead>Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {BUILTIN_DEVICE_TEMPLATES.map((tpl) => (
                    <TableRow key={tpl.templateId}>
                      <TableCell className="text-xs font-medium">{tpl.name}</TableCell>
                      <TableCell className="font-mono text-xs">{tpl.profile}</TableCell>
                      <TableCell>
                        <Badge tone={tpl.initialTransportMode === 'isolated' ? 'warning' : 'info'}>
                          {tpl.initialTransportMode}
                        </Badge>
                      </TableCell>
                      <TableCell className="font-mono text-xs">{tpl.maxQueuedOperations}</TableCell>
                      <TableCell>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            runAction(() => managerRef.current.provisionFromTemplate(tpl, 1))
                          }
                        >
                          Provision 1
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="activity" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <span className="text-xs font-medium text-[var(--foreground)]">
                Device Lifecycle Events (DEV-035)
              </span>
            </PanelHeader>
            <PanelBody>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Event</TableHead>
                    <TableHead>Gen</TableHead>
                    <TableHead>Summary</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {events.map((ev) => (
                    <TableRow key={ev.eventId}>
                      <TableCell className="font-mono text-xs">{ev.eventType}</TableCell>
                      <TableCell className="font-mono text-xs">{ev.executionGeneration}</TableCell>
                      <TableCell className="text-xs text-[var(--foreground-muted)]">
                        {ev.summary}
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
