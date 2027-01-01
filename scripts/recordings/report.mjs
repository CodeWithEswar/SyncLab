import { log } from 'node:console';
// Campaign-specific observations for this take. Regenerate after reviewing new captures.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { meta, base, group } from './export.mjs';
import { root } from './capture.mjs';
const read = (p) => fs.readFileSync(root + p, 'utf8');
const json = (p) => JSON.parse(read(p));
const commit = '286ad0fd6694a82854fa47e797f99c95d0dcd0dc';
const date = '2027-01-01';
const environment = {
  platform: 'Windows x64',
  app: '0.1.0-alpha.1',
  core: '0.1.0',
  playwrightCore: '1.66.1',
  guest: 'Isolated Chromium 159.0.8154.6 contexts on 127.0.0.1:4179',
  demo: 'One authorized in-app demo session on 127.0.0.1:5173',
  monitoring: 'Public /status on 127.0.0.1:5173',
  delivery: 'Silent MP4, H.264 yuv420p, 30 fps constant, faststart, English WebVTT',
};
const fixtures = {
  workspace: {
    name: 'Northstar Engineering',
    slug: 'northstar-engineering',
    displayId: 'd7cf89b7…996c',
    role: 'owner',
  },
  projects: [
    {
      name: 'Distributed Inventory Sync',
      slug: 'distributed-inventory-sync',
      displayId: '3e2710e0…d8dc',
      collection: 'Warehouse Inventory',
      collectionSlug: 'warehouse-inventory',
      collectionPrefix: 'bcff0868',
      schema: 1,
      policy: 'Manual',
      attempt: {
        sku: 'SKU-1001',
        name: 'Wireless Keyboard',
        quantity: 120,
        priceCents: 4999,
        outcome: 'retryable, no confirmed receipt',
      },
    },
    {
      name: 'Offline Field Operations',
      slug: 'offline-field-operations',
      collection: 'Equipment Returns',
      policy: 'Last Write Wins',
      schema: 1,
      scope: 'Cross-tab observation only',
    },
  ],
  devices: {
    '05': [
      'Warehouse Desktop',
      'Field Tablet / 23b3c39d…e541 / rep-23b3c39d-079 / incarnation 83331a71…1031',
    ],
    '04': 'Warehouse Desktop',
    '09': 'Field Tablet',
    15: 'Warehouse Desktop',
    note: 'Each guest case starts in a fresh profile. Names do not imply a shared identity.',
  },
  operations: {
    '04': '4099974e-98bb-4d12-bdf9-8a5ad936ff4b',
    '08': '6f364d1e…08e4',
    '09': '7c4f5d75-7244-4481-9822-3cc5077e716c',
    10: '488d821a…5a68',
    11: 'a3e3c095…e581',
    S1: 'OP-001',
  },
  datasets: {
    inventory: 'SKU-SENSOR-01 / wh_main / mov_000001 through mov_000003',
    ledger: 'INR / jtx_000001, jtx_000002 / led_trf_1000',
    conflicts: 'Inventory revision 12 and task-42',
    convergence: 'rec-1 through rec-4 at checkpoint 125',
  },
  experiments: {
    chaos: {
      seed: 2027,
      id: 'run-1dff18f9',
      plan: 'c50b89e41147',
      replicas: ['alpha', 'beta', 'gamma'],
    },
    arena: { seed: 20263001, sizes: [32, 128], samplesPerSize: 9, warmups: 2 },
    clocks: 'A and B advance, A sends to B, C advances, B sends to C, A advances',
    counter: 'A +5, B +10, A to B twice, C +1, merge all twice',
  },
};
const blocked = [
  [
    '02',
    'Team collaboration',
    'Only the owner was available. No second authorized identity for invitation acceptance or role checks. No external invitations sent.',
  ],
  [
    '17',
    'Realtime collaboration',
    'Two tabs sharing one login showed the new project and collection without refreshing. Browser control disconnected before the receiver capture was saved. Independent sessions, offline catch-up and unread reconciliation remain unverified.',
  ],
  [
    '18',
    'Notifications, audit and activity',
    'The project creation activity was visible, but the account showed zero unread items. No recipient event, read transition or linked audit trail was captured before the in-app session became inaccessible.',
  ],
  [
    '19',
    'Project settings and lifecycle',
    'The dedicated Offline Field Operations project was created. In-app controls became unavailable before settings, archive and restore. Database isolation for irreversible deletion was unconfirmed. Neither project was deleted.',
  ],
].map(([id, title, reason]) => ({ id, title, status: 'BLOCKED', reason }));
const facts = {
  '00': [
    'Follow one engineering question across 21 excerpts from the labs.',
    'Devices,Storage,Queues,Sync,Chaos,Convergence,Benchmarks,Monitoring',
    'Receipt replay,Merkle comparison,G-Counter merge',
    'Edited excerpts from separate experiments. The account and collaboration workflows are outside this cut.',
  ],
  '01': [
    'Create a team workspace and reopen the new project.',
    'Workspaces,Projects',
    '',
    'Sign-in took place before capture. Membership and access checks require a second account.',
  ],
  '03': [
    'Create a collection, inspect schema v1 and check the result of a live push.',
    'Data Foundation,Live push',
    '',
    'No custom fields were shown. The first SKU returned retryable and zero receipts after refresh. Further seeding stopped to avoid duplicating an uncertain write.',
  ],
  '04': [
    'Inspect the SQLite worker, then reload a separate device queue.',
    'Storage,Devices',
    'SQLite migrations,IndexedDB checkpoints',
    'The worker showed active OPFS, 45 tables and 19 migrations despite the uninitialized header. The retained ID belongs to IndexedDB. No SQLite record durability claim.',
  ],
  '05': [
    'Register a desktop and tablet, isolate transport and inspect lifecycle events.',
    'Devices,Playground',
    '',
    'Virtual identities share a guest browser context.',
  ],
  '06': [
    'Compare two sales with an oversell, then retry an INR transfer.',
    'Dataset Studio',
    'Inventory projection,Double-entry accounting,Operation deduplication',
    'Built-in fixtures only. No custom synthetic import or device assignment.',
  ],
  '07': [
    'Follow a dependent update through a lease and a parent receipt.',
    'Queues',
    'Dependency ordering,Fencing leases',
    'The lease and timeline showed two claims while the step summary reported one. The child remained claimed after the parent ACK. Persistence across process restart was outside this lab.',
  ],
  '08': [
    'Push a record and compare the pull cursor with the high-water mark.',
    'Synchronization',
    'Sequence cursor,Receipt reconciliation',
    'One outbox and one simulated server. No independent peer pull.',
  ],
  '09': [
    'Disconnect a tablet, queue another record, reload and reconnect.',
    'Devices,Session queue',
    'IndexedDB checkpoints,Receipt reconciliation',
    'Transport isolation is a device control. Both receipts are from the device lab.',
  ],
  10: [
    'Repeat a delivery under the original ID and count receipts.',
    'Synchronization',
    'Operation deduplication',
    'Separate simulated run using the same loss trigger as case 11.',
  ],
  11: [
    'Trace a missing reply through request history and replay the uncertain write.',
    'Synchronization',
    'Unknown outcome recovery,Receipt replay',
    'The commit and loss occur in the simulator. No live network failure was injected.',
  ],
  12: [
    'Preview concurrent inventory edits and invalidate a separate task draft.',
    'Conflicts',
    'Delta merge,Revision checks',
    'Preview only. No resolution was committed or propagated to independent clients.',
  ],
  13: [
    'Inject a partition and a duplicate, then read all four assertions.',
    'Chaos',
    'Deterministic simulation',
    'The 60-second timeline uses simulated time. No production faults were introduced.',
  ],
  14: [
    'Identify a differing leaf, restore the fixture and test the pending-write guard.',
    'Convergence',
    'Merkle radix tree,SHA-256',
    'Manual fixture restoration. Equality applies to comparable snapshots at checkpoint 125.',
  ],
  15: [
    'Change a transport gate and inspect the runtime in the restricted console.',
    'Playground,Devices',
    '',
    'Topology projection only. API and database states were unknown in the isolated preview.',
  ],
  16: [
    'Compare browser merge times for 32 and 128 components.',
    'Benchmarks,Algorithm Arena',
    'G-Counter pointwise maximum',
    'Measured medians were 0.090 and 0.300 ms for these runs. Capacity projections are separate.',
  ],
  20: [
    'Review latency, readiness and the absence of published incidents.',
    'Public status',
    'Synthetic monitoring',
    'The 90-day view showed 151 ms median, 186 ms p95 and 1083 ms latest database readiness. These historical probe readings are not a live SLA.',
  ],
  M1: [
    'Step through an inventory example on a narrow responsive layout.',
    'Recruiter Tour',
    '',
    'Seven guided steps, one mobile viewport. This is an educational model.',
  ],
  S1: [
    'Stop a worker after commit and examine recovery on restart.',
    'Recovery',
    'Journal recovery,Receipt reconciliation',
    'In-memory crash injection at the commit boundary.',
  ],
  S2: [
    'Relay causal context from A through B to C, then advance A again.',
    'Causality',
    'Vector clocks',
    'Three isolated in-memory clocks.',
  ],
  S3: [
    'Transfer counter state twice and check the total across three replicas.',
    'CRDTs',
    'G-Counter pointwise maximum',
    'Finite example with three replicas.',
  ],
};

