import { SDK_VERSION } from '@synclab/sdk';
import type {
  HelpCategoryMeta,
  HelpErrorMapping,
  HelpFaqItem,
  HelpGlossaryTerm,
} from './help-types';

export const HELP_APP_VERSION = SDK_VERSION;

export const HELP_CATEGORIES: readonly HelpCategoryMeta[] = [
  {
    id: 'getting-started',
    title: 'Getting started',
    description: 'Set up your workspace, project, devices, and first sync.',
    icon: 'play',
  },
  {
    id: 'studios',
    title: 'Studio guides',
    description: 'Learn what each studio does and how to use it.',
    icon: 'layers',
  },
  {
    id: 'workflows',
    title: 'Workflows',
    description: 'Run a sync experiment step by step.',
    icon: 'hierarchy',
  },
  {
    id: 'troubleshooting',
    title: 'Troubleshooting',
    description: 'Find the cause of a storage or sync error.',
    icon: 'alert',
  },
  {
    id: 'architecture',
    title: 'Architecture',
    description: 'See how the app, server and database work together.',
    icon: 'network',
  },
  {
    id: 'algorithms',
    title: 'Algorithms',
    description: 'Learn how SyncLab orders changes and merges edits.',
    icon: 'code',
  },
  {
    id: 'security',
    title: 'Security & privacy',
    description: 'Understand sign-in, team roles and access to data.',
    icon: 'shield',
  },
  {
    id: 'persistence',
    title: 'Data & storage',
    description: 'Find out what stays on your device and what syncs.',
    icon: 'database',
  },
];

export const HELP_ERROR_MAPPINGS: readonly HelpErrorMapping[] = [
  {
    code: 'SQLITE_CANTOPEN',
    label: 'SQLite unable to open database handle',
    articleId: 'troubleshoot-sqlite-opfs',
    studioPath: '/storage',
  },
  {
    code: 'DATABASE_OPEN_FAILED',
    label: 'Local SQLite worker initialization failed',
    articleId: 'troubleshoot-sqlite-opfs',
    studioPath: '/storage',
  },
  {
    code: 'SAH_POOL_EXHAUSTED',
    label: 'OPFS file-handle pool exhausted',
    articleId: 'troubleshoot-sqlite-opfs',
    studioPath: '/storage',
  },
  {
    code: 'DATABASE_LOCKED',
    label: 'Local database locked by another tab',
    articleId: 'troubleshoot-sqlite-opfs',
    studioPath: '/storage',
  },
  {
    code: 'QUEUE_CAPACITY_EXCEEDED',
    label: 'Queue backpressure limit reached',
    articleId: 'troubleshoot-queues',
    studioPath: '/queues',
  },
  {
    code: 'INBOX_INCOMPATIBLE_DUPLICATE',
    label: 'Conflicting duplicate sequence quarantined',
    articleId: 'troubleshoot-queues',
    studioPath: '/queues',
  },
  {
    code: 'FENCING_TOKEN_STALE',
    label: 'Stale lease owner attempted transition',
    articleId: 'troubleshoot-queues',
    studioPath: '/queues',
  },
  {
    code: 'OUTCOME_UNKNOWN',
    label: 'Lost acknowledgement — receipt check required',
    articleId: 'workflow-lost-ack',
    studioPath: '/operations',
  },
  {
    code: 'PROTOCOL_VERSION_UNSUPPORTED',
    label: 'Incompatible sync protocol version',
    articleId: 'troubleshoot-sync',
    studioPath: '/protocol',
  },
  {
    code: 'CONFLICT_DETECTED',
    label: 'Concurrent overlapping edit conflict',
    articleId: 'workflow-concurrent-conflict',
    studioPath: '/conflicts',
  },
  {
    code: 'AUTH_REQUIRED',
    label: 'Authentication session required',
    articleId: 'troubleshoot-sync',
    studioPath: '/workspaces',
  },
  {
    code: 'FORBIDDEN',
    label: 'Insufficient workspace or project permissions',
    articleId: 'security-boundaries',
    studioPath: '/security',
  },
];

