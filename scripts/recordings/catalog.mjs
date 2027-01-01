const catalog = {
  '00': [
    'synclab-complete-project-showcase',
    'SyncLab',
    'Break the network. Trust the data.',
    'From local writes to verified recovery',
    'See the evidence for each result in the individual case studies.',
  ],
  '04': [
    'local-storage-persistence',
    'Local storage and persistence',
    'What survives a browser reload?',
    'SQLite WASM · OPFS · IndexedDB',
    'The worker reopened schema v19. A separate IndexedDB checkpoint retained the pending ID.',
  ],
  '05': [
    'device-replica-management',
    'Independent device replicas',
    'Can one replica disconnect without losing its identity?',
    'Device Studio · Network Playground',
    'The registry preserved two identities and projected the stopped tablet.',
  ],
  '06': [
    'dataset-studio',
    'Inventory and ledger controls',
    'What stops an oversale or a duplicate transfer?',
    'Dataset Studio · In-memory scenarios',
    'One sale was rejected. The ledger retry left two balanced journal transactions.',
  ],
  '07': [
    'persistent-operation-queues',
    'Ordering the outbox',
    'Which operations did the worker actually claim?',
    'Queue Studio · In-memory simulator',
    'The lease covered two operations. The step summary reported one.',
  ],
  '08': [
    'push-pull-synchronization',
    'Push and pull',
    'How does a client know which changes it has seen?',
    'Synchronization Studio · Simulated server',
    'After a push and two pulls, the cursor and high-water mark both read 1.',
  ],
  '09': [
    'offline-first-recovery',
    'Offline recovery',
    'Can a tablet recover a pending write after a reload?',
    'Device Studio · IndexedDB checkpoint',
    'The retained operation was acknowledged. Two receipts, cursor 2, zero pending.',
  ],
  10: [
    'idempotency-duplicate-delivery',
    'Duplicate delivery',
    'What prevents two deliveries from changing stock twice?',
    'Synchronization Studio · Simulated server',
    'Two pushes with one operation ID produced one receipt and one change.',
  ],
  11: [
    'lost-response-recovery',
    'Lost response after commit',
    'How can a client resolve an unknown outcome?',
    'Synchronization Studio · Simulated server',
    'The retained ID recovered the original receipt without a second change.',
  ],
  12: [
    'concurrent-conflict-resolution',
    'Concurrent edits',
    'What happens when another writer invalidates a draft?',
    'Conflict Studio · Preview only',
    'The stock proposal was 70. A separate task draft went stale at revision 13.',
  ],
  13: [
    'chaos-engineering',
    'A partition under load',
    'Can three replicas recover after isolation and a duplicate?',
    'Chaos Studio · Deterministic simulation',
    'All four assertions passed. Stock reached 70 at the compared boundary.',
  ],
  14: [
    'replica-convergence',
    'Replica convergence',
    'Can a Merkle comparison locate a single changed record?',
    'Convergence Studio · Canonical SHA-256',
    'Record three differed. Restoring the fixture matched roots at checkpoint 125.',
  ],
  15: [
    'interactive-topology',
    'Interactive topology',
    'Which connection changes when a device goes offline?',
    'Network Playground · Runtime projection',
    'Device inspection confirmed a running replica with transport re-enabled.',
  ],
  16: [
    'algorithm-arena-benchmarks',
    'Algorithm Arena',
    'How does a larger input affect merge time?',
    'Benchmark Studio · G-Counter state merge',
    'Both input sizes were measured with nine samples in the browser.',
  ],
  20: [
    'infrastructure-monitoring',
    'Service reliability',
    'Does a healthy API also have a ready database?',
    'Public status · Scheduled probes',
    'The status page separates HTTP probes, database readiness and incident history.',
  ],
};
catalog.S1 = [
  'crash-recovery',
  'Crash recovery',
  'What if a worker crashes before storing an acknowledgement?',
  'Recovery Studio · In-memory crash laboratory',
  'The restart reconciled one receipt with one server effect and one local ACK.',
];
catalog.M1 = [
  'mobile-inventory-tour',
  'Two devices, one inventory',
  'How do two offline balances converge?',
  'Mobile viewport · Guided educational model',
  'The guided model ends with two effects and 70 units on both devices.',
];
catalog['01'] = [
  'project-onboarding',
  'A workspace for inventory sync',
  'How do we scope experiments to one team?',
  'Authenticated demo · Workspaces and projects',
  'Northstar Engineering and its active inventory project reopened after reload.',
];
catalog['03'] = [
  'data-foundation',
  'Data Foundation',
  'Does a saved collection mean the first write committed?',
  'Authenticated demo · Data Foundation and live push',
  'The collection persisted. The push returned retryable with zero confirmed receipts.',
];
catalog.S2 = [
  'vector-clock-relay',
  'A message through three clocks',
  'When does one event precede another?',
  'Causality Studio · Vector Clock Lab',
  'C learned about A through B. Another local event at A restored concurrency.',
];
catalog.S3 = [
  'counter-state-merge',
  'Merging duplicate state',
  'Will a repeated merge double the counter?',
  'CRDT Studio · G-Counter',
  'All three replicas read 16 after another merge. Summing their copies would give 48.',
];

export default catalog;
