import { useState } from 'react';
import {
  Badge,
  Button,
  Input,
  Select,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@synclab/ui';
import { DocsCallout } from '../docs/mdx/DocsCallout';
import { SdkCommandBlock } from './SdkCommandBlock';

export type CommandCategory =
  | 'Setup'
  | 'Installation'
  | 'Build'
  | 'Development'
  | 'Testing'
  | 'Type checking'
  | 'Packaging'
  | 'CLI'
  | 'Integration'
  | 'Troubleshooting';

export interface VerifiedCommand {
  readonly id: string;
  readonly category: CommandCategory;
  readonly title: string;
  readonly command: string;
  readonly description: string;
  readonly cwd: string;
  readonly env: string;
  readonly expectedOutput?: string;
  readonly exitCode?: number;
  readonly notes?: string;
}

const CATEGORIES: readonly CommandCategory[] = [
  'Setup',
  'Installation',
  'Build',
  'Development',
  'Testing',
  'Type checking',
  'Packaging',
  'CLI',
  'Integration',
  'Troubleshooting',
];

export const VERIFIED_COMMANDS: readonly VerifiedCommand[] = [
  {
    id: 'check-node',
    category: 'Setup',
    title: 'Check Node.js and pnpm versions',
    command: 'node -v && pnpm -v',
    description: 'Verify repository engine requirements (Node >=22 <25, pnpm >=10).',
    cwd: 'Repository root',
    env: 'Any shell (use ; in PowerShell 5.1)',
    expectedOutput: 'v24.18.0\n12.23.0',
    exitCode: 0,
  },
  {
    id: 'install-frozen',
    category: 'Installation',
    title: 'Install workspace dependencies',
    command: 'pnpm install --frozen-lockfile',
    description: 'Install all monorepo dependencies strictly from pnpm-lock.yaml.',
    cwd: 'Repository root',
    env: 'pnpm 12.23.0 (workspace:* protocol)',
    notes: 'Only pnpm is supported inside this monorepo. npm, yarn, and bun cannot resolve workspace:* without conversion.',
  },
  {
    id: 'build-sdk-graph',
    category: 'Build',
    title: 'Build SDK, React SDK, and CLI',
    command: 'pnpm --filter @synclab/sdk --filter @synclab/react --filter @synclab/cli build',
    description: 'Runs generate.mjs and emits ESM JavaScript + TypeScript declarations (.d.ts).',
    cwd: 'Repository root',
    env: 'Dependencies installed',
    exitCode: 0,
  },
  {
    id: 'build-sdk-turbo',
    category: 'Build',
    title: 'Build SDK with upstream dependencies',
    command: 'pnpm exec turbo run build --filter=@synclab/sdk...',
    description: 'Builds @synclab/algorithms, @synclab/protocol, @synclab/core, @synclab/sqlite-adapter, and @synclab/sdk.',
    cwd: 'Repository root',
    env: 'Dependencies installed',
    exitCode: 0,
  },
  {
    id: 'dev-workspace',
    category: 'Development',
    title: 'Start development servers',
    command: 'pnpm dev',
    description: 'Runs turbo run dev across workspace applications.',
    cwd: 'Repository root',
    env: 'Local .env configured as needed',
  },
  {
    id: 'test-sdk-suite',
    category: 'Testing',
    title: 'Run SDK, React, and CLI tests',
    command: 'pnpm --filter @synclab/sdk --filter @synclab/react --filter @synclab/cli test',
    description: 'Executes Vitest unit, property-based, SSR, recovery, and CLI binary tests.',
    cwd: 'Repository root',
    env: 'Packages built',
    expectedOutput: 'packages/sdk: 22 passed (5 files)\npackages/react: 5 passed (1 file)\napps/cli: 6 passed (1 file)',
    exitCode: 0,
  },
  {
    id: 'test-explorer',
    category: 'Testing',
    title: 'Run SDK Explorer UI & accessibility tests',
    command: 'pnpm --filter @synclab/web exec vitest run sdk-explorer',
    description: 'Runs interactive tutorial, playground, conflict, recovery, tour, and axe-core tests.',
    cwd: 'Repository root',
    env: 'jsdom (Vitest)',
    expectedOutput: 'Test Files  1 passed (1)\nTests       4 passed (4)',
    exitCode: 0,
  },
  {
    id: 'typecheck-sdk',
    category: 'Type checking',
    title: 'Type-check SDK, React, and CLI',
    command: 'pnpm --filter @synclab/sdk --filter @synclab/react --filter @synclab/cli typecheck',
    description: 'Validates strict TypeScript contracts with tsc --noEmit.',
    cwd: 'Repository root',
    env: 'Dependencies installed',
    exitCode: 0,
  },
  {
    id: 'lint-sdk',
    category: 'Type checking',
    title: 'Lint SDK, React, and CLI',
    command: 'pnpm --filter @synclab/sdk --filter @synclab/react --filter @synclab/cli lint',
    description: 'Checks ESLint rules across src and test directories.',
    cwd: 'Repository root',
    env: 'Dependencies installed',
    exitCode: 0,
  },
  {
    id: 'pack-consumer',
    category: 'Packaging',
    title: 'Verify packed consumer installation',
    command: 'pnpm exec node scripts/verify-sdk-consumer.mjs',
    description: 'Packs all 9 private workspace tarballs, verifies zero workspace: refs, compiles strict NodeNext examples, renders React SSR, reopens SQLite, and scaffolds via CLI.',
    cwd: 'Repository root',
    env: 'Full workspace built',
    expectedOutput: 'SDK tarball synclab-sdk-0.1.0-alpha.1.tgz 50 files\nSyncLab private starter passed.\nIsolated ESM, declarations, examples, SSR and SQLite restart PASS',
    exitCode: 0,
  },
  {
    id: 'pack-starter',
    category: 'Packaging',
    title: 'Generate installable private starter folder',
    command: 'pnpm exec node scripts/verify-sdk-consumer.mjs --starter',
    description: 'Same verification as above, plus saves a reusable starter with tarballs under ignored tmp/.',
    cwd: 'Repository root',
    env: 'Full workspace built',
  },
  {
    id: 'cli-doctor',
    category: 'CLI',
    title: 'Run offline CLI diagnostics',
    command: 'node apps/cli/dist/bin/synclab.js doctor --format json',
    description: 'Checks Node runtime, SDK metadata, local synclab.config.json, and reports offline API status.',
    cwd: 'Repository root',
    env: 'CLI built (no credentials required)',
    expectedOutput: '{\n  "schemaVersion": 1,\n  "command": "doctor",\n  "status": "completed",\n  "outcome": "ok"\n}',
    exitCode: 0,
  },
  {
    id: 'cli-verify',
    category: 'CLI',
    title: 'Honest convergence check (no replicas)',
    command: 'node apps/cli/dist/bin/synclab.js verify convergence --format json',
    description: 'Returns inconclusive (exit 10) when no live replica storage is attached.',
    cwd: 'Repository root',
    env: 'CLI built',
    exitCode: 10,
  },
  {
    id: 'measure-local',
    category: 'Integration',
    title: 'Run local Memory & SQLite microbenchmarks',
    command: 'node packages/sdk/measure.mjs',
    description: 'Measures 100 / 1,000 / 10,000 creates, p50/p95/p99 latency, overflow rejection, and SQLite reopen.',
    cwd: 'Repository root',
    env: 'SDK built, Node 24',
    notes: 'Runs locally with a single writer and fresh temporary directories. Does not test internet latency.',
  },
  {
    id: 'check-gates',
    category: 'Troubleshooting',
    title: 'Run all static governance checks',
    command: 'pnpm check:gates',
    description: 'Runs check:boundaries, check:exports, check:docs, check:security, and check:perf.',
    cwd: 'Repository root',
    env: 'Dependencies installed',
    exitCode: 0,
  },
];

export function CommandReferencePage() {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string>('all');

  const filtered = VERIFIED_COMMANDS.filter((cmd) => {
    const matchCat = category === 'all' || cmd.category === category;
    const matchText = (cmd.title + ' ' + cmd.command + ' ' + cmd.description + ' ' + cmd.category)
      .toLowerCase()
      .includes(query.toLowerCase());
    return matchCat && matchText;
  });

  return (
    <div id="commands" className="min-w-0 space-y-5">
      <DocsCallout type="info" title="Package manager support">
        <p>
          This monorepo uses <code>pnpm@12.23.0</code> with <code>workspace:*</code> dependencies.
          Only verified <code>pnpm</code> and direct <code>node</code> commands are shown — no
          unverified <code>npm</code>/<code>yarn</code>/<code>bun</code> equivalents are fabricated.
        </p>
      </DocsCallout>

      <div className="grid min-w-0 gap-2.5 sm:grid-cols-[minmax(0,1fr)_14rem]">
        <Input
          aria-label="Search commands"
          placeholder="Search commands (e.g. build, consumer, doctor)"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <Select
          aria-label="Command category"
          value={category}
          onValueChange={setCategory}
          options={[
            { value: 'all', label: 'All categories' },
            ...CATEGORIES.map((c) => ({ value: c, label: c })),
          ]}
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Badge size="sm" tone="neutral">
          {filtered.length} command{filtered.length === 1 ? '' : 's'}
        </Badge>
        {(query || category !== 'all') && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setQuery('');
              setCategory('all');
            }}
          >
            Clear filters
          </Button>
        )}
      </div>

      <div className="space-y-4">
        {filtered.map((cmd) => (
          <SdkCommandBlock
            key={cmd.id}
            title={cmd.title}
            description={cmd.description}
            command={cmd.command}
            cwd={cmd.cwd}
            packageManagerNote={cmd.category}
            outputLabel="Example output"
            {...(cmd.expectedOutput ? { expectedOutput: cmd.expectedOutput } : {})}
            {...(cmd.exitCode !== undefined ? { exitCode: cmd.exitCode } : {})}
            {...(cmd.notes ? { notes: cmd.notes } : {})}
          />
        ))}
        {!filtered.length && (
          <p className="sdk-note" role="status">
            No commands match your filter. Try clearing the search.
          </p>
        )}
      </div>
    </div>
  );
}

