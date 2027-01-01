// Run with a local guest-mode Vite server and Playwright Core available to Node.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.addInitScript(() => {
      localStorage.setItem(
        'synclab.devices.v1.guest-local',
        JSON.stringify([
          {
            id: '11111111-1111-4111-8111-111111111111',
            incarnation_id: '22222222-2222-4222-8222-222222222222',
            replica_id: 'rep-test',
            name: 'Field Tablet',
            device_profile: 'tablet',
            created_at: new Date().toISOString(),
            created_by: 'guest-local',
            metadata: {},
            workspace_id: '00000000-0000-4000-8000-000000000001',
            project_id: '00000000-0000-4000-8000-000000000002',
          },
        ]),
      );
    });
    await p.goto('http://127.0.0.1:5198/playground');
    await p.waitForSelector('.react-flow__node');
    await p.waitForTimeout(600);
    const n = p.locator('.react-flow__node').first();
    assert.equal(await n.count(), 1);
    await p.evaluate(() => {
      const pane = document.querySelector('.react-flow__viewport'),
        node = document.querySelector('.react-flow__node');
      window.framesSeen = [];
      function sample() {
        const b = node.getBoundingClientRect();
        window.framesSeen.push([
          Math.round(b.x),
          Math.round(b.y),
          pane.style.transform,
          document.querySelectorAll('.react-flow__node').length,
          node.isConnected,
          getComputedStyle(node).visibility,
          Array.from(document.querySelectorAll('.react-flow__edge-path')).map((p) => [
            p.getAttribute('d'),
            getComputedStyle(p).stroke,
            p.getTotalLength(),
            getComputedStyle(p.closest('.react-flow__edge')).visibility,
          ]),
        ]);
        requestAnimationFrame(sample);
      }
      sample();
    });
    const box = await n.boundingBox();
    await p.mouse.move(box.x + 30, box.y + 40);
    await p.mouse.down();
    await p.mouse.move(box.x + 230, box.y + 140, { steps: 40 });
    await p.mouse.up();
    await p.waitForTimeout(300);
    const result = await p.evaluate(() => {
      const a = window.framesSeen;
      return {
        frames: a.length,
        viewport: new Set(a.map((f) => f[2])).size,
        hidden: a.filter((f) => f[3] != 4 || !f[4] || f[5] === 'hidden').length,
        backwards: a.filter((f, i) => i && f[0] < a[i - 1][0]).length,
        sample: a.find((f) => f[6].length !== 3)?.[6]?.length,
        paths: new Set(a.map((f) => f[6][0]?.[0])).size,
        missing: a.filter(
          (f) =>
            f[6].length !== 3 ||
            f[6].some((w) => !w[0] || w[1] === 'none' || w[2] < 1 || w[3] === 'hidden'),
        ).length,
      };
    });
    console.log(result);
    assert.deepEqual(errors, []);
    assert.equal(result.hidden, 0);
    assert.equal(result.missing, 0);
    assert.equal(result.viewport, 1);
    assert.equal(result.backwards, 0);
    assert.ok(result.paths > 2);
    await n.click();
    await p.getByLabel('Close inspector').click();
    await p.getByLabel('Undo layout').click();
    await p.getByLabel('Redo layout').click();
    await p.getByLabel('Fullscreen', { exact: true }).click();
    await p.keyboard.press('Escape');
    await p.getByLabel('Fullscreen', { exact: true }).waitFor();
    assert.deepEqual(errors, []);
  } finally {
    await b.close();
  }
})();
