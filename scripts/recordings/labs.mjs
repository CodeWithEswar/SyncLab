import { record, launch } from './capture.mjs';
import more from './more.mjs';
const cases = {};
const add = (id, route, fn) => (cases[id] = { route, fn });
add('06', 'datasets', async ({ step, tab, select, shot, show }) => {
  await step('Two independent example replicas share 100 units.', null, 6);
  await step(
    'Run sales of 10 and 20 against the same opening stock.',
    'Run scenario',
    7,
    /70 units/,
  );
  await step('Three immutable movements explain the balance.', show('mov_000003'), 6);
  await step(
    'Check non-negative stock and the reconstructed projection.',
    show('inventory.projection_reconciled'),
    6,
    /1 position\(s\) reconciled/,
  );
  await shot('sales');
  await step(
    'Change the scenario so demand exceeds the available stock.',
    select('Inventory scenario', 'Concurrent overselling'),
    5,
  );
  await step('The second sale must pass the stock check.', 'Run scenario', 7, /Rejected\s+1/);
  await step(
    'Inspect the rejected command and the remaining balance.',
    show('inventory.non_negative'),
    6,
  );
  await shot('oversell');
  await step('Switch to a separate double-entry exercise in INR.', tab('Financial Ledger'), 6);
  await step(
    'Post the opening balance and transfer. Retry after the lost reply.',
    'Run scenario',
    7,
    /Journal tx count\s+2/,
  );
  await step('The transfer appears only once in the journal.', show('jtx_000002'), 6, /duplicate/);
  await step(
    'Check the trial balance in integer minor units.',
    show('ledger.balanced_trial_balance'),
    7,
    /debits=1100000, credits=1100000/,
  );
  await step(
    'The retry reused the transfer ID. Both accounts still balance.',
    show('Lost-ack retry intercepted'),
    7,
  );
  await shot('ledger');
});
add('07', 'queues', async ({ step, tab, select, button, shot }) => {
  await step('This sandbox runs the queue engine in memory.', null, 6);
  await step(
    'A battery pack update depends on a successful create.',
    select('Select simulation scenario', 'Chained operations & blocking'),
    6,
  );
  await step('Enqueue the parent create.', button('Step forward'), 6, /Step 1 of 4/);
  await step('Add the dependent update before dispatch.', button('Step forward'), 6, /Step 2 of 4/);
  await step('Trace the edge between the two operations.', tab('Dependencies'), 7);
  await shot('chain');
  await step('Inspect both pending operations.', tab(/Outbox \(2/), 6);
  await step(
    'Claim the batch. Compare the step summary with the processing count.',
    button('Step forward'),
    7,
    /Step 3 of 4/,
  );
  await step(
    'The lease lists two operations despite the one-operation summary.',
    tab(/Leases \(1/),
    7,
  );
  await shot('lease');
  await step('Inspect both claims before the first dispatch.', tab(/Outbox \(2/), 7);
  await step(
    'Acknowledge the parent with a simulated receipt.',
    button('Step forward'),
    7,
    /Step 4 of 4/,
  );
  await step('Review the dependency after acknowledgement.', tab('Dependencies'), 6);
  await step(
    'One operation is acknowledged. The other remains claimed.',
    tab('Overview'),
    7,
    /Acknowledged: 1/,
  );
  await shot('ack');
});
add('13', 'chaos', async ({ step, tab, shot, show, role }) => {
  await step('The partition challenge starts with three targets and seed 2027.', null, 7);
  await step('Check the hypothesis before injecting faults.', tab('Hypothesis & Safety'), 7);
  await step('Read the experiment in virtual time.', tab('Scenario Timeline'), 5);
  await step('Beta loses transport before its offline sale.', show('Isolate Beta (blackout)'), 6);
  await step('Gamma receives a duplicate delivery.', show('Duplicate delivery on Gamma'), 6);
  await step(
    'The plan removes the fault overlays before evaluation.',
    show('Remove experiment fault overlays'),
    6,
  );
  await step(
    'Compile the plan and execute the deterministic simulation.',
    'Compile & run experiment',
    7,
    /Verdict: passed/,
  );
  await shot('timeline');
  await step(
    'Inspect the order and status of all eight stages.',
    role('radio', 'Table'),
    7,
    /8\/8/,
  );
  await step(
    'Open the evidence for this run.',
    tab('Assertions & Report'),
    7,
    /deterministic_simulation/,
  );
  await step(
    'Two logical operations produced two effects.',
    show('no_duplicate_effects'),
    6,
    /Every covered logical operation/,
  );
  await step(
    'The loss check reports zero missing transactions.',
    show('no_lost_transactions'),
    6,
    /Zero lost transactions/,
  );
  await step(
    'Stock ends at 70 after sales of 10 and 20.',
    show('inventory_equals'),
    6,
    /Final inventory matched expected 70/,
  );
  await step(
    'All targets converged at the compared simulation boundary.',
    show('replica_convergence'),
    7,
    /All target replicas converged/,
  );
  await shot('assertions');
});
add('14', 'convergence', async ({ step, tab, menu, shot, show }) => {
  await step('Compare four canonical records at checkpoint 125.', null, 6, /Roots match/);
  await step(
    'Recompute the Merkle roots before any changes.',
    'Verify replicas',
    6,
    /No differences detected/,
  );
  await step('Inspect the compared replicas.', tab('Replica Matrix'), 6);
  await step('Return to the record-level comparison.', tab('Merkle Lab'), 5);
  await step(
    'Change one replica through the divergence scenario.',
    menu('Convergence actions', 'Simulate divergent records'),
    6,
    /Replica divergence detected/,
  );
  await step('Verify the mismatch against the same boundary.', 'Verify replicas', 6, /350/);
  await step('Record three now differs by 50 units.', show('rec-3'), 7);
  await shot('divergence');
  await step(
    'Review the findings and the proposed reconciliation.',
    tab(/Divergence & Reconciliation/),
    8,
  );
  await shot('findings');
  await step(
    'Restore the equivalent fixture with the lab control.',
    menu('Convergence actions', 'Restore equivalent state'),
    6,
    /No differences detected/,
  );
  await step('Compare the restored input again.', tab('Merkle Lab'), 6);
  await step('Run a fresh verification.', 'Verify replicas', 6, /Roots match/);
  await step(
    'An equal root alone cannot rule out pending writes.',
    menu('Convergence actions', 'Simulate pending local op'),
    6,
    /Pending local changes/,
  );
  await step(
    'Clear the pending operation and recheck quiescence.',
    menu('Convergence actions', 'Clear pending local op'),
    6,
    /Safe for convergence claim/,
  );
  await step('The roots agree for these inputs at checkpoint 125.', show('Roots match'), 6);
  await shot('match');
});
Object.assign(cases, more);
async function execute(b, id) {
  const { route, fn } = cases[id];
  await record(
    b,
    id,
    route,
    async (h) => {
      const { click, move, role, hold, mark, check, txt, inspect, shot } = h;
      const button = (n) => role('button', n),
        tab = (n) => role('tab', n);
      const menu = (n, v) => async () => {
        await click(button(n));
        await hold(1.6);
        await click(role('menuitem', v));
      };
      const select = (n, v) => async () => {
        await click(role('combobox', n));
        await hold(1.5);
        await click(role('option', v));
      };
      const show = (n) => () => move(typeof n === 'string' ? txt(n) : n);
      const step = async (caption, action, time = 5, re) => {
        mark(caption);
        if (action) await (typeof action === 'function' ? action() : click(action));
        if (re) await check(re);
        await hold(time);
      };
      await fn({ ...h, button, tab, menu, select, show, step });
      await shot('end');
      await inspect('end');
    },
    id === 'M1' ? { viewport: { width: 480, height: 960 }, isMobile: true, hasTouch: true } : {},
  );
}
(async () => {
  const b = await launch();
  try {
    const jobs = process.argv.slice(2);
    await Promise.all(
      Array.from({ length: 2 }, async () => {
        while (jobs.length) await execute(b, jobs.shift());
      }),
    );
  } finally {
    await b.close();
  }
})();
