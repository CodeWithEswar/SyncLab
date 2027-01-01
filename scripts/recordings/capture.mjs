import { log, error } from 'node:console';
import fs from 'node:fs';

import assert from 'node:assert/strict';
import { chromium } from '../../test-results/capture-tools/node_modules/playwright-core/index.mjs';
const root = 'test-results/case-studies/',
  origin = 'http://127.0.0.1:4179/';
for (const d of ['raw', 'evidence', 'final', 'captions', 'thumbnails', 'review', 'failed'])
  fs.mkdirSync(root + d, { recursive: true });
const launch = () =>
  chromium.launch({
    executablePath:
      process.env.CHROMIUM_PATH ||
      process.env.LOCALAPPDATA +
        '/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-win64/chrome-headless-shell.exe',
  });
const viewport = { width: 1920, height: 1080 };
function pointer() {
  const c = globalThis.document.createElement('div');
  c.style.cssText =
    'position:fixed;top:-16px;left:-16px;width:32px;height:32px;border-radius:50%;background:#60a5fa44;border:2px solid #60a5fa;box-shadow:0 1px 4px #09090b70;pointer-events:none;z-index:2147483647;display:none';
  const dot = globalThis.document.createElement('div');
  dot.style.cssText =
    'border-radius:50%;background:#2563eb;border:2px solid white;width:13px;height:13px;margin:auto;box-sizing:border-box';
  c.append(dot);
  globalThis.addEventListener(
    'pointermove',
    (e) => {
      if (!c.isConnected) globalThis.document.documentElement.append(c);
      c.style.display = 'flex';
      c.style.transform = 'translate(' + e.clientX + 'px,' + e.clientY + 'px)';
    },
    true,
  );
  globalThis.addEventListener(
    'pointerdown',
    () =>
      c.animate(
        [
          { background: '#2563ebbb', scale: '0.65' },
          { background: '#60a5fa44', scale: '1.35' },
        ],
        { duration: 420 },
      ),
    true,
  );
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function record(b, id, route, run, options = {}) {
  const probe = process.env.PROBE === '1';
  const ctx = await b.newContext({
    viewport,
    colorScheme: 'dark',
    ...options,
    ...(probe ? {} : { recordVideo: { dir: root + 'raw', size: options.viewport || viewport } }),
  });
  await ctx.addInitScript(pointer);
  const p = await ctx.newPage(),
    video = p.video(),
    events = [];
  p.setDefaultTimeout(11500);
  const txt = (s) => p.getByText(s, { exact: true }).filter({ visible: true }).first(),
    role = (r, name) => p.getByRole(r, { name, exact: typeof name === 'string' }).first();
  const main = p.locator('main:visible').last();
  const hold = async (s = 4) => sleep(probe ? 300 : 1000 * s);
  const move = async (l) => {
    await l.waitFor();
    await l.scrollIntoViewIfNeeded();
    const box = await l.boundingBox();
    assert(box);
    await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: probe ? 1 : 22 });
    await sleep(probe ? 30 : 270);
  };
  const click = async (s) => {
    const l = typeof s === 'string' ? txt(s) : s;
    await move(l);
    await l.click({ delay: 90 });
  };
  const fill = async (l, v) => {
    await click(l);
    await l.fill('');
    await l.pressSequentially(v, { delay: probe ? 5 : 78 });
  };
  const go = async (route) => {
    await p.goto(origin + route);
    await main.getByRole('heading').first().waitFor();
    await p.evaluate(() => globalThis.document.fonts.ready);
    await sleep(550);
  };
  const start = Date.now();
  let zero,
    success = false;
  const mark = (caption) => events.push({ time: (Date.now() - zero) / 1000, caption });
  const see = async (s) => {
    await (typeof s === 'string' ? txt(s) : s).waitFor();
  };
  const check = async (re) => {
    await p.waitForFunction(
      (pattern) => new RegExp(pattern, 'i').test(globalThis.document.body.innerText),
      re.source,
    );
    events.at(-1).check = re.source;
  };
  const inspect = async (label = 'state') => {
    let body = (await p.locator('body').innerText())
      .replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi, '[email]')
      .replace(/\/invite\/\S+/g, '[redacted]');
    assert(!/eyJ[A-Za-z0-9_-]{25}/.test(body));
    fs.writeFileSync(
      root + 'review/' + id + '-' + label + '.txt',
      body + '\n' + (await p.locator('body').ariaSnapshot()),
    );
  };
  const shot = async (label) => {
    await sleep(300);
    const body = await main.innerText();
    assert(!/eyJ[A-Za-z0-9_-]{25}|[\w.+-]+@[\w.-]+\.[a-z]{2,}/i.test(body));
    fs.writeFileSync(
      root + (probe ? 'review/probe-' : 'evidence/') + id + '-' + label + '.txt',
      body,
    );
  };
  try {
    if (!options.storageState && !route.startsWith('http')) {
      await p.goto(origin + 'auth/sign-in');
      await role('button', 'Continue as guest').click();
      await p.waitForURL('**/overview');
    }
    if (route.startsWith('http')) {
      await p.goto(route);
      await main.getByRole('heading').first().waitFor();
    } else await go(route);
    zero = Date.now();
    await run({
      p,
      ctx,
      hold,
      go,
      click,
      move,
      fill,
      txt,
      role,
      see,
      main,
      mark,
      check,
      inspect,
      shot,
      sleep,
    });
    const duration = (Date.now() - zero) / 1000;
    if (!probe)
      fs.writeFileSync(
        root + 'raw/' + id + '.json',
        JSON.stringify(
          {
            date: new Date(start),
            browser: b.version(),
            offset: (zero - start) / 1000,
            duration,
            events,
          },
          null,
          2,
        ),
      );
    log(id, 'ok', duration);
    success = true;
  } catch (e) {
    error(id, e.message.slice(0, 390));
    await inspect('failed');
    process.exitCode = 1;
  } finally {
    await ctx.close();
    if (video) {
      await video.saveAs(root + (success ? 'raw/' : 'failed/') + id + '.webm');
      await video.delete();
    }
  }
}
export { record, launch, root, viewport, origin };
if (import.meta.main)
  (async () => {
    const b = await launch();
    try {
      await record(
        b,
        'pilot',
        'devices',
        async ({ mark, hold, click, role, fill, p, check, inspect }) => {
          mark('Register a desktop replica.');
          await hold(1);
          await click('Register device');
          await fill(role('textbox', 'Device name'), 'Warehouse Desktop');
          await hold(1);
          await click(p.getByRole('dialog').getByRole('button', { name: 'Register device' }));
          await check(/Warehouse Desktop/);
          await hold(2);
          await inspect();
        },
      );
    } finally {
      await b.close();
    }
  })();
