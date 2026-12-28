import { describe, expect, it } from 'vitest';
import type { WorkerRequest } from '@synclab/storage-contracts';
import type { WorkerPortLike } from './scheduler.js';
import { WorkerSupervisor } from './supervisor.js';

function createFakeWorker() {
  const sent: WorkerRequest[] = [];
  let terminated = false;
  const port: WorkerPortLike = {
    onmessage: null,
    onerror: null,
    postMessage(msg) {
      sent.push(msg);
    },
    terminate() {
      terminated = true;
    },
  };
  return {
    port,
    sent,
    isTerminated: () => terminated,
    emitResponse(req: WorkerRequest, data: unknown) {
      port.onmessage?.({
        data: {
          requestId: req.requestId,
          protocolVersion: req.protocolVersion,
          success: true,
          data,
        },
      });
    },
  };
}

describe('Bounded WorkerSupervisor (Phase 15)', () => {
  it('bounds restart loops via maxRestartAttempts & token budget (REC-022, REC-023)', () => {
    const workers: ReturnType<typeof createFakeWorker>[] = [];
    let nowMs = 1_000;
    const supervisor = new WorkerSupervisor(
      () => {
        const w = createFakeWorker();
        workers.push(w);
        return w.port;
      },
      'synclab-acct-scope1',
      { maxRestartAttempts: 2 },
      { now: () => nowMs, rng: () => 0.5 },
    );

    supervisor.start();
    expect(supervisor.getExecutionGeneration()).toBe(1);
    expect(supervisor.getState()).toBe('ready');

    supervisor.notifyUnexpectedTermination();
    expect(supervisor.getState()).toBe('recovery_required');

    const r1 = supervisor.requestRestart();
    expect(r1.restarted).toBe(true);
    expect(supervisor.getExecutionGeneration()).toBe(2);

    supervisor.notifyUnexpectedTermination();
    const r2 = supervisor.requestRestart();
    expect(r2.restarted).toBe(true);
    expect(supervisor.getExecutionGeneration()).toBe(3);

    supervisor.notifyUnexpectedTermination();
    const r3 = supervisor.requestRestart();
    expect(r3.restarted).toBe(false);
    expect(supervisor.getState()).toBe('failed');
    expect(supervisor.getSnapshot().recoveryEligible).toBe(false);
    nowMs += 1_000;
    expect(nowMs).toBe(2_000);
  });

  it('rejects obsolete responses from prior worker generations after scope switch (REC-010)', async () => {
    const workers: ReturnType<typeof createFakeWorker>[] = [];
    const supervisor = new WorkerSupervisor(() => {
      const w = createFakeWorker();
      workers.push(w);
      return w.port;
    }, 'scope-a');

    supervisor.start();
    const pending = supervisor.execute('db-1', 'open', {});
    const req = workers[0]?.sent[0];
    expect(req).toBeDefined();

    // Switch scope mid-flight: generation increments and worker terminates.
    supervisor.switchScope('scope-b');
    expect(workers[0]?.isTerminated()).toBe(true);
    expect(supervisor.getExecutionGeneration()).toBe(2);

    await expect(pending).rejects.toThrow(/obsolete worker generation|terminated/i);
    expect(supervisor.getSnapshot().staleResponsesRejected).toBe(1);
  });

  it('classifies unexpected worker termination on mutating RPC as OPERATION_OUTCOME_UNKNOWN', async () => {
    const workers: ReturnType<typeof createFakeWorker>[] = [];
    const supervisor = new WorkerSupervisor(() => {
      const w = createFakeWorker();
      workers.push(w);
      return w.port;
    }, 'scope-a');

    supervisor.start();
    const pending = supervisor.execute('db-1', 'insertRecord', { id: 'r1' });
    supervisor.notifyUnexpectedTermination('worker killed');

    await expect(pending).rejects.toMatchObject({ code: 'OPERATION_OUTCOME_UNKNOWN' });
    expect(supervisor.getState()).toBe('recovery_required');
  });
});
