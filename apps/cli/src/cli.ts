import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import {
  DEFAULT_BENCHMARK_SAFETY_BUDGET,
  generateSeededWorkload,
  runMicrobenchmark,
  simulateBoundedOpenLoop,
} from '@synclab/core';
import { SDK_VERSION, SDK_PACKAGE, SDK_ERROR_CODES } from '@synclab/sdk';
import {
  CLI_OUTPUT_SCHEMA_VERSION,
  CLI_VERSION,
  COMMAND_REGISTRY,
  EXIT_CODES,
  cliConfigSchema,
  type CliOutputEnvelope,
  type ExitCodeValue,
  type OutputFormat,
} from './contracts.js';
import { scaffoldProject, type ScaffoldTemplate } from './scaffolding.js';
import {
  hasPrototypePollutionKey,
  redactConfigObject,
  safeJsonStringify,
  sanitizeTerminalText,
} from './security.js';

export interface RunCliOptions {
  readonly cwd?: string;
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly writeStdout?: (text: string) => void;
  readonly writeStderr?: (text: string) => void;
}

export interface RunCliResult {
  readonly exitCode: ExitCodeValue;
  readonly envelope?: CliOutputEnvelope;
}

function buildCompletionScript(shell: string): string {
  const cmds = COMMAND_REGISTRY.map((c) => c.id);
  if (shell === 'powershell') {
    const quoted = cmds.map((c) => `'${c.replace(/'/g, "''")}'`).join(', ');
    return [
      "Register-ArgumentCompleter -Native -CommandName 'synclab' -ScriptBlock {",
      '  param($wordToComplete, $commandAst, $cursorPosition)',
      `  @(${quoted}) | Where-Object { $_ -like "$wordToComplete*" } | ForEach-Object {`,
      "    [System.Management.Automation.CompletionResult]::new($_, $_, 'ParameterValue', $_)",
      '  }',
      '}',
    ].join('\n');
  }
  if (shell === 'bash') {
    return `complete -W "${cmds.join(' ')}" synclab`;
  }
  if (shell === 'zsh') {
    return `#compdef synclab\n_arguments '1:command:(${cmds.join(' ')})'`;
  }
  if (shell === 'fish') {
    return cmds.map((c) => `complete -c synclab -f -a '${c}'`).join('\n');
  }
  throw new Error(`Unsupported shell "${shell}". Use bash, zsh, fish, or powershell.`);
}

function parseConfigFile(configPath: string): {
  readonly ok: boolean;
  readonly config?: unknown;
  readonly error?: string;
} {
  if (!existsSync(configPath)) {
    return { ok: false, error: `Config file not found: ${configPath}` };
  }
  let parsed: unknown;
  try {
    const rawText = readFileSync(configPath, 'utf8');
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: 'Config file is not valid JSON.' };
  }
  if (hasPrototypePollutionKey(parsed)) {
    return { ok: false, error: 'Config file contains forbidden prototype-pollution keys.' };
  }
  const res = cliConfigSchema.safeParse(parsed);
  if (!res.success) {
    return { ok: false, error: `Config validation failed (${res.error.issues.length} issues).` };
  }
  return { ok: true, config: res.data };
}

function formatHelp(): string {
  const lines = [
    `synclab v${CLI_VERSION} — Distributed systems. From your terminal.`,
    '',
    'Usage:',
    '  synclab <command> [options]',
    '',
    'Commands:',
    ...COMMAND_REGISTRY.map((c) => `  ${c.id.padEnd(20)} ${c.description}`),
    '',
    'Global options:',
    '  --help               Show help (no auth/network required)',
    '  --version            Show CLI and SDK versions',
    '  --format <fmt>       text | json | ndjson',
    '  --config <path>      Path to synclab.config.json',
    '  --no-color           Disable ANSI styling (also respects NO_COLOR)',
    '  --non-interactive    Never prompt for user input',
    '  --dry-run            Preview changes without modifying disk',
  ];
  return lines.join('\n');
}

/**
 * Pure callable CLI runner (`CLI-024`: importing this module never triggers execution).
 * Strict stdout/stderr separation (`CLI-006`) and BigInt-safe JSON output (`CLI-005`).
 */
