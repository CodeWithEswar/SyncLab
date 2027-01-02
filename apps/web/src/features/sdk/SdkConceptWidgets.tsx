import { Link } from 'react-router';
import { InlineCode } from '@synclab/ui';
import { DocsContent } from '../docs/mdx/DocsContent';
import { ProgressiveConcepts } from './SdkConceptExplorer';
export { OfflineFirstComparison as TraditionalVsOfflineComparison } from './OfflineFirstIllustration';
export { ProgressiveConcepts };
export { LifecycleStateDiagram, LifecycleDocsSections } from './SdkLifecycleStateMachine';

export function CoreConceptsGuide() {
  return (
    <div className="space-y-8">
      <DocsContent>
        <h2 id="offline-first">Offline-first architecture</h2>
        <p>
          An offline-first application treats local data as a primary resource rather than a
          temporary network cache. Supported reads and writes complete against local storage without
          waiting on connectivity, while remote synchronization happens separately through the
          configured transport.
        </p>
        <p>
          Offline-first does not guarantee every business rule can finalize without a server.
          Authorization, cross-user invariants, and authoritative state acceptance still happen on
          the backend.
        </p>

        <h2 id="local-storage">Local storage</h2>
        <p>
          Local storage holds both application records and synchronization metadata on the device.
          Durable adapters (Node.js SQLite and browser OPFS worker SQLite) preserve state across
          restarts, subject to OS permissions, browser quotas, and eviction policies. Memory
          adapters are temporary and should only be used for learning and tests.
        </p>

        <h2 id="replicas">Replicas</h2>
        <p>
          A replica is an independent copy of application data identified by a unique{' '}
          <code>replicaId</code>. Two devices editing the same project while disconnected can
          temporarily hold different states. Synchronization exchanges committed changes so they
          move back toward consistency.
        </p>

        <h2 id="mutations">Mutations</h2>
        <p>
          A mutation represents a requested create, update, or delete operation. SyncLab attaches a
          stable <code>operationId</code>, local revision metadata, and a canonical SHA-256
          fingerprint to each mutation so retries and conflicts can be tracked reliably.
        </p>

        <h2 id="atomic-tx">Atomic transactions</h2>
        <p>
          An atomic transaction ensures related writes either succeed together or roll back
          together. On supported durable adapters, updating a local record and recording its outbox
          operation happen inside the same SQLite transaction — preventing saved data that the sync
          engine forgot to upload.
        </p>

        <h2 id="outbox">Outbox</h2>
        <p>
          The outbox stores local operations waiting to synchronize. Operations move through explicit
          states — <code>pending_sync</code>, processing, <InlineCode>outcome_unknown</InlineCode>, conflicted,
          acknowledged, or failed — enforcing a bounded cap of 10,000 active operations or 16 MiB.
        </p>

        <h2 id="push-pull">Push and pull</h2>
        <p>
          Synchronization combines two complementary flows. <strong>Push</strong> submits eligible
          local operations to the authoritative server. <strong>Pull</strong> fetches committed
          remote changes and applies them locally. Realtime notifications only hint that new remote
          data exists — they never replace durable synchronization.
        </p>

        <h2 id="server-authority">Server authority</h2>
        <p>
          The server remains authoritative for authentication, authorization, schema validation, and
          accepted state. A mutation that succeeds locally can still be rejected or flagged as a
          conflict when evaluated against PostgreSQL.
        </p>

        <h2 id="idempotency">Idempotency</h2>
        <p>
          Idempotency ensures retrying an operation does not repeat its authoritative effect. If a
          server commits a write but the network drops before the response reaches the device,
          retrying with the same <code>operationId</code> returns the existing receipt instead of
          creating a duplicate record.
        </p>

        <h2 id="acks-checkpoints">Acknowledgements and checkpoints</h2>
        <p>
          An HTTP success response alone is not a completed acknowledgement. The SDK commits an
          acknowledgement locally only after processing the matching server receipt. Checkpoints
          bookmark the last remote change sequence durably applied locally so future pulls remain
          incremental, and never advance past uncommitted writes.
        </p>

        <h2 id="tombstones">Tombstones</h2>
        <p>
          When a record is deleted, SyncLab keeps tombstone metadata so offline replicas can learn
          about the deletion on their next pull instead of resurrecting stale rows. Cleanup must
          respect retention windows.
        </p>

        <h2 id="causality-conflicts">Causality and conflicts</h2>
        <p>
          Distributed events may happen sequentially or concurrently. Lamport, Vector, and Hybrid
          Logical Clocks in <InlineCode>@synclab/algorithms</InlineCode> explore causal ordering; the SDK client
          itself currently tracks integer local revisions.
        </p>
        <p>
          When concurrent edits cannot combine safely, durable SQLite SDK clients surface the
          conflict and enforce manual resolution through <InlineCode>client.conflicts.resolve()</InlineCode>.
          Logical clocks never automatically resolve business conflicts.
        </p>

        <h2 id="crdts">CRDTs</h2>
        <p>
          Conflict-free Replicated Data Types (such as counters, sets, registers, and maps) merge
          mathematically without conflicts when their semantics match the data model. Six types are
          re-exported at <InlineCode>@synclab/sdk/crdt</InlineCode> for app and lab use; durable SQLite/PG CRDT
          synchronization is outside the current SDK client path. They do not replace transactional
          inventory or financial constraints.
        </p>

        <h2 id="retry-recovery">Retry and recovery</h2>
        <p>
          Network failures and timeouts are expected. The SDK uses full-jitter exponential backoff,
          honors <code>Retry-After</code> headers, applies a per-client{' '}
          <InlineCode>CircuitBreaker</InlineCode>, and enters <InlineCode>outcome_unknown</InlineCode> on lost push
          responses so writes reconcile via receipt lookup rather than blind replay.
        </p>

        <h2 id="convergence">Convergence</h2>
        <p>
          Replicas converge when they hold equivalent state after exchanging and applying committed
          changes. The SDK provides flat SHA-256 collection manifests (
          <InlineCode>client.consistency.createManifest()</InlineCode>, up to 10,000 rows) for local inspection.
          Merkle radix tree diffs live in <InlineCode>@synclab/algorithms</InlineCode> and Convergence Studio.
        </p>

        <h2 id="observability">Observability</h2>
        <p>
          Subscribe to typed <code>status</code>, <code>operation</code>, <code>change</code>,{' '}
          <code>conflict</code>, and <code>error</code> events via <InlineCode>client.subscribe()</InlineCode>,
          or inspect pending queues and structured error codes through{' '}
          <Link to="/sdk/errors">Error handling</Link> and{' '}
          <Link to="/sdk/events">Events and subscriptions</Link>.
        </p>

        <h2 id="summary">Summary</h2>
        <p>
          A user creates a record. The local transaction commits both the record and its outbox
          operation. When connectivity permits, the sync engine pushes the operation to the server,
          processes the returned receipt, and acknowledges it locally. Other authorized replicas
          pull the committed change. Continue to the <Link to="/sdk/api">Client API</Link>,{' '}
          <Link to="/sdk/protocol">Synchronization protocol</Link>, or{' '}
          <Link to="/sdk/architecture">Architecture</Link> guides for implementation details.
        </p>
      </DocsContent>

      <ProgressiveConcepts />
    </div>
  );
}