const CLI_COMMANDS = [
  ['doctor', 'Diagnostics', 'synclab doctor [--config <path>] [--format text|json]', '0, 2', 'Read-only runtime, SDK, config, and offline status checks.'],
  ['init', 'Setup & config', 'synclab init <name> [--template node|browser|minimal] [--dry-run]', '0, 2', 'Safe project scaffold using real @synclab/sdk imports.'],
  ['config validate', 'Setup & config', 'synclab config validate [--config <path>] [--format text|json]', '0, 2', 'Strict Zod validation for synclab.config.json (schemaVersion 1).'],
  ['config show', 'Setup & config', 'synclab config show [--config <path>] [--format text|json]', '0, 2', 'Prints validated config with sensitive keys redacted.'],
  ['device list', 'Diagnostics', 'synclab device list [--format text|json]', '0', 'Reports CLI-owned devices (never fakes browser OPFS workers).'],
  ['sync run', 'Sync & auth', 'synclab sync run [--format text|json]', '0,2–8,10–12', 'Runs one bounded sync cycle for the tasks v1 SQLite replica.'],
  ['sync status', 'Sync & auth', 'synclab sync status [--format text|json]', '0,2–6,11–12', 'Inspects scoped tasks v1 SQLite replica for a verified session.'],
  ['auth status', 'Sync & auth', 'synclab auth status [--format text|json]', '0,2–4,6', 'Verifies session via API /v1/me without printing tokens.'],
  ['benchmark run', 'Benchmarks', 'synclab benchmark run <id> [--operations N] [--devices D] [--seed S]', '0, 2, 11', 'Runs bounded local algorithm microbenchmark via @synclab/core.'],
  ['verify convergence', 'Diagnostics', 'synclab verify convergence [--format text|json]', '0, 10', 'Returns inconclusive (10) when no live replicas are attached.'],
  ['completion', 'Shell', 'synclab completion <bash|zsh|fish|powershell>', '0, 2', 'Generates static shell completion script from command registry.'],
] as const;

