import { useMemo, useState } from 'react';
import {
  Alert,
  Badge,
  Button,
  FieldLabel,
  FormField,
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

// Static browser-safe mirror of `@synclab/cli` registry (zero `node:` imports in browser bundle).
const CLI_COMMANDS = [
  {
    id: 'doctor',
    syntax: 'synclab doctor [--config <path>] [--format text|json]',
    description: 'Read-only runtime, SDK, config, and readiness checks.',
  },
  {
    id: 'init',
    syntax: 'synclab init <name> [--template node|browser|minimal] [--dry-run]',
    description: 'Safe project scaffolding using actual @synclab/sdk imports without secrets.',
  },
  {
    id: 'config validate',
    syntax: 'synclab config validate [--config <path>]',
    description: 'Validate synclab.config.json strictly against schemaVersion 1.',
  },
  {
    id: 'config show',
    syntax: 'synclab config show [--config <path>] [--format text|json]',
    description: 'Display validated config with sensitive keys redacted.',
  },
  {
    id: 'device list',
    syntax: 'synclab device list [--format text|json]',
    description: 'Inspect local CLI-owned devices (never fakes browser workers).',
  },
  {
    id: 'sync status',
    syntax: 'synclab sync status [--format text|json]',
    description: 'Display local synchronization runner status.',
  },
  {
    id: 'auth status',
    syntax: 'synclab auth status [--format text|json]',
    description: 'Check session status without printing tokens.',
  },
  {
    id: 'benchmark run',
    syntax: 'synclab benchmark run <id> [--operations <n>] [--devices <d>] [--seed <s>]',
    description: 'Run bounded local algorithm microbenchmark via @synclab/core.',
  },
  {
    id: 'verify convergence',
    syntax: 'synclab verify convergence [--format text|json]',
    description: 'Verify replica convergence (returns inconclusive/10 without live replicas).',
  },
  {
    id: 'completion',
    syntax: 'synclab completion <bash|zsh|fish|powershell>',
    description: 'Generate static shell completion script from the command registry.',
  },
] as const;

const EXIT_CODE_TABLE = [
  { code: 0, meaning: 'Successful requested outcome' },
  { code: 1, meaning: 'Unexpected execution failure' },
  { code: 2, meaning: 'Invalid arguments or configuration' },
  { code: 3, meaning: 'Authentication required' },
  { code: 4, meaning: 'Authorization denied' },
  { code: 5, meaning: 'Storage or runtime unavailable' },
  { code: 6, meaning: 'Network or transport failure' },
  { code: 7, meaning: 'Conflict requiring resolution' },
  { code: 8, meaning: 'Correctness or assertion failure' },
  { code: 9, meaning: 'Performance regression policy violation' },
  { code: 10, meaning: 'Inconclusive or unknown outcome' },
  { code: 11, meaning: 'Resource limit exceeded' },
  { code: 12, meaning: 'Incompatible protocol or schema' },
  { code: 130, meaning: 'Interrupted by SIGINT' },
] as const;

const CI_RECIPE = `synclab doctor --non-interactive --format json
synclab benchmark run offline-recovery --operations 1000 --devices 3 --seed 42 --format json
synclab verify convergence --non-interactive --format json`;

export default function CliExplorerPage() {
  const [command, setCommand] = useState<'benchmark' | 'doctor' | 'init'>('benchmark');
  const [operations, setOperations] = useState('10000');
  const [devices, setDevices] = useState('3');
  const [seed, setSeed] = useState('42');
  const [projectName, setProjectName] = useState('inventory-lab');
  const [format, setFormat] = useState<'text' | 'json'>('text');
  const [nonInteractive, setNonInteractive] = useState(false);
  const [copied, setCopied] = useState(false);

  const generatedCommand = useMemo(() => {
    const parts: string[] = ['synclab'];
    if (command === 'benchmark') {
      parts.push(
        'benchmark',
        'run',
        'offline-recovery',
        '--operations',
        String(Math.max(1, Number(operations) || 1000)),
        '--devices',
        String(Math.max(1, Number(devices) || 1)),
        '--seed',
        String(Number(seed) || 42),
      );
    } else if (command === 'init') {
      const safeName = projectName.replace(/[^a-z0-9_-]/gi, '').slice(0, 48) || 'my-app';
      parts.push('init', safeName, '--template', 'node', '--dry-run');
    } else {
      parts.push('doctor');
    }
    if (nonInteractive) parts.push('--non-interactive');
    if (format === 'json') parts.push('--format', 'json');
    return parts.join(' ');
  }, [command, operations, devices, seed, projectName, format, nonInteractive]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard?.writeText(generatedCommand);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };

  const resetBuilder = () => {
    setCommand('benchmark');
    setOperations('10000');
    setDevices('3');
    setSeed('42');
    setProjectName('inventory-lab');
    setFormat('text');
    setNonInteractive(false);
  };

  return (
    <PageLayout>
      <PageHeader
        title="CLI Explorer"
        description="Distributed systems. From your terminal. Explore @synclab/cli commands, safe argument builders, exit codes, and CI/CD automation recipes."
        status={
          <div className="flex flex-wrap gap-2">
            <Badge tone="neutral">@synclab/cli 0.1.0-alpha.1</Badge>
            <Badge tone="warning">Unpublished (private)</Badge>
          </div>
        }
      />

      <Alert
        tone="info"
        title="Browser command builder only"
        description="This page generates validated command previews only. It does NOT execute shell commands, access local SQLite databases, or run remote benchmarks from your browser."
      />

      <Tabs defaultValue="builder" className="space-y-4">
        <TabsList aria-label="CLI Explorer sections">
          <TabsTrigger value="builder">Command Builder</TabsTrigger>
          <TabsTrigger value="reference">Command Reference</TabsTrigger>
          <TabsTrigger value="exit-codes">Exit Codes</TabsTrigger>
          <TabsTrigger value="recipes">CI Recipes</TabsTrigger>
        </TabsList>

        <TabsContent value="builder" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[var(--foreground)]">
                  Interactive CLI Command Builder
                </h2>
                <Button variant="ghost" size="compact" onClick={resetBuilder}>
                  Reset
                </Button>
              </div>
            </PanelHeader>
            <PanelBody className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <FormField>
                  <FieldLabel htmlFor="cli-cmd">Command</FieldLabel>
                  <select
                    id="cli-cmd"
                    className="h-9 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--foreground)]"
                    value={command}
                    onChange={(e) => setCommand(e.target.value as 'benchmark' | 'doctor' | 'init')}
                  >
                    <option value="benchmark">Run benchmark</option>
                    <option value="doctor">Doctor diagnostics</option>
                    <option value="init">Scaffold project (dry-run)</option>
                  </select>
                </FormField>

                {command === 'benchmark' ? (
                  <>
                    <FormField>
                      <FieldLabel htmlFor="cli-ops">Operations</FieldLabel>
                      <Input
                        id="cli-ops"
                        type="number"
                        min={1}
                        max={50000}
                        value={operations}
                        onChange={(e) => setOperations(e.target.value)}
                      />
                    </FormField>
                    <FormField>
                      <FieldLabel htmlFor="cli-devices">Virtual devices</FieldLabel>
                      <Input
                        id="cli-devices"
                        type="number"
                        min={1}
                        max={10}
                        value={devices}
                        onChange={(e) => setDevices(e.target.value)}
                      />
                    </FormField>
                    <FormField>
                      <FieldLabel htmlFor="cli-seed">Random seed</FieldLabel>
                      <Input
                        id="cli-seed"
                        type="number"
                        value={seed}
                        onChange={(e) => setSeed(e.target.value)}
                      />
                    </FormField>
                  </>
                ) : command === 'init' ? (
                  <FormField className="sm:col-span-2">
                    <FieldLabel htmlFor="cli-project">Project name</FieldLabel>
                    <Input
                      id="cli-project"
                      type="text"
                      value={projectName}
                      onChange={(e) => setProjectName(e.target.value)}
                    />
                  </FormField>
                ) : null}
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  variant={format === 'text' ? 'primary' : 'secondary'}
                  size="compact"
                  onClick={() => setFormat('text')}
                >
                  Terminal
                </Button>
                <Button
                  variant={format === 'json' ? 'primary' : 'secondary'}
                  size="compact"
                  onClick={() => setFormat('json')}
                >
                  JSON
                </Button>
                <Button
                  variant={nonInteractive ? 'primary' : 'secondary'}
                  size="compact"
                  onClick={() => setNonInteractive((v) => !v)}
                >
                  Non-interactive CI mode: {nonInteractive ? 'ON' : 'OFF'}
                </Button>
              </div>

              <div className="space-y-2 rounded-md border border-[var(--border)] bg-[var(--surface)] p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-[var(--foreground-muted)]">
                    Generated command (preview only)
                  </span>
                  <Button variant="secondary" size="compact" onClick={() => void handleCopy()}>
                    {copied ? 'Copied' : 'Copy command'}
                  </Button>
                </div>
                <pre className="overflow-x-auto font-mono text-xs text-[var(--foreground)]">
                  {generatedCommand}
                </pre>
              </div>
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="reference" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <h2 className="text-sm font-semibold text-[var(--foreground)]">
                Implemented Command Reference
              </h2>
            </PanelHeader>
            <PanelBody className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Command</TableHead>
                    <TableHead>Syntax</TableHead>
                    <TableHead>Description</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {CLI_COMMANDS.map((c) => (
                    <TableRow key={c.id}>
                      <TableCell className="font-mono text-xs font-medium">{c.id}</TableCell>
                      <TableCell className="font-mono text-xs">{c.syntax}</TableCell>
                      <TableCell className="text-xs">{c.description}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="exit-codes" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <h2 className="text-sm font-semibold text-[var(--foreground)]">
                Stable Exit Code Contract
              </h2>
            </PanelHeader>
            <PanelBody className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Exit Code</TableHead>
                    <TableHead>Outcome</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {EXIT_CODE_TABLE.map((row) => (
                    <TableRow key={row.code}>
                      <TableCell className="font-mono text-xs font-semibold">{row.code}</TableCell>
                      <TableCell className="text-xs">{row.meaning}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="recipes" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <h2 className="text-sm font-semibold text-[var(--foreground)]">
                CI/CD Automation Recipe
              </h2>
            </PanelHeader>
            <PanelBody>
              <pre className="overflow-x-auto rounded-md border border-[var(--border)] bg-[var(--surface)] p-4 font-mono text-xs text-[var(--foreground)]">
                {CI_RECIPE}
              </pre>
            </PanelBody>
          </ContentPanel>
        </TabsContent>
      </Tabs>
    </PageLayout>
  );
}