export const HELP_GLOSSARY: readonly HelpGlossaryTerm[] = [
  {
    id: 'replica',
    term: 'Replica',
    definition:
      'A copy of shared data with its own sync progress. A tablet and laptop can hold different revisions until both catch up.',
    studioPath: '/devices',
  },
  {
    id: 'offline-first',
    term: 'Offline-first',
    definition:
      'A design that lets you work through a disconnection. A supported offline edit is saved locally and queued for delivery when connectivity returns.',
    relatedArticleId: 'understanding-synclab',
  },
  {
    id: 'local-first',
    term: 'Local-first',
    definition:
      'An approach that puts the working copy on your device. You can see an edit immediately while server confirmation is still pending.',
    relatedArticleId: 'storage-ownership-model',
  },
  {
    id: 'eventual-consistency',
    term: 'Eventual consistency',
    definition:
      'When edits stop, delivery succeeds and conflicts are resolved, replicas can catch up to the same state. They may disagree while changes travel.',
    relatedArticleId: 'studio-convergence',
  },
  {
    id: 'causal-ordering',
    term: 'Causal ordering',
    definition:
      'Keeping a cause before its effect. A device must apply the operation that created a task before it can apply an edit to that task.',
    studioPath: '/causality',
  },
  {
    id: 'mutation',
    term: 'Mutation',
    definition:
      'A change to data, such as creating, renaming or deleting a task. Each submitted change has an identity you can track.',
    studioPath: '/mutations',
  },
  {
    id: 'operation-envelope',
    term: 'Operation envelope',
    definition:
      'The message that travels with an edit. It identifies the operation, destination, version and change to apply.',
    studioPath: '/protocol',
  },
  {
    id: 'outbox',
    term: 'Outbox',
    definition:
      'The outgoing queue on a device. A pending edit waits here until it can be sent and its outcome recorded.',
    studioPath: '/queues',
  },
  {
    id: 'inbox',
    term: 'Inbox',
    definition:
      'A staging area for incoming changes before they are applied locally. This queue is separate from your personal Notifications inbox.',
    studioPath: '/queues',
  },
  {
    id: 'tombstone',
    term: 'Tombstone',
    definition:
      'A marker that a record was deleted. It lets an offline device recognize a deletion when it returns with an older copy.',
    relatedArticleId: 'studio-data-foundation',
  },
  {
    id: 'revision',
    term: 'Revision',
    definition:
      'A version of a record. If you edited revision 4 while the server moved to revision 5, your edit may need review.',
    relatedArticleId: 'algo-three-way-merge',
  },
  {
    id: 'checkpoint',
    term: 'Checkpoint',
    definition:
      'Saved progress after incoming changes have been applied locally. A receiver uses this point to resume after an interruption.',
    studioPath: '/sync',
  },
  {
    id: 'cursor',
    term: 'Cursor',
    definition: 'A bookmark in the change stream. A pull uses it to request what comes next.',
    relatedArticleId: 'studio-sync',
  },
  {
    id: 'idempotency',
    term: 'Idempotency',
    definition:
      'Processing the same identified request again without repeating its effect. A retried sale should reduce stock only once.',
    relatedArticleId: 'workflow-idempotent-replay',
  },
  {
    id: 'receipt',
    term: 'Receipt',
    definition:
      'The server’s recorded decision for an operation. Read the outcome to learn whether the write was accepted or rejected.',
    studioPath: '/operations',
  },
  {
    id: 'conflict',
    term: 'Conflict',
    definition:
      'Two changes that cannot safely be combined under the current rules. For example, two people might choose different titles for the same task.',
    studioPath: '/conflicts',
  },
  {
    id: 'convergence',
    term: 'Convergence',
    definition:
      'The point at which replicas agree on the data being compared. Check the same records at the same stage of synchronization.',
    studioPath: '/convergence',
  },
  {
    id: 'crdt',
    term: 'CRDT',
    definition:
      'A conflict-free replicated data type. Its merge rules combine changes consistently, even when the same state arrives more than once.',
    studioPath: '/crdt',
  },
  {
    id: 'lease',
    term: 'Lease',
    definition:
      'A time-limited claim to process a queue item. Once it expires another worker may take over.',
    studioPath: '/queues',
  },
  {
    id: 'fencing-token',
    term: 'Fencing token',
    definition:
      'A rising number issued with a claim. It prevents an old worker from completing an update under a claim another worker now owns.',
    relatedArticleId: 'troubleshoot-queues',
  },
  {
    id: 'backpressure',
    term: 'Backpressure',
    definition:
      'Slowing or refusing new work when the queue reaches its limits. This protects pending edits while existing work drains.',
    relatedArticleId: 'troubleshoot-queues',
  },
  {
    id: 'dead-letter',
    term: 'Dead letter',
    definition:
      'An operation that stopped retrying. Its failure details are kept so you can investigate before deciding how to recover.',
    studioPath: '/queues',
  },
  {
    id: 'retry',
    term: 'Retry',
    definition:
      'Another attempt to deliver the original operation. Delays between attempts give a busy service time to recover.',
    relatedArticleId: 'workflow-lost-ack',
  },
  {
    id: 'canonicalization',
    term: 'Canonicalization',
    definition:
      'Writing equivalent data in one consistent format. Reordering the keys in a JSON object should produce the same canonical representation.',
    relatedArticleId: 'algo-canonical-fingerprint',
  },
  {
    id: 'fingerprint',
    term: 'Fingerprint',
    definition:
      'A compact digest of normalized content. Compare it with the operation ID to check whether a retry carries the same data.',
    relatedArticleId: 'algo-canonical-fingerprint',
  },
  {
    id: 'opfs',
    term: 'OPFS',
    definition:
      'The Origin Private File System. This gives a site private file storage in the current browser profile. SyncLab can keep SQLite files here.',
    studioPath: '/storage',
  },
  {
    id: 'telemetry',
    term: 'Telemetry',
    definition:
      'Measurements, events and traces from a running system. Check when the last observation arrived before using a chart to judge current health.',
    studioPath: '/observability',
  },
  {
    id: 'slo',
    term: 'SLO',
    definition:
      'A service-level objective, such as 99.9% successful requests over a chosen period. The remaining allowance is the error budget.',
    studioPath: '/observability',
  },
];

