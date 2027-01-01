import assert from 'node:assert/strict';
const cases = {};
function add(id, route, fn) {
  cases[id] = { route, fn };
}
export default cases;
async function register(h, name, tablet = false) {
  const { click, p, button, fill, role, hold, select, see } = h;
  await click(button('Register device'));
  await hold(1);
  await fill(role('textbox', 'Device name'), name);
  if (tablet) await select('Device profile', 'Tablet')();
  await hold(1.4);
  await click(p.getByRole('dialog').getByRole('button', { name: 'Register device' }));
  await see(button(name));
}
const desktop = 'Warehouse Desktop',
  tablet = 'Field Tablet';
add('05', 'devices', async (h) => {
  const { step, button, menu, tab, shot, see } = h;
  await step('Start with an empty local registry.', null, 4);
  await step('Register a warehouse desktop replica.', () => register(h, desktop), 3);
  await step('Assign the second replica a tablet profile.', () => register(h, tablet, true), 3);
  await step('Start the tablet runtime.', button('Start'), 4, /running/i);
  await step('Inspect the tablet identity.', button(tablet), 5, /Incarnation/);
  await shot('tablet');
  await step(
    'Isolate the transport while the runtime stays active.',
    menu('Actions for ' + tablet, 'Isolate transport'),
    5,
    /isolated/,
  );
  await step(
    'Enable transport again.',
    menu('Actions for ' + tablet, 'Restore transport'),
    4,
    /enabled/,
  );
  await step('Read the device lifecycle events.', tab('Activity'), 5);
  await shot('events');
  await step('Stop the tablet runtime.', menu('Actions for ' + tablet, 'Stop'), 4, /stopped/);
  await step('Open the topology projection.', button('Playground'), 5, /Network Playground/);
  await see(h.p.locator('.react-flow__node').filter({ hasText: desktop }));
  await see(h.p.locator('.react-flow__node').filter({ hasText: tablet }));
});
add('09', 'devices', async (h) => {
  const { step, button, menu, tab, shot, show, click, see, p, hold } = h;
  await step('Create a field replica in the local device lab.', () => register(h, tablet, true), 3);
  await step(
    'Start its runtime and inspect the device.',
    async () => {
      await click(button('Start'));
      await see(button('Pause'));
      await hold(1.5);
      await click(button(tablet));
    },
    5,
  );
  await step('Open the session queue.', tab('Queue'), 4);
  await step('Establish a baseline with one inventory record.', 'Add record', 5, /Pending\s+1/);
  await step(
    'Sync to the laboratory ledger. Keep the first receipt.',
    'Sync now',
    6,
    /Receipts\s+1/,
  );
  await step(
    'Isolate this replica’s transport.',
    menu('Actions for ' + tablet, 'Isolate transport'),
    6,
    /Transport isolated/,
  );
  await step('Add another record while delivery is disabled.', 'Add record', 6, /Pending\s+1/);
  assert(await button('Sync now').isDisabled());
  await shot('offline');
  await step(
    'Inspect the session checkpoint storage.',
    button('Session queue details'),
    6,
    /IndexedDB/,
  );
  await p.keyboard.press('Escape');
  await step(
    'Reload to reopen the browser checkpoint.',
    async () => {
      await p.reload();
      await see(h.txt('Identity & lifecycle'));
    },
    4,
  );
  await step('The same tablet reopened with transport enabled.', show('Replica ID'), 4);
  await step(
    'The pending operation and first receipt survived.',
    tab('Queue'),
    6,
    /Pending\s+1[\s\S]*Receipts\s+1/,
  );
  await shot('reopened');
  await step(
    'Inspect the restored connection before restarting.',
    show('Session queue · Field Tablet'),
    5,
  );
  await step(
    'Resume the runtime if it reopened stopped.',
    async () => {
      if (await button('Start').isVisible()) await click(button('Start'));
      await button('Sync now').click({ trial: true });
    },
    4,
  );
  await step(
    'Deliver the retained operation. Read the second receipt.',
    'Sync now',
    6,
    /Receipts\s+2/,
  );
  await step(
    'The queue is empty and the lab cursor reached two.',
    show('Change cursor'),
    6,
    /Pending\s+0[\s\S]*Change cursor\s+#2/,
  );
  await shot('recovered');
});
add('15', 'devices', async (h) => {
  const { step, button, shot, click, see, p, role, fill } = h;
  await step('Create a replica for the topology projection.', () => register(h, desktop), 2);
  await step('Start the runtime.', button('Start'), 3);
  await step(
    'Follow its connection through the transport gate.',
    button('Playground'),
    5,
    /Network Playground/,
  );
  const node = p.locator('.react-flow__node').filter({ hasText: desktop });
  await see(node);
  await step(
    'Move the device without changing its identity.',
    async () => {
      const r = await node.boundingBox();
      await p.mouse.move(r.x + 40, r.y + 38, { steps: 20 });
      await p.mouse.down();
      await p.mouse.move(r.x + 140, r.y + 105, { steps: 45 });
      await p.mouse.up();
      assert(await button('Undo layout').isEnabled());
    },
    3,
  );
  await step('Zoom out to see the surrounding nodes.', button('Zoom out (−)'), 3);
  await step(
    'Pan across the projected connections.',
    async () => {
      await click(button('Pan (H)'));
      const box = await p.locator('.react-flow__pane').boundingBox();
      await p.mouse.move(box.x + 150, box.y + 70, { steps: 24 });
      await p.mouse.down();
      await p.mouse.move(box.x + 210, box.y + 115, { steps: 30 });
      await p.mouse.up();
      await click(button('Select (V)'));
    },
    3,
  );
  await step('Inspect the device node.', node, 4, /Isolate device/);
  await step('Isolate the device and inspect its state.', 'Isolate device', 4, /Enable transport/);
  await shot('isolated');
  await step('Enable transport again.', 'Enable transport', 4, /Isolate device/);
  await step('Return to the console.', button('Close inspector'), 3);
  const cmd = role('textbox', 'SyncLab console command');
  await step(
    'Inspect the replica. The terminal reports enabled transport.',
    async () => {
      await fill(cmd, 'device inspect');
      await cmd.press('Enter');
    },
    6,
    /runtime=running · transport=enabled/,
  );
  await shot('terminal');
});
add('20', 'http://127.0.0.1:5173/status', async (h) => {
  const { step, show, button, shot } = h;
  await step('Inspect the current public service report.', null, 5, /API median latency/);
  await step('Request the latest monitoring snapshot.', button('Refresh status'), 5);
  await step('Compare the median API probe with the slower p95.', show('API p95 latency (90d)'), 5);
  await step(
    'Read database readiness separately from HTTP liveness.',
    show('DB readiness latency'),
    5,
  );
  await shot('summary');
  await step('Gray history indicates missing observations.', show('Service availability'), 5);
  await step('Inspect the Fastify endpoint.', show('Core API'), 5);
  await step('Compare PostgreSQL and collection readiness.', show('PostgreSQL database'), 5);
  await step('Review the scheduled probe measurements.', show('Synthetic monitoring latency'), 5);
  await step('Narrow the monitoring window to one day.', button('24h'), 5);
  await step('Compare the database readiness series.', show('Database readiness latency'), 5);
  await step(
    'Check the incident log independently of the latency chart.',
    show('Incident history'),
    6,
    /No published incidents/,
  );
  await shot('history');
});