const evidence = (label) => read('evidence/' + label + '.txt');
for (const [id, stages] of Object.entries({
  '04': ['before', 'after'],
  '08': ['pending', 'receipt'],
  '09': ['offline', 'reopened', 'recovered'],
  10: ['unknown', 'receipt'],
  11: ['unknown', 'receipt'],
})) {
  for (const stage of stages)
    assert(evidence(id + '-' + stage).includes(fixtures.operations[id]), id + ' ' + stage);
}
for (const id of ['10', '11']) {
  assert.match(evidence(id + '-unknown'), /outcome_unknown/);
  assert.match(
    evidence(id + '-end'),
    /Duplicate replays\s+1[\s\S]*Requests \(2\)[\s\S]*Receipts \(1\)[\s\S]*Change Log \(1\)/,
  );
}
assert.match(
  evidence('09-recovered'),
  /Pending\s+0\s+Unknown\s+0\s+Receipts\s+2\s+Change cursor\s+#2[\s\S]*Acknowledged\s+7c4f5d75/,
);
assert.match(evidence('13-assertions'), /replica_convergence\s+required\s+passed/);
assert.match(evidence('14-match'), /quiescent\s+Safe for convergence claim[\s\S]*Roots match/);
assert.match(evidence('S2-end'), /Device A vs Device C.*concurrent/);
assert.match(evidence('S3-end'), /Combined CRDT value\s+16\s+Incorrect sum of replica totals\s+48/);
const seconds = (s) => s.split(':').reduce((a, v) => a * 60 + Number(v), 0);
const stamp = (s) => new Date(Math.round(s) * 1000).toISOString().slice(14, 19);
const split = (s) => (s ? s.split(',') : []);
const items = Object.keys(meta)
  .sort()
  .map((id) => {
    const slug = meta[id][0],
      stem = base(id),
      video = 'final/' + stem + '.mp4',
      thumbnail = 'thumbnails/' + stem + '.png',
      captions = 'captions/' + stem + '.vtt';
    const validation = 'evidence/' + id + '-validation.json',
      media = 'evidence/' + id + '-media.json';
    const v = json(validation),
      m = json(media),
      duration = Number(v.format.duration),
      stream = v.streams[0];
    const cues = json('raw/' + id + '-cues.json');
    const file = fs.readFileSync(root + video);
    assert.equal(file.length, Number(v.format.size));
    assert(v.decoded && v.blackSegments === 0 && v.faststart);
    assert(fs.statSync(root + thumbnail).size > 1000);
    const tracks = read(captions)
      .trim()
      .split(/\r?\n\r?\n/)
      .slice(1);
    assert.equal(tracks.length, cues.length);
    let prev = 0;
    tracks.forEach((t, i) => {
      const [range, ...lines] = t.split(/\r?\n/);
      const [start, end] = range.split(' --> ').map(seconds);
      assert(start >= prev && start < end && end <= duration + 0.001, id + ' ' + range);
      assert.equal(lines.join('\n'), cues[i].caption);
      prev = end;
    });
    assert(duration - prev < 0.1);
    const [description, modules, algorithms, limitations] = facts[id];
    const [, title, engineeringProblem, scope, result] = meta[id];
    const source = m.input?.streams[0];
    const record = id === '00' ? null : json('raw/' + id + '.json');
    const isSupplement = /^[MS]/.test(id);
    const status = ['03', '07'].includes(id) ? 'FAIL' : 'PASS';
    return {
      id,
      slug,
      title: id === '00' ? 'SyncLab engineering showcase' : title,
      category: isSupplement
        ? id === 'M1'
          ? 'Mobile'
          : 'Distributed systems & reliability'
        : group(id),
      kind: isSupplement ? 'supplement' : id === '00' ? 'showcase' : 'requested',
      description,
      engineeringProblem:
        id === '00'
          ? 'How can an offline client establish what happened to an uncertain write?'
          : engineeringProblem,
      demonstratedSolution:
        id === '00' ? m.cuts.map((c) => c[4]) : cues.slice(1, -1).map((c) => c.caption),
      verifiedOutcome: id === '00' ? cues.at(-1).caption : result,
      limitations,
      modules: split(modules),
      algorithms: split(algorithms),
      duration,
      durationLabel: stamp(duration),
      bytes: file.length,
      sha256: crypto.createHash('sha256').update(file).digest('hex'),
      resolution: stream.width + 'x' + stream.height,
      codec: stream.codec_name,
      fps: 30,
      video,
      thumbnail,
      captions,
      subtitleCues: v.subtitleCues,
      recordingDate: record?.date.slice(0, 10) ?? date,
      applicationCommit: commit,
      executionScope: id === '00' ? 'Edited guest lab and public monitoring footage' : scope,
      source: source
        ? {
            browser: record.browser,
            width: source.width,
            height: source.height,
            codec: source.codec_name,
            frameRate: m.averageFps ? 'variable' : source.r_frame_rate,
            averageFps: m.averageFps ?? 25,
          }
        : {
            fromCases: [...new Set(m.cuts.map((c) => c[0]))],
            contentSize: '1728x972',
            sourceFps: 25,
          },
      verificationStatus: status,
      mediaStatus: 'PASS',
      evidence: [validation, media, ...v.evidence.map((f) => 'evidence/' + f)],
    };
  });
