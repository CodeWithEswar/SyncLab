import { ProjectSettingsPreview } from './ProjectSettingsPreview';
import { useState } from 'react';
import { motion } from 'framer-motion';
import {
  ALL_SYNC_STATES,
  Alert,
  AlertDialog,
  AlertDialogContent,
  AlertDialogTrigger,
  ApiRequestBlock,
  Avatar,
  Badge,
  Breadcrumb,
  Button,
  ByteSizeDisplay,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Checkbox,
  CodeBlock,
  CodeEditor,
  CodeTabs,
  CodeWorkspace,
  CommandDialog,
  ConfirmationFeedback,
  ConnectionIndicator,
  Container,
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
  CopyableValue,
  DescriptionList,
  DeviceIdentifier,
  Dialog,
  DialogContent,
  DialogTrigger,
  DiffBlock,
  Drawer,
  DrawerContent,
  DrawerTrigger,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  DurationDisplay,
  EmptyState,
  ErrorState,
  FieldDescription,
  FieldError,
  FieldLabel,
  FormField,
  GRAPHITE_DARK_TOKENS,
  GRAPHITE_LIGHT_TOKENS,
  Heading,
  Icon,
  IconButton,
  Inline,
  InlineError,
  Input,
  JsonPreview,
  JsonViewer,
  KeyValueList,
  KeyboardShortcut,
  LoadingState,
  LogEntry,
  MetricDisplay,
  MonoText,
  NavigationItem,
  NumberInput,
  OperationIdentifier,
  PackageManagerTabs,
  Pagination,
  Panel,
  PanelBody,
  PanelHeader,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Progress,
  RadioGroup,
  RadioGroupItem,
  ResponsiveGrid,
  ScrollArea,
  SearchInput,
  Section,
  SegmentedControl,
  Select,
  Separator,
  Skeleton,
  Slider,
  SplitLayout,
  Stack,
  StatCard,
  StatusCell,
  StatusIndicator,
  ICONS,
  Accordion,
  ToggleGroup,
  Toggle,
  DataTable,
  BarChart,
  DatePicker,
  Combobox,
  InputGroup,
  InputOTP,
  DialogClose,
  Surface,
  Switch,
  SyncLabLogo,
  SyncLabMark,
  SyncLabWordmark,
  Table,
  TableBody,
  TerminalBlock,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  TechnicalLabel,
  TechnicalTooltip,
  Text,
  Textarea,
  TimelineItem,
  Toolbar,
  ToolbarGroup,
  VersionLabel,
  motionPresets,
  useTheme,
  useToast,
  type ThemeMode,
} from '@synclab/ui';

const FIXTURE_JSON = {
  fixture: true,
  note: 'Illustrative component fixture — not live engine data',
  opId: 'op_8f2a91',
  device: 'replica_01',
  revision: 42,
  payloadBytes: 2540,
};

const FIXTURE_CODE = `// Illustrative fixture — protocol contract preview only
export interface OperationEnvelope {
  readonly opId: string;
  readonly deviceId: string;
  readonly revision: number;
}`;

const FIXTURE_LOGS = [
  { ts: '2026-12-28T12:04:01.000Z', level: 'INFO', message: 'Fixture: Engine initialized' },
  { ts: '2026-12-28T12:04:02.000Z', level: 'SYNC', message: 'Fixture: Replica connected' },
  { ts: '2026-12-28T12:04:05.000Z', level: 'WARN', message: 'Fixture: Connection interrupted' },
  { ts: '2026-12-28T12:04:08.000Z', level: 'INFO', message: 'Fixture: Retry scheduled' },
] as const;

const THEME_OPTIONS = [
  { value: 'dark', label: 'Dark' },
  { value: 'light', label: 'Light' },
  { value: 'system', label: 'System' },
] as const;

const ADAPTER_OPTIONS = [
  { value: 'sqlite', label: 'SQLite (OPFS)' },
  { value: 'memory', label: 'In-Memory (Fixture)' },
  { value: 'postgres', label: 'PostgreSQL (Planned)', disabled: true },
] as const;

/**
 * Internal development-only Component Laboratory (`/dev/design-system`).
 * Dynamically imported solely when `import.meta.env.DEV` is true and excluded
 * from production bundles. All metrics and logs are illustrative fixtures.
 */
