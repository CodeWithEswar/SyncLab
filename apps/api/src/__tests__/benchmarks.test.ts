import { afterEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { BUILTIN_BENCHMARK_DEFINITIONS } from '@synclab/core';
import { buildApp } from '../app.js';
import { loadApiConfig } from '../env.js';
import type { TokenVerifier } from '../modules/auth/authentication/token-verifier.js';
import { InMemoryGovernanceRepository } from '../modules/workspaces/memory-governance-repository.js';

const config = loadApiConfig({
  NODE_ENV: 'test',
  HOST: '127.0.0.1',
  PORT: '4000',
  LOG_LEVEL: 'silent',
  CORS_ORIGINS: 'http://localhost:5173',
});

const USERS = {
  alice: {
    token: 'alice-bench-token-12345678',
    id: '00000000-0000-4000-8000-000000000aa1',
    email: 'alice@example.test',
    name: 'Alice Owner',
  },
  carol: {
    token: 'carol-bench-token-12345678',
    id: '00000000-0000-4000-8000-000000000cc3',
    email: 'carol@example.test',
    name: 'Carol Outsider',
  },
} as const;

const PROJECT_ID = '00000000-0000-4000-8000-0000000000b1';
const BASE_ENV = {
  runtimeKind: 'node' as const,
  runtimeVersion: 'v24.18.0',
  mode: 'algorithm_microbenchmark' as const,
  executionModel: 'closed_loop' as const,
  cacheCondition: 'warm' as const,
  protocolVersion: 'sync/v1',
  datasetFingerprint: 'sha256:demo',
  deviceCount: 1,
  gitCommit: null,
};

function createVerifier(): TokenVerifier {
  return {
    verifyAccessToken: async (token) => {
      const match = Object.values(USERS).find((u) => u.token === token);
      if (!match) return { ok: false, reason: 'invalid_token' };
      return {
        ok: true,
        identity: {
          userId: match.id,
          identityProvider: 'google',
          displayNameHint: match.name,
          avatarUrlHint: null,
          email: match.email,
        },
      };
    },
  };
}

describe('@synclab/api Phase 30 benchmark routes', () => {
  let app: FastifyInstance | undefined;
  afterEach(async () => {
    if (app) {
      await app.close();
      app = undefined;
    }
  });

  it('enforces auth & 404 concealment, validates definitions, computes capacity & regression verdicts, and returns 503 for unconfigured runner', async () => {
    const gov = new InMemoryGovernanceRepository();
    const ws = await gov.createWorkspace(USERS.alice.token, {
      name: 'Bench Lab',
      slug: 'bench-lab',
      description: null,
      type: 'team',
      actorId: USERS.alice.id,
      requestId: '00000000-0000-4000-8000-000000000301',
    });

    app = await buildApp(config, { tokenVerifier: createVerifier(), governanceRepository: gov });

    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/v1/projects/${PROJECT_ID}/benchmarks?workspaceId=${ws.id}`,
        })
      ).statusCode,
    ).toBe(401);

    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/v1/projects/${PROJECT_ID}/benchmarks?workspaceId=${ws.id}`,
          headers: { authorization: `Bearer ${USERS.carol.token}` },
        })
      ).statusCode,
    ).toBe(404);

    const list = await app.inject({
      method: 'GET',
      url: `/v1/projects/${PROJECT_ID}/benchmarks?workspaceId=${ws.id}`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
    });
    expect(list.statusCode).toBe(200);
    expect(list.json().runnerStatus).toBe('not-configured');
    expect(list.json().definitions.length).toBeGreaterThanOrEqual(4);

    const cap = await app.inject({
      method: 'POST',
      url: `/v1/projects/${PROJECT_ID}/benchmarks/capacity`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: {
        workspaceId: ws.id,
        incomingOpsPerSec: 800,
        workers: 4,
        workerCapacityPerSec: 150,
        durationSec: 30,
      },
    });
    expect(cap.statusCode).toBe(200);
    expect(cap.json().accumulatedBacklog).toBe(6000);
    expect(cap.json().drainTimeSec).toBe(10);

    const evilValidate = await app.inject({
      method: 'POST',
      url: `/v1/projects/${PROJECT_ID}/benchmarks/validate`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: {
        workspaceId: ws.id,
        definition: { ...BUILTIN_BENCHMARK_DEFINITIONS[0], targetUrl: 'https://evil.example' },
      },
    });
    expect(evilValidate.statusCode).toBe(200);
    expect(evilValidate.json().ok).toBe(false);

    const cmpIncompat = await app.inject({
      method: 'POST',
      url: `/v1/projects/${PROJECT_ID}/benchmark-comparisons`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: {
        workspaceId: ws.id,
        baseline: {
          environment: BASE_ENV,
          throughputOpsPerSec: 1000,
          p95Ms: 10,
          peakHeapBytes: 50_000_000,
          trials: 5,
          correctnessPassed: true,
        },
        candidate: {
          environment: { ...BASE_ENV, cacheCondition: 'cold' },
          throughputOpsPerSec: 900,
          p95Ms: 12,
          peakHeapBytes: 55_000_000,
          trials: 5,
          correctnessPassed: true,
        },
      },
    });
    expect(cmpIncompat.statusCode).toBe(200);
    expect(cmpIncompat.json().verdict).toBe('incompatible');

    const cmpCorrectness = await app.inject({
      method: 'POST',
      url: `/v1/projects/${PROJECT_ID}/benchmark-comparisons`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: {
        workspaceId: ws.id,
        baseline: {
          environment: BASE_ENV,
          throughputOpsPerSec: 1000,
          p95Ms: 10,
          peakHeapBytes: 50_000_000,
          trials: 5,
          correctnessPassed: true,
        },
        candidate: {
          environment: BASE_ENV,
          throughputOpsPerSec: 5000,
          p95Ms: 2,
          peakHeapBytes: 40_000_000,
          trials: 5,
          correctnessPassed: false,
        },
      },
    });
    expect(cmpCorrectness.statusCode).toBe(200);
    expect(cmpCorrectness.json().verdict).toBe('confirmed_policy_violation');

    const runRes = await app.inject({
      method: 'POST',
      url: `/v1/projects/${PROJECT_ID}/benchmarks/quick-micro-100/runs`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: { workspaceId: ws.id },
    });
    expect(runRes.statusCode).toBe(503);
    expect(runRes.json().error.code).toBe('BENCHMARK_RUNNER_UNAVAILABLE');
  });
});