const total = items.reduce((s, t) => s + t.duration, 0),
  workflows = items.filter((t) => t.kind !== 'showcase');
const manifest = {
  applicationCommit: commit,
  recordingDate: date,
  environment,
  fixtures,
  blocked,
  items,
  totalSeconds: total,
  workflowSeconds: workflows.reduce((s, t) => s + t.duration, 0),
};
const output = (name, data) => fs.writeFileSync(root + name, data + '\n');
output('manifest.json', JSON.stringify(manifest, null, 2));
const link = (label, p) => '[' + label + '](' + p + ')';
const lines = [
  '# SyncLab recording report',
  '',
  date + ' UTC · ' + commit,
  '',
  '**' +
    items.length +
    ' validated videos** including ' +
    items.filter((t) => t.kind === 'requested').length +
    ' requested topics, ' +
    items.filter((t) => t.kind === 'supplement').length +
    ' supplements and one ' +
    items[0].durationLabel +
    ' showcase. Workflow runtime is ' +
    stamp(manifest.workflowSeconds) +
    '. Total playback is ' +
    stamp(total) +
    ' including reused showcase excerpts.',
  '',
  '## Start watching',
  '',
  link('Play the showcase', items[0].video) +
    ' · ' +
    link('Read the manifest', 'manifest.json') +
    ' · ' +
    link('Open the evidence folder', 'evidence/'),
  '',
  'For a short technical review, watch the tablet reload in 09, receipt replay in 11, the partition in 13 and the snapshot comparison in 14. Load the matching English VTT in a player that supports external captions. The videos are silent. The showcase also includes chapter captions in the lower margin.',
  '',
  '## Delivery gates',
  '',
  '- **PASS** for all listed MP4s. FFprobe measured 1920 × 1080 H.264, yuv420p, 30 fps. Every file decoded through FFmpeg with faststart, no sustained black segments of 0.6 s or longer, a 1280 × 720 frame thumbnail and timed WebVTT. Six representative frames per title were inspected. Privacy review used sampled frames and text checks. No full-frame OCR scan was performed.',
  '- **FAIL** for the first live inventory push and the consistency of the queue claim counts. Both results are shown. This does not establish a root cause.',
  '- **BLOCKED** for the complete 20-topic brief. Four additional experiments are labeled separately. The showcase omits unrecorded collaboration, notifications and audit steps.',
  '- **NOT APPLICABLE** for deployment, database migrations, notification changes, product documentation updates and product UI changes. This campaign changes only recording tools and local artifacts.',
  '',
  '## Topic coverage',
  '',
  'The check column applies only to the observed behavior described below. A PASS does not certify every step in the original brief. Times are rounded to the nearest second here. The manifest retains measured seconds and byte counts.',
  '',
  '| ID | Video | Time | MiB | Sidecars | Check |',
  '| --- | --- | ---: | ---: | --- | --- |',
];
for (const i of items)
  lines.push(
    '| ' +
      [
        i.id,
        link(i.title, i.video),
        i.durationLabel,
        (i.bytes / 1048576).toFixed(2),
        link('VTT', i.captions) +
          ' · ' +
          link('PNG', i.thumbnail) +
          ' · ' +
          link('QA', i.evidence[0]),
        i.verificationStatus,
      ].join(' | ') +
      ' |',
  );