export default function DesignSystemLab({ onBackHome }: { readonly onBackHome: () => void }) {
  const { mode, resolvedTheme, setMode } = useTheme();
  const { notify } = useToast();

  const [buttonLoading, setButtonLoading] = useState(false);
  const [deviceName, setDeviceName] = useState('replica_01');
  const [searchValue, setSearchValue] = useState('');
  const [adapter, setAdapter] = useState('sqlite');
  const [checkboxVal, setCheckboxVal] = useState<boolean | 'indeterminate'>(true);
  const [radioVal, setRadioVal] = useState('hlc');
  const [switchVal, setSwitchVal] = useState(true);
  const [sliderVal, setSliderVal] = useState<number[]>([40]);
  const [page, setPage] = useState(1);
  const [commandOpen, setCommandOpen] = useState(false);
  const [showSizes, setShowSizes] = useState(false);
  const [showIcons, setShowIcons] = useState(true);
  const [motionKey, setMotionKey] = useState(0);

  const tokens = resolvedTheme === 'light' ? GRAPHITE_LIGHT_TOKENS : GRAPHITE_DARK_TOKENS;

  const triggerLoadingPreview = () => {
    setButtonLoading(true);
    setTimeout(() => {
      setButtonLoading(false);
      notify({
        id: 'lab-btn-done',
        title: 'Fixture preview completed',
        description: 'Button dimensions remained stable during the loading transition.',
        variant: 'info',
      });
    }, 900);
  };

  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)]">
      <Container size="xl" className="py-8 lg:py-12">
        <Stack gap={8}>
          <header className="flex flex-wrap items-center justify-between gap-5">
            <div className="min-w-0 space-y-3">
              <Inline gap={2}>
                <Badge size="compact" tone="outline" icon="code">
                  Development only
                </Badge>
                <span className="font-mono text-xs text-[var(--foreground-muted)]">
                  @synclab/ui
                </span>
              </Inline>
              <Heading as="h1" level="page">
                Component laboratory
              </Heading>
              <Text tone="muted">
                Try the shared controls. Project changes stay in this preview.
              </Text>
            </div>
            <SegmentedControl<ThemeMode>
              aria-label="Laboratory theme mode"
              value={mode}
              onValueChange={setMode}
              options={THEME_OPTIONS}
            />
          </header>
          <ResponsiveGrid minItemWidth="24rem">
            <ProjectSettingsPreview />
            <div className="space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle>Badges</CardTitle>
                  <CardDescription>Choose a size and compare status indicators.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-5">
                  <ToggleGroup label="Badge styles">
                    <Toggle pressed={showIcons} onPressedChange={setShowIcons}>
                      Icons
                    </Toggle>
                    <Toggle pressed={showSizes} onPressedChange={setShowSizes}>
                      Compact
                    </Toggle>
                  </ToggleGroup>
                  <div className="grid grid-cols-2 justify-items-start gap-3 sm:grid-cols-3">
                    {(
                      [
                        { tone: 'success', icon: 'check', label: 'Synced' },
                        { tone: 'info', icon: 'syncArrows', label: 'Syncing' },
                        { tone: 'warning', icon: 'clock', label: 'Pending' },
                        { tone: 'conflict', icon: 'conflict', label: 'Conflict' },
                        { tone: 'danger', icon: 'error', label: 'Failed' },
                        { tone: 'neutral', icon: 'networkOff', label: 'Offline' },
                      ] as const
                    ).map((item) => (
                      <Badge
                        key={item.label}
                        size={showSizes ? 'compact' : 'default'}
                        tone={item.tone}
                        {...(showIcons ? { icon: item.icon } : { dot: true })}
                      >
                        {item.label}
                      </Badge>
                    ))}
                  </div>
                </CardContent>
              </Card>
              <Card variant="compact">
                <CardHeader>
                  <CardTitle>Delivery time</CardTitle>
                </CardHeader>
                <CardContent>
                  <BarChart
                    label="Illustrative latency"
                    unit=" ms"
                    series={[
                      { name: 'Phone', value: 64 },
                      { name: 'Laptop', value: 38 },
                      { name: 'Tablet', value: 49 },
                    ]}
                  />
                </CardContent>
              </Card>
            </div>
          </ResponsiveGrid>
          <Inline gap={2}>
            <Button
              variant="outline"
              size="sm"
              leadingIcon={<Icon name="arrowLeft" />}
              onClick={onBackHome}
            >
              Overview
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setCommandOpen(true)}
              trailingIcon={<KeyboardShortcut keys={['Ctrl', 'K']} />}
            >
              Commands
            </Button>
          </Inline>
          <Accordion title="Icon registry" variant="editorial">
            <ResponsiveGrid minItemWidth="8rem">
              {Object.keys(ICONS)
                .filter((name): name is keyof typeof ICONS => Object.hasOwn(ICONS, name))
                .map((name) => (
                  <div key={name} className="flex min-w-0 items-center gap-2 py-1">
                    <Icon name={name} />
                    <span className="min-w-0 break-all font-mono text-xs">{name}</span>
                  </div>
                ))}
            </ResponsiveGrid>
          </Accordion>
          <Accordion title="Filter, sort and paginate">
            <DataTable
              rows={FIXTURE_LOGS}
              caption="Fixture logs"
              pageSize={2}
              getKey={(row) => row.ts}
              columns={[
                { label: 'Time', value: (row) => row.ts },
                { label: 'Level', value: (row) => row.level },
                { label: 'Message', value: (row) => row.message },
              ]}
            />
          </Accordion>
          {/* 1. Brand Identity */}
          <Section
            id="brand"
            title="1. Brand Identity"
            description="Original geometric replica-convergence mark, compact icon, horizontal wordmark, and theme variants."
          >
            <ResponsiveGrid minItemWidth="14rem">
              <Card>
                <CardContent className="flex items-center justify-between gap-3 pt-5">
                  <SyncLabLogo size={28} />
                  <Badge tone="neutral">Primary</Badge>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="flex items-center justify-between gap-3 pt-5">
                  <Inline gap={3}>
                    <SyncLabMark size={16} label="SyncLab 16px" />
                    <SyncLabMark size={24} label="SyncLab 24px" />
                    <SyncLabMark size={32} label="SyncLab 32px" />
                  </Inline>
                  <Badge tone="neutral">Scale</Badge>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="flex items-center justify-between gap-3 pt-5">
                  <SyncLabWordmark />
                  <Badge tone="neutral">Wordmark</Badge>
                </CardContent>
              </Card>
            </ResponsiveGrid>
          </Section>

          {/* 2. Color Tokens */}
          <Section
            id="colors"
            title="2. Color Tokens"
            description={`Resolved Graphite ${resolvedTheme} palette tokens.`}
          >
            <ResponsiveGrid minItemWidth="12rem">
              {Object.entries(tokens).map(([name, hex]) => (
                <div
                  key={name}
                  className="flex items-center gap-3 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] p-3"
                >
                  <span
                    aria-hidden="true"
                    className="h-9 w-9 shrink-0 rounded-[var(--radius-sm)] border border-[var(--border-strong)]"
                    style={{ backgroundColor: hex }}
                  />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium text-[var(--foreground)]">{name}</p>
                    <p className="font-mono text-[0.6875rem] text-[var(--foreground-muted)]">
                      {hex}
                    </p>
                  </div>
                </div>
              ))}
            </ResponsiveGrid>
          </Section>

          {/* 3. Typography */}
          <Section
            id="typography"
            title="3. Typography"
            description="Self-hosted Inter for interface copy and JetBrains Mono with tabular numerals for technical data (DESIGN.md)."
          >
            <Stack gap={3}>
              <Heading level="display">Display — Infrastructure meets precision.</Heading>
              <Heading level="page">Page title — Distributed Systems Lab</Heading>
              <Heading level="section">Section title — Component Architecture</Heading>
              <Heading level="card">Card title — Replica Configuration</Heading>
              <Text>Body text (14px) — Restrained clarity for high-density developer tools.</Text>
              <Inline gap={4}>
                <MonoText>op_8f2a91</MonoText>
                <MonoText>v00042</MonoText>
                <MonoText>128.45 ms</MonoText>
                <MonoText>sync/v1</MonoText>
              </Inline>
            </Stack>
          </Section>

          {/* 4. Spacing */}
          <Section
            id="spacing"
            title="4. Spacing & Control Heights"
            description="Consistent 4px spacing increments and standardized interactive control heights."
          >
            <Inline gap={3}>
              {[
                { label: 'Compact 28px', h: 'var(--control-compact)' },
                { label: 'Small 32px', h: 'var(--control-sm)' },
                { label: 'Default 36px', h: 'var(--control-default)' },
                { label: 'Large 44px', h: 'var(--control-lg)' },
              ].map((item) => (
                <div
                  key={item.label}
                  className="inline-flex items-center rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 font-mono text-xs"
                  style={{ height: item.h }}
                >
                  {item.label}
                </div>
              ))}
            </Inline>
            <Inline gap={2}>
              <Avatar name="Sync Lab" size="sm" />
              <Avatar name="Replica One" />
              <Avatar name="Distributed System" size="lg" />
              <Separator orientation="vertical" className="h-8" />
              <Surface elevation="canvas" className="px-3 py-1.5 text-xs">
                Canvas
              </Surface>
              <Surface elevation="sidebar" className="px-3 py-1.5 text-xs">
                Sidebar
              </Surface>
              <Surface elevation="surface" className="px-3 py-1.5 text-xs">
                Surface
              </Surface>
              <Surface elevation="elevated" className="px-3 py-1.5 text-xs">
                Elevated
              </Surface>
            </Inline>
          </Section>

          {/* 5. Buttons */}
          <Section
            id="buttons"
            title="5. Buttons"
            description="Seven variants across four heights with dimension-preserving loading state."
          >
            <Stack gap={3}>
              <Inline gap={2}>
                <Button variant="primary" onClick={triggerLoadingPreview} loading={buttonLoading}>
                  Run experiment
                </Button>
                <Button variant="secondary">Inspect operation</Button>
                <Button variant="outline">Export trace</Button>
                <Button variant="ghost">Reset view</Button>
                <Button variant="destructive">Purge fixture</Button>
                <Button variant="link">Documentation</Button>
                <IconButton aria-label="Refresh fixture" icon={<Icon name="refresh" size={16} />} />
              </Inline>
              <Inline gap={2}>
                <Button size="compact" variant="outline">
                  Compact
                </Button>
                <Button size="sm" variant="outline">
                  Small
                </Button>
                <Button size="default" variant="outline">
                  Default
                </Button>
                <Button size="lg" variant="outline">
                  Large
                </Button>
                <Button disabled variant="secondary">
                  Disabled
                </Button>
              </Inline>
            </Stack>
          </Section>

          {/* 6. Forms */}
          <Section
            id="forms"
            title="6. Forms"
            description="Accessible Radix-backed controls with explicit label, description, invalid, read-only, and disabled states."
          >
            <ResponsiveGrid minItemWidth="16rem">
              <FormField>
                <FieldLabel htmlFor="lab-device-name" required>
                  Device name
                </FieldLabel>
                <Input
                  id="lab-device-name"
                  value={deviceName}
                  onChange={(e) => setDeviceName(e.target.value)}
                  aria-describedby="lab-device-desc"
                />
                <FieldDescription id="lab-device-desc">
                  Identifier used in illustrative fixtures.
                </FieldDescription>
              </FormField>

              <FormField>
                <FieldLabel htmlFor="lab-adapter">Storage adapter</FieldLabel>
                <Select
                  id="lab-adapter"
                  value={adapter}
                  onValueChange={setAdapter}
                  options={ADAPTER_OPTIONS}
                />
                <FieldDescription>
                  PostgreSQL adapter is scheduled for later phases.
                </FieldDescription>
              </FormField>

              <FormField>
                <FieldLabel htmlFor="lab-search">Search operations</FieldLabel>
                <SearchInput
                  id="lab-search"
                  placeholder="op_8f2a91…"
                  value={searchValue}
                  onChange={(e) => setSearchValue(e.target.value)}
                  onClear={() => setSearchValue('')}
                />
              </FormField>

              <FormField>
                <FieldLabel htmlFor="lab-latency">Latency ceiling (ms)</FieldLabel>
                <NumberInput id="lab-latency" defaultValue={128} min={0} max={10000} />
              </FormField>

              <FormField>
                <FieldLabel htmlFor="lab-readonly">Protocol (read-only)</FieldLabel>
                <Input id="lab-readonly" value="sync/v1" readOnly />
              </FormField>

              <FormField>
                <FieldLabel htmlFor="lab-invalid">Invalid input example</FieldLabel>
                <Input
                  id="lab-invalid"
                  defaultValue="bad id!"
                  invalid
                  aria-describedby="lab-invalid-err"
                />
                <FieldError id="lab-invalid-err">
                  Only alphanumeric characters, underscores, and hyphens are allowed.
                </FieldError>
              </FormField>
            </ResponsiveGrid>

            <ResponsiveGrid minItemWidth="16rem">
              <FormField>
                <FieldLabel htmlFor="lab-notes">Scenario notes</FieldLabel>
                <Textarea id="lab-notes" placeholder="Describe the fixture scenario…" />
              </FormField>

              <Stack gap={3}>
                <Inline gap={2}>
                  <Checkbox id="lab-check" checked={checkboxVal} onCheckedChange={setCheckboxVal} />
                  <FieldLabel htmlFor="lab-check">Preserve conflict history</FieldLabel>
                </Inline>
                <Inline gap={2}>
                  <Switch id="lab-switch" checked={switchVal} onCheckedChange={setSwitchVal} />
                  <FieldLabel htmlFor="lab-switch">Enable deterministic seed</FieldLabel>
                </Inline>
                <RadioGroup value={radioVal} onValueChange={setRadioVal} aria-label="Clock type">
                  <Inline gap={2}>
                    <RadioGroupItem id="radio-hlc" value="hlc" />
                    <FieldLabel htmlFor="radio-hlc">Hybrid logical clock</FieldLabel>
                  </Inline>
                  <Inline gap={2}>
                    <RadioGroupItem id="radio-vec" value="vector" />
                    <FieldLabel htmlFor="radio-vec">Vector clock</FieldLabel>
                  </Inline>
                </RadioGroup>
                <FormField>
                  <FieldLabel>Jitter percentage ({sliderVal[0] ?? 0}%)</FieldLabel>
                  <Slider
                    aria-label="Jitter percentage"
                    value={sliderVal}
                    onValueChange={setSliderVal}
                  />
                </FormField>
              </Stack>
            </ResponsiveGrid>
          </Section>

          <ResponsiveGrid minItemWidth="14rem">
            <FormField>
              <FieldLabel htmlFor="lab-date">Date</FieldLabel>
              <DatePicker id="lab-date" />
            </FormField>
            <FormField>
              <FieldLabel htmlFor="lab-location">Device</FieldLabel>
              <Combobox id="lab-location" suggestions={['Laptop', 'Tablet', 'Phone']} />
            </FormField>
            <FormField>
              <FieldLabel htmlFor="lab-otp">Example code</FieldLabel>
              <InputGroup>
                <InputOTP id="lab-otp" placeholder="000000" />
                <Badge size="compact">6 digits</Badge>
              </InputGroup>
            </FormField>
          </ResponsiveGrid>
          {/* 7. Status Indicators */}
          <Section
            id="status"
            title="7. Status Indicators"
            description="All 13 synchronization states pairing icons/dots and text labels (never color alone)."
          >
            <Inline gap={2}>
              {ALL_SYNC_STATES.map((state) => (
                <StatusIndicator key={state} state={state} />
              ))}
            </Inline>
            <Inline gap={2}>
              <Badge size="sm">Small</Badge>
              <Badge size="md">Medium</Badge>
              <Badge size="lg">Large</Badge>
              <Badge tone="outline">Outline</Badge>
              <Badge tone="success" pill>
                Announcement pill
              </Badge>
            </Inline>
            <Inline gap={2}>
              <Badge tone="neutral">Neutral</Badge>
              <Badge tone="success">Success</Badge>
              <Badge tone="warning">Warning</Badge>
              <Badge tone="error">Error</Badge>
              <Badge tone="info">Info</Badge>
              <Badge tone="running">Running</Badge>
              <Badge tone="offline">Offline</Badge>
              <Badge tone="experimental">Experimental</Badge>
              <Badge tone="deprecated">Deprecated</Badge>
              <Badge tone="protected">Protected</Badge>
              <Badge tone="local">Local</Badge>
              <Badge tone="cloud">Cloud</Badge>
            </Inline>
            <Inline gap={4}>
              <ConnectionIndicator connected />
              <ConnectionIndicator connected={false} />
              <ConfirmationFeedback message="Fixture validated" />
            </Inline>
          </Section>

          {/* 8. Feedback */}
          <Section
            id="feedback"
            title="8. Feedback & Toasts"
            description="Alerts and accessible toast notifications with deduplication and sticky error support."
          >
            <Stack gap={3}>
              <Alert
                tone="info"
                title="Illustrative fixture notice"
                description="Toast notifications below demonstrate UI feedback behavior only."
              />
              <Inline gap={2}>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    notify({
                      id: 'lab-success',
                      title: 'Fixture copied',
                      description: 'Triggered from Component Laboratory.',
                      variant: 'success',
                    })
                  }
                >
                  Success toast
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    notify({
                      title: 'Transient warning',
                      description: 'Simulated fixture backoff warning.',
                      variant: 'warning',
                    })
                  }
                >
                  Warning toast
                </Button>
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={() =>
                    notify({
                      id: 'lab-error',
                      title: 'Critical fixture failure',
                      description: 'Error toasts remain visible until dismissed.',
                      variant: 'error',
                    })
                  }
                >
                  Sticky error toast
                </Button>
              </Inline>
            </Stack>
          </Section>

          {/* 9, 10, 11, 12 Overlays */}
          <Section
            id="overlays"
            title="9–12. Dialogs, Drawers, Tooltips & Menus"
            description="Accessible Radix overlays with focus trapping, Escape dismissal, and focus restoration."
          >
            <Inline gap={2}>
              <Dialog>
                <DialogTrigger asChild>
                  <Button variant="outline" size="sm">
                    Open Dialog
                  </Button>
                </DialogTrigger>
                <DialogContent
                  title="Inspect Fixture Operation"
                  footer={
                    <DialogClose asChild>
                      <Button>Done</Button>
                    </DialogClose>
                  }
                  description="Focus is trapped inside this dialog and restored to the trigger on close."
                >
                  <JsonPreview value={FIXTURE_JSON} />
                  <div className="mt-5">
                    <FieldLabel htmlFor="lab-long-list">Replica</FieldLabel>
                    <Select
                      id="lab-long-list"
                      options={Array.from({ length: 40 }, (_, i) => ({
                        label: 'Replica ' + (i + 1),
                        value: String(i),
                      }))}
                    />
                  </div>
                </DialogContent>
              </Dialog>

              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button variant="destructive" size="sm">
                    Confirm Destructive Action
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent
                  destructive
                  title="Clear illustrative fixture?"
                  description="This only demonstrates confirmation dialog semantics; no real data is modified."
                  confirmLabel="Clear fixture"
                  onConfirm={() =>
                    notify({
                      title: 'Confirmation acknowledged',
                      description: 'No real data was deleted.',
                      variant: 'info',
                    })
                  }
                />
              </AlertDialog>

              <Drawer>
                <DrawerTrigger asChild>
                  <Button variant="outline" size="sm">
                    Open Drawer
                  </Button>
                </DrawerTrigger>
                <DrawerContent
                  title="Replica Details (Fixture)"
                  description="Side panel suitable for inspectors and mobile controls."
                >
                  <KeyValueList
                    items={[
                      { label: 'Device', value: 'replica_01', mono: true },
                      { label: 'Protocol', value: 'sync/v1', mono: true },
                      { label: 'Storage', value: 'SQLite', mono: true },
                      { label: 'Revision', value: 'v00042', mono: true },
                    ]}
                  />
                </DrawerContent>
              </Drawer>

              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="outline" size="sm">
                    Open Popover
                  </Button>
                </PopoverTrigger>
                <PopoverContent>
                  <Text size="sm">Lightweight contextual details anchored to the trigger.</Text>
                </PopoverContent>
              </Popover>

              <TechnicalTooltip
                label="op_8f2a91"
                detail="Illustrative durable operation identifier."
              >
                <Button variant="ghost" size="sm">
                  Hover / Focus Tooltip
                </Button>
              </TechnicalTooltip>

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="outline"
                    size="sm"
                    trailingIcon={<Icon name="chevronDown" size={14} />}
                  >
                    Actions
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent>
                  <DropdownMenuItem onSelect={() => notify({ title: 'Action: Inspect' })}>
                    <Icon name="search" size={14} /> Inspect
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => notify({ title: 'Action: Duplicate' })}>
                    <Icon name="copy" size={14} /> Duplicate
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    destructive
                    onSelect={() => notify({ title: 'Action: Remove', variant: 'warning' })}
                  >
                    <Icon name="delete" size={14} /> Remove
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>

              <ContextMenu>
                <ContextMenuTrigger asChild>
                  <span className="cursor-context-menu rounded-[var(--radius-sm)] border border-dashed border-[var(--border-strong)] px-3 py-1.5 text-xs text-[var(--foreground-muted)]">
                    Right-click target
                  </span>
                </ContextMenuTrigger>
                <ContextMenuContent>
                  <ContextMenuItem onSelect={() => notify({ title: 'Context: Copy ID' })}>
                    Copy ID
                  </ContextMenuItem>
                  <ContextMenuItem onSelect={() => notify({ title: 'Context: Inspect' })}>
                    Inspect
                  </ContextMenuItem>
                </ContextMenuContent>
              </ContextMenu>
            </Inline>
          </Section>

          {/* 13. Navigation Primitives */}
          <Section
            id="navigation"
            title="13. Navigation Primitives"
            description="Reusable tabs, breadcrumbs, toolbars, pagination, and nav items (without the Phase 03 app shell)."
          >
            <Stack gap={4}>
              <Breadcrumb
                items={[
                  { label: 'SyncLab', href: '#' },
                  { label: 'Design System', href: '#' },
                  { label: 'Primitives' },
                ]}
              />
              <Toolbar>
                <ToolbarGroup>
                  <NavigationItem
                    active
                    icon={<Icon name="terminal" size={14} />}
                    className="w-auto"
                  >
                    Overview
                  </NavigationItem>
                  <NavigationItem icon={<Icon name="database" size={14} />} className="w-auto">
                    Storage
                  </NavigationItem>
                </ToolbarGroup>
                <Pagination page={page} totalPages={5} onPageChange={setPage} />
              </Toolbar>
              <Tabs defaultValue="tokens">
                <TabsList aria-label="Lab navigation" variant="compact">
                  <TabsTrigger value="tokens">Tokens</TabsTrigger>
                  <TabsTrigger value="states">States</TabsTrigger>
                  <TabsTrigger value="notes" disabled>
                    Disabled
                  </TabsTrigger>
                </TabsList>
                <TabsContent value="tokens">
                  <Text size="sm" tone="muted">
                    Tab content updates cleanly with keyboard arrow navigation.
                  </Text>
                </TabsContent>
                <TabsContent value="states">
                  <Text size="sm" tone="muted">
                    Active state uses Graphite elevated surface tokens.
                  </Text>
                </TabsContent>
              </Tabs>
            </Stack>
          </Section>

          {/* 14. Tables */}
          <Section
            id="tables"
            title="14. Tables & Data Display"
            description="Independently scrollable data table, metric displays, description lists, and timeline items."
          >
            <ResponsiveGrid minItemWidth="12rem">
              <StatCard label="Operation ID (Fixture)" value="op_8f2a91" hint="Illustrative" />
              <StatCard label="Revision (Fixture)" value="v00042" hint="Illustrative" />
              <StatCard
                label="Payload Size (Fixture)"
                value={<ByteSizeDisplay bytes={2540} />}
                hint="Illustrative"
              />
              <StatCard
                label="Duration (Fixture)"
                value={<DurationDisplay ms={128} />}
                hint="Illustrative"
              />
            </ResponsiveGrid>

            <Table>
              <TableCaption>Illustrative fixture records — not live sync data.</TableCaption>
              <TableHeader>
                <TableRow>
                  <TableHead>Operation</TableHead>
                  <TableHead>Device</TableHead>
                  <TableHead>State</TableHead>
                  <TableHead>Size</TableHead>
                  <TableHead>Duration</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                <TableRow>
                  <TableCell>
                    <OperationIdentifier id="op_8f2a91" />
                  </TableCell>
                  <TableCell>
                    <DeviceIdentifier id="replica_01" />
                  </TableCell>
                  <TableCell>
                    <StatusCell state="connected" />
                  </TableCell>
                  <TableCell>
                    <ByteSizeDisplay bytes={2540} />
                  </TableCell>
                  <TableCell>
                    <DurationDisplay ms={128} />
                  </TableCell>
                </TableRow>
                <TableRow>
                  <TableCell>
                    <OperationIdentifier id="op_8f2a92" />
                  </TableCell>
                  <TableCell>
                    <DeviceIdentifier id="replica_02" />
                  </TableCell>
                  <TableCell>
                    <StatusCell state="conflict" />
                  </TableCell>
                  <TableCell>
                    <ByteSizeDisplay bytes={4192} />
                  </TableCell>
                  <TableCell>
                    <DurationDisplay ms={412} />
                  </TableCell>
                </TableRow>
              </TableBody>
            </Table>

            <SplitLayout
              primary={
                <Panel>
                  <PanelHeader>
                    <span className="text-xs font-medium">Timeline (Fixture)</span>
                  </PanelHeader>
                  <PanelBody>
                    <TimelineItem
                      timestamp="2026-12-28T12:04:01Z"
                      title="Engine initialized"
                      detail="Illustrative timeline event"
                    />
                    <TimelineItem
                      timestamp="2026-12-28T12:04:05Z"
                      title="Connection interrupted"
                      detail="Illustrative timeline event"
                    />
                  </PanelBody>
                </Panel>
              }
              secondary={
                <Panel>
                  <PanelHeader>
                    <span className="text-xs font-medium">Key Values (Fixture)</span>
                  </PanelHeader>
                  <PanelBody>
                    <MetricDisplay label="Protocol" value="sync/v1" />
                    <Separator className="my-3" />
                    <ScrollArea className="h-24">
                      <DescriptionList
                        items={[
                          { label: 'Storage', value: 'SQLite', mono: true },
                          { label: 'Revision', value: 'v00042', mono: true },
                        ]}
                      />
                    </ScrollArea>
                  </PanelBody>
                </Panel>
              }
            />
          </Section>

          {/* 15 & 16. Technical Values, Code & JSON */}
          <Section
            id="technical"
            title="15–16. Technical Values, Code & JSON"
            description="Safe plain-text code rendering (zero HTML injection), copy feedback, and structured log rows."
          >
            <Inline gap={3}>
              <CopyableValue value="op_8f2a91_long_fixture_identifier_0123456789" />
              <VersionLabel version="v00042" />
              <KeyboardShortcut keys={['Ctrl', 'K']} />
            </Inline>

            <ResponsiveGrid minItemWidth="20rem">
              <CodeBlock code={FIXTURE_CODE} language="typescript" />
              <JsonPreview value={FIXTURE_JSON} />
            </ResponsiveGrid>

            <Panel>
              <PanelHeader>
                <TechnicalLabel>Event Stream (Illustrative Fixture)</TechnicalLabel>
              </PanelHeader>
              <div>
                {FIXTURE_LOGS.map((entry) => (
                  <LogEntry
                    key={`${entry.ts}-${entry.message}`}
                    timestamp={entry.ts}
                    level={entry.level}
                    message={entry.message}
                  />
                ))}
              </div>
            </Panel>
          </Section>

          {/* 17, 18, 19. Loading, Error & Empty States */}
          <Section
            id="states"
            title="17–19. Loading, Error & Empty States"
            description="Honest feedback states with progress indicator, skeletons, retry actions, and empty surfaces."
          >
            <Stack gap={4}>
              <Card>
                <CardHeader>
                  <CardTitle>Section Skeleton & Progress</CardTitle>
                  <CardDescription>
                    Preserves structure while asynchronous content loads.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <Skeleton className="h-4 w-2/3" />
                  <Skeleton className="h-4 w-1/2" />
                  <Progress value={62} label="Fixture progress" />
                </CardContent>
              </Card>
              <ResponsiveGrid minItemWidth="16rem">
                <LoadingState label="Loading fixture…" />
                <ErrorState
                  title="Unable to load fixture"
                  description="Demonstrates recoverable error presentation without internal stack traces."
                  onRetry={() => notify({ title: 'Retry triggered (fixture)', variant: 'info' })}
                />
                <EmptyState
                  title="No operations recorded"
                  description="Operations will appear here once the synchronization engine is implemented."
                  primaryAction={
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => notify({ title: 'Action triggered (fixture)' })}
                    >
                      Configure fixture
                    </Button>
                  }
                />
              </ResponsiveGrid>
              <InlineError message="Inline validation error example." />
            </Stack>
          </Section>

          {/* 20. Responsive Layouts */}
          <Section
            id="responsive"
            title="20. Responsive Layouts"
            description="Flexible auto-fit grids and min-width: 0 containers prevent unintended horizontal page overflow."
          >
            <ResponsiveGrid minItemWidth="12rem">
              <Surface elevation="surface" className="p-4 font-mono text-xs">
                Breakpoint target: 320px → 1920px
              </Surface>
              <Surface elevation="surface" className="p-4 font-mono text-xs break-all">
                long_unbroken_op_identifier_0123456789abcdef0123456789abcdef
              </Surface>
            </ResponsiveGrid>
          </Section>

          {/* 21. Motion */}
          <Section
            id="motion"
            title="21. Motion System"
            description="Subtle Framer Motion transitions wrapped in MotionConfig reducedMotion='user'."
          >
            <Inline gap={3}>
              <Button size="sm" variant="outline" onClick={() => setMotionKey((k) => k + 1)}>
                Replay subtle entrance
              </Button>
              <motion.div
                key={motionKey}
                variants={motionPresets.subtleEntrance}
                initial="hidden"
                animate="visible"
                className="inline-flex h-8 items-center rounded-[var(--radius-button)] border border-[var(--border)] bg-[var(--surface)] px-3.5 text-xs text-[var(--foreground-secondary)]"
              >
                Transition duration: 220ms standard ease
              </motion.div>
            </Inline>
          </Section>

          {/* 22. Accessibility */}
          <Section
            id="accessibility"
            title="22. Accessibility Summary"
            description="WCAG 2.2 AA-oriented semantic structure, focus management, non-color indicators, and reduced motion."
          >
            <KeyValueList
              items={[
                { label: 'Focus rings', value: 'Visible 2px :focus-visible outline' },
                { label: 'Overlays', value: 'Radix focus trap, Escape dismissal, focus restore' },
                { label: 'Color contrast', value: 'Dark & light Graphite tokens tuned >= 4.5:1' },
                {
                  label: 'Status indicators',
                  value: 'Icon/dot + text label paired on all 13 states',
                },
                { label: 'Reduced motion', value: 'Global MotionConfig + CSS media query' },
              ]}
            />
          </Section>

          {/* 23. Code & Developer Tools (Phase 40-R4) */}
          <Section
            id="code-system"
            title="23. Code & Developer Tools (Shiki + Monaco)"
            description="Synthetic demonstrations powered by @synclab/ui Shiki highlighter, safe JSX rendering, and lazy Monaco Editor."
          >
            <Stack gap={6}>
              <CodeTabs
                allowExpand
                items={[
                  {
                    id: 'ts',
                    label: 'TypeScript',
                    language: 'typescript',
                    filename: 'sync-client.ts',
                    showLineNumbers: true,
                    highlightLines: [2, 3],
                    code: `const policy = {\n  maxAttempts: 8,\n  strategy: 'exponential',\n};`,
                  },
                  {
                    id: 'sql',
                    label: 'SQL',
                    language: 'postgresql',
                    filename: 'receipts.sql',
                    showLineNumbers: true,
                    code: `SELECT op_id, status\nFROM public.sync_operations\nWHERE workspace_id = $1;`,
                  },
                ]}
              />

              <PackageManagerTabs
                illustrative
                commands={{
                  pnpm: 'pnpm add @synclab/sdk',
                  npm: 'npm install @synclab/sdk',
                  yarn: 'yarn add @synclab/sdk',
                  bun: 'bun add @synclab/sdk',
                }}
              />

              <TerminalBlock
                title="Terminal Demo"
                command="synclab doctor --format json"
                output={'{"runtime":"ok","sqlite":"wal","api":"unreachable"}'}
                exitCode={0}
                durationMs={14.2}
                illustrative
              />

              <DiffBlock
                filename="retry-policy.ts"
                original={`const retry = {\n  maxAttempts: 3,\n  delayMs: 1000,\n};`}
                modified={`const retry = {\n  maxAttempts: 8,\n  strategy: 'exponential',\n  jitter: 'full',\n};`}
              />

              <JsonViewer
                title="Redacted Operation Payload"
                value={{
                  opId: 'op_8f21',
                  authorization: 'Bearer secret-token',
                  bigId: '9007199254740993123',
                  nullable: null,
                  nested: { attempts: 3, strategy: 'exponential' },
                }}
              />

              <ApiRequestBlock
                method="POST"
                endpoint="/v1/sync/push"
                status={200}
                durationMs={18.4}
                correlationId="corr_demo_40r4"
                illustrative
                headers={{
                  authorization: 'Bearer should-be-redacted',
                  'content-type': 'application/json',
                }}
                requestBody={{ operations: [{ opId: 'op_8f21', kind: 'sale', delta: -10 }] }}
                responseBody={{ accepted: ['op_8f21'], duplicateCount: 0 }}
              />

              <CodeWorkspace
                title="synclab-example"
                files={[
                  {
                    path: 'src/config.ts',
                    language: 'typescript',
                    code: `export const syncConfig = {\n  protocol: 'sync/v1',\n  batchSize: 50,\n};`,
                  },
                  {
                    path: 'sql/schema.sql',
                    language: 'sql',
                    code: `CREATE TABLE items (\n  id text PRIMARY KEY,\n  qty integer NOT NULL\n);`,
                  },
                ]}
              />

              <CodeEditor
                filename="editable-policy.ts"
                language="typescript"
                height={200}
                value={`// Lazy-loaded Monaco Editor (Graphite theme)\nexport const maxRetries = 8;\n`}
              />
            </Stack>
          </Section>
        </Stack>
      </Container>

      <CommandDialog
        open={commandOpen}
        onOpenChange={setCommandOpen}
        items={[
          { id: 'theme-dark', label: 'Switch to Dark theme', onSelect: () => setMode('dark') },
          { id: 'theme-light', label: 'Switch to Light theme', onSelect: () => setMode('light') },
          { id: 'theme-sys', label: 'Use System theme', onSelect: () => setMode('system') },
          { id: 'back', label: 'Return to Foundation home', onSelect: onBackHome },
        ]}
      />
    </div>
  );
}