add('08', 'sync', async ({ step, tab, menu, shot }) => {
  const action = (v) => menu('More sync actions', v);
  await step('The lab ledger and pull cursor start at zero.', null, 6);
  await step('Queue a local inventory create.', action('Queue local record'), 6, /Pending: 1/);
  await step('Inspect the outbox identity before sending.', tab(/Operations \(1/), 6);
  await shot('pending');
  await step(
    'Push the pending operation to the simulated server.',
    action(/Push changes/),
    6,
    /Receipts \(1\)/,
  );
  await step('Inspect the recorded request and response.', tab(/Requests \(/), 6);
  await step('Trace the receipt to the operation ID.', tab(/Receipts \(/), 7);
  await shot('receipt');
  await step(
    'Check the first committed change sequence.',
    tab(/Change Log \(/),
    7,
    /Change Log \(1\)/,
  );
  await step(
    'Compare the pull cursor with the server high-water mark.',
    tab('Checkpoints'),
    7,
    /Cursor: #0/,
  );
  await step(
    'Pull the unseen entry. The local cursor advances.',
    action('Pull changes'),
    6,
    /Cursor: #1/,
  );
  await shot('checkpoint');
  await step(
    'Pull again from the new checkpoint.',
    action('Pull changes'),
    6,
    /Pull complete: 0 change/,
  );
  await step('Inspect the bidirectional execution timeline.', tab('Overview'), 7);
  await step('Run another sync without adding a mutation.', 'Sync now', 6, /Change Log \(1\)/);
  await step(
    'This simulation still shows one change and one receipt.',
    tab('Checkpoints'),
    6,
    /Cursor: #1/,
  );
});
for (const id of ['10', '11'])
  add(id, 'sync', async ({ step, tab, menu, select, shot }) => {
    const loss = id === '11';
    const network = (v) => select('Laboratory network behavior', v);
    await step('Begin with an empty operation and receipt ledger.', null, 4);
    await step(
      'Create a local operation with a new ID.',
      menu('More sync actions', 'Queue local record'),
      5,
      /Pending: 1/,
    );
    await step('Keep the ID in view for comparison.', tab(/Operations \(1/), 5);
    await step(
      'Drop the response after the simulated server commits.',
      network('Lose response after commit'),
      4,
    );
    await step(
      'Send the operation. The client cannot confirm the outcome.',
      'Sync now',
      6,
      /Unknown: 1/,
    );
    await shot('unknown');
    if (loss) {
      await step('Inspect the failed response in request history.', tab(/Requests \(/), 6);
      await step(
        'The lab change log already contains one change.',
        tab(/Change Log \(/),
        7,
        /Change Log \(1\)/,
      );
      await step('Return to the operation retained for recovery.', tab(/Operations \(/), 6);
    }
    await step('Restore normal delivery.', network('Normal delivery'), 4);
    await step(
      'Requeue the original ID without creating a second write.',
      'Replay same ID',
      5,
      /Pending: 1/,
    );
    await step('Deliver the same identity again.', 'Sync now', 6, /Duplicate replays\s+1/);
    await step(
      'Read the recovered receipt and change sequence.',
      tab(/Receipts \(1/),
      6,
      /Unknown: 0/,
    );
    await shot('receipt');
    await step(
      'The second delivery added no new change.',
      tab(/Change Log \(1/),
      6,
      /Change Log \(1\)/,
    );
    if (loss)
      await step(
        'Verify the checkpoint after reconciliation.',
        tab('Checkpoints'),
        6,
        /Cursor: #1/,
      );
    await step(
      'Two push runs produced one committed change.',
      tab('Idempotency'),
      6,
      /Total push runs\s+2/,
    );
  });
add('12', 'conflicts', async ({ step, tab, shot, show, role }) => {
  await step('Two replicas edited the same inventory field from revision 12.', null, 6);
  await step('Device A reduced 100 units to 90.', show(role('spinbutton', 'Local quantity')), 6);
  await step(
    'Device B independently reduced the same quantity to 80.',
    show(role('spinbutton', 'Remote quantity')),
    6,
    /overlapping_field_changes/,
  );
  await step('Compare both edits with their common base.', 'JSON', 7, /concurrent/);
  await shot('conflict');
  await step(
    'Preview a merge using both inventory adjustments.',
    tab('Resolution Laboratory'),
    7,
    /Proposed quantity\s+70/,
  );
  await step(
    'The proposal passes four checks. It remains uncommitted.',
    show('Validation checks'),
    7,
    /No \(preview only\)/,
  );
  await shot('preview');
  await step(
    'Open a separate task conflict to test revision safety.',
    tab('Visual Merge Studio'),
    6,
  );
  await step('Choose the remote status for the draft.', 'Accept remote — Completed', 6);
  await step(
    'Validate against the current revision.',
    'Validate resolution preview',
    6,
    /Preview status: ready/,
  );
  await step('Exercise the resolution engine in preview mode.', 'Run Phase 18 preview', 6);
  await shot('valid');
  await step('Simulate another writer advancing the record to v13.', 'Simulate concurrent v13', 6);
  await step(
    'Revalidate the original draft.',
    'Validate resolution preview',
    6,
    /Preview status: stale/,
  );
  await step('The stale preview cannot be applied.', show('Preview status: stale'), 7);
});
add('16', 'benchmarks', async ({ step, tab, button, shot, show, role, fill, p }) => {
  await step('Capacity estimates come from a mathematical model.', null, 5);
  await step('Switch to actual browser measurements.', tab('Algorithm Arena'), 6);
  const size = role('spinbutton', /Input size/);
  await step('Start with 32 replicas for the G-Counter merge.', () => fill(size, '32'), 5);
  await step('Inspect the deterministic input seed.', button('Advanced arena settings'), 6);
  await step(
    'Collect nine samples after warm-up.',
    () => fill(p.locator('#arena-samples'), '9'),
    5,
  );
  await p.keyboard.press('Escape');
  await step('Run the merge in this Chromium session.', 'Run algorithm benchmark', 7, /n=32 · w=/);
  await step('Read the median, minimum and maximum.', show('Median'), 7);
  await step('Check the throughput unit and verification result.', show('Verification'), 6);
  await shot('small');
  await step('Increase the input to 128 replicas.', () => fill(size, '128'), 6);
  await step(
    'Run again with the same seed and sample count.',
    'Run algorithm benchmark',
    7,
    /n=128 · w=/,
  );
  await shot('large');
  await step('Compare the sample distribution with the median.', show('Mean'), 6);
  await step(
    'Inspect the two runs in the arena history.',
    show(p.getByRole('columnheader', { name: 'Samples' }).first()),
    7,
  );
  await step('Read these as local measurements under recording load.', show('Throughput'), 6);
});

add('04', 'storage', async (h) => {
  const { step, show, tab, shot, button, p, see } = h;
  await step(
    'Wait for the dedicated SQLite worker to open the guest database.',
    null,
    5,
    /OPFS SQLite active/,
  );
  await step(
    'Verify that nineteen migrations actually ran.',
    show('Installed schema'),
    5,
    /19 applied/,
  );
  await shot('opened');
  await step('Inspect the migration sequence.', tab('Migrations'), 5);
  await step('Open the SQLite database explorer.', tab('Database explorer'), 5);
  await step('Inspect the outbox table on disk.', button(/^local_outbox /), 5);
  await shot('schema');
  await step(
    'Switch to the separate device checkpoint lab.',
    button('Devices'),
    4,
    /Device Studio/,
  );
  await step('Create a warehouse desktop replica.', () => register(h, desktop), 3);
  await step('Start the runtime.', button('Start'), 4);
  await step('Inspect this replica’s own storage.', button(desktop), 4);
  await step('Open its session queue.', tab('Queue'), 4);
  await step('Queue an inventory record and leave it pending.', 'Add record', 5, /Pending\s+1/);
  await step(
    'This queue uses IndexedDB, separate from the SQLite store.',
    button('Session queue details'),
    6,
    /IndexedDB/,
  );
  await p.keyboard.press('Escape');
  await shot('before');
  await step(
    'Reload to release the worker and reopen the device.',
    async () => {
      await p.reload();
      await see(h.txt('Identity & lifecycle'));
    },
    4,
  );
  await step(
    'Read the pending operation from the reopened checkpoint.',
    tab('Queue'),
    5,
    /Pending\s+1/,
  );
  await shot('after');
  await step('Return to the SQLite studio.', button('Storage'), 5, /OPFS SQLite active/);
  await step(
    'The SQLite worker reopened with schema v19.',
    show('Installed schema'),
    5,
    /19 applied/,
  );
});

add('S1', 'recovery', async ({ step, tab, shot, show }) => {
  await step(
    'One operation is persisted. No server effect has occurred.',
    null,
    6,
    /Server effects \(OP-001\)\s+0/,
  );
  await step('Claim the execution.', 'Next execution step', 5, /Execution claimed\s+current/);
  await step('Submit the request.', 'Next execution step', 5, /Request submitted\s+current/);
  await step(
    'Advance until the simulated server commits.',
    'Next execution step',
    6,
    /Server committed\s+current/,
  );
  await step(
    'Crash the worker before the receipt arrives.',
    'Inject crash',
    7,
    /interrupted[\s\S]+OP-001\)\s+1[\s\S]+Local ACK committed\s+0/,
  );
  await shot('crash');
  await step('Inspect the journal before restarting.', tab('Execution Journal'), 7);
  await step('Return to the interrupted operation.', tab('Crash Recovery Lab'), 5);
  await step(
    'Restart. Let the recovery engine inspect the receipt.',
    'Restart and recover',
    7,
    /Reconciled 1 uncertain/,
  );
  await step('Read the pipeline output for the receipts stage.', show('receipts'), 6);
  await step(
    'Verify the recovery invariants.',
    show('verification'),
    6,
    /All recovery invariants verified/,
  );
  await step(
    'The lab shows one server effect and one local acknowledgement.',
    show('Server effects (OP-001)'),
    6,
    /OP-001\)\s+1[\s\S]+Local ACK committed\s+1/,
  );
});
add('M1', 'recruiter', async ({ step, button, show, shot, role }) => {
  await step('Use the mobile layout to follow the built-in educational model.', null, 5);
  await step('Both devices start with 100 units.', show(role('heading', /Step 1 of 7/)), 5);
  for (const [i, line] of [
    'Device A sells ten units offline.',
    'Device B sells twenty online.',
    'A reconnects. Its response is lost after commit.',
    'Two retries reuse the original operation identity.',
    'The receipt clears the pending operation.',
    'Both replicas pull the missing changes.',
  ].entries()) {
    await step(line, button('Next step'), 4, new RegExp('Step ' + (i + 2) + ' of 7'));
    await step(
      [
        'One operation remains pending.',
        'The server now has 80 units.',
        'The server has 70, but A still has a pending write.',
        'Four attempts produced two unique effects.',
        'A has 70 units. B still needs to pull.',
        'All three balances now agree at 70 units.',
      ][i],
      show(role('heading', new RegExp('Step ' + (i + 2) + ' of 7'))),
      4,
    );
  }
  await shot('converged');
});

add('S2', 'causality', async ({ step, button, select, show, shot, role }) => {
  const pair = (x, y) => show(role('row', new RegExp('Device ' + x + ' vs Device ' + y)));
  await step(
    'Three isolated clocks start with the same vector.',
    null,
    6,
    /Device A vs Device B.*equal/,
  );
  await step(
    'A records its first local event.',
    button('Local event (A)'),
    6,
    /Device A vs Device B.*after/,
  );
  await step(
    'B records an event without hearing from A.',
    button('Local event (B)'),
    5,
    /Device A vs Device B.*concurrent/,
  );
  await step('Neither vector includes the other replica’s event.', pair('A', 'B'), 6);
  await shot('concurrent');
  await step(
    'Send A’s context to B. The receiver advances its own clock.',
    button('Send message'),
    6,
    /Device A vs Device B.*\[1, 2, 0\].*before/,
  );
  await step(
    'C records a local event in isolation.',
    button('Local event (C)'),
    5,
    /Device B vs Device C.*concurrent/,
  );
  await step('C has yet to observe either of the other clocks.', pair('B', 'C'), 5);
  await step('Choose C as the next receiver.', select('Receiver', 'Device C'), 5);
  await step('Relay the merged context from B.', select('Sender', 'Device B'), 5);
  await step(
    'C now sees both earlier histories.',
    button('Send message'),
    6,
    /Device B vs Device C.*\[1, 2, 2\].*before/,
  );
  await shot('ordered');
  await step(
    'Compare A and C. C learned about A through B.',
    pair('A', 'C'),
    6,
    /Device A vs Device C.*before/,
  );
  await step(
    'A advances again without a reply from C.',
    button('Local event (A)'),
    5,
    /Device A vs Device C.*concurrent/,
  );
  await step(
    'A and C are concurrent again. B still precedes C.',
    pair('A', 'C'),
    6,
    /Device B vs Device C.*before/,
  );
});
add('S3', 'crdt', async ({ step, button, show, shot }) => {
  const totals = (a, b) =>
    new RegExp(
      'Combined CRDT value\\s+' + a + '\\s+Incorrect sum of replica totals\\s+' + b + '\\b',
    );
  await step('Start a grow-only counter with three empty replicas.', null, 6, totals(0, 0));
  await step('A contributes five.', button('Increment A (+5)'), 5, totals(5, 5));
  await step('Choose a larger increment for B.', button('+10'), 4);
  await step('B contributes ten independently.', button('Increment B (+10)'), 6, totals(15, 15));
  await step(
    'Merge A into B. B now includes A’s five.',
    button('Merge selected'),
    6,
    totals(15, 20),
  );
  await shot('first');
  await step(
    'Adding the local totals would count those five twice.',
    show('Incorrect sum of replica totals'),
    6,
  );
  await step(
    'Repeat the same transfer. Watch the combined counter.',
    button('Merge selected'),
    6,
    totals(15, 20),
  );
  await shot('repeat');
  await step('The merge takes the maximum for each component.', show('Combined CRDT value'), 5);
  await step('Choose one unit for C.', button('+1'), 4);
  await step('C makes its first contribution.', button('Increment C (+1)'), 5, totals(16, 21));
  await step(
    'Share the combined state with all replicas.',
    button('Merge all replicas'),
    6,
    totals(16, 48),
  );
  await shot('merged');
  await step(
    'Each replica reads 16. Adding the three totals would give 48.',
    show('Incorrect sum of replica totals'),
    6,
  );
  await step(
    'Merge again. All three replicas retain the same total.',
    button('Merge all replicas'),
    6,
    totals(16, 48),
  );
});
