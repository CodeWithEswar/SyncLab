import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import * as fc from 'fast-check';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EXIT_CODES, runCli } from './index.js';
import { scaffoldProject } from './scaffolding.js';
import {
  hasPrototypePollutionKey,
  quotePosixArg,
  quotePowerShellArg,
  redactConfigObject,
  safeJsonStringify,
  safeResolveDestination,
  sanitizeTerminalText,
} from './security.js';

const tempDirs: string[] = [];
function makeTempDir(): string {
  const d = mkdtempSync(join(tmpdir(), 'synclab-cli-test-'));
  tempDirs.push(d);
  return d;
}

afterEach(() => {
  vi.unstubAllGlobals();
  while (tempDirs.length > 0) {
    const d = tempDirs.pop();
    if (d) rmSync(d, { recursive: true, force: true });
  }
});

describe('@synclab/cli Phase 32 — Commands, Security, Scaffolding, PBT & Process Execution', () => {
  it('verifies the account before opening a scoped SDK replica and keeps credentials out of output', async () => {
    const env = {
      SYNCLAB_API_URL: 'https://sync.example.invalid',
      SYNCLAB_ACCESS_TOKEN: 'private-session',
      SYNCLAB_WORKSPACE_ID: crypto.randomUUID(),
      SYNCLAB_PROJECT_ID: crypto.randomUUID(),
      SYNCLAB_DEVICE_ID: crypto.randomUUID(),
      SYNCLAB_TASKS_ID: crypto.randomUUID(),
      SYNCLAB_REPLICA_DIR: makeTempDir(),
    };
    const userId = crypto.randomUUID();
    const output: string[] = [];
    const opts = {
      env,
      writeStdout: (s: string) => output.push(s),
      writeStderr: (s: string) => output.push(s),
    };
    const fetchImpl = vi.fn<typeof fetch>(async (url, init) => {
      expect(new Headers(init?.headers).get('authorization')).toBe('Bearer private-session');
      if (String(url).endsWith('/v1/me')) return Response.json({ userId });
      return new Response(null, { status: 403 });
    });
    vi.stubGlobal('fetch', fetchImpl);
    expect((await runCli(['sync', 'run', '--dry-run'], opts)).exitCode).toBe(
      EXIT_CODES.invalidArgsOrConfig,
    );
    expect(fetchImpl).not.toHaveBeenCalled();
    expect((await runCli(['auth', 'status'], opts)).exitCode).toBe(0);
    expect(
      (await runCli(['sync', 'status', '--format', 'json'], opts)).envelope?.data,
    ).toMatchObject({ pendingCount: 0, durablePersistence: true });
    expect((await runCli(['sync', 'run'], opts)).exitCode).toBe(EXIT_CODES.authzDenied);
    expect(fetchImpl.mock.calls.map((call) => String(call[0]))).toContain(
      'https://sync.example.invalid/v1/sync/pull',
    );
    env.SYNCLAB_API_URL = 'http://remote.example.invalid';
    expect((await runCli(['auth', 'status'], opts)).exitCode).toBe(EXIT_CODES.invalidArgsOrConfig);
    expect(output.join('')).not.toContain(env.SYNCLAB_ACCESS_TOKEN);
  });
  it('sanitizes ANSI/OSC/CR sequences, blocks path traversal & prototype pollution, and serializes BigInt safely', () => {
    const dirty = '\x1b[31mred\x1b[0m\x1b]0;evil-title\x07\rfake';
    expect(sanitizeTerminalText(dirty)).toBe('redfake');

    expect(() => safeResolveDestination('/tmp/root', '../escape')).toThrow();
    expect(() => safeResolveDestination('/tmp/root', 'bad name!')).toThrow();
    expect(safeResolveDestination('/tmp/root', 'my-app')).toContain('my-app');

    expect(hasPrototypePollutionKey(JSON.parse('{"__proto__":{"polluted":true}}'))).toBe(true);
    expect(redactConfigObject({ apiToken: 'secret', project: 'demo' })).toEqual({
      apiToken: '[REDACTED]',
      project: 'demo',
    });

    expect(safeJsonStringify({ count: 9007199254740993n }, false)).toBe(
      '{"count":"9007199254740993"}',
    );
    expect(quotePosixArg("hello world's")).toBe("'hello world'\\''s'");
    expect(quotePowerShellArg("hello world's")).toBe("'hello world''s'");
  });

  it('supports dry-run scaffolding, writes real SDK imports, and refuses silent overwrites (CLI-016, CLI-017)', () => {
    const root = makeTempDir();
    const dry = scaffoldProject({ rootDir: root, name: 'inv-app', template: 'node', dryRun: true });
    expect(dry.dryRun).toBe(true);
    expect(existsSync(dry.destination)).toBe(false);

    const real = scaffoldProject({ rootDir: root, name: 'inv-app', template: 'node' });
    expect(existsSync(join(real.destination, 'synclab.config.json'))).toBe(true);
    expect(existsSync(join(real.destination, 'src/client.ts'))).toBe(true);
    expect(() => scaffoldProject({ rootDir: root, name: 'inv-app', template: 'node' })).toThrow(
      /already exists/,
    );
  });

  it('returns documented exit codes, keeps JSON stdout pure, and handles invalid/config/verify/benchmark commands', async () => {
    const root = makeTempDir();
    const out: string[] = [];
    const err: string[] = [];

    const doc = await runCli(['doctor', '--format', 'json'], {
      cwd: root,
      writeStdout: (s) => out.push(s),
      writeStderr: (s) => err.push(s),
    });
    expect(doc.exitCode).toBe(EXIT_CODES.ok);
    const parsedDoc = JSON.parse(out.join(''));
    expect(parsedDoc.schemaVersion).toBe(1);
    expect(parsedDoc.command).toBe('doctor');
    expect(err.join('')).toBe('');

    // Prototype pollution config rejected cleanly
    const badCfgPath = join(root, 'bad.json');
    writeFileSync(badCfgPath, '{"__proto__":{"admin":true}}', 'utf8');
    const badOut: string[] = [];
    const badErr: string[] = [];
    const badRes = await runCli(['config', 'validate', '--config', badCfgPath], {
      cwd: root,
      writeStdout: (s) => badOut.push(s),
      writeStderr: (s) => badErr.push(s),
    });
    expect(badRes.exitCode).toBe(EXIT_CODES.invalidArgsOrConfig);
    expect(badErr.join('')).toContain('prototype-pollution');

    // Honest inconclusive convergence without live replicas
    const conv = await runCli(['verify', 'convergence', '--format', 'json'], {
      cwd: root,
      writeStdout: () => undefined,
      writeStderr: () => undefined,
    });
    expect(conv.exitCode).toBe(EXIT_CODES.inconclusive);

    // Real microbenchmark execution
    const benchOut: string[] = [];
    const bench = await runCli(
      [
        'benchmark',
        'run',
        'offline-recovery',
        '--operations',
        '100',
        '--devices',
        '3',
        '--seed',
        '42',
        '--format',
        'json',
      ],
      { cwd: root, writeStdout: (s) => benchOut.push(s), writeStderr: () => undefined },
    );
    expect(bench.exitCode).toBe(EXIT_CODES.ok);
    const benchJson = JSON.parse(benchOut.join(''));
    expect(benchJson.data.mode).toBe('algorithm_microbenchmark');
    expect(benchJson.data.correctnessPassed).toBe(true);

    // Resource limit enforcement
    const overLimit = await runCli(['benchmark', 'run', 'x', '--operations', '999999'], {
      cwd: root,
      writeStdout: () => undefined,
      writeStderr: () => undefined,
    });
    expect(overLimit.exitCode).toBe(EXIT_CODES.resourceLimit);

    // Shell completion
    const compOut: string[] = [];
    const comp = await runCli(['completion', 'powershell'], {
      cwd: root,
      writeStdout: (s) => compOut.push(s),
      writeStderr: () => undefined,
    });
    expect(comp.exitCode).toBe(EXIT_CODES.ok);
    expect(compOut.join('')).toContain('Register-ArgumentCompleter');
  });

  it('executes built CLI binary as child process when dist exists', () => {
    const binPath = resolve(process.cwd(), 'dist/bin/synclab.js');
    if (!existsSync(binPath)) return;
    const verRaw = execFileSync(process.execPath, [binPath, '--version'], { encoding: 'utf8' });
    expect(verRaw.trim()).toContain('synclab 0.1.0-alpha.1');
    const raw = execFileSync(process.execPath, [binPath, 'doctor', '--format', 'json'], {
      encoding: 'utf8',
    });
    const parsed = JSON.parse(raw);
    expect(parsed.command).toBe('doctor');
    expect(parsed.data.readOnly).toBe(true);
  });

  it('property-based: sanitizer removes control escapes and JSON stringify stays valid for bigints', () => {
    fc.assert(
      fc.property(fc.string(), fc.bigInt(), (txt, big) => {
        const clean = sanitizeTerminalText(txt);
        expect(clean.includes('\u001b[')).toBe(false);
        expect(clean.includes('\u001b]')).toBe(false);
        expect(clean.includes('\r')).toBe(false);
        const json = safeJsonStringify({ v: big }, false);
        expect(JSON.parse(json).v).toBe(big.toString());
      }),
      { numRuns: 50 },
    );
  });
});
