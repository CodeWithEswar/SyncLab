import { chromium } from '../test-results/capture-tools/node_modules/playwright-core/index.mjs';
import { strict as assert } from 'node:assert';
import fs from 'node:fs';
const browser = await chromium.launch({
  executablePath:
    process.env.CHROMIUM_PATH ||
    (process.platform === 'win32'
      ? process.env.LOCALAPPDATA +
        '/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-win64/chrome-headless-shell.exe'
      : undefined),
});
const page = await browser.newPage({
  viewport: { width: 1920, height: 930 },
  reducedMotion: 'reduce',
  permissions: ['clipboard-read', 'clipboard-write'],
});
const base = (process.env.DESIGN_ORIGIN ?? 'http://127.0.0.1:5196') + '/dev/design-system';
const errors = [],
  writes = [],
  dir = 'test-results/design/';
fs.mkdirSync(dir, { recursive: true });
page.on('pageerror', (e) => errors.push(e.message));
page.on('request', (req) => {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method())) writes.push(req.method());
});
const role = (role, name) => page.getByRole(role, { name, exact: true });
const capture = (name) => page.screenshot({ path: dir + name + '.png' });
const article = page.locator('.docs-main article');
async function go(id) {
  await page.evaluate(
    (to) => {
      window.history.pushState({}, '', to);
      window.dispatchEvent(new PopStateEvent('popstate'));
    },
    base + '/' + id,
  );
  await page
    .locator('.docs-sidebar a[aria-current="page"][href$="/' + id + '"]')
    .waitFor({ state: 'attached' });
  await article.locator('h1').first().waitFor();
  await page.locator('.docs-main').evaluate((el) => {
    el.scrollTop = 0;
  });
}
async function check(label) {
  const overflow = await page.evaluate(() =>
    ['html', '#main-content', '.docs-shell', '.docs-main', '.docs-article', '.docs-example'].filter(
      (s) => {
        const el = document.querySelector(s);
        return el && el.scrollWidth > el.clientWidth + 2;
      },
    ),
  );
  if (overflow.length) errors.push([label, overflow]);
}
try {
  await page.goto(base, { timeout: 90000 });
  await role('heading', 'Design System').waitFor({ timeout: 90000 });
  page.setDefaultTimeout(25000);
  assert.equal(await page.locator('#main-content').count(), 0);
  await capture('introduction');
  if (process.argv.includes('--all')) {
    for (const file of fs.readdirSync('apps/web/src/dev/design-system/examples')) {
      if (!file.endsWith('.tsx')) continue;
      const id = file.slice(0, -4);
      await go(id);
      await page.locator('.preview-content').waitFor({ state: 'attached' });
      await check(id);
    }
    await page.goto(new URL('/docs', base).href);
    await role('heading', 'Introduction').waitFor();
    const sidebar = page.locator('.docs-sidebar');
    await sidebar.getByRole('button', { name: 'Algorithm Academy' }).click();
    await sidebar.getByRole('link', { name: 'Lamport logical clocks' }).click();
    await role('heading', 'Lamport logical clocks').waitFor();
    await page.goto(base);
    await role('heading', 'Design System').waitFor();
  }
  await page.keyboard.press('Control+k');
  const lookup = role('combobox', 'Search documentation');
  await lookup.fill('Button');
  await lookup.press('Enter');
  await role('button', 'Save draft').waitFor();
  await role('switch', 'Loading').click();
  assert.equal(await role('button', 'Save draft').getAttribute('aria-busy'), 'true');
  await capture('loading');
  await role('button', 'Reset').click();
  await role('switch', 'Disabled').click();
  assert.equal(await role('button', 'Save draft').isDisabled(), true);
  await capture('disabled');
  await role('button', 'Reset').click();
  await role('tab', 'Code').click();
  await article
    .getByText(/CurrentExample/)
    .first()
    .waitFor();
  await check('code');
  await role('tab', 'Preview').click();
  await page.locator('.docs-toc').getByRole('button', { name: 'Props', exact: true }).click();
  await page.waitForURL('**/button#props');
  await page.waitForFunction(() => document.querySelector('.docs-main').scrollTop > 100);
  await capture('props');
  await role('button', 'Collapse documentation sidebar').click();
  await page.waitForTimeout(300);
  await check('collapsed');
  await role('button', 'Expand documentation sidebar').click();
  await page.waitForTimeout(300);
  for (const theme of ['dark', 'light']) {
    if (theme === 'light') {
      await page.evaluate(() => localStorage.setItem('synclab-theme', 'light'));
      await page.goto(base + '/button');
      await role('heading', 'Button').waitFor();
    }
    assert.equal(await page.locator('html').getAttribute('data-theme'), theme);
    for (const id of ['button', 'colors', 'typography', 'bar-chart', 'dialog', 'data-table']) {
      await go(id);
      if (id === 'colors') {
        await role('button', 'Copy Light --background #ffffff').waitFor();
        await article.locator('#semantic-palette').scrollIntoViewIfNeeded();
      } else if (id !== 'typography') await page.locator('.preview-content').waitFor();
      for (const width of [320, 360, 375, 390, 414, 430, 768, 1024, 1280, 1440, 1920, 2560]) {
        await page.setViewportSize({ width, height: width < 768 ? 760 : 930 });
        await page.waitForTimeout(100);
        await check(theme + id + width);
        if (
          [320, 1440, 1920].includes(width) &&
          ['button', 'colors', 'typography', 'bar-chart'].includes(id)
        )
          await capture(theme + '-' + id + '-' + width);
        if (id === 'dialog' && [320, 1920].includes(width)) {
          await role('button', 'Inspect record').click();
          await role('button', 'Done').waitFor();
          await capture(theme + '-dialog-' + width);
          await page.keyboard.press('Escape');
          await role('button', 'Done').waitFor({ state: 'hidden' });
        }
      }
      console.log(theme, id, errors.length);
    }
  }
  await page.setViewportSize({ width: 360, height: 760 });
  await role('button', 'Open documentation navigation').click();
  await page.getByRole('dialog').getByRole('link', { name: 'Colors', exact: true }).click();
  await role('button', 'Copy Light --background #ffffff').click();
  await page.getByText('Copied', { exact: true }).waitFor();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), '#ffffff');
  await role('button', 'On this page').click();
  await page
    .getByRole('navigation', { name: 'Table of contents' })
    .getByRole('button', { name: 'Semantic palette' })
    .click();
  await page.waitForURL('**/colors#semantic-palette');
  await go('input');
  await role('switch', 'Invalid').click();
  await capture('light-input-error');
  await go('canvas');
  await page.locator('.preview-content [aria-label="Topology canvas"]').waitFor();
  await capture('canvas');
  console.log('Results', JSON.stringify({ errors, writes }));
  assert.deepEqual(errors, []);
  assert.deepEqual(writes, []);
} catch (error) {
  await capture('failure');
  console.log(page.url(), JSON.stringify({ errors, writes }));
  throw error;
} finally {
  await browser.close();
}
