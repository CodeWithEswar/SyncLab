import type { HelpArticle } from './help-types';

export const HELP_ENGINEERING_ARTICLES: readonly HelpArticle[] = [
  // -------------------- TROUBLESHOOTING --------------------
  {
    id: 'troubleshoot-sqlite-opfs',
    slug: 'troubleshoot-sqlite-opfs',
    title: 'SQLite & OPFS troubleshooting',
    description:
      'Work out why the local database will not open and protect any changes that still exist only on this device.',
    category: 'troubleshooting',
    keywords: [
      'sqlite',
      'opfs',
      'SQLITE_CANTOPEN',
      'DATABASE_OPEN_FAILED',
      'sah pool',
      'journal',
      'locked',
      'quota',
      'migration',
    ],
    errorCodes: [
      'SQLITE_CANTOPEN',
      'DATABASE_OPEN_FAILED',
      'SAH_POOL_EXHAUSTED',
      'DATABASE_LOCKED',
    ],
    availability: 'Available',
    popular: true,
    relatedRoutes: [{ label: 'Local Storage', path: '/storage' }],
    relatedArticles: ['studio-local-storage', 'storage-ownership-model'],
    sections: [
      {
        id: 'first',
        heading: 'Preserve the original browser profile',
        paragraphs: [
          'Stay in the profile where the problem occurred. Note the account, project, device and exact error. If you can still see pending work, record how much remains. A different browser may open successfully because it has a separate database.',
        ],
        callout: {
          tone: 'warning',
          title: 'Protect unsynchronized data',
          description:
            'Do not clear site data, reset the database or delete browser files as a first repair. These actions can remove the only copy of pending edits.',
        },
      },
      {
        id: 'sah-vs-quota',
        heading: 'SAH pool slots vs origin byte quota',
        paragraphs: [
          'Open Local Storage and refresh diagnostics. Check both Browser storage and OPFS file pool. SQLite uses the browser’s Origin Private File System (OPFS) and needs a synchronous access handle (SAH) for a file.',
        ],
        terms: [
          {
            label: 'Byte quota',
            description:
              'The amount of storage the browser allows this site to use. A large import can consume most of that allowance.',
          },
          {
            label: 'File slots',
            description:
              'The number of file handles SQLite can allocate from its pool. A free disk can still have a busy pool.',
          },
        ],
      },
      {
        id: 'common-errors',
        heading: 'Match the error to a safe action',
        paragraphs: [],
        terms: [
          {
            label: 'DATABASE_LOCKED',
            description:
              'Check for another tab using this device. Save its work and close the extra tab before retrying.',
          },
          {
            label: 'SAH_POOL_EXHAUSTED',
            description:
              'Review the file pool and close unused sessions. Freeing unrelated disk space may leave the pool unchanged.',
          },
          {
            label: 'SQLITE_CANTOPEN',
            description:
              'Check the file pool, locks and browser permissions. This message alone does not tell you whether a file is damaged.',
          },
          {
            label: 'DATABASE_OPEN_FAILED',
            description:
              'Check Diagnostics for worker startup, browser storage support and private browsing restrictions.',
          },
        ],
      },
      {
        id: 'retry',
        heading: 'Verify recovery',
        paragraphs: [],
        steps: [
          'In the original tab, choose Retry initialization or Retry DB. Wait for Database health to update.',
          'Open Explorer and check the expected records and pending entries before making a new edit.',
          'If startup still fails, capture the error code, browser version and last successful step. For migration errors include the schema version. Exclude database contents and passphrases.',
        ],
      },
    ],
  },
  {
    id: 'troubleshoot-sync',
    slug: 'troubleshoot-sync',
    title: 'Synchronization troubleshooting',
    description:
      'Find the first point where a change stopped moving between devices and decide whether to wait, correct it or recover a result.',
    category: 'troubleshooting',
    keywords: [
      'sync',
      'push',
      'pull',
      'not pushed',
      '403',
      'forbidden',
      'schema mismatch',
      'cursor',
      'protocol',
      'offline',
    ],
    errorCodes: ['AUTH_REQUIRED', 'FORBIDDEN', 'PROTOCOL_VERSION_UNSUPPORTED', 'CONFLICT_DETECTED'],
    availability: 'Available',
    relatedRoutes: [
      { label: 'Synchronization', path: '/sync' },
      { label: 'Protocol', path: '/protocol' },
      { label: 'Operation Inspector', path: '/operations' },
    ],
    relatedArticles: ['studio-sync', 'studio-protocol', 'workflow-lost-ack'],
    sections: [
      {
        id: 'checklist',
        heading: 'Start with the missing record',
        paragraphs: [],
        steps: [
          'Confirm the sender and receiver use the same workspace, project and collection. Check that you were working in Live project when you made the change.',
          'Find the record and operation ID on the sender. If it is still pending, check transport and any earlier operation it depends on.',
          'Look up the operation in Operation Inspector. Note the receipt or the last recorded stage.',
          'If the server accepted the edit, switch to the receiving device and inspect its latest pull.',
        ],
      },
      {
        id: 'errors',
        heading: 'Read the server response',
        paragraphs: [],
        terms: [
          {
            label: 'AUTH_REQUIRED',
            description:
              'Sign back in with the intended account. Return to the original workspace and inspect the operation before sending again.',
          },
          {
            label: 'FORBIDDEN',
            description:
              'Check your membership, role and project. Repeating the same request cannot grant a missing permission.',
          },
          {
            label: 'PROTOCOL_VERSION_UNSUPPORTED',
            description:
              'Check Compatibility in Protocol and compare the client version with the service’s reported support.',
          },
          {
            label: 'CONFLICT_DETECTED',
            description:
              'Review the competing versions in Conflicts. The original edit needs a resolution.',
          },
        ],
      },
      {
        id: 'pull',
        heading: 'If the receiver stays behind',
        paragraphs: [
          'A pull cursor marks how far the device has read. If it does not advance, check for a blocked incoming change, a missing sequence or a local storage failure. Avoid moving the cursor by hand because doing so could skip unapplied records.',
        ],
      },
      {
        id: 'escalate',
        heading: 'What to share with support',
        paragraphs: [
          'Include the time, operation ID, affected device, error code and last successful stage. If delivery is uncertain, keep the original request intact and use the lost acknowledgement guide. Leave access tokens and record contents out of screenshots.',
        ],
      },
    ],
  },
  {
    id: 'troubleshoot-queues',
    slug: 'troubleshoot-queues',
    title: 'Queue & dead-letter troubleshooting',
    description:
      'Identify why queued work is blocked and recover the earliest affected operation without losing later edits.',
    category: 'troubleshooting',
    keywords: [
      'queue',
      'dead letter',
      'dependency',
      'cycle',
      'lease',
      'fencing token',
      'backpressure',
      'retry',
      'outcome unknown',
    ],
    errorCodes: [
      'QUEUE_CAPACITY_EXCEEDED',
      'FENCING_TOKEN_STALE',
      'INBOX_INCOMPATIBLE_DUPLICATE',
      'OUTCOME_UNKNOWN',
    ],
    availability: 'Available',
    relatedRoutes: [
      { label: 'Queues', path: '/queues' },
      { label: 'Operation Inspector', path: '/operations' },
    ],
    relatedArticles: ['studio-queues', 'workflow-lost-ack'],
    sections: [
      {
        id: 'causes',
        heading: 'Start at the oldest blocked item',
        paragraphs: [
          'In Queues, open Outbox and inspect the first item that has stopped progressing. Use Timeline to find its last transition. A later edit can be valid and still wait for a record creation ahead of it.',
        ],
      },
      {
        id: 'dependencies',
        heading: 'Check dependencies and capacity',
        paragraphs: [],
        terms: [
          {
            label: 'Blocked',
            description:
              'Inspect Dependencies and find the unfinished predecessor. Resolve that operation first, then check whether the dependent work becomes eligible.',
          },
          {
            label: 'Cycle',
            description:
              'Two or more operations depend on each other. Save their IDs for investigation. Increasing priority cannot break the cycle.',
          },
          {
            label: 'QUEUE_CAPACITY_EXCEEDED',
            description:
              'Check both the item count and total size. Pause new test writes while you process or reconcile existing work.',
          },
        ],
      },
      {
        id: 'leases',
        heading: 'When ownership changes',
        paragraphs: [
          'A lease lets a worker process an item for a limited time. FENCING_TOKEN_STALE means the worker no longer holds the current claim. Let the current owner continue. In Sandbox, use Recover expired claims only after the simulated clock reaches expiry.',
        ],
        callout: {
          tone: 'warning',
          title: 'An expired lease can hide a completed write',
          description:
            'For OUTCOME_UNKNOWN, check the original operation’s receipt. Avoid creating a new operation to replace an uncertain one.',
        },
      },
      {
        id: 'quarantine',
        heading: 'Distinguish two failure types',
        paragraphs: [],
        terms: [
          {
            label: 'Dead letter',
            description:
              'An outgoing operation stopped retrying. Inspect the rejection and fix its cause before using an available recovery action.',
          },
          {
            label: 'INBOX_INCOMPATIBLE_DUPLICATE',
            description:
              'Two versions arrived for one incoming sequence. Preserve both references and check the source. Skipping over that position can hide a missing change.',
          },
        ],
      },
      {
        id: 'verify',
        heading: 'Confirm the queue recovered',
        paragraphs: [
          'Check that the original item has a recorded result, its dependent items can proceed and the pending count changes for the expected reason. A cleared filter can hide errors without resolving them.',
        ],
      },
    ],
  },
  {
    id: 'troubleshoot-realtime',
    slug: 'troubleshoot-realtime',
    title: 'Realtime, notifications & connectivity',
    description:
      'Check whether an update is missing from the server, delayed on your screen or hidden by an inbox filter.',
    category: 'troubleshooting',
    keywords: ['realtime', 'notification', 'reconnect', 'stale', 'cross-tab', 'status'],
    availability: 'Available',
    relatedRoutes: [
      { label: 'System Status', path: '/status' },
      { label: 'Notifications', path: '/notifications' },
      { label: 'Observability', path: '/observability' },
    ],
    relatedArticles: ['studio-notifications-activity'],
    sections: [
      {
        id: 'behavior',
        heading: 'Separate a signal from the data',
        paragraphs: [
          'A realtime event tells a connected screen that new information may be available. The screen then reads the current data. A device that was offline may need to fetch changes after reconnecting. Different browser profiles keep independent local stores.',
        ],
      },
      {
        id: 'inbox',
        heading: 'If a notification is missing',
        paragraphs: [],
        steps: [
          'Check the signed-in account and workspace. Confirm the original action succeeded and that you can still open the affected resource.',
          'Open Notifications, review the current filter and include read items. Check your delivery preferences for that category.',
          'Compare the item itself across sessions. A second tab may already have marked it as read.',
        ],
      },
      {
        id: 'connectivity',
        heading: 'If several views are stale',
        paragraphs: [
          'Open System status and check the observation time. If the service is reachable, save any drafts and reopen the affected view. For a missing synced record, look up the original operation and receiving device’s pull position.',
        ],
      },
      {
        id: 'verify',
        heading: 'Check the outcome',
        paragraphs: [
          'Compare the resource’s current value and the inbox state independently. Record which one is wrong, the time and the affected browser. Do not repeat a destructive action to trigger a notification.',
        ],
      },
    ],
  },

  // -------------------- ARCHITECTURE & PERSISTENCE --------------------
  {
    id: 'architecture-overview',
    slug: 'architecture-overview',
    title: 'SyncLab system architecture',
    description:
      'Trace an edit through the interface, local database, sync service and receiving device.',
    category: 'architecture',
    keywords: ['architecture', 'react', 'fastify', 'supabase', 'postgresql', 'sqlite', 'worker'],
    availability: 'Reference',
    relatedRoutes: [
      { label: 'Read the architecture guide', path: '/docs/concepts/offline-first' },
      { label: 'System Status', path: '/status' },
    ],
    relatedArticles: ['storage-ownership-model', 'security-boundaries'],
    sections: [
      {
        id: 'layers',
        heading: 'Which component owns each decision?',
        paragraphs: [],
        terms: [
          {
            label: 'React interface',
            description:
              'Collects the edit and shows its current state. The selected account, workspace, project and device determine the working context.',
          },
          {
            label: 'Local engine',
            description:
              'Validates local changes and manages the outbox. A durable browser store can use SQLite in an OPFS worker. A sandbox can use memory.',
          },
          {
            label: 'Fastify API',
            description:
              'Checks the signed-in user, scope and request before processing a project operation.',
          },
          {
            label: 'PostgreSQL',
            description:
              'Stores shared records, operation decisions and the ordered changes that other devices can retrieve.',
          },
        ],
      },
      {
        id: 'flow',
        heading: 'Follow a single offline edit',
        paragraphs: [],
        steps: [
          'A tablet changes a task title. The local transaction saves the record and queues the corresponding operation together.',
          'When transport permits it, the sender pushes the operation. The service checks identity, permissions and the base revision.',
          'For an accepted write, the server commits the change and its receipt. It records a new entry for devices pulling changes.',
          'A laptop pulls from its last position. After applying the update locally it advances its checkpoint.',
        ],
        code: {
          language: 'text',
          title: 'Delivery path',
          content:
            'Tablet → local record + outbox\n       → push → API → database + receipt\nLaptop ← pull ← change log',
        },
      },
      {
        id: 'signal',
        heading: 'Where realtime fits',
        paragraphs: [
          'A realtime message can prompt an earlier refresh. A missed signal is recoverable when the receiver pulls the missing changes from its saved position. Access checks still apply to the data request.',
        ],
      },
      {
        id: 'diagnose',
        heading: 'Locate a fault',
        paragraphs: [
          'A pending item points you to the sender or transport. An explicit rejection gives you a server decision to inspect. A matching receipt with a stale laptop shifts attention to the receiver’s pull and local storage.',
        ],
      },
    ],
  },
  {
    id: 'storage-ownership-model',
    slug: 'storage-ownership-model',
    title: 'Data persistence & storage ownership',
    description:
      'Understand what survives a refresh, what follows your account and what can disappear when you clear site data.',
    category: 'persistence',
    keywords: ['persistence', 'storage', 'postgresql', 'sqlite', 'opfs', 'temporary', 'refresh'],
    availability: 'Reference',
    relatedRoutes: [
      { label: 'Local Storage', path: '/storage' },
      { label: 'Datasets', path: '/datasets' },
    ],
    relatedArticles: ['studio-local-storage', 'troubleshoot-sqlite-opfs'],
    sections: [
      {
        id: 'ownership',
        heading: 'Where the data lives',
        paragraphs: [],
        terms: [
          {
            label: 'Shared database',
            description:
              'PostgreSQL stores committed project records, memberships, registered device identities, operation outcomes and saved experiments. Access depends on your account and role.',
          },
          {
            label: 'Browser database',
            description:
              'A durable SQLite store can hold local records, pending operations and checkpoints for this browser profile and device.',
          },
          {
            label: 'Browser preferences',
            description:
              'Settings such as theme and recently opened Help guides can stay in this browser. They can differ on another computer.',
          },
          {
            label: 'Temporary memory',
            description:
              'Unsaved editor drafts and in-memory experiments can disappear when you reload or leave the page.',
          },
        ],
      },
      {
        id: 'example',
        heading: 'Why two devices can disagree',
        paragraphs: [
          'A tablet saves an edit locally during a disconnection. A laptop can still show the previous version because the server has not received the edit. Even after the server accepts it, the laptop needs to retrieve and apply the change.',
        ],
      },
      {
        id: 'move',
        heading: 'Before changing browsers',
        paragraphs: [],
        steps: [
          'Return to the original browser and verify which account, project and device own the work.',
          'Inspect pending and uncertain operations. Confirm the server decision for important edits.',
          'Sign in on the new browser and check the committed records independently before retiring the old profile.',
        ],
        callout: {
          tone: 'warning',
          title: 'A device registration is not a backup',
          description:
            'Clearing browser storage can erase local-only records, pending work and encryption settings. Signing in again cannot recreate edits that never reached the server.',
        },
      },
    ],
  },

  // -------------------- ALGORITHMS --------------------
  {
    id: 'algo-canonical-fingerprint',
    slug: 'algo-canonical-fingerprint',
    title: 'Canonical serialization & SHA-256 fingerprints',
    description:
      'See why the order of JSON fields can change without changing the identity of a request.',
    category: 'algorithms',
    keywords: ['rfc 8785', 'jcs', 'canonical', 'sha-256', 'fingerprint', 'hash', 'idempotency'],
    availability: 'Reference',
    relatedRoutes: [{ label: 'Protocol', path: '/protocol' }],
    docsPath: '/docs/algorithms/idempotency',
    relatedArticles: ['studio-protocol', 'workflow-idempotent-replay'],
    sections: [
      {
        id: 'how-it-works',
        heading: 'Give one message a stable representation',
        paragraphs: [
          'Two editors can write the same JSON object with different spacing and key order. Canonical serialization uses consistent rules for the supported values. SyncLab can then compute a SHA-256 fingerprint of the normalized content and compare retries.',
        ],
        code: {
          language: 'text',
          title: 'Two spellings of the same object',
          content: '{"quantity":2,"item":"pen"}\n{"item":"pen", "quantity":2}',
        },
      },
      {
        id: 'example',
        heading: 'Compare two inputs in Protocol',
        paragraphs: [],
        steps: [
          'Use a sample message and open Canonical. Run Canonicalize & compare SHA-256 and keep the displayed result.',
          'Reorder two object properties without editing the values. Compare again. The canonical representation should be unchanged.',
          'Change the quantity from 2 to 3 in an applicable sample field. The normalized content now represents a different edit.',
        ],
      },
      {
        id: 'boundaries',
        heading: 'Which differences matter?',
        paragraphs: [],
        terms: [
          {
            label: 'Object order',
            description:
              'Changing the order of named properties leaves their meaning intact. Extra whitespace between JSON tokens also disappears.',
          },
          {
            label: 'Array order',
            description:
              'Moving an item within a list changes its position and can change the message.',
          },
          {
            label: 'Value types',
            description:
              'The number 2 and the string “2” have different types. Check the schema if a client converts one to the other.',
          },
        ],
      },
      {
        id: 'retry',
        heading: 'Use the result during recovery',
        paragraphs: [
          'Compare the operation ID and the exact content covered by the fingerprint. A matching result helps identify an unchanged retry. Permission to apply the request is checked separately by the service.',
        ],
      },
    ],
  },
  {
    id: 'algo-three-way-merge',
    slug: 'algo-three-way-merge',
    title: 'Three-way diff & conflict detection',
    description:
      'Use the last shared version to identify independent edits and decide when someone must choose a final value.',
    category: 'algorithms',
    keywords: ['three-way', 'diff', 'merge', 'conflict', 'lww', 'tombstone', 'base revision'],
    availability: 'Reference',
    relatedRoutes: [{ label: 'Conflicts', path: '/conflicts' }],
    docsPath: '/docs/concepts/conflict-resolution',
    relatedArticles: ['studio-conflicts', 'workflow-concurrent-conflict'],
    sections: [
      {
        id: 'behavior',
        heading: 'Start with the last shared record',
        paragraphs: [
          'The base is the version both editors saw. Compare each proposed version with that base, field by field. Comparing only the final two copies can make an unchanged field look like a competing edit.',
        ],
      },
      {
        id: 'example',
        heading: 'When two edits can coexist',
        paragraphs: [],
        terms: [
          {
            label: 'Base',
            description: 'A task is called Draft and belongs to Mira.',
          },
          {
            label: 'Local',
            description: 'The tablet renames the task to Review and leaves the owner unchanged.',
          },
          {
            label: 'Remote',
            description: 'The laptop changes the owner to Kai and keeps the original title.',
          },
          {
            label: 'Proposed result',
            description:
              'Review, owned by Kai. Each field changed on only one side. The combined record still needs to satisfy the collection rules.',
          },
        ],
      },
      {
        id: 'overlap',
        heading: 'When a person needs to decide',
        paragraphs: [
          'If both editors changed the title differently, the common base identifies the overlap but cannot decide which title they intended. A deletion on one side and an update on the other also need an explicit policy or review.',
        ],
      },
      {
        id: 'try',
        heading: 'Try it in Conflicts',
        paragraphs: [],
        steps: [
          'Choose Different fields and identify which side changed each field.',
          'Switch to Update / Delete. Compare the effect of keeping the deletion with restoring the edited record.',
          'Validate your proposed result. If the remote revision advances, repeat the comparison using the latest version.',
        ],
      },
    ],
  },
  {
    id: 'algo-crdt',
    slug: 'algo-crdt',
    title: 'CRDTs, logical clocks & scheduling',
    description:
      'Learn how SyncLab orders related events, schedules dependent work and combines changes from disconnected devices.',
    category: 'algorithms',
    keywords: [
      'crdt',
      'lamport',
      'vector clock',
      'hlc',
      'kahn',
      'topological sort',
      'fencing token',
      'exponential backoff',
      'merkle',
    ],
    availability: 'Reference',
    relatedRoutes: [
      { label: 'CRDTs', path: '/crdt' },
      { label: 'Causality', path: '/causality' },
      { label: 'Convergence', path: '/convergence' },
    ],
    relatedArticles: ['studio-convergence', 'studio-queues'],
    sections: [
      {
        id: 'studios',
        heading: 'Trace a delivery',
        paragraphs: [
          'In Causality Studio, run the three-device chain, step through sends and receives, then select an event to inspect its clock. A dropped message advances the sender only.',
          'In CRDT Studio, edit two replicas, then choose a transfer condition and a destination. Select a node for its state or a transfer for the merge comparison. List shows individual deliveries. Escape closes the inspector or fullscreen view.',
          'Lab state is temporary. Project mode reads authorized evidence. Opening the selected local database may initialize SQLite in this browser. Project CRDT push and pull are unavailable.',
        ],
      },
      {
        id: 'catalog',
        heading: 'Three questions about order',
        paragraphs: [],
        terms: [
          {
            label: 'Lamport clock',
            description:
              'Did one event have to come before another? A message receive gets a later logical time than its send. A larger number alone cannot prove a causal link.',
          },
          {
            label: 'Vector clock',
            description:
              'Did either device observe the other edit? If each version contains a change the other has not seen, the edits are concurrent.',
          },
          {
            label: 'Hybrid logical clock',
            description:
              'Combines a physical time component with a logical counter to order closely spaced events despite clock differences.',
          },
        ],
      },
      {
        id: 'schedule',
        heading: 'Respect dependencies first',
        paragraphs: [
          'Imagine an edit arriving before the operation that creates its record. The queue tracks the dependency and makes the creation eligible first. Priority can choose among ready items. A dependency cycle leaves no valid order for the items in that cycle.',
        ],
      },
      {
        id: 'counter',
        heading: 'Merge a counter twice',
        paragraphs: [
          'A conflict-free replicated data type (CRDT) defines how replicas combine state. A grow-only counter keeps each replica’s contribution separately.',
        ],
        steps: [
          'In CRDT Studio, increase A by five and B by five while their states differ.',
          'Choose Merge all replicas. Both contributions should appear in the combined total.',
          'Merge again without making a new edit. Receiving the same state twice leaves the total unchanged.',
        ],
      },
      {
        id: 'set',
        heading: 'Why removals can be surprising',
        paragraphs: [
          'In OR-Set Lab, remove an addition that A has seen. Deliver an older copy of that addition, then compare it with a concurrent addition from B. The removal covers the observed addition. A genuinely new addition can still survive the merge.',
        ],
      },
    ],
  },

  // -------------------- SECURITY --------------------
  {
    id: 'security-boundaries',
    slug: 'security-boundaries',
    title: 'Security, auth & privacy boundaries',
    description:
      'Check which identity and role apply to a project, and learn what to include when reporting an access issue.',
    category: 'security',
    keywords: ['security', 'privacy', 'auth', 'pkce', 'oauth', 'rbac', 'rls', 'redaction'],
    availability: 'Reference',
    relatedRoutes: [
      { label: 'Security Center', path: '/security' },
      { label: 'Settings', path: '/settings' },
    ],
    relatedArticles: ['studio-workspaces-projects', 'studio-local-storage'],
    sections: [
      {
        id: 'controls',
        heading: 'How access is decided',
        paragraphs: [],
        terms: [
          {
            label: 'Identity',
            description:
              'Signing in establishes who is making the request. A guest’s local session has a separate scope.',
          },
          {
            label: 'Membership',
            description:
              'The server checks your role for the requested workspace and project. Opening a saved link does not change your role.',
          },
          {
            label: 'Data access',
            description:
              'Database row policies restrict which records a user can access. Local stores also separate account, workspace, project and device data.',
          },
        ],
      },
      {
        id: 'denied',
        heading: 'When an action is unavailable',
        paragraphs: [],
        steps: [
          'Confirm the account shown in the app and the workspace in the breadcrumb. Reopen the project from Workspaces.',
          'If prompted to sign in, restore the intended session. If access is still denied, ask the workspace owner to check your membership and role.',
          'Check whether the project has been archived. A role that allows edits in an active project may still be unable to write to an archived one.',
        ],
      },
      {
        id: 'privacy',
        heading: 'Share a useful diagnostic',
        paragraphs: [
          'Include the screen, approximate time, visible error code and the last step that worked. Use an approved support channel for any identifiers needed to locate the event.',
        ],
        callout: {
          tone: 'warning',
          title: 'Review before sharing',
          description:
            'Crop private workspace details from screenshots. Leave tokens, passphrases, invitation links and raw records out of reports. Check expanded request panels before copying text.',
        },
      },
      {
        id: 'shared',
        heading: 'Before leaving a shared computer',
        paragraphs: [
          'Confirm important writes have a server result and close private views before signing out. Protect the browser profile as well. Signing out and deleting local storage have different effects on pending work.',
        ],
      },
    ],
  },
];