export const HELP_FAQS: readonly HelpFaqItem[] = [
  {
    id: 'faq-what-is-synclab',
    question: 'What is SyncLab?',
    answer:
      'SyncLab lets you see how devices share data when connections fail. Start with a sample edit, follow it through the queue and check what a second device receives.',
    relatedArticleId: 'understanding-synclab',
  },
  {
    id: 'faq-offline-first',
    question: 'Is SyncLab an offline-first application?',
    answer:
      'Yes. Supported workflows save changes locally before delivery. Sign-in, fetching fresh project data and committing a server change still need connectivity. Check the storage mode before leaving the page.',
    relatedArticleId: 'workflow-offline-record',
  },
  {
    id: 'faq-virtual-device',
    question: 'What is a virtual device?',
    answer:
      'It represents one participant in a sync experiment. Register two devices to compare their queues and progress without connecting two physical computers.',
    relatedArticleId: 'studio-devices',
  },
  {
    id: 'faq-sandbox-vs-project',
    question: 'What is the difference between Sandbox and Project mode?',
    answer:
      'Choose Sandbox to practice on sample data. Choose Project when you intend to work with a real workspace, its registered devices and shared records. Check the mode before submitting a change.',
    relatedArticleId: 'understanding-synclab',
  },
  {
    id: 'faq-browser-refresh',
    question: 'What happens if I refresh the browser?',
    answer:
      'Committed server records remain in the project. Durable local data can reopen in the same browser profile. Unsaved drafts and in-memory experiments can reset, so check the active storage mode first.',
    relatedArticleId: 'storage-ownership-model',
  },
  {
    id: 'faq-clear-storage',
    question: 'What happens if I clear browser storage?',
    answer:
      'You can lose local databases, preferences and unsent edits. Records already accepted by the server remain there. Check the outbox and all uncertain operations before removing local data.',
    relatedArticleId: 'troubleshoot-sqlite-opfs',
  },
  {
    id: 'faq-quota-vs-pool',
    question: 'Why can SQLite fail to open when storage quota is available?',
    answer:
      'SQLite needs free file handles as well as storage space. Check the OPFS file pool, save work in other tabs and close duplicate sessions. Retry initialization in the original profile.',
    relatedArticleId: 'troubleshoot-sqlite-opfs',
  },
  {
    id: 'faq-lost-ack',
    question: 'What happens when a server response is lost after commit?',
    answer:
      'The server may already have saved the change. Find its operation ID, check the receipt and use the recovery action. Creating the record again with a new ID risks a duplicate.',
    relatedArticleId: 'workflow-lost-ack',
  },
  {
    id: 'faq-same-op-id',
    question: 'Why does preserving the same operation ID matter?',
    answer:
      'An unchanged retry keeps the original ID so the service can recognize it and return its earlier decision. A new ID describes a new request, even when the values look identical.',
    relatedArticleId: 'workflow-idempotent-replay',
  },
  {
    id: 'faq-realtime-sync',
    question: 'How do notifications update across sessions?',
    answer:
      'Eligible events update your personal inbox. A connected tab can refresh when it receives a signal. If counts differ, check the account, filters and read state in both sessions.',
    relatedArticleId: 'troubleshoot-realtime',
  },
  {
    id: 'faq-convergence',
    question: 'How do I verify replica convergence?',
    answer:
      'Let pending work finish, resolve conflicts and compare the same records at the same point in the change stream. Use Replica Matrix to find a device that is behind.',
    relatedArticleId: 'workflow-verify-convergence',
  },
  {
    id: 'faq-encryption',
    question: 'Is local payload encryption recoverable if I forget my passphrase?',
    answer:
      'SyncLab cannot recover a forgotten passphrase. Keep the original profile intact and check which records have already synced. Resetting local storage can destroy unsent work.',
    relatedArticleId: 'studio-local-storage',
  },
  {
    id: 'faq-map',
    question: 'Why does a running device show as isolated?',
    answer:
      'Running describes the device itself. Isolation blocks its network access. In Network Playground, open Nodes, find the test device and choose Enable when you are ready for traffic to resume.',
    relatedArticleId: 'studio-playground',
  },
  {
    id: 'faq-empty',
    question: 'Why is my outbox empty when a record is missing?',
    answer:
      'An empty outbox means there is no outgoing work in that view. Check for missing incoming changes, a different project or a conflict. Compare the sender’s receipt with the receiver’s latest pull.',
    relatedArticleId: 'troubleshoot-sync',
  },
  {
    id: 'faq-valid',
    question: 'Why does a valid message say Executed: false?',
    answer:
      'Protocol checks the message format. To write a record, open an authorized project and use the appropriate studio. Verify its receipt separately.',
    relatedArticleId: 'studio-protocol',
  },
];

export interface ReleaseNoteEntry {
  readonly version: string;
  readonly label: string;
  readonly highlights: readonly string[];
}

export const HELP_RELEASE_NOTES: readonly ReleaseNoteEntry[] = [
  {
    version: `v${HELP_APP_VERSION}`,
    label: 'Current build',
    highlights: [
      'Help Center includes step-by-step studio guides, worked examples and troubleshooting by error code. Search also finds definitions, shortcut keys and console examples.',
      'In Queues, open Controls to step through a Sandbox scenario. Select Project to review available project measurements.',
      'Use Canonical in Protocol to compare messages, or Compatibility to check what the server reports.',
      'In Mutations, choose Sandbox to practice a local save or Project to work with an authorized collection.',
      'Local Storage shows browser space and file pool capacity separately. Review Database health before retrying a failed open.',
      'Shared tables and copy controls now use consistent shapes across the app.',
    ],
  },
];
