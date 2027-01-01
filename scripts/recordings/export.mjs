import { log, error } from 'node:console';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { launch, viewport, root } from './capture.mjs';
import meta from './catalog.mjs';
const binary = (n) =>
  path.resolve(
    'test-results/capture-tools/node_modules/@' + n + '-installer/win32-x64/' + n + '.exe',
  );
const exec = (n, args) =>
  execFileSync(binary(n), args, { cwd: root, encoding: 'utf8', windowsHide: true, maxBuffer: 2e7 });
const ff = (...args) => exec('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args]);
const probe = (file) =>
  JSON.parse(
    exec('ffprobe', [
      '-v',
      'error',
      '-show_entries',
      'stream=width,height,codec_name,pix_fmt,r_frame_rate:format=duration,size',
      '-of',
      'json',
      file,
    ]),
  );
const base = (id) => id + '-' + meta[id][0];
const time = (t) => new Date(Math.round(t * 1000)).toISOString().slice(11, 23);
const font = (prefix) => {
  const folder = 'test-results/web-preview/assets/';
  return (
    'data:font/woff2;base64,' +
    fs
      .readFileSync(
        folder +
          fs
            .readdirSync(folder)
            .find((n) => n.startsWith(prefix + '-latin-wght') && n.endsWith('.woff2')),
      )
      .toString('base64')
  );
};
const logo =
  'data:image/svg+xml;base64,' + fs.readFileSync('apps/web/public/icon.svg').toString('base64');
const group = (id) =>
  id === '00'
    ? 'Project showcase'
    : ['S2', 'S3'].includes(id)
      ? 'Supplement  /  Algorithms'
      : id === 'S1'
        ? 'Supplement  /  Recovery'
        : id === 'M1'
          ? 'Supplement  /  Mobile'
          : +id <= 6
            ? 'Platform & foundation'
            : +id <= 11
              ? 'Synchronization engineering'
              : +id <= 16
                ? 'Distributed systems & reliability'
                : 'Collaboration & governance';
async function cards(b, id) {
  const page = await b.newPage({ viewport });
  const [, title, question, scope, result] = meta[id];
  for (const end of [false, true]) {
    const head = end ? result : title;
    await page.setContent(
      '<style>@font-face{font-family:Inter;src:url(' +
        font('inter') +
        ')}@font-face{font-family:Mono;src:url(' +
        font('jetbrains-mono') +
        ')}*{box-sizing:border-box}body{margin:0;background:#09090b;color:#fafafa;padding:100px 145px;font:400 34px Inter}header,footer{display:flex;align-items:center;gap:19px}header{font:bold 44px Inter;letter-spacing:-2px}img{width:70px}small{margin-left:auto;color:#a1a1aa;font:26px Mono;letter-spacing:0}main{height:710px;display:flex;flex-direction:column;justify-content:center}aside{font:27px Mono;color:#a1a1aa}h1{font:700 ' +
        (end ? '72' : '98') +
        'px/1.12 Inter;letter-spacing:-3px;max-width:1550px;margin:32px 0}p{color:#d4d4d8;font:400 40px Inter;margin:0}footer{border-top:2px solid #27272a;padding-top:30px;color:#a1a1aa;font:25px Mono}</style><header><img src="' +
        logo +
        '">SyncLab.<small>' +
        group(id) +
        '</small></header><main><aside>' +
        (end ? 'OBSERVATION' : id === '00' ? 'ENGINEERING SHOWCASE' : 'CASE STUDY  /  ' + id) +
        '</aside><h1>' +
        head +
        '</h1><p>' +
        (end ? '' : question) +
        '</p></main><footer>' +
        scope +
        '<small>SyncLab  /  0.1.0-alpha.1</small></footer>',
    );
    await page.evaluate(() => globalThis.document.fonts.ready);
    await page.screenshot({ path: root + 'raw/' + id + (end ? '-out' : '-in') + '.png' });
  }
  if (id === 'M1') {
    await page.setContent(
      '<style>@font-face{font-family:Inter;src:url(' +
        font('inter') +
        ')}body{background:#09090b;color:white;font:400 32px Inter;margin:0;padding:300px 0 0 170px}img{width:90px}h1{font:700 72px/1.1 Inter;letter-spacing:-3px}p{color:#a1a1aa;line-height:1.5}</style><img src="' +
        logo +
        '"><h1>Two devices,<br>one inventory</h1><p>Mobile viewport &nbsp; / &nbsp; 480 × 960<br>SyncLab guided model</p>',
    );
    await page.evaluate(() => globalThis.document.fonts.ready);
    await page.screenshot({ path: root + 'raw/M1-back.png' });
  }
  await page.close();
}
function captions(id, cues, duration) {
  const vtt =
    'WEBVTT\n\n' +
    cues
      .map(
        ({ time: t, caption }, i) =>
          time(t) +
          ' --> ' +
          time(Math.min(t + 7, (cues[i + 1]?.time ?? duration) - 0.04)) +
          '\n' +
          caption +
          '\n',
      )
      .join('\n');
  fs.writeFileSync(root + 'captions/' + base(id) + '.vtt', vtt);
  fs.writeFileSync(root + 'raw/' + id + '-cues.json', JSON.stringify(cues));
}
const codec = [
  '-c:v',
  'libx264',
  '-threads',
  '5',
  '-preset',
  'ultrafast',
  '-crf',
  '16',
  '-pix_fmt',
  'yuv420p',
  '-g',
  '60',
  '-r',
  '30',
  '-movflags',
  '+faststart',
];
function render(id) {
  const raw = 'raw/' + id,
    file = 'final/' + base(id) + '.mp4';
  const { events, offset, duration } = JSON.parse(fs.readFileSync(root + raw + '.json'));
  const input = probe(raw + '.webm');
  assert.equal(input.streams[0].width, id === 'M1' ? 480 : 1920);
  const head = 4,
    tail = 4;
  // Trim only the reading holds before the first action and after the last result.
  const limit = [1, 2, 3, 5, 10, 15, 18, 19, 20].includes(+id) ? 90 : 120;
  const trim = Math.min(
    Math.max(0, duration + head + tail - limit),
    Math.max(0, events[1].time - 2.4),
    3.5,
  );
  const length = Math.max(
    events.at(-1).time + 3 - trim,
    Math.min(duration - trim, limit - head - tail),
  );
  const start = Math.max(0, +input.format.duration - duration + trim - 0.18);
  const png = (s) => ['-loop', '1', '-framerate', '30', '-t', '4', '-i', raw + s + '.png'];
  const parts = ['[0:v]', '[1:v]', '[2:v]']
    .map((v, i) => v + 'fps=30,setsar=1,format=yuv420p,setpts=PTS-STARTPTS[v' + i + ']')
    .join(';');
  const mobile = id === 'M1';
  ff(
    ...png('-in'),
    '-ss',
    start.toFixed(3),
    '-threads',
    '3',
    '-t',
    length.toFixed(3),
    '-i',
    raw + '.webm',
    ...png('-out'),
    ...(mobile ? ['-loop', '1', '-framerate', '30', '-i', 'raw/M1-back.png'] : []),
    '-filter_complex_threads',
    '2',
    '-filter_complex',
    parts +
      (mobile
        ? ';[3:v][v1]overlay=1240:60:shortest=1[m];[v0][m][v2]concat=n=3:v=1:a=0[out]'
        : ';[v0][v1][v2]concat=n=3:v=1:a=0[out]'),
    '-map',
    '[out]',
    ...codec,
    file,
  );
  const out = probe(file),
    seconds = +out.format.duration;
  assert(Math.abs(seconds - length - head - tail) < 1);
  captions(
    id,
    [
      { time: 0, caption: meta[id][1] + ' — ' + meta[id][2] },
      ...events.map((e) => ({ ...e, time: head + Math.max(0, e.time - trim) })),
      { time: seconds - tail, caption: meta[id][4] },
    ],
    seconds,
  );
  const positions = {
    '04': 13,
    '05': 47,
    '06': 23,
    '07': 59,
    '08': 40,
    '09': 48,
    10: 60,
    11: 68,
    12: 43,
    13: 78,
    14: 42,
    15: 44,
    16: 63,
    20: 23,
  };
  ff(
    '-ss',
    String(positions[id] || seconds * 0.65),
    '-i',
    file,
    '-frames:v',
    '1',
    '-vf',
    'scale=1280:720:flags=lanczos',
    'thumbnails/' + base(id) + '.png',
  );
  fs.writeFileSync(
    root + 'evidence/' + id + '-media.json',
    JSON.stringify({ input, out, start, length, offset }, null, 2),
  );
  log(id, seconds, out.format.size);
}
export { font, logo, probe, ff, base, meta, captions, cards, group, codec };
if (import.meta.main)
  (async () => {
    const ids = process.argv.slice(2);
    const b = await launch();
    try {
      for (const id of ids) await cards(b, id);
    } finally {
      await b.close();
    }
    for (const id of ids) {
      try {
        render(id);
      } catch (e) {
        error(id, e.message.slice(0, 250));
        process.exitCode = 1;
      }
    }
  })();