lines.push('', '## Blocked recordings', '');
for (const i of blocked) lines.push('- **' + i.id + ' ' + i.title + '** — ' + i.reason);
lines.push('', '## Evidence and limits', '');
for (const i of items)
  lines.push(
    '### ' + i.id + ' · ' + i.title,
    '',
    i.executionScope,
    '',
    i.verifiedOutcome + ' ' + i.limitations,
    '',
    i.evidence
      .slice(1)
      .map((p) => link(p.split('/')[1].split('.')[0], p))
      .join(' · '),
    '',
  );

lines.push(
  '## Recording environment',
  '',
  'Windows x64 · SyncLab 0.1.0-alpha.1 · core 0.1.0 · Playwright Core 1.66.1 · FFmpeg and FFprobe. A short device-registration pilot preceded the campaign. Labs ran first while sign-in was being resolved. The existing local frontend used port 5173 and the API used 4000. The readiness check reported 5 of 5. No independent disposable backend was established for destructive tests.',
  '',
  'Guest labs used fresh Chromium 159.0.8154.6 contexts against a local preview on port 4179. Playwright captured VP9 at 25 fps with a recording-only pointer. Case 20 used the existing status route. Desktop sources were 1920 × 1080. M1 retains its 480 × 960 viewport on a labeled canvas. The showcase reserves a lower strip below 1728 × 972 application footage. The edit uses normal speed.',
  '',
  'Only the signed-in in-app session was used for account actions. Browser tab sharing captured 1920 × 1060 VP9 with variable frame timing. Case 01 averaged ' +
    items.find((i) => i.id === '01').source.averageFps.toFixed(2) +
    ' fps and 03 averaged ' +
    items.find((i) => i.id === '03').source.averageFps.toFixed(2) +
    ' fps. The export masks the account corner and pads 10 px above and below. Cursor capture depends on the browser. The 30 fps exports repeat frames where necessary.',
  '',
  '## Data and reproducibility',
  '',
  'The owner workspace Northstar Engineering contains Distributed Inventory Sync with Warehouse Inventory and Offline Field Operations with Equipment Returns. These demo resources remain in place. SKU-1001 was attempted once. The other seven suggested products were not submitted. The local labs use separate built-in inventory and INR ledger fixtures.',
  '',
  'The manifest records the displayed identities, operation IDs, experiment settings and seeds. For 04 and 09 the same ID is present before and after reload. Cases 08, 10 and 11 compare the abbreviated IDs visible in the UI. In 09 the recovered ID is acknowledged at cursor 2. The chaos experiment used seed 2027 and run-1dff18f9. Algorithm Arena used seed 20263001 and nine measured samples per size.',
  '',
  'Raw footage, private working notes, pilot and review sheets stay outside the package. The QA files contain media measurements. Text evidence contains visible application state or, for 01 and 03, operator observations. The showcase media JSON records the source cuts.',
  '',
  '## Case Studies Studio',
  '',
  'The existing /examples gallery renders interactive examples. No suitable recording registry or integrated video player was found. No recordings were uploaded, published or added to the frontend bundle.',
  '',
  'Keep the directory layout when copying the media. Read manifest.json items by category and kind. Resolve video, thumbnail and captions relative to the manifest. A future approved player can use the PNG as the poster and the VTT as an English captions track. Serve MP4 with byte ranges and VTT as text/vtt. Keep blocked cases out of playback lists. Review the limits before making public claims.',
);
output('recording-report.md', lines.join('\n'));
log(items.length, stamp(total), stamp(manifest.workflowSeconds));
