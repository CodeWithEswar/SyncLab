// Opt-in smoke test against the built app. Use a local Playwright installation.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve, join } from 'node:path';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';

const root = resolve('apps/web');
const web = createRequire(resolve(root, 'package.json'));
const engines = web(process.env.PLAYWRIGHT_CORE_PATH ?? 'playwright-core');
const engine = process.env.SDK_BROWSER ?? 'chromium';
assert(['chromium', 'firefox', 'webkit'].includes(engine));
const { preview } = await import('vite');
const server = await preview({
  root,
  configFile: false,
  preview: { host: '127.0.0.1', port: 5189, strictPort: true, open: false },
});
const profile = mkdtempSync(join(tmpdir(), 'synclab-browser-'));
try {
  const context = await engines[engine].launchPersistentContext(profile, {
    headless: true,
    executablePath:
      process.env.SDK_BROWSER_EXECUTABLE ??
      (engine === 'chromium' ? process.env.CHROMIUM_EXECUTABLE : undefined),
    viewport: { width: 1440, height: 900 },
    colorScheme: 'dark',
    reducedMotion: 'reduce',
  });
  try {
    console.log(engine, context.browser()?.version());
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.name));
    page.setDefaultTimeout(20000);
    const sdk = 'http://127.0.0.1:5189/sdk';
    await page.goto(sdk + '/playground');
    const click = (name) => page.getByRole('button', { name, exact: true }).click();
    const visible = (text) => page.getByText(text, { exact: true }).first().waitFor();
    for (const name of [
      'Initialize',
      'Start / Resume',
      'Go offline',
      'Create record',
      'Reconnect',
      'Sync records',
    ])
      await click(name);
    await page
      .getByRole('log')
      .getByText(/Sync cycle completed\./)
      .waitFor();
    assert.deepEqual(await page.locator('.sdk-metrics dd').allTextContents(), ['1', '0', '1']);
    await click('Dispose');
    await visible('disposed');
    await click('Reset');
    console.log('Memory lifecycle PASS');
    const opfs = async () => {
      await page.getByRole('combobox', { name: 'Runtime and storage' }).click();
      await page.getByRole('option', { name: /Worker/ }).click();
      await click('Initialize');
      await page
        .getByText(
          /SQLite \/ OPFS opened\.|STORAGE_|Laboratory unavailable|Could not access the SQLite laboratory/,
        )
        .first()
        .waitFor();
      const error = await page.locator('.sdk-note[role=status]').first().innerText();
      if (!(await page.getByText('SQLite / OPFS opened.', { exact: true }).count()))
        throw new Error('OPFS initialization failed. ' + error);
    };
    const supportsHandles = await page.evaluate(async () => {
      const url = URL.createObjectURL(
        new Blob(
          [
            `self.onmessage=async()=>{
        const dir=await navigator.storage.getDirectory();
        const name='sdk-probe-'+crypto.randomUUID();
        const file=await dir.getFileHandle(name,{create:true});
        let supported=true;
        try{const handle=await file.createSyncAccessHandle();handle.close();}
        catch(error){if(error.name!=='NotSupportedError') throw error; supported=false;}
        finally{await dir.removeEntry(name);}
        postMessage(supported);
      }`,
          ],
          { type: 'text/javascript' },
        ),
      );
      const worker = new Worker(url);
      try {
        return await new Promise((resolve, reject) => {
          const timeout = setTimeout(() => reject(new Error('Worker probe timeout')), 10000);
          worker.onmessage = ({ data }) => {
            clearTimeout(timeout);
            resolve(data);
          };
          worker.onerror = () => {
            clearTimeout(timeout);
            reject(new Error('Worker probe failed'));
          };
          worker.postMessage(true);
        });
      } finally {
        worker.terminate();
        URL.revokeObjectURL(url);
      }
    });
    if (!supportsHandles) {
      assert.equal(engine, 'webkit');
      await assert.rejects(opfs(), /STORAGE_UNAVAILABLE.*Memory edits are temporary/);
      await click('Reset');
      await page.getByRole('combobox', { name: 'Runtime and storage' }).click();
      await page.getByRole('option', { name: /Browser .* Memory/ }).click();
      await click('Initialize');
      await visible('Temporary storage opened.');
      console.log('OPFS BLOCKED by unsupported synchronous handles. Explicit memory recovery PASS');
    } else {
      await opfs();
      await click('Create record');
      await visible('Records (1)');
      const peer = await context.newPage();
      await peer.goto(sdk + '/playground');
      await peer.getByRole('combobox', { name: 'Runtime and storage' }).click();
      await peer.getByRole('option', { name: /Worker/ }).click();
      await peer.getByRole('button', { name: 'Initialize', exact: true }).click();
      await peer
        .getByText(/STORAGE_UNAVAILABLE/)
        .first()
        .waitFor();
      await peer.close();
      console.log('Competing OPFS writer refused PASS');
      await page.reload();
      await opfs();
      await visible('Records (1)');
      await visible('Outbox (1)');
      assert.deepEqual(await page.locator('.sdk-metrics dd').allTextContents(), ['1', '1', '0']);
      console.log('OPFS record and outbox reload PASS');
    }
    for (const theme of ['light', 'dark']) {
      await page.evaluate((t) => localStorage.setItem('synclab-theme', t), theme);
      await page.emulateMedia({ colorScheme: theme });
      for (const path of [
        '',
        '/quick-start',
        '/api',
        '/events',
        '/errors',
        '/examples',
        '/adapters',
        '/readiness',
      ]) {
        await page.goto(sdk + path);
        await page.locator('.sdk-page').waitFor();
        if (!path) {
          await page.getByRole('link', { name: /Readiness report.*12\/12/i }).waitFor();
        }
        if (path === '/readiness') {
          await page.getByRole('heading', { name: 'Supabase verification' }).waitFor();
          assert.match(await page.locator('#hosted').innerText(), /checkpoint 15/);
          const link = page.getByRole('link', { name: /Download report/ });
          const url = await link.getAttribute('href');
          const report = await context.request.get(new URL(url, page.url()).href);
          assert(report.ok());
          assert.match(await report.text(), /12 of 12 scoped engineering checks passed/);
          await page.getByRole('heading', { name: 'Production limits' }).waitFor();
          const results = page.locator('#gates tbody tr');
          await results.first().waitFor();
          assert.equal(await results.count(), 12);
          assert.equal(await results.filter({ hasText: 'PASS' }).count(), 12);
          assert.match(await page.locator('#gates').innerText(), /12 of 12 checks passed/);
        }
        await page.evaluate(() => document.fonts.ready);
        assert.equal(await page.locator('html').getAttribute('data-theme'), theme);
        for (const width of [320, 375, 768, 1024, 1280, 1440, 2560]) {
          await page.setViewportSize({ width, height: 900 });
          await page.evaluate(
            () =>
              new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
          );
          const extra = await page.evaluate(
            () => document.documentElement.scrollWidth - innerWidth,
          );
          assert(extra <= 0, theme + ' ' + path + ' overflow at ' + width);
        }
        console.log(theme, await page.locator('h1').first().innerText(), 'PASS');
      }
    }
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
} finally {
  await new Promise((resolve) => server.httpServer.close(resolve));
  rmSync(profile, { recursive: true, force: true, maxRetries: 4 });
}