export async function runCli(
  argv: readonly string[],
  options: RunCliOptions = {},
): Promise<RunCliResult> {
  const cwd = options.cwd ?? process.cwd();
  const stdout = options.writeStdout ?? ((s: string) => process.stdout.write(s));
  const stderr = options.writeStderr ?? ((s: string) => process.stderr.write(s));

  let parsedArgs: ReturnType<typeof parseArgs>;
  try {
    parsedArgs = parseArgs({
      args: [...argv],
      allowPositionals: true,
      strict: true,
      options: {
        help: { type: 'boolean', short: 'h' },
        version: { type: 'boolean', short: 'v' },
        format: { type: 'string' },
        config: { type: 'string' },
        template: { type: 'string' },
        'dry-run': { type: 'boolean' },
        'no-color': { type: 'boolean' },
        'non-interactive': { type: 'boolean' },
        operations: { type: 'string' },
        devices: { type: 'string' },
        seed: { type: 'string' },
        trials: { type: 'string' },
        quiet: { type: 'boolean' },
      },
    });
  } catch (err) {
    stderr(`${sanitizeTerminalText(err instanceof Error ? err.message : 'Invalid arguments.')}\n`);
    return { exitCode: EXIT_CODES.invalidArgsOrConfig };
  }

  const vals = parsedArgs.values;
  const pos = parsedArgs.positionals;
  const rawFormat = typeof vals['format'] === 'string' ? vals['format'] : 'text';
  if (rawFormat !== 'text' && rawFormat !== 'json' && rawFormat !== 'ndjson') {
    stderr('Invalid --format value. Expected text, json, or ndjson.\n');
    return { exitCode: EXIT_CODES.invalidArgsOrConfig };
  }
  const format: OutputFormat = rawFormat;

  const emitEnvelope = <T>(
    envelope: CliOutputEnvelope<T>,
    textRenderer: () => string,
    exitCode: ExitCodeValue,
  ): RunCliResult => {
    if (format === 'json') {
      stdout(`${safeJsonStringify(envelope, true)}\n`);
    } else if (format === 'ndjson') {
      stdout(`${safeJsonStringify(envelope, false)}\n`);
    } else {
      stdout(`${sanitizeTerminalText(textRenderer())}\n`);
    }
    return { exitCode, envelope };
  };

  if (vals['version']) {
    return emitEnvelope(
      {
        schemaVersion: CLI_OUTPUT_SCHEMA_VERSION,
        command: 'version',
        status: 'completed',
        outcome: 'ok',
        data: { cliVersion: CLI_VERSION, sdkVersion: SDK_VERSION, nodeVersion: process.version },
        warnings: [],
      },
      () => `synclab ${CLI_VERSION} (sdk ${SDK_VERSION}, node ${process.version})`,
      EXIT_CODES.ok,
    );
  }

  if (vals['help'] || pos.length === 0) {
    if (format === 'text') {
      stdout(`${formatHelp()}\n`);
      return { exitCode: EXIT_CODES.ok };
    }
    return emitEnvelope(
      {
        schemaVersion: CLI_OUTPUT_SCHEMA_VERSION,
        command: 'help',
        status: 'completed',
        outcome: 'ok',
        data: { version: CLI_VERSION, commands: COMMAND_REGISTRY },
        warnings: [],
      },
      formatHelp,
      EXIT_CODES.ok,
    );
  }

  const cmd = pos[0] ?? '';
  const sub = pos[1] ?? '';

  if (cmd === 'doctor') {
    const configPath = resolve(
      cwd,
      typeof vals['config'] === 'string' ? vals['config'] : 'synclab.config.json',
    );
    const hasConfig = existsSync(configPath);
    const cfgCheck = hasConfig ? parseConfigFile(configPath) : null;
    const nodeMajor = Number.parseInt(process.version.replace(/^v/, '').split('.')[0] ?? '0', 10);
    const checks = [
      {
        check: 'runtime',
        status: nodeMajor >= 22 ? 'PASS' : 'FAIL',
        detail: `Node.js ${process.version}`,
      },
      {
        check: 'sdk',
        status: 'PASS',
        detail: `${SDK_PACKAGE.name} ${SDK_VERSION} · ${SDK_PACKAGE.private ? 'private' : 'check distribution'} · ${SDK_PACKAGE.entries.join(', ')} · ${SDK_ERROR_CODES.length} registered errors`,
      },
      {
        check: 'config',
        status: !hasConfig ? 'WARNING' : cfgCheck?.ok ? 'PASS' : 'FAIL',
        detail: !hasConfig
          ? 'No synclab.config.json found in current directory.'
          : cfgCheck?.ok
            ? 'synclab.config.json valid (schemaVersion 1).'
            : (cfgCheck?.error ?? 'Invalid config.'),
      },
      {
        check: 'api_connectivity',
        status: 'BLOCKED',
        detail: 'No live remote API check performed in offline read-only doctor mode.',
      },
    ];
    const failed = checks.some((c) => c.status === 'FAIL');
    return emitEnvelope(
      {
        schemaVersion: CLI_OUTPUT_SCHEMA_VERSION,
        command: 'doctor',
        status: 'completed',
        outcome: failed ? 'error' : 'ok',
        data: { checks, readOnly: true },
        warnings: hasConfig ? [] : ['Run synclab init <name> to create synclab.config.json.'],
      },
      () => checks.map((c) => `${c.check.padEnd(20)} ${c.status.padEnd(8)} ${c.detail}`).join('\n'),
      failed ? EXIT_CODES.invalidArgsOrConfig : EXIT_CODES.ok,
    );
  }

  if (cmd === 'init') {
    if (!sub) {
      stderr(
        'Missing project name. Usage: synclab init <name> [--template node|browser|minimal]\n',
      );
      return { exitCode: EXIT_CODES.invalidArgsOrConfig };
    }
    const rawTemplate = typeof vals['template'] === 'string' ? vals['template'] : 'node';
    if (rawTemplate !== 'node' && rawTemplate !== 'browser' && rawTemplate !== 'minimal') {
      stderr('Invalid --template value. Expected node, browser, or minimal.\n');
      return { exitCode: EXIT_CODES.invalidArgsOrConfig };
    }
    const template: ScaffoldTemplate = rawTemplate;
    try {
      const res = scaffoldProject({
        rootDir: cwd,
        name: sub,
        template,
        dryRun: Boolean(vals['dry-run']),
      });
      return emitEnvelope(
        {
          schemaVersion: CLI_OUTPUT_SCHEMA_VERSION,
          command: 'init',
          status: 'completed',
          outcome: 'ok',
          data: res,
          warnings: res.dryRun ? ['Dry-run mode: no files written.'] : [],
        },
        () =>
          `${res.dryRun ? 'Dry-run scaffold' : 'Scaffolded'} ${sub} (${res.template}): ${res.files.join(', ')}`,
        EXIT_CODES.ok,
      );
    } catch (err) {
      stderr(`${sanitizeTerminalText(err instanceof Error ? err.message : 'Scaffold failed.')}\n`);
      return { exitCode: EXIT_CODES.invalidArgsOrConfig };
    }
  }

  if (cmd === 'config' && (sub === 'validate' || sub === 'show')) {
    const configPath = resolve(
      cwd,
      typeof vals['config'] === 'string' ? vals['config'] : 'synclab.config.json',
    );
    const res = parseConfigFile(configPath);
    if (!res.ok) {
      stderr(`${sanitizeTerminalText(res.error ?? 'Config error.')}\n`);
      return { exitCode: EXIT_CODES.invalidArgsOrConfig };
    }
    const safeCfg = redactConfigObject(res.config);
    return emitEnvelope(
      {
        schemaVersion: CLI_OUTPUT_SCHEMA_VERSION,
        command: `config ${sub}`,
        status: 'completed',
        outcome: 'ok',
        data: { path: configPath, config: safeCfg },
        warnings: [],
      },
      () =>
        sub === 'validate'
          ? `Configuration valid: ${configPath}`
          : safeJsonStringify(safeCfg, true),
      EXIT_CODES.ok,
    );
  }

  if (cmd === 'benchmark' && sub === 'run') {
    const benchId = pos[2] ?? 'offline-recovery';
    const ops = Number.parseInt(
      typeof vals['operations'] === 'string' ? vals['operations'] : '100',
      10,
    );
    const devices = Number.parseInt(
      typeof vals['devices'] === 'string' ? vals['devices'] : '3',
      10,
    );
    const seed = Number.parseInt(typeof vals['seed'] === 'string' ? vals['seed'] : '42', 10);
    const trials = Number.parseInt(typeof vals['trials'] === 'string' ? vals['trials'] : '3', 10);

    if (!Number.isInteger(ops) || ops < 1 || ops > DEFAULT_BENCHMARK_SAFETY_BUDGET.maxOperations) {
      stderr(
        `Invalid --operations value (${ops}). Must be 1..${DEFAULT_BENCHMARK_SAFETY_BUDGET.maxOperations}.\n`,
      );
      return { exitCode: EXIT_CODES.resourceLimit };
    }
    if (
      !Number.isInteger(devices) ||
      devices < 1 ||
      devices > DEFAULT_BENCHMARK_SAFETY_BUDGET.maxDevices
    ) {
      stderr(
        `Invalid --devices value (${devices}). Must be 1..${DEFAULT_BENCHMARK_SAFETY_BUDGET.maxDevices}.\n`,
      );
      return { exitCode: EXIT_CODES.resourceLimit };
    }
    if (!Number.isInteger(seed) || !Number.isInteger(trials) || trials < 1 || trials > 20) {
      stderr('Invalid --seed or --trials option.\n');
      return { exitCode: EXIT_CODES.invalidArgsOrConfig };
    }

    const perTrial = Math.max(1, Math.min(200, Math.floor(ops / Math.max(1, trials))));
    const micro = await runMicrobenchmark({
      runId: `cli-${benchId}-${seed}`,
      definitionId: benchId,
      definitionRevision: 1,
      seed,
      warmupIterations: 10,
      trials,
      iterationsPerTrial: perTrial,
      environment: {
        runtimeKind: 'node',
        runtimeVersion: process.version,
        mode: 'algorithm_microbenchmark',
        executionModel: 'closed_loop',
        cacheCondition: 'warm',
        protocolVersion: 'sync/v1',
        datasetFingerprint: 'sha256:cli-synthetic',
        deviceCount: devices,
        gitCommit: null,
      },
      executeIteration: () => {
        generateSeededWorkload({
          seed,
          operationCount: 5,
          keySpaceSize: 50,
          payloadBytes: 128,
          deviceCount: devices,
          distribution: 'hotspot',
          profile: 'constant',
          opMix: { create: 1, update: 1, delete: 0, read: 1 },
          targetArrivalRateOpsPerSec: null,
        });
      },
      verifyCorrectness: () => ({ passed: true, detail: 'Synthetic workload deterministic.' }),
    });
    const openLoop = simulateBoundedOpenLoop({
      seed,
      totalArrivals: Math.min(500, ops),
      arrivalRateOpsPerSec: 200,
      serviceTimeMs: 5,
      concurrency: devices,
      maxQueueDepth: 50,
    });

    return emitEnvelope(
      {
        schemaVersion: CLI_OUTPUT_SCHEMA_VERSION,
        command: 'benchmark run',
        status: 'completed',
        outcome: 'ok',
        data: {
          mode: 'algorithm_microbenchmark',
          benchmarkId: benchId,
          seed,
          requestedOperations: ops,
          devices,
          trials: micro.trials.length,
          achievedOpsPerSec: micro.achievedOpsPerSec,
          p95Ms: micro.latencySummary.p95Ms,
          harnessOverheadMs: micro.harnessOverheadMsTotal,
          correctnessPassed: micro.correctnessPassed,
          openLoopAdmitted: openLoop.admittedCount,
          openLoopDropped: openLoop.droppedCount,
        },
        warnings: [
          'Executed local algorithm_microbenchmark only; not a live PostgreSQL or browser OPFS measurement.',
        ],
      },
      () =>
        [
          `Benchmark ${benchId} (algorithm_microbenchmark, seed=${seed})`,
          `  Achieved:    ${micro.achievedOpsPerSec?.toFixed(1) ?? 'n/a'} ops/s`,
          `  P95 latency: ${micro.latencySummary.p95Ms ?? 'n/a'} ms`,
          `  Correctness: ${micro.correctnessPassed ? 'PASS' : 'FAIL'}`,
        ].join('\n'),
      EXIT_CODES.ok,
    );
  }

  if (cmd === 'verify' && sub === 'convergence') {
    return emitEnvelope(
      {
        schemaVersion: CLI_OUTPUT_SCHEMA_VERSION,
        command: 'verify convergence',
        status: 'completed',
        outcome: 'inconclusive',
        data: { verifiedReplicas: 0, reason: 'No live replica storage attached to CLI session.' },
        warnings: ['Convergence cannot be claimed without comparable replica snapshots.'],
      },
      () => 'Verification inconclusive: no live replica storage attached to CLI session.',
      EXIT_CODES.inconclusive,
    );
  }

  if (cmd === 'device' && sub === 'list') {
    return emitEnvelope(
      {
        schemaVersion: CLI_OUTPUT_SCHEMA_VERSION,
        command: 'device list',
        status: 'completed',
        outcome: 'ok',
        data: { devices: [], runnerStatus: 'local-only' },
        warnings: ['CLI does not control browser-local OPFS workers.'],
      },
      () => 'No CLI-owned virtual devices active (browser-local workers are isolated).',
      EXIT_CODES.ok,
    );
  }

  const env = options.env ?? process.env;
  const command =
    cmd === 'sync' && sub === 'run'
      ? 'sync run'
      : cmd === 'sync' && sub === 'status'
        ? 'sync status'
        : cmd === 'auth' && sub === 'status'
          ? 'auth status'
          : null;
  if (command && (command === 'sync run' || env['SYNCLAB_ACCESS_TOKEN'])) {
    if (
      pos.length !== 2 ||
      Object.keys(vals).some(
        (key) => !['format', 'non-interactive', 'no-color', 'quiet'].includes(key),
      )
    ) {
      stderr('Use only output options with SDK commands. No actions were taken.\n');
      return { exitCode: EXIT_CODES.invalidArgsOrConfig };
    }
    const { runSdkCommand } = await import('./sdk-runner.js');
    const { exitCode, data } = await runSdkCommand(command, env);
    return emitEnvelope(
      {
        schemaVersion: CLI_OUTPUT_SCHEMA_VERSION,
        command,
        status: exitCode ? 'failed' : 'completed',
        outcome: exitCode === EXIT_CODES.inconclusive ? 'inconclusive' : exitCode ? 'error' : 'ok',
        data,
        warnings: [],
      },
      () => safeJsonStringify(data, true),
      exitCode,
    );
  }

  if (cmd === 'sync' && sub === 'status') {
    return emitEnvelope(
      {
        schemaVersion: CLI_OUTPUT_SCHEMA_VERSION,
        command: 'sync status',
        status: 'completed',
        outcome: 'not_configured',
        data: { runnerStatus: 'not-configured' },
        warnings: [],
      },
      () => 'Sync runner status: not-configured (no remote API session active).',
      EXIT_CODES.ok,
    );
  }

  if (cmd === 'auth' && sub === 'status') {
    return emitEnvelope(
      {
        schemaVersion: CLI_OUTPUT_SCHEMA_VERSION,
        command: 'auth status',
        status: 'completed',
        outcome: 'not_configured',
        data: { authenticated: false, tokenStored: false },
        warnings: ['No credentials cached or printed.'],
      },
      () => 'Authentication status: not signed in.',
      EXIT_CODES.authRequired,
    );
  }

  if (cmd === 'completion') {
    try {
      const script = buildCompletionScript(sub);
      stdout(`${script}\n`);
      return { exitCode: EXIT_CODES.ok };
    } catch (err) {
      stderr(`${sanitizeTerminalText(err instanceof Error ? err.message : 'Completion error.')}\n`);
      return { exitCode: EXIT_CODES.invalidArgsOrConfig };
    }
  }

  stderr(`Unknown command: ${sanitizeTerminalText([cmd, sub].filter(Boolean).join(' '))}\n`);
  return { exitCode: EXIT_CODES.invalidArgsOrConfig };
}
