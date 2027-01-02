import { z } from 'zod';

export const CLI_VERSION = '0.1.0-alpha.1' as const;
export const CLI_OUTPUT_SCHEMA_VERSION = 1 as const;

export const EXIT_CODES = {
  ok: 0,
  unexpectedFailure: 1,
  invalidArgsOrConfig: 2,
  authRequired: 3,
  authzDenied: 4,
  storageUnavailable: 5,
  networkFailure: 6,
  conflict: 7,
  assertionFailure: 8,
  regressionViolation: 9,
  inconclusive: 10,
  resourceLimit: 11,
  incompatible: 12,
  interrupted: 130,
} as const;

export type ExitCodeValue = (typeof EXIT_CODES)[keyof typeof EXIT_CODES];

export type OutputFormat = 'text' | 'json' | 'ndjson';

export interface CliOutputEnvelope<T = unknown> {
  readonly schemaVersion: typeof CLI_OUTPUT_SCHEMA_VERSION;
  readonly command: string;
  readonly status: 'completed' | 'failed';
  readonly outcome: 'ok' | 'inconclusive' | 'violation' | 'error' | 'not_configured';
  readonly data: T;
  readonly warnings: readonly string[];
}

export const FORBIDDEN_CONFIG_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export const cliConfigSchema = z
  .object({
    schemaVersion: z.literal(1),
    project: z
      .object({
        name: z.string().regex(/^[a-z0-9][a-z0-9_-]{1,63}$/),
      })
      .strict(),
    runtime: z.enum(['node', 'browser', 'minimal']),
    storage: z
      .object({
        adapter: z.enum(['sqlite', 'in-memory-non-durable']),
      })
      .strict(),
    transport: z
      .object({
        adapter: z.enum(['http', 'none']),
        baseUrl: z.string().url().optional(),
      })
      .strict(),
  })
  .strict();

export type CliConfigV1 = z.infer<typeof cliConfigSchema>;

export interface CommandRegistryEntry {
  readonly id: string;
  readonly syntax: string;
  readonly category: 'setup' | 'config' | 'sync' | 'benchmark' | 'verify' | 'utility';
  readonly description: string;
  readonly options: readonly string[];
  readonly exitCodes: readonly ExitCodeValue[];
  readonly example: string;
  readonly mode: 'local_real' | 'local_status' | 'read_only' | 'connected';
}

export const COMMAND_REGISTRY: readonly CommandRegistryEntry[] = [
  {
    id: 'doctor',
    syntax: 'synclab doctor [--config <path>] [--format text|json]',
    category: 'setup',
    description: 'Read-only runtime, SDK, config, and infrastructure readiness checks.',
    options: ['--config', '--format', '--no-color', '--non-interactive'],
    exitCodes: [EXIT_CODES.ok, EXIT_CODES.invalidArgsOrConfig],
    example: 'synclab doctor --non-interactive --format json',
    mode: 'read_only',
  },
  {
    id: 'init',
    syntax: 'synclab init <name> [--template node|browser|minimal] [--dry-run]',
    category: 'setup',
    description: 'Scaffold a new project using real @synclab/sdk imports without secrets.',
    options: ['--template', '--dry-run', '--format', '--non-interactive'],
    exitCodes: [EXIT_CODES.ok, EXIT_CODES.invalidArgsOrConfig],
    example: 'synclab init inventory-lab --template node --dry-run',
    mode: 'local_real',
  },
  {
    id: 'config validate',
    syntax: 'synclab config validate [--config <path>] [--format text|json]',
    category: 'config',
    description: 'Validate synclab.config.json strictly against schemaVersion 1.',
    options: ['--config', '--format'],
    exitCodes: [EXIT_CODES.ok, EXIT_CODES.invalidArgsOrConfig],
    example: 'synclab config validate --config synclab.config.json',
    mode: 'read_only',
  },
  {
    id: 'config show',
    syntax: 'synclab config show [--config <path>] [--format text|json]',
    category: 'config',
    description: 'Display validated configuration with sensitive fields redacted.',
    options: ['--config', '--format'],
    exitCodes: [EXIT_CODES.ok, EXIT_CODES.invalidArgsOrConfig],
    example: 'synclab config show --format json',
    mode: 'read_only',
  },
  {
    id: 'device list',
    syntax: 'synclab device list [--format text|json]',
    category: 'sync',
    description: 'Inspect local CLI-owned virtual devices (never fakes browser worker state).',
    options: ['--format'],
    exitCodes: [EXIT_CODES.ok],
    example: 'synclab device list --format json',
    mode: 'local_status',
  },
  {
    id: 'sync run',
    syntax: 'synclab sync run [--format text|json]',
    category: 'sync',
    description: 'Synchronize one bounded cycle for a configured tasks v1 SQLite replica.',
    options: ['--format'],
    exitCodes: [0, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12],
    example: 'synclab sync run --format json',
    mode: 'connected',
  },
  {
    id: 'sync status',
    syntax: 'synclab sync status [--format text|json]',
    category: 'sync',
    description: 'Inspect the tasks v1 SQLite replica for a verified session when configured.',
    options: ['--format'],
    exitCodes: [0, 2, 3, 4, 5, 6, 11, 12],
    example: 'synclab sync status --format json',
    mode: 'local_status',
  },
  {
    id: 'auth status',
    syntax: 'synclab auth status [--format text|json]',
    category: 'config',
    description: 'Display authentication session state without printing tokens.',
    options: ['--format'],
    exitCodes: [0, 2, 3, 4, 6],
    example: 'synclab auth status --format json',
    mode: 'read_only',
  },
  {
    id: 'benchmark run',
    syntax:
      'synclab benchmark run <id> [--operations <n>] [--devices <d>] [--seed <s>] [--format text|json]',
    category: 'benchmark',
    description: 'Execute a bounded local microbenchmark using @synclab/core.',
    options: ['--operations', '--devices', '--seed', '--trials', '--format', '--non-interactive'],
    exitCodes: [EXIT_CODES.ok, EXIT_CODES.invalidArgsOrConfig, EXIT_CODES.resourceLimit],
    example:
      'synclab benchmark run offline-recovery --operations 1000 --devices 3 --seed 42 --format json',
    mode: 'local_real',
  },
  {
    id: 'verify convergence',
    syntax: 'synclab verify convergence [--format text|json]',
    category: 'verify',
    description: 'Verify replica convergence; returns inconclusive (10) without live replicas.',
    options: ['--format', '--non-interactive'],
    exitCodes: [EXIT_CODES.ok, EXIT_CODES.inconclusive],
    example: 'synclab verify convergence --non-interactive --format json',
    mode: 'read_only',
  },
  {
    id: 'completion',
    syntax: 'synclab completion <bash|zsh|fish|powershell>',
    category: 'utility',
    description: 'Print static shell completion script derived from the command registry.',
    options: ['--format'],
    exitCodes: [EXIT_CODES.ok, EXIT_CODES.invalidArgsOrConfig],
    example: 'synclab completion powershell',
    mode: 'read_only',
  },
];
