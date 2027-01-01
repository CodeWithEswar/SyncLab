import { log } from 'node:console';
import fs from 'node:fs';
import { probe, ff, base, captions, cards, font, codec } from './export.mjs';
import { root, launch } from './capture.mjs';
const cuts = [
  [
    '05',
    12,
    25,
    'Replicas',
    'SyncLab models independent devices. Each replica gets its own identity.',
  ],
  [
    '15',
    36,
    18,
    'Topology',
    'Isolate the desktop. Its transport gate changes while the runtime stays active.',
  ],
  [
    '04',
    5,
    20,
    'Local storage',
    'A worker opens SQLite on OPFS and reports the applied migrations.',
  ],
  [
    '06',
    4,
    21,
    'Inventory',
    'Two sales consume 30 units. The inventory projection matches the movements.',
  ],
  [
    '07',
    16,
    20,
    'Outbox',
    'An update depends on its parent create. Inspect the in-memory dependency graph.',
  ],
  [
    '07',
    47,
    17,
    'Lease audit',
    'The summary says one claim. The fencing lease lists two operations.',
  ],
  [
    '08',
    22,
    29,
    'Push',
    'A simulated push turns a pending write into a receipt and a change sequence.',
  ],
  ['08', 60, 22, 'Pull', 'The pull cursor follows the simulated ledger’s high-water mark.'],
  [
    '09',
    42,
    24,
    'Disconnection',
    'A tablet accepts another record while its transport is isolated.',
  ],
  ['09', 68, 20, 'Reload', 'A separate IndexedDB checkpoint restores the pending operation.'],
  [
    '09',
    93,
    21,
    'Recovery',
    'Restart the runtime. The second receipt arrives and the pending count falls to zero.',
  ],
  [
    '11',
    19,
    20,
    'Response loss',
    'The server commits, but the client loses the response. The outcome is unknown.',
  ],
  [
    '11',
    65,
    23,
    'Idempotency',
    'Replay the original identity. Two deliveries leave just one change.',
  ],
  [
    '12',
    18,
    24,
    'Conflicts',
    'Two edits overlap. A delta merge proposes 70 units without committing a write.',
  ],
  [
    '12',
    73,
    21,
    'Revision guard',
    'In a task preview, revision 13 invalidates the draft based on revision 12.',
  ],
  [
    '13',
    33,
    22,
    'Chaos',
    'Seed 2027 drives a deterministic partition and duplicate-delivery experiment.',
  ],
  [
    '13',
    58,
    20,
    'Assertions',
    'The simulated run passes its stock, loss, duplication and convergence checks.',
  ],
  [
    '14',
    26,
    24,
    'Merkle comparison',
    'A change to record three breaks the match at checkpoint 125.',
  ],
  [
    '14',
    60,
    25,
    'Verification',
    'Restore the equivalent lab snapshot. The roots agree at the compared boundary.',
  ],
  [
    '16',
    53,
    30,
    'Benchmarks',
    'Compare measured G-Counter merges at two sizes using nine samples each.',
  ],
  [
    '20',
    12,
    20,
    'Monitoring',
    'The status page reports API latency and database readiness separately.',
  ],
];
async function main() {
  const b = await launch();
  try {
    await cards(b, '00');
    const p = await b.newPage({ viewport: { width: 1920, height: 108 } });
    for (const [i, [id, , , label, line]] of cuts.entries()) {
      await p.setContent(
        '<style>@font-face{font-family:Inter;src:url(' +
          font('inter') +
          ')}*{box-sizing:border-box}body{display:flex;align-items:center;background:#18181b;color:#fafafa;margin:0;padding:0 52px;height:108px;font:400 28px Inter;border-top:2px solid #27272a}strong{font-weight:700;width:365px;letter-spacing:-.6px}span{border-left:2px solid #52525b;padding-left:32px}</style><strong>' +
          id +
          '  /  ' +
          label +
          '</strong><span>' +
          line +
          '</span>',
      );
      await p.evaluate(() => globalThis.document.fonts.ready);
      await p.screenshot({ path: root + 'raw/strip' + i + '.png' });
    }
  } finally {
    await b.close();
  }
  let index = 0,
    files = [],
    total = 0,
    cues = [
      {
        time: 0,
        caption:
          'SyncLab — an offline-first synchronization engine and distributed systems laboratory.',
      },
    ];
  function part(args) {
    const file = 'cut' + index++ + '.mp4';
    if (!fs.existsSync(root + 'raw/' + file)) ff(...args, ...codec, 'raw/' + file);
    files.push("file '" + file + "'");
    total += +probe('raw/' + file).format.duration;
  }
  const card = (s) =>
    part(['-loop', '1', '-framerate', '30', '-t', '4', '-i', 'raw/00-' + s + '.png']);
  card('in');
  for (const [i, [id, start, duration, , line]] of cuts.entries()) {
    const raw = 'raw/' + id + '.webm';
    const src = JSON.parse(fs.readFileSync(root + 'raw/' + id + '.json'));
    const offset = +probe(raw).format.duration - src.duration;
    cues.push({ time: total, caption: line });
    for (const e of src.events.filter((e) => e.time - start > 7 && e.time - start < duration - 2))
      cues.push({ time: total + e.time - start, caption: e.caption });
    part([
      '-ss',
      (offset + start).toFixed(3),
      '-threads',
      '2',
      '-i',
      raw,
      '-i',
      'raw/strip' + i + '.png',
      '-filter_complex_threads',
      '2',
      '-filter_complex',
      '[0:v]fps=30,scale=1728:972:flags=bicubic,pad=1920:1080:96:0:color=0x09090b,setsar=1[ui];[ui][1:v]overlay=0:972:repeatlast=1[fr]',
      '-map',
      '[fr]',
      '-t',
      String(duration),
    ]);
    log(id, total);
  }
  cues.push({
    time: total,
    caption:
      'The tablet recovered its write. Replays kept one effect. Matching snapshots shared a root.',
  });
  card('out');
  fs.writeFileSync(root + 'raw/cuts.txt', files.join('\n'));
  const out = 'final/' + base('00') + '.mp4';
  ff(
    '-f',
    'concat',
    '-safe',
    '0',
    '-i',
    'raw/cuts.txt',
    '-c',
    'copy',
    '-movflags',
    '+faststart',
    out,
  );
  const result = probe(out);
  captions('00', cues, +result.format.duration);
  ff(
    '-ss',
    '34',
    '-i',
    out,
    '-vf',
    'scale=1280:720',
    '-frames:v',
    '1',
    'thumbnails/' + base('00') + '.png',
  );
  fs.writeFileSync(root + 'evidence/00-media.json', JSON.stringify({ cuts, out: result }, null, 2));
}
main();