const CLI_CATEGORIES = ['Diagnostics', 'Setup & config', 'Sync & auth', 'Benchmarks', 'Shell'] as const;

const DOCTOR_SAMPLE = `{
  "schemaVersion": 1,
  "command": "doctor",
  "status": "completed",
  "outcome": "ok",
  "data": {
    "checks": [
      { "check": "runtime", "status": "PASS", "detail": "Node.js v24.18.0" },
      { "check": "sdk", "status": "PASS", "detail": "@synclab/sdk 0.1.0-alpha.1 · private · ., ./testing, ./sqlite, ./node, ./crdt · 18 registered errors" },
      { "check": "config", "status": "WARNING", "detail": "No synclab.config.json found in current directory." },
      { "check": "api_connectivity", "status": "BLOCKED", "detail": "No live remote API check performed in offline read-only doctor mode." }
    ],
    "readOnly": true
  }
}`;

export function CliReferencePage() {
  const [query, setQuery] = useState('');
  const [cat, setCat] = useState('all');

  const filteredCli = CLI_COMMANDS.filter(([id, group, syntax, , desc]) => {
    const matchCat = cat === 'all' || group === cat;
    const matchText = (id + ' ' + group + ' ' + syntax + ' ' + desc)
      .toLowerCase()
      .includes(query.toLowerCase());
    return matchCat && matchText;
  });

  return (
    <div className="min-w-0 space-y-6">
      <section id="cli-run" className="min-w-0 space-y-3">
        <h2 className="sdk-heading">Run the built CLI</h2>
        <p className="text-sm text-[var(--foreground-muted)]">
          Run from the repository root after building <code>apps/cli</code>. Machine-readable output
          writes to <code>stdout</code>; diagnostics write to <code>stderr</code>.
        </p>
        <SdkCommandBlock
          command="node apps/cli/dist/bin/synclab.js doctor --format json"
          outputLabel="Example output"
          expectedOutput={DOCTOR_SAMPLE}
          exitCode={0}
        />
      </section>

      <section id="cli-commands" className="min-w-0 space-y-3">
        <h2 className="sdk-heading">Implemented commands ({CLI_COMMANDS.length})</h2>
        <div className="grid min-w-0 gap-2 sm:grid-cols-[minmax(0,1fr)_13rem]">
          <Input
            aria-label="Search CLI commands"
            placeholder="Search CLI commands or flags"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <Select
            aria-label="CLI category"
            value={cat}
            onValueChange={setCat}
            options={[
              { value: 'all', label: 'All categories' },
              ...CLI_CATEGORIES.map((c) => ({ value: c, label: c })),
            ]}
          />
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Command</TableHead>
              <TableHead>Syntax</TableHead>
              <TableHead>Exit codes</TableHead>
              <TableHead>Purpose</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredCli.map(([id, , syntax, exits, desc]) => (
              <TableRow key={id}>
                <TableCell className="font-mono text-xs font-bold whitespace-nowrap">{id}</TableCell>
                <TableCell className="font-mono text-xs whitespace-normal">{syntax}</TableCell>
                <TableCell className="font-mono text-xs whitespace-nowrap">{exits}</TableCell>
                <TableCell className="whitespace-normal">{desc}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {!filteredCli.length && (
          <p className="sdk-note" role="status">
            No CLI commands match your search.
          </p>
        )}
      </section>

      <section id="cli-env" className="space-y-3">
        <h2 className="sdk-heading">Connected CLI environment variables</h2>
        <DocsCallout type="warning" title="Never put tokens in flags or files">
          <p>
            Connected commands (<code>auth status</code>, <code>sync status</code>,{' '}
            <code>sync run</code>) read <code>SYNCLAB_API_URL</code> (HTTPS or loopback) and{' '}
            <code>SYNCLAB_ACCESS_TOKEN</code> strictly from process environment. A checkout’s{' '}
            <code>synclab.config.json</code> cannot override the origin. Connected sync supports
            only the documented <code>tasks</code> v1 schema with UUIDs.
          </p>
        </DocsCallout>
      </section>
    </div>
  );
}
