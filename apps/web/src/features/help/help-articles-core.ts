import type { HelpArticle } from './help-types';

export const HELP_CORE_ARTICLES: readonly HelpArticle[] = [
  // -------------------- GETTING STARTED --------------------
  {
    id: 'understanding-synclab',
    slug: 'understanding-synclab',
    title: 'Understanding SyncLab',
    description: 'See how an edit made offline reaches other devices, then choose where to try it.',
    category: 'getting-started',
    keywords: [
      'intro',
      'overview',
      'offline-first',
      'local-first',
      'sandbox',
      'project',
      'replica',
      'SQLite',
      'PostgreSQL',
    ],
    availability: 'Available',
    popular: true,
    relatedRoutes: [
      { label: 'Open overview', path: '/overview' },
      { label: 'View workspaces', path: '/workspaces' },
    ],
    relatedArticles: ['first-workspace-and-project', 'storage-ownership-model'],
    sections: [
      {
        id: 'overview',
        heading: 'How SyncLab works',
        paragraphs: [
          'SyncLab lets you test what happens to your data when a connection drops. Imagine you rename a task on your phone while you’re offline.',
        ],
        steps: [
          'Your phone saves the new name locally and queues the change.',
          'When you reconnect and sync, the phone sends the change to the server.',
          'Once the server accepts the change, your laptop can fetch the new name on its next sync.',
        ],
      },
      {
        id: 'choose-a-mode',
        heading: 'Which mode should I use?',
        paragraphs: [],
        terms: [
          {
            label: 'Sandbox mode',
            icon: 'testTube',
            description:
              'Try an experiment without signing in. Changes stay in temporary browser memory and leave your cloud data untouched.',
          },
          {
            label: 'Project mode',
            icon: 'folder',
            description:
              'Sign in and select a workspace and project. Changes can sync to real project records and reach other devices.',
          },
        ],
      },
      {
        id: 'core-concepts',
        heading: 'How your data is organized',
        paragraphs: [],
        terms: [
          {
            label: 'Account',
            description: 'Your identity when you sign in. You can explore Sandbox mode as a guest.',
          },
          {
            label: 'Workspace',
            description:
              'A place for your team and its projects. Your role determines what you can access or change.',
          },
          {
            label: 'Project',
            description: 'A set of collections, records and devices that sync together.',
          },
          {
            label: 'Device',
            description:
              'A phone, laptop or simulated device with its own local copy of the data. This copy is called a replica.',
          },
        ],
      },
      {
        id: 'try-it',
        heading: 'Try a sync without a project',
        paragraphs: [
          'Open Synchronization from the main sidebar to use the simulation. Queue a local record, choose Sync now and inspect its receipt. When you are ready to work with shared records, create a test project and follow the two-device guide.',
        ],
        callout: {
          tone: 'info',
          title: 'A quick way to read sync state',
          description:
            'Saved locally means this device has the edit. A server receipt records a decision. A successful pull brings accepted changes to a receiving device. Check each stage separately.',
        },
      },
    ],
  },
  {
    id: 'first-workspace-and-project',
    slug: 'first-workspace-and-project',
    title: 'Create your first workspace and project',
    description:
      'Create a test project, give it a collection and register the device that will make your first edit.',
    category: 'getting-started',
    keywords: ['workspace', 'project', 'setup', 'onboarding', 'role', 'collection', 'schema'],
    availability: 'Available',
    popular: true,
    relatedRoutes: [{ label: 'Workspaces', path: '/workspaces' }],
    docsPath: '/docs/getting-started/quickstart',
    relatedArticles: ['studio-workspaces-projects', 'studio-devices', 'studio-data-foundation'],
    sections: [
      {
        id: 'before',
        heading: 'What you need',
        paragraphs: [
          'Sign in to create cloud resources. If a teammate has already invited you, accept the invitation and open their workspace. Creating a second workspace would put your data in a different place.',
        ],
        callout: {
          tone: 'info',
          title: 'A small practice setup',
          description:
            'Use a workspace called Field team, a project called Trial and a collection called Notes. Use sample records until you have checked who can access the project.',
        },
      },
      {
        id: 'steps',
        heading: 'Create the workspace and project',
        paragraphs: [],
        steps: [
          'Open Workspaces and choose New workspace. Enter the name and review the identifier before creating it.',
          'Open the workspace, go to Projects and create your test project. Check the workspace name in the breadcrumb.',
          'Open Data Foundation in that project. Choose New collection, review the schema and create the collection.',
          'Open Devices in the same project. Choose Register device and name it Field tablet.',
        ],
      },
      {
        id: 'roles',
        heading: 'Who can do what?',
        paragraphs: [],
        terms: [
          {
            label: 'Owner or admin',
            description:
              'Manages membership and many workspace settings. Some lifecycle actions are limited to the owner.',
          },
          {
            label: 'Editor',
            description:
              'Can work with project data where permitted. Ask an administrator if a required action is unavailable.',
          },
          {
            label: 'Viewer',
            description:
              'Can inspect accessible information. Ask for the appropriate role before attempting a write.',
          },
        ],
      },
      {
        id: 'check',
        heading: 'Check your setup',
        paragraphs: [
          'Reopen the project. The collection should appear under Data Foundation and the tablet under Devices. If either list is empty, check the project name and any filters before creating a duplicate.',
        ],
      },
    ],
  },
  {
    id: 'first-sync-workflow',
    slug: 'first-sync-workflow',
    title: 'Register and synchronize two devices',
    description:
      'Send a sample record from one registered device and check that a second device can retrieve it.',
    category: 'getting-started',
    keywords: ['two devices', 'replica', 'push', 'pull', 'sync', 'first sync', 'convergence'],
    availability: 'Project + Sandbox',
    popular: true,
    relatedRoutes: [
      { label: 'Devices', path: '/devices' },
      { label: 'Synchronization', path: '/sync' },
      { label: 'Convergence', path: '/convergence' },
    ],
    docsPath: '/docs/concepts/push-pull-synchronization',
    relatedArticles: ['studio-sync', 'studio-conflicts', 'workflow-concurrent-conflict'],
    sections: [
      {
        id: 'prerequisites',
        heading: 'Prepare a small test',
        paragraphs: [
          'Use an active test project with a collection you can write to. Open Devices and register two distinct devices, such as Field tablet and Office laptop. Both must belong to the same project.',
        ],
        callout: {
          tone: 'warning',
          title: 'Use a test collection',
          description:
            'The Live project controls can write real records. The standalone Synchronization page opens a separate simulation. Enter through your project for this exercise.',
        },
      },
      {
        id: 'steps',
        heading: 'Send a record from the tablet',
        paragraphs: [],
        steps: [
          'In your project, open Synchronization and select Live project. Confirm that Field tablet is the selected replica.',
          'Open More live sync actions and select Create & push record. Choose the test collection and enter a value that matches its schema.',
          'Submit once. Note the operation ID and inspect the receipt. Keep the ID if the response is interrupted.',
        ],
      },
      {
        id: 'receive',
        heading: 'Retrieve it on the laptop',
        paragraphs: [],
        steps: [
          'Select Office laptop as the receiving device. Check that the workspace and project have stayed the same.',
          'Choose Pull changes and inspect the returned changes. Find your test record using its ID or distinctive value.',
          'Compare the received revision with the committed change. A later pull can return zero new entries if this device has already caught up.',
        ],
      },
      {
        id: 'check',
        heading: 'If the record is missing',
        paragraphs: [
          'Find the original operation in Operation Inspector. Resolve any rejection or conflict first. If the receipt confirms acceptance, check the receiving device’s transport, collection and pull position before making another edit.',
        ],
      },
    ],
  },

  // -------------------- STUDIO GUIDES --------------------
  {
    id: 'studio-workspaces-projects',
    slug: 'studio-workspaces-projects',
    title: 'Workspaces & Projects',
    description:
      'Choose the right team and project before inviting people, editing data or changing project settings.',
    category: 'studios',
    keywords: ['workspace', 'project', 'members', 'invitations', 'archive', 'restore', 'delete'],
    availability: 'Available',
    relatedRoutes: [{ label: 'Workspaces', path: '/workspaces' }],
    relatedArticles: ['first-workspace-and-project', 'security-boundaries'],
    sections: [
      {
        id: 'scope',
        heading: 'Understand the two levels',
        paragraphs: [],
        terms: [
          {
            label: 'Workspace',
            description:
              'The team boundary. Membership and roles determine which actions each person can take.',
          },
          {
            label: 'Project',
            description:
              'A separate set of collections, devices and sync history. Two projects can have identically named collections with different records.',
          },
        ],
      },
      {
        id: 'navigate',
        heading: 'Find a project and check access',
        paragraphs: [],
        steps: [
          'Open Workspaces and select the team that owns the data. Use the workspace name in the breadcrumb to confirm your location.',
          'Open Projects and choose the project. Check its status before starting a studio.',
          'If a teammate cannot see it, check Members and Invitations for the account they actually used to sign in.',
        ],
      },
      {
        id: 'lifecycle',
        heading: 'Archive or restore a project',
        paragraphs: [
          'Archiving keeps the project’s history while restricting new work. Check for pending device changes and tell collaborators before archiving. To resume work, locate the archived project and use Restore if your role permits it.',
        ],
        callout: {
          tone: 'warning',
          title: 'Permanent deletion is separate',
          description:
            'Read the confirmation carefully and verify the project name. Avoid deletion when the goal is simply to hide inactive work.',
        },
      },
      {
        id: 'isolation',
        heading: 'When a link opens the wrong place',
        paragraphs: [
          'A saved URL identifies a workspace and project. It cannot grant membership. Sign in with the invited account and reopen the project from the workspace list. Ask the owner to verify access if it is still missing.',
        ],
      },
    ],
  },
  {
    id: 'studio-devices',
    slug: 'studio-devices',
    title: 'Device Studio',
    description:
      'Register a virtual device, inspect its local state and simulate losing connectivity without stopping the device.',
    category: 'studios',
    keywords: ['device', 'replica', 'profile', 'isolated', 'virtual device', 'registration'],
    availability: 'Project + Sandbox',
    relatedRoutes: [{ label: 'Devices', path: '/devices' }],
    relatedArticles: ['first-sync-workflow', 'studio-playground'],
    sections: [
      {
        id: 'virtual-vs-physical',
        heading: 'What a virtual device represents',
        paragraphs: [
          'A device is an independent participant in a sync test. Call one Tablet and another Laptop to see which changes each has received. Registration gives each a separate identity. It does not pair a physical phone or transfer its files.',
        ],
      },
      {
        id: 'register',
        heading: 'Register and start a device',
        paragraphs: [],
        steps: [
          'Choose the target project, or use the local registry for practice. Select Register device and pick a profile.',
          'Give the device a distinct name. Confirm registration and find the new entry in the list.',
          'Choose Start if the runtime is stopped. Open the device details and note its ID, transport state and pending count.',
        ],
      },
      {
        id: 'state',
        heading: 'Read the state correctly',
        paragraphs: [],
        terms: [
          {
            label: 'Running',
            description: 'The device can perform local work. It can still be disconnected.',
          },
          {
            label: 'Isolated',
            description:
              'The transport is blocked for this replica. Use the device actions to enable it again when the test ends.',
          },
          {
            label: 'Pending',
            description:
              'Some outgoing work still needs a result. Check the outbox before stopping a test or changing storage.',
          },
        ],
      },
      {
        id: 'check',
        heading: 'Try a short disconnect',
        paragraphs: [
          'Open the device actions and choose Isolate transport. Check that the runtime continues running while transport changes. Re-enable transport, then inspect the next synchronization result. If a device disappears, confirm the project and registry before registering another one.',
        ],
      },
    ],
  },
  {
    id: 'studio-data-foundation',
    slug: 'studio-data-foundation',
    title: 'Data Foundation',
    description: 'Define the shape of a collection and see how a record changes over time.',
    category: 'studios',
    keywords: ['data', 'collection', 'schema', 'record', 'revision', 'tombstone', 'validation'],
    availability: 'Available',
    relatedRoutes: [{ label: 'Workspaces', path: '/workspaces' }],
    relatedArticles: ['studio-mutations', 'studio-datasets'],
    sections: [
      {
        id: 'collections',
        heading: 'What belongs in a collection?',
        paragraphs: [
          'A collection groups records that follow the same schema. For example, each task might require a title and allow an optional due date. The schema defines which fields and values the app will accept.',
        ],
      },
      {
        id: 'create',
        heading: 'Set up a test collection',
        paragraphs: [],
        steps: [
          'Start in Workspaces, open your project and select Data Foundation. A project is required for this view.',
          'Use Search collections to check whether the collection already exists. Clear filters if you see no matches.',
          'Choose New collection. Review the name, identifier and schema. Confirm only after checking the project.',
          'Open the collection details and check its schema version before using it in Mutations.',
        ],
      },
      {
        id: 'versions',
        heading: 'Follow a record through an edit',
        paragraphs: [],
        terms: [
          {
            label: 'Record ID',
            description:
              'Identifies the same task across updates. Changing the title should keep this identity.',
          },
          {
            label: 'Revision',
            description:
              'Identifies the version you read. An edit based on an older revision can conflict with newer work.',
          },
          {
            label: 'Tombstone',
            description:
              'A deletion marker tells a returning device the record was removed. A competing offline edit may need review.',
          },
        ],
      },
      {
        id: 'diagnose',
        heading: 'When a save fails',
        paragraphs: [
          'Check required fields, value types and the current schema version. If collections are unavailable, check your access and the service status. An unavailable list does not establish that the collection is empty.',
        ],
      },
    ],
  },
  {
    id: 'studio-datasets',
    slug: 'studio-datasets',
    title: 'Dataset & Transaction Studio',
    description:
      'Choose a sample dataset, run a transaction and interpret accepted, rejected and duplicate results.',
    category: 'studios',
    keywords: [
      'dataset',
      'template',
      'inventory',
      'ledger',
      'double-entry',
      'transaction',
      'import',
    ],
    availability: 'Project + Sandbox',
    relatedRoutes: [{ label: 'Datasets', path: '/datasets' }],
    relatedArticles: ['workflow-inventory-experiment', 'workflow-ledger-experiment'],
    sections: [
      {
        id: 'modes',
        heading: 'Choose the right starting point',
        paragraphs: [
          'Use a sample scenario to practice without changing business records. When working in a project, check what an action saves and which project is selected before confirming an import or saving an experiment.',
        ],
        terms: [
          {
            label: 'Templates',
            description:
              'Inspect the collections and rules a dataset needs. Start here if you want a known set of inputs.',
          },
          {
            label: 'Inventory',
            description:
              'Compare competing sales and see how the stock rule prevents a negative quantity.',
          },
          {
            label: 'Financial Ledger',
            description:
              'Follow a transfer between accounts and check that a repeated request leaves balances unchanged.',
          },
        ],
      },
      {
        id: 'example',
        heading: 'Run a template',
        paragraphs: [],
        steps: [
          'Open Templates. Select Inventory Studio and review Required collections and the rules for stock changes.',
          'Choose Open in Inventory Lab. Note the starting quantity and selected scenario.',
          'Select Run scenario. Read the decision for each movement before checking the ending quantity.',
        ],
      },
      {
        id: 'results',
        heading: 'Understand the result',
        paragraphs: [
          'Accepted movements affect the balance. A rejected movement broke a rule, such as trying to sell more than the available stock. A duplicate identifies work the engine already handled. Count each accepted movement once.',
        ],
      },
      {
        id: 'import',
        heading: 'Check your own data first',
        paragraphs: [
          'Open Synthetic & Import and inspect the validation result and row count. Correct invalid fields in a copy of the source. A valid preview means the input passed the displayed checks. Confirm the destination and completion separately.',
        ],
      },
    ],
  },
  {
    id: 'studio-local-storage',
    slug: 'studio-local-storage',
    title: 'Local Storage Studio',
    description:
      'Find your local database, check whether it can store new work and protect changes that have yet to sync.',
    category: 'studios',
    keywords: ['sqlite', 'opfs', 'sah pool', 'quota', 'encryption', 'aes-256-gcm', 'migrations'],
    availability: 'Available',
    relatedRoutes: [{ label: 'Local Storage', path: '/storage' }],
    docsPath: '/docs/concepts/local-persistence',
    relatedArticles: ['troubleshoot-sqlite-opfs', 'storage-ownership-model'],
    sections: [
      {
        id: 'inspect',
        heading: 'Start with database health',
        paragraphs: [],
        steps: [
          'Open Local Storage in the browser profile you used for the edit. Verify the device and project if a selector appears.',
          'Select Refresh storage diagnostics. Check Database health before interpreting an empty table.',
          'Open Explorer to inspect the local tables. Compare local record and queue counts with your recent actions.',
        ],
      },
      {
        id: 'constraints',
        heading: 'Two limits can block a write',
        paragraphs: [],
        terms: [
          {
            label: 'Browser storage',
            description:
              'Shows the space the browser makes available to this site. Large datasets can use up this allowance.',
          },
          {
            label: 'OPFS file pool',
            description:
              'Shows the file slots available to SQLite in the browser’s private file system. A busy pool can block a database even when free space remains.',
          },
        ],
      },
      {
        id: 'diagnostics',
        heading: 'Decide what to do next',
        paragraphs: [
          'Use Schema to review the expected table structure and Diagnostics for resource limits. If another tab owns the database, save its work and close the extra tab. Retry initialization in the tab you intend to keep.',
        ],
      },
      {
        id: 'encryption',
        heading: 'Understand payload encryption',
        paragraphs: [
          'Optional encryption protects local record and outbox contents. Some information, including table names and row counts, remains visible for diagnostics. Keep your passphrase in a safe place outside SyncLab.',
        ],
        callout: {
          tone: 'warning',
          title: 'Protect pending edits',
          description:
            'SyncLab cannot recover a forgotten passphrase. Clearing site data can remove your only copy of unsent changes. Check pending operations before changing storage settings.',
        },
      },
    ],
  },
  {
    id: 'studio-protocol',
    slug: 'studio-protocol',
    title: 'Protocol Studio',
    description:
      'Check a sync message before sending it and learn why a valid message can still be rejected by a project.',
    category: 'studios',
    keywords: [
      'protocol',
      'envelope',
      'canonical',
      'rfc 8785',
      'fingerprint',
      'compression',
      'crdt',
      'capability',
    ],
    availability: 'Project + Sandbox',
    relatedRoutes: [{ label: 'Protocol', path: '/protocol' }],
    relatedArticles: ['algo-canonical-fingerprint', 'troubleshoot-sync'],
    sections: [
      {
        id: 'boundary',
        heading: 'What validation checks',
        paragraphs: [
          'A sync envelope is the message that describes one operation. It includes identifiers, the message version and the data to process. Protocol Studio can check that structure without creating the record.',
        ],
      },
      {
        id: 'validate',
        heading: 'Inspect a sample',
        paragraphs: [],
        steps: [
          'Start with a built-in example. Use Fields for individual values or Edit JSON to inspect the entire message.',
          'Choose Validate and read the reported field path. Fix one issue at a time, then validate again.',
          'Look for Executed: false. That is the expected result for a validation-only operation.',
        ],
      },
      {
        id: 'compare',
        heading: 'Compare two messages',
        paragraphs: [
          'Open Canonical and choose Canonicalize & compare SHA-256. Compare a sample with a copy whose object keys are reordered. Try changing one value next. The first comparison should keep the same fingerprint. The second should change it.',
        ],
      },
      {
        id: 'compatibility',
        heading: 'Check support before sending',
        paragraphs: [
          'Open Compatibility to compare the client’s capabilities with what the server has reported. “Not observed” means the client has no current evidence for that check. Verify connectivity before diagnosing an unsupported protocol version.',
        ],
        callout: {
          tone: 'warning',
          title: 'Use sample data',
          description:
            'Keep credentials, access tokens and private customer records out of the editor. Successful validation still leaves permission and business rules for the server to check.',
        },
      },
    ],
  },
  {
    id: 'studio-mutations',
    slug: 'studio-mutations',
    title: 'Mutation Studio',
    description: 'Create a local record and follow the operation that carries it to the server.',
    category: 'studios',
    keywords: ['mutation', 'atomic', 'outbox', 'rollback', 'fault injection', 'tombstone'],
    availability: 'Project + Sandbox',
    relatedRoutes: [{ label: 'Mutations', path: '/mutations' }],
    docsPath: '/docs/concepts/operation-lifecycle',
    relatedArticles: ['studio-queues', 'workflow-offline-record'],
    sections: [
      {
        id: 'modes',
        heading: 'Choose where to work',
        paragraphs: [],
        terms: [
          {
            label: 'Sandbox',
            description:
              'Practice with sample records in memory. Use this for rollback experiments and keep the tab open while comparing results.',
          },
          {
            label: 'Project',
            description:
              'Select an authorized project, collection and registered device. Submitting a valid change can update shared records.',
          },
        ],
      },
      {
        id: 'create',
        heading: 'Follow one create action',
        paragraphs: [],
        steps: [
          'Choose Sandbox and note the record count. Open Create record and enter a sample product with a positive quantity.',
          'Submit once and find the new item in Records. Open Outbox and inspect its Envelope.',
          'Compare the record ID with the target in the envelope. Keep the operation ID for tracking this particular edit.',
        ],
      },
      {
        id: 'interpret',
        heading: 'Know what has been saved',
        paragraphs: [
          'A record describes the current local value. An operation describes one change to that value. Editing the same record again can create a second operation with its own ID. A pending entry means the local change still needs a delivery result.',
        ],
      },
      {
        id: 'failure',
        heading: 'When a change looks incomplete',
        paragraphs: [
          'A local save and its queued operation should succeed together. If an experiment reports rollback, compare both counts with their starting values. If a live request timed out after dispatch, look for a receipt in Operation Inspector before resubmitting.',
        ],
      },
    ],
  },
  {
    id: 'studio-queues',
    slug: 'studio-queues',
    title: 'Queue Management (Queues)',
    description:
      'See why work is waiting, which operation goes next and how the queue recovers after a worker stops.',
    category: 'studios',
    keywords: ['queue', 'outbox', 'inbox', 'lease', 'fencing token', 'backpressure', 'dead letter'],
    availability: 'Project + Sandbox',
    relatedRoutes: [{ label: 'Queues', path: '/queues' }],
    docsPath: '/docs/concepts/operation-queues',
    relatedArticles: ['troubleshoot-queues', 'workflow-lost-ack'],
    sections: [
      {
        id: 'modes',
        heading: 'Choose a queue to inspect',
        paragraphs: [],
        terms: [
          {
            label: 'Outbox',
            description:
              'Outgoing edits awaiting delivery or confirmation. Start here if another device cannot see your change.',
          },
          {
            label: 'Inbox',
            description:
              'Incoming changes waiting to be applied locally. Check this when a remote update is missing on this device.',
          },
          {
            label: 'Leases',
            description:
              'Temporary claims that let a worker process a batch. An expired claim needs recovery before the work can safely continue.',
          },
        ],
      },
      {
        id: 'practice',
        heading: 'Watch dependent work move',
        paragraphs: [],
        steps: [
          'Select Sandbox and open Controls. Under Manual queue actions choose Add operation, then Add dependent operation.',
          'Inspect Outbox. The second item depends on the first, just as editing a record depends on creating it.',
          'Choose Process next batch and inspect Leases. Check which item was eligible for the worker to claim.',
          'Open Inspect on an outbox item and use Timeline to follow its transitions.',
        ],
      },
      {
        id: 'project',
        heading: 'Read project counts',
        paragraphs: [
          'Project mode can show stored operation totals and local database counts. Check the source and timestamp for each figure. The Sandbox capacity exercise uses its own limits and clock. A project with unavailable measurements may still have pending work.',
        ],
      },
      {
        id: 'blocked',
        heading: 'If the queue stops moving',
        paragraphs: [
          'Check Dependencies for a predecessor that has failed. Check the lease before assuming another worker can continue. If the outcome is unknown, look up the receipt. Preserve a dead letter and its failure reason until you have identified the cause.',
        ],
      },
    ],
  },
  {
    id: 'studio-sync',
    slug: 'studio-sync',
    title: 'Synchronization Studio',
    description:
      'Send local edits, retrieve remote changes and tell an accepted operation from one still awaiting confirmation.',
    category: 'studios',
    keywords: ['push', 'pull', 'sync', 'checkpoint', 'cursor', 'receipt', 'idempotency'],
    availability: 'Project + Sandbox',
    relatedRoutes: [{ label: 'Synchronization', path: '/sync' }],
    docsPath: '/docs/concepts/push-pull-synchronization',
    relatedArticles: ['troubleshoot-sync', 'workflow-lost-ack', 'workflow-idempotent-replay'],
    sections: [
      {
        id: 'mode',
        heading: 'Choose simulation or live data',
        paragraphs: [
          'Open Synchronization from the main navigation to practice in Simulation. To work with shared records, enter Synchronization from an active project and choose Live project. Verify the selected device and collection before submitting anything.',
        ],
      },
      {
        id: 'walkthrough',
        heading: 'Run a complete simulation',
        paragraphs: [],
        steps: [
          'Select Normal delivery and choose Queue local record. Note the pending count before sending.',
          'Choose Sync now. Follow the displayed stages from local storage through Push Sync to the simulated server.',
          'Inspect the receipt and change log. Compare the operation ID with the one you queued.',
          'Choose Pull changes to check for any remaining updates. A second pull can return zero when the first sync already retrieved them.',
        ],
      },
      {
        id: 'delivery',
        heading: 'Why retries can be safe',
        paragraphs: [
          'A request may arrive more than once. SyncLab uses the original operation ID and fingerprint to recognize an identical retry. A matching receipt lets the server report its earlier decision without repeating the write.',
        ],
      },
      {
        id: 'results',
        heading: 'Read the next action',
        paragraphs: [],
        terms: [
          {
            label: 'Pending',
            description:
              'The edit is waiting. Check transport and whether earlier operations must finish first.',
          },
          {
            label: 'Unknown outcome',
            description:
              'The reply may have been lost after the server committed. Preserve the original operation and check its receipt.',
          },
          {
            label: 'Conflict',
            description:
              'Another revision changed the record. Review both versions before choosing a resolution.',
          },
          {
            label: 'Acknowledged',
            description:
              'The sender received confirmation. Check the receiving device’s pull before concluding that both copies agree.',
          },
        ],
      },
    ],
  },
  {
    id: 'studio-operations',
    slug: 'studio-operations',
    title: 'Operation Inspector',
    description:
      'Trace one change from the local save to the server’s decision and identify what still needs attention.',
    category: 'studios',
    keywords: ['operation inspector', 'receipt', 'trace', 'redaction', 'dead letter', 'recovery'],
    availability: 'Available',
    relatedRoutes: [{ label: 'Operation Inspector', path: '/operations' }],
    relatedArticles: ['studio-queues', 'troubleshoot-queues'],
    sections: [
      {
        id: 'inspection',
        heading: 'Find the right operation',
        paragraphs: [],
        steps: [
          'Select your workspace and project. Filter by device, collection or status, then apply the filters.',
          'Open the matching row or card. Compare its operation ID, record ID and timestamp with your original action.',
          'If the result is empty, reset filters and check the project before concluding that no request was recorded.',
        ],
      },
      {
        id: 'evidence',
        heading: 'Read the inspection panel',
        paragraphs: [],
        terms: [
          {
            label: 'Overview',
            description:
              'Check the operation type, target and current state. The same record can have multiple operations.',
          },
          {
            label: 'Request',
            description:
              'Review the submitted details available to you. Sensitive values may be hidden.',
          },
          {
            label: 'Receipt',
            description:
              'Look for the server decision and resulting revision. If no receipt is visible, check for a pending or uncertain outcome.',
          },
          {
            label: 'Traces',
            description:
              'Follow the events in order to see which stage completed and where the last observation occurred.',
          },
        ],
      },
      {
        id: 'practice',
        heading: 'Practice without a live project',
        paragraphs: [
          'Choose Open simulator. Persist a local operation, dispatch it and select Reconcile lost acknowledgement. Observe the recovery state. Choose Apply receipt locally and compare the local result with the receipt.',
        ],
      },
      {
        id: 'next',
        heading: 'Decide whether to act',
        paragraphs: [
          'For a rejected change, correct its cause before submitting new work. For a conflict, review the competing versions. When the outcome is uncertain, preserve the original identity and use recovery. Creating a replacement immediately can duplicate the intended effect.',
        ],
      },
    ],
  },
  {
    id: 'studio-conflicts',
    slug: 'studio-conflicts',
    title: 'Conflict & Resolution Studio',
    description:
      'Compare two edits to the same record and check a proposed resolution before it changes shared data.',
    category: 'studios',
    keywords: ['conflict', 'merge', '3-way', 'tombstone', 'resolution', 'lww', 'manual'],
    availability: 'Project + Sandbox',
    relatedRoutes: [{ label: 'Conflicts', path: '/conflicts' }],
    docsPath: '/docs/concepts/conflict-resolution',
    relatedArticles: ['workflow-concurrent-conflict', 'algo-three-way-merge'],
    sections: [
      {
        id: 'versions',
        heading: 'Read the versions',
        paragraphs: [],
        terms: [
          {
            label: 'Base',
            description: 'The last common version the two editors started from.',
          },
          {
            label: 'Local',
            description: 'The edit made on the current device, possibly while offline.',
          },
          {
            label: 'Remote',
            description: 'The version that another device has already sent to the server.',
          },
          {
            label: 'Result',
            description:
              'The proposed record after applying your choices. Check every changed field.',
          },
        ],
      },
      {
        id: 'preview-vs-commit',
        heading: 'Practice a merge',
        paragraphs: [],
        steps: [
          'Choose Different fields in Conflict scenario. Identify which field each editor changed.',
          'Switch to Update / Delete. Consider whether keeping the edit should restore a deleted record.',
          'Open Visual Merge Studio, choose a value for the disputed field and select Validate resolution preview.',
        ],
      },
      {
        id: 'stale',
        heading: 'When the preview changes',
        paragraphs: [
          'A ready preview reflects the versions used during validation. In the lab, select Simulate concurrent v13 and validate again. A stale result means a newer revision exists. Review that revision before repeating your choice.',
        ],
      },
      {
        id: 'apply',
        heading: 'Resolve a project conflict',
        paragraphs: [
          'In an authorized project, reopen the actual conflict, verify the record ID and review the resulting values. Apply once if your role permits it. Check the new revision and operation result, then pull the change on the other device.',
        ],
      },
    ],
  },
  {
    id: 'studio-convergence',
    slug: 'studio-convergence',
    title: 'Convergence & CRDT Studios',
    description:
      'Compare two copies of the same dataset and determine whether a difference comes from lag or a conflicting edit.',
    category: 'studios',
    keywords: [
      'convergence',
      'merkle',
      'crdt',
      'g-counter',
      'pn-counter',
      'or-set',
      'lww-register',
    ],
    availability: 'Project + Sandbox',
    relatedRoutes: [
      { label: 'Convergence', path: '/convergence' },
      { label: 'CRDTs', path: '/crdt' },
    ],
    docsPath: '/docs/algorithms/convergence',
    relatedArticles: ['algo-crdt', 'workflow-verify-convergence'],
    sections: [
      {
        id: 'empty-outbox',
        heading: 'Why an empty outbox can mislead',
        paragraphs: [
          'A device can finish sending its own edits while it is still missing another device’s changes. Compare replicas from the same dataset and check whether they have applied the same range of updates.',
        ],
      },
      {
        id: 'compare',
        heading: 'Reproduce a difference',
        paragraphs: [],
        steps: [
          'In Convergence Studio, start with a matching sample. Note the displayed root, a summary of the compared records.',
          'Open Convergence actions and choose Simulate divergent records. Look for Roots diverge.',
          'Use Replica Matrix to locate the affected replica. Compare this with Simulate Replica C lag to see how a delayed device looks.',
        ],
      },
      {
        id: 'investigate',
        heading: 'Read the comparison',
        paragraphs: [
          'Open Divergence & Reconciliation to inspect the differing records. If a device is behind, let it apply missing updates first. If both devices are current and still differ, inspect record revisions, deletions and unresolved conflicts.',
        ],
      },
      {
        id: 'crdt',
        heading: 'Try a mergeable counter',
        paragraphs: [
          'In CRDT Studio, note the starting value. Increment A and B by five each, then choose Merge all replicas. The total should increase by ten. Merge again without another edit. The total should stay the same, even if the same state arrives twice.',
        ],
      },
    ],
  },
  {
    id: 'studio-playground',
    slug: 'studio-playground',
    title: 'Network Playground',
    description:
      'Follow a change from a device to the server, simulate a disconnection and check what happens when the device reconnects.',
    category: 'studios',
    keywords: ['playground', 'topology', 'canvas', 'react flow', 'transport', 'execution console'],
    availability: 'Project + Sandbox',
    relatedRoutes: [
      { label: 'Network Playground', path: '/playground' },
      { label: 'Open Devices', path: '/devices' },
    ],
    relatedArticles: ['workflow-topology-inspect', 'studio-devices', 'troubleshoot-sync'],
    sections: [
      {
        id: 'start',
        heading: 'Set up your first network',
        paragraphs: [
          'The playground shows devices and the services they use. Each box is a node. A line shows a possible connection between nodes. The map helps you decide where to look when a record stops moving.',
        ],
        steps: [
          'For a practice run, use a guest device or a test project. If the project picker appears, choose your workspace and project first.',
          'If the map has no devices, open Devices and select Register device. Give it a recognizable name such as Field tablet. Return to the same project in the playground.',
          'Select the device to inspect its runtime, transport and queue. To follow along without dragging nodes, open the Execution Console and select Accessible Node List, shown as Nodes on small screens.',
        ],
      },
      {
        id: 'map',
        heading: 'Read the map from left to right',
        paragraphs: [],
        terms: [
          {
            label: 'Device',
            description:
              'The local copy of your data. Check whether the device is running and whether it has changes waiting to leave.',
          },
          {
            label: 'Transport Gate',
            description:
              'The connection policy for the device. An isolated device can keep running while its sync traffic is blocked.',
          },
          {
            label: 'Fastify Sync API',
            description:
              'The service that receives sync requests and checks access. Its general health and your project’s latest activity are separate observations.',
          },
          {
            label: 'Supabase PostgreSQL',
            description:
              'The database that stores accepted project changes. Look for project persistence evidence when checking a write.',
          },
          {
            label: 'Realtime',
            description:
              'A channel that can signal new activity. A receiving device still needs to retrieve and apply changes.',
          },
        ],
        callout: {
          tone: 'info',
          title: 'What a line tells you',
          description:
            'A connection on the canvas shows a route. To verify that a particular edit arrived, look up its operation ID and receipt.',
        },
      },
      {
        id: 'isolate',
        heading: 'Disconnect one device and restore it',
        paragraphs: [
          'Use a test device that starts with transport enabled. Take note of any pending operations before you begin.',
        ],
        steps: [
          'Open Accessible Node List and choose Isolate for the test device. On the canvas, the equivalent inspector action is Isolate device.',
          'Open Live Traffic Console, called Traffic on small screens. Look for transport_isolated and confirm the device name.',
          'Check the device again. Its runtime can still say running because you changed only its network access.',
          'Return to the list and choose Enable, or use Enable transport in the inspector. Confirm that the isolation indicator clears.',
          'If changes were waiting, inspect the queue and the next sync result. Enabling the connection alone does not confirm delivery.',
        ],
      },
      {
        id: 'console',
        heading: 'Inspect activity in the console',
        paragraphs: [
          'Select a device as the target before running an inspection. The command field accepts built-in SyncLab operations. You can use the operation picker instead of typing.',
        ],
        terms: [
          {
            label: 'device inspect',
            description:
              'Read the selected device’s lifecycle, storage mode, transport and queue counts.',
          },
          {
            label: 'queue inspect',
            description:
              'Check for pending work, active claims, uncertain outcomes and dead letters.',
          },
          {
            label: 'health check',
            description:
              'Read the public service status. A successful probe cannot confirm that your user can write to a project.',
          },
        ],
        callout: {
          tone: 'warning',
          title: 'Check the target first',
          description:
            'Commands such as queue create and sync run can change device state or dispatch work. Use the inspection commands above if you only want to read the current state.',
        },
      },
      {
        id: 'evidence',
        heading: 'Find the right event',
        paragraphs: [],
        terms: [
          {
            label: 'Terminal',
            description:
              'Shows the result of a command for the selected target. If a command is unavailable, check whether it requires a device or a service.',
          },
          {
            label: 'Traffic',
            description:
              'Shows recent events. While capture is paused, new events can be missed. Resume before repeating a test.',
          },
          {
            label: 'Requests',
            description:
              'Shows request details when a command produces them. A local inspection may have no network request.',
          },
          {
            label: 'Problems',
            description:
              'Groups errors and warnings. Match the time and target to the action you just ran.',
          },
        ],
      },
      {
        id: 'controls',
        heading: 'Canvas shortcuts',
        paragraphs: [
          'Focus the canvas and leave the command field before using these shortcuts. The toolbar offers the same navigation tools.',
        ],
        shortcuts: [
          {
            keys: ['V'],
            action: 'Select a node to inspect it.',
          },
          {
            keys: ['H'],
            action: 'Switch to panning the canvas.',
          },
          {
            keys: ['Space'],
            action: 'Hold while dragging to pan temporarily.',
          },
          {
            keys: ['Shift', 'Drag'],
            action: 'Select a group of nodes.',
          },
          {
            keys: ['+'],
            action: 'Zoom in.',
          },
          {
            keys: ['−'],
            action: 'Zoom out.',
          },
          {
            keys: ['Shift', '1'],
            action: 'Fit all nodes in view.',
          },
          {
            keys: ['Shift', '2'],
            action: 'Focus the current selection.',
          },
          {
            keys: ['Ctrl/⌘', 'Z'],
            action: 'Undo a layout change when the layout is unlocked.',
          },
          {
            keys: ['Ctrl/⌘', 'Shift', 'Z'],
            action: 'Redo a layout change.',
          },
          {
            keys: ['Esc'],
            action: 'Clear the selection or exit fullscreen.',
          },
          {
            keys: ['?'],
            action: 'Open the shortcut reference.',
          },
        ],
      },
      {
        id: 'troubleshooting',
        heading: 'If the map looks wrong',
        paragraphs: [],
        terms: [
          {
            label: 'Missing device',
            description:
              'Use Fit all and check Nodes. If the device is absent from both, verify the account, workspace and project you registered it under.',
          },
          {
            label: 'No activity',
            description:
              'Check the target, capture state and transport. Run device inspect to check the runtime. Start a stopped test device before attempting sync.',
          },
          {
            label: 'Healthy service, missing edit',
            description:
              'Compare the operation receipt on the sender with the last pull on the receiver. A healthy service can still reject an individual request.',
          },
          {
            label: 'Nodes will not move',
            description:
              'Switch to Select and check Lock layout. Moving a box changes the presentation only. Undo layout cannot reverse a data change.',
          },
        ],
      },
    ],
  },
  {
    id: 'studio-observability-chaos-bench',
    slug: 'studio-observability-chaos-bench',
    title: 'Observability, Chaos & Benchmarks',
    description:
      'Use service history to investigate a symptom, reproduce it in a controlled experiment and compare performance across runs.',
    category: 'studios',
    keywords: ['observability', 'slo', 'alert', 'chaos', 'benchmark', 'latency', 'throughput'],
    availability: 'Project + Sandbox',
    relatedRoutes: [
      { label: 'Observability', path: '/observability' },
      { label: 'Chaos', path: '/chaos' },
      { label: 'Benchmarks', path: '/benchmarks' },
    ],
    relatedArticles: ['studio-notifications-activity'],
    sections: [
      {
        id: 'honest-telemetry',
        heading: 'Start with observations',
        paragraphs: [
          'Open Services and check the last observation time. Use Metric Explorer to inspect the period when the problem occurred. “Awaiting monitoring history” means the chart has too little evidence for a conclusion. A missing reading is different from a measured zero.',
        ],
      },
      {
        id: 'alerts',
        heading: 'Interpret an alert',
        paragraphs: [
          'Check the affected service, time window and threshold in Alerts. Acknowledging an alert records that someone has seen it. Verify recovery against a later measurement. Use Open simulator to explore how changing a service objective affects the allowed error budget.',
        ],
      },
      {
        id: 'experiment',
        heading: 'Reproduce a failure safely',
        paragraphs: [],
        steps: [
          'Open Chaos and select a lab scenario that matches the symptom. Record the inputs and expected result.',
          'Choose Compile & run experiment. Read Assertions & Report to identify the first failed check.',
          'Compare a second run with one input changed. A cancelled run cannot establish a passing result.',
        ],
      },
      {
        id: 'benchmark',
        heading: 'Compare like with like',
        paragraphs: [
          'In Benchmarks, choose the same suite, dataset size and storage mode for each run. Record the browser and device. Check correctness before comparing timing. A faster run that drops updates is a failed experiment.',
        ],
      },
    ],
  },
  {
    id: 'studio-notifications-activity',
    slug: 'studio-notifications-activity',
    title: 'Notifications, Activity & Settings',
    description:
      'Find the event you need, change what you receive and understand what happens when you mark an item as read.',
    category: 'studios',
    keywords: ['notification', 'alert', 'audit', 'activity', 'settings', 'theme', 'dark mode'],
    availability: 'Available',
    relatedRoutes: [
      { label: 'Notifications', path: '/notifications' },
      { label: 'Settings', path: '/settings' },
      { label: 'System Status', path: '/status' },
    ],
    relatedArticles: ['troubleshoot-realtime'],
    sections: [
      {
        id: 'notifications-vs-toasts',
        heading: 'Where to look',
        paragraphs: [],
        terms: [
          {
            label: 'Toast',
            description:
              'Brief feedback about the action you just took. If it disappears, check the affected record or operation for the final state.',
          },
          {
            label: 'Notifications',
            description:
              'Your personal inbox for eligible events. Read state belongs to the recipient.',
          },
          {
            label: 'Activity',
            description:
              'A workspace history of recorded actions. Access depends on your role. Dismissing an inbox item leaves this history intact.',
          },
        ],
      },
      {
        id: 'inbox',
        heading: 'Follow a notification',
        paragraphs: [],
        steps: [
          'Open Notifications and check whether a filter is hiding read items. Confirm which account is signed in.',
          'Open the item and compare its workspace and time with the resource you expected to change.',
          'Mark it as read when finished. This updates your inbox. You may still need to address the underlying issue.',
        ],
      },
      {
        id: 'settings',
        heading: 'Change delivery preferences',
        paragraphs: [
          'Open Settings and review the available notification categories. Check the saved state after changing a preference. A preference affects eligible deliveries and cannot grant access to a restricted workspace.',
        ],
      },
      {
        id: 'missing',
        heading: 'When an update seems missing',
        paragraphs: [
          'Check the resource directly, then confirm the team, your current membership and the active filter. If several screens appear stale, review System status before repeating the original action.',
        ],
      },
    ],
  },
  {
    id: 'studio-developer-tools',
    slug: 'studio-developer-tools',
    title: 'SDK, CLI & React Integration',
    description:
      'Choose between the SDK, command line and React examples, then check how an application responds to a change.',
    category: 'studios',
    keywords: ['sdk', 'cli', 'react', 'hooks', 'examples', 'applications'],
    availability: 'Available',
    relatedRoutes: [
      { label: 'SDK Explorer', path: '/sdk' },
      ...(import.meta.env.DEV
        ? [
            { label: 'Design System', path: '/dev/design-system' },
            { label: 'Component inventory', path: '/dev/design-system/inventory' },
            { label: 'Accessibility', path: '/dev/design-system/accessibility' },
          ]
        : []),
      { label: 'CLI Explorer', path: '/cli' },
      { label: 'React Studio', path: '/react' },
      { label: 'Examples', path: '/examples' },
    ],
    relatedArticles: ['architecture-overview'],
    sections: [
      {
        id: 'boundaries',
        heading: 'Choose a starting point',
        paragraphs: [],
        terms: [
          {
            label: 'SDK Explorer',
            description:
              'Start here to understand client setup, data operations and how a client reports sync state.',
          },
          {
            label: 'CLI Explorer',
            description:
              'Use this to prepare a command, inspect its options and look up exit codes before automating it.',
          },
          {
            label: 'React Studio',
            description:
              'Explore how components subscribe to changes and when a hook updates the UI.',
          },
          {
            label: 'Examples',
            description:
              'Start with a complete use case when you need to see several pieces working together.',
          },
        ],
      },
      {
        id: 'react',
        heading: 'Compare two subscriptions',
        paragraphs: [],
        steps: [
          'Open React Studio and choose Create task. Note the modelled render count and which components updated.',
          'Select Selective subscriptions and repeat the same action. Compare the affected components.',
          'Open Live Hooks Sandbox to inspect the running client. Treat the modelled counts as an illustration, not a performance measurement of your own app.',
        ],
      },
      {
        id: 'cli',
        heading: 'Prepare a repeatable command',
        paragraphs: [
          'Use Command Reference to check required arguments and choose JSON if a program will read the result. Review Exit Codes and CI Recipes. The preview shows what to run. Verify the target environment before running a copied command.',
        ],
      },
      {
        id: 'design',
        heading: 'Explore the interface',
        paragraphs: [
          'In development builds, open Design System from Related links. Search for a component, change its preview properties and open Code. Use Component inventory to find the implementation and Accessibility for interaction guidance.',
        ],
      },
    ],
  },

  // -------------------- PRACTICAL WORKFLOWS --------------------
  {
    id: 'workflow-offline-record',
    slug: 'workflow-offline-record',
    title: 'Create records while offline',
    description:
      'Practice saving a record locally and confirm the app has queued the matching change before trying to send it.',
    category: 'workflows',
    keywords: ['offline', 'create', 'record', 'outbox', 'atomic', 'pending'],
    availability: 'Project + Sandbox',
    popular: true,
    relatedRoutes: [
      { label: 'Mutations', path: '/mutations' },
      { label: 'Queues', path: '/queues' },
    ],
    relatedArticles: ['studio-mutations', 'studio-queues'],
    sections: [
      {
        id: 'prepare',
        heading: 'Use an isolated example',
        paragraphs: [
          'Open Mutations in Sandbox. Keep the page open during the exercise because its store lives in memory. Note the existing record and pending counts. This exercise checks local behavior without disconnecting your computer.',
        ],
      },
      {
        id: 'steps',
        heading: 'Create and inspect the record',
        paragraphs: [],
        steps: [
          'Choose Create record. Enter a recognizable name such as Sample notebook and a valid quantity.',
          'Submit once. Find the item in Records and check the quantity.',
          'Open Outbox and choose Envelope for the new entry. Compare its record ID with the item you just created.',
        ],
      },
      {
        id: 'verify',
        heading: 'What should change?',
        paragraphs: [
          'A successful local create adds a record and a queued operation. It can appear immediately while delivery is still pending. If the form fails validation, neither count should increase.',
        ],
      },
      {
        id: 'rollback',
        heading: 'Check rollback separately',
        paragraphs: [
          'If testing fault injection in Sandbox, choose the fault before the outbox write and use a different name. The interrupted save should leave neither an orphaned record nor a queued entry. Clear the fault before trying again.',
        ],
        callout: {
          tone: 'warning',
          title: 'Keep real changes separate',
          description:
            'Opening another studio does not transfer this in-memory example into a live project. Use test data and an authorized project for a real delivery check.',
        },
      },
    ],
  },
  {
    id: 'workflow-concurrent-conflict',
    slug: 'workflow-concurrent-conflict',
    title: 'Resolve synchronization conflicts',
    description:
      'Work through one disputed field, validate the proposed record and check whether another edit has made the preview stale.',
    category: 'workflows',
    keywords: ['conflict', 'concurrent', 'resolve', '3-way', 'merge', 'field overlap'],
    availability: 'Project + Sandbox',
    popular: true,
    relatedRoutes: [{ label: 'Conflicts', path: '/conflicts' }],
    relatedArticles: ['studio-conflicts', 'algo-three-way-merge'],
    sections: [
      {
        id: 'example',
        heading: 'Start with a shared value',
        paragraphs: [
          'Suppose a task started as Open. One device changed it to In progress while another changed it to Closed. Both edits are valid on their own. A choice is needed because the task can only have one status.',
        ],
      },
      {
        id: 'steps',
        heading: 'Review the competing edits',
        paragraphs: [],
        steps: [
          'Open Conflicts and use Visual Merge Studio for practice. Identify the shared base, local proposal and current remote record.',
          'Choose the intended status. Keep independent changes, such as a revised title, when they belong in the result.',
          'Select Validate resolution preview. Check the complete result and any failed rules before continuing.',
        ],
      },
      {
        id: 'stale',
        heading: 'Test what happens during review',
        paragraphs: [
          'Use Simulate concurrent v13 in the sample and validate again. When the preview becomes stale, load the newer revision and review the choices again. A previously valid result could overwrite a later edit.',
        ],
      },
      {
        id: 'verify',
        heading: 'Confirm a live resolution',
        paragraphs: [
          'For an actual project conflict, verify the record identity and permissions before applying the resolution. Look for the resulting revision and confirm that the conflict is no longer open. Pull on the second device and check the resolved field there.',
        ],
      },
    ],
  },
  {
    id: 'workflow-lost-ack',
    slug: 'workflow-lost-ack',
    title: 'Recover an operation after a lost acknowledgement',
    description:
      'Find out whether the server saved a change when the reply never reached your device.',
    category: 'workflows',
    keywords: [
      'lost ack',
      'acknowledgement',
      'outcome unknown',
      'recovery',
      'idempotent',
      'replay',
    ],
    availability: 'Project + Sandbox',
    popular: true,
    relatedRoutes: [
      { label: 'Queues', path: '/queues' },
      { label: 'Operation Inspector', path: '/operations' },
    ],
    relatedArticles: ['workflow-idempotent-replay', 'troubleshoot-queues'],
    sections: [
      {
        id: 'scenario',
        heading: 'Why the result is uncertain',
        paragraphs: [
          'A device sends a new order. The server saves it, but the response disappears on the way back. The spinning indicator stops and the device cannot tell whether the order exists. A second create with a new ID could produce two orders.',
        ],
      },
      {
        id: 'steps',
        heading: 'Reproduce a lost reply',
        paragraphs: [],
        steps: [
          'Open Operation Inspector and choose Open simulator. Select Persist local operation, then Dispatch operation.',
          'When the simulator shows Awaiting ack, choose Reconcile lost acknowledgement. Look for Recovery required.',
          'Choose Apply receipt locally and compare the updated local state with the recorded server result.',
        ],
      },
      {
        id: 'lease',
        heading: 'Compare an expired claim',
        paragraphs: [
          'In Queues, use Sandbox controls to add an operation and process the next batch. Advance the clock until Recover expired claims shows an eligible claim. Run recovery and inspect the outbox timeline. Expiry establishes that a worker’s claim ended. It cannot tell you whether the server committed.',
        ],
      },
      {
        id: 'decision',
        heading: 'Handle a real operation',
        paragraphs: [],
        terms: [
          {
            label: 'Matching receipt',
            description:
              'Follow the recorded decision. If it was accepted, reconcile the local state before doing more work.',
          },
          {
            label: 'No decision yet',
            description:
              'Keep the original operation ID and content. Use the supported recovery action when available. Record the time and ID for support if the result stays unknown.',
          },
          {
            label: 'Different content',
            description:
              'Stop and compare the original request with the proposed retry. A correction is a separate edit once the first outcome is known.',
          },
        ],
      },
    ],
  },
  {
    id: 'workflow-idempotent-replay',
    slug: 'workflow-idempotent-replay',
    title: 'Demonstrate idempotent operation replay',
    description:
      'Compare a repeated outgoing request with a repeated incoming change and see how SyncLab handles each case.',
    category: 'workflows',
    keywords: ['idempotency', 'replay', 'duplicate', 'fingerprint', 'sha-256'],
    availability: 'Project + Sandbox',
    relatedRoutes: [
      { label: 'Network Conditions', path: '/network' },
      { label: 'Queues', path: '/queues' },
      { label: 'Protocol', path: '/protocol' },
    ],
    relatedArticles: ['algo-canonical-fingerprint', 'studio-sync'],
    sections: [
      {
        id: 'steps',
        heading: 'Repeat an outgoing request',
        paragraphs: [],
        steps: [
          'Open Network Conditions and select Experiments. Choose Run response-loss replay demo.',
          'Compare Transport requests dispatched with Logical operations created. The demo sends two requests for one logical operation.',
          'Check Authoritative DB effects. The expected count is one. Review Fault History to locate the lost response.',
        ],
      },
      {
        id: 'inbox',
        heading: 'Deliver the same incoming change twice',
        paragraphs: [],
        steps: [
          'Open Queues in Sandbox and select Inbox. Start with a fresh example, then choose Ingest seq #1.',
          'Choose Send duplicate seq #1. Check that the original change has not been staged a second time.',
          'Choose Send conflicting seq #1. Look for INBOX_INCOMPATIBLE_DUPLICATE and the quarantined entry.',
        ],
      },
      {
        id: 'identity',
        heading: 'Why these checks differ',
        paragraphs: [],
        terms: [
          {
            label: 'Outgoing operation',
            description:
              'The request keeps its operation ID and original fingerprint. The receiver can recognize a retry and return the earlier result.',
          },
          {
            label: 'Incoming sequence',
            description:
              'The same position in a change stream should carry the same content. A different payload at that position needs investigation.',
          },
        ],
      },
      {
        id: 'check',
        heading: 'If you see an unexpected count',
        paragraphs: [
          'Check the selected scenario and initial counters. A fresh create with a different operation ID represents new work. Repeating a test in an existing session can also include earlier events in the totals.',
        ],
      },
    ],
  },
  {
    id: 'workflow-inventory-experiment',
    slug: 'workflow-inventory-experiment',
    title: 'Run an inventory transaction experiment',
    description:
      'Run two sales against the same stock and identify which movement would have taken the quantity below zero.',
    category: 'workflows',
    keywords: ['inventory', 'stock', 'transaction', 'concurrent', 'dataset'],
    availability: 'Project + Sandbox',
    relatedRoutes: [{ label: 'Datasets', path: '/datasets' }],
    relatedArticles: ['studio-datasets'],
    sections: [
      {
        id: 'before',
        heading: 'Record the starting stock',
        paragraphs: [
          'Open Datasets and choose the Inventory exercise. Use the built-in sample first. Record the opening quantity and the amount requested by each sale. Calculate the expected remaining stock if both sales succeed.',
        ],
      },
      {
        id: 'steps',
        heading: 'Compare two scenarios',
        paragraphs: [],
        steps: [
          'Run the default sample with Run scenario. Record the accepted movements and ending quantity.',
          'Open Inventory scenario and choose Concurrent overselling. Run the scenario again.',
          'Find the rejected movement. Compare its requested quantity with the remaining stock at that point.',
        ],
      },
      {
        id: 'result',
        heading: 'Reconcile the quantity',
        paragraphs: [
          'In the bundled overselling sample, the result shows 30 units and a rejected sale. Check your own inputs by subtracting only accepted sales from opening stock. A rejection can be the correct outcome when accepting both sales would make stock negative.',
        ],
      },
      {
        id: 'investigate',
        heading: 'If your total differs',
        paragraphs: [
          'Compare the starting dataset, scenario and units. Check for an earlier movement or a replay before adding quantities together. A duplicate delivery should not reduce stock a second time.',
        ],
      },
    ],
  },
  {
    id: 'workflow-ledger-experiment',
    slug: 'workflow-ledger-experiment',
    title: 'Run a financial ledger experiment',
    description:
      'Follow a sample transfer, balance the two sides and check that replaying an entry does not move funds twice.',
    category: 'workflows',
    keywords: ['ledger', 'financial', 'double-entry', 'accounting', 'exact arithmetic'],
    availability: 'Project + Sandbox',
    relatedRoutes: [{ label: 'Datasets', path: '/datasets' }],
    relatedArticles: ['studio-datasets'],
    sections: [
      {
        id: 'before',
        heading: 'Read the sample accounts',
        paragraphs: [
          'Open Datasets and select Financial Ledger. Note the starting balance and currency for both accounts. In this exercise a transfer moves value between two sample accounts while preserving their combined balance.',
        ],
      },
      {
        id: 'steps',
        heading: 'Run and inspect the transfer',
        paragraphs: [],
        steps: [
          'Choose Run scenario and locate the two sides of the transfer.',
          'Compare the amounts. The debit and credit totals for the entry should agree in the same currency.',
          'Find the duplicate entry. Verify that it did not apply a second transfer.',
        ],
      },
      {
        id: 'result',
        heading: 'Check the arithmetic',
        paragraphs: [
          'The built-in replay scenario shows INR 9,000.00 in one account and INR 1,000.00 in the other. Together they still hold INR 10,000.00. The duplicate describes another delivery of the same instruction.',
        ],
      },
      {
        id: 'diagnose',
        heading: 'If the numbers look different',
        paragraphs: [
          'Compare currencies and units before checking the sum. The engine uses integer minor units, so 100 paise displays as one rupee. Confirm you are reading the same scenario and exclude rejected or duplicate postings.',
        ],
      },
    ],
  },
  {
    id: 'workflow-verify-convergence',
    slug: 'workflow-verify-convergence',
    title: 'Verify replica convergence',
    description:
      'Check whether devices agree after sync and locate the first difference when they do not.',
    category: 'workflows',
    keywords: ['convergence', 'merkle', 'hash', 'replica', 'quiescence'],
    availability: 'Project + Sandbox',
    relatedRoutes: [{ label: 'Convergence', path: '/convergence' }],
    relatedArticles: ['studio-convergence', 'algo-crdt'],
    sections: [
      {
        id: 'prepare',
        heading: 'Choose comparable replicas',
        paragraphs: [
          'Use replicas from the same project and collection. Pause new test edits while you compare them. Check pending work, unresolved conflicts and the last applied change on each device. A quiet outbox only describes outgoing work.',
        ],
      },
      {
        id: 'steps',
        heading: 'Run a comparison',
        paragraphs: [],
        steps: [
          'Open Convergence and inspect Replica Matrix. Note the devices and the positions they have reached.',
          'Compare the root summaries. Roots match means the compared data agrees under the selected comparison rules.',
          'If you see Roots diverge, open Divergence & Reconciliation and locate a record that differs.',
        ],
      },
      {
        id: 'lag',
        heading: 'Separate lag from disagreement',
        paragraphs: [],
        terms: [
          {
            label: 'Behind on changes',
            description:
              'Let the slower replica pull and apply missing updates, then repeat the comparison at the same position.',
          },
          {
            label: 'Different at the same position',
            description:
              'Compare the record revision, deletion marker and conflict state. Save the differing IDs for investigation.',
          },
        ],
      },
      {
        id: 'practice',
        heading: 'Verify the comparison itself',
        paragraphs: [
          'In the sample, use Convergence actions to simulate a divergent record. Check that the result changes. Compare this with Replica C lag. Keep simulated results separate from conclusions about live devices.',
        ],
      },
    ],
  },
  {
    id: 'workflow-topology-inspect',
    slug: 'workflow-topology-inspect',
    title: 'Inspect network topology and run chaos',
    description:
      'Observe an isolated device, restore its connection and use a separate chaos experiment to check a recovery rule.',
    category: 'workflows',
    keywords: ['topology', 'playground', 'chaos', 'network', 'latency', 'partition'],
    availability: 'Project + Sandbox',
    relatedRoutes: [
      { label: 'Network Playground', path: '/playground' },
      { label: 'Chaos', path: '/chaos' },
    ],
    relatedArticles: ['studio-playground', 'studio-observability-chaos-bench'],
    sections: [
      {
        id: 'baseline',
        heading: 'Take a baseline',
        paragraphs: [
          'In Network Playground, choose a test device with transport enabled. Note the device ID, runtime and pending count. Inspect the Transport Gate and record any existing warnings so you can distinguish them from your test.',
        ],
      },
      {
        id: 'steps',
        heading: 'Observe a disconnection',
        paragraphs: [],
        steps: [
          'Open Accessible Node List and choose Isolate on the test device. Leave the other devices connected.',
          'Check Live Traffic Console for the isolation event. Compare the selected device with one that stayed connected.',
          'Choose Enable on the same device and verify that transport is available again. Check the queue separately for outstanding work.',
        ],
      },
      {
        id: 'experiment',
        heading: 'Run a separate chaos test',
        paragraphs: [],
        steps: [
          'Open Chaos and review the lab scenario and expected result. The chaos runner uses its own inputs. It does not inherit the diagram’s selected device.',
          'Choose Compile & run experiment. Open Assertions & Report to see which rules passed or failed.',
          'If you need to interrupt a run, choose Emergency stop. Treat a cancelled run as incomplete.',
        ],
      },
      {
        id: 'report',
        heading: 'Explain the verdict',
        paragraphs: [
          'Record the scenario, inputs and first failed assertion. For example, no_duplicate_effects checks whether repeated delivery changed the result twice. Compare against a clean run before changing another condition.',
        ],
      },
    ],
  },
];
