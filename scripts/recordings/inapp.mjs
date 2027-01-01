import { log } from 'node:console';
import { execFileSync } from 'node:child_process';
import { root, launch } from './capture.mjs';
import { ff, cards, meta, base, captions, probe, codec } from './export.mjs';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
const takes = {
  '01': [
    '1798776938859',
    24,
    [
      [0, 'Create a team workspace from the signed-in dashboard.'],
      [5, 'Give Northstar Engineering a dedicated inventory lab.'],
      [12, 'Save the workspace under its own slug.'],
      [19, 'Confirm ownership and the team boundary.'],
      [25, 'Open the project list.'],
      [31, 'Create a project for warehouse and field inventory.'],
      [37, 'Check its scoped URL and description.'],
      [42, 'Save the project and wait for confirmation.'],
      [49, 'Review the new project and its available engineering modules.'],
      [55, 'Reopening the project confirmed the configuration persisted.'],
    ],
    'Workspace northstar-engineering (owner, team) and project distributed-inventory-sync were visible after reloading the project route. Project activity showed project.created.',
  ],
  '03': [
    '1798777064781',
    0,
    [
      [0, 'The inventory project starts with an empty collection list.'],
      [5, 'Name the collection and describe the stock data.'],
      [10, 'Select manual conflict resolution.'],
      [15, 'Save the collection and wait for confirmation.'],
      [23, 'Check that the active collection uses schema v1.'],
      [27, 'The schema viewer reports no custom JSON fields.'],
      [31, 'Switch to the live project and inspect PostgreSQL readiness.'],
      [39, 'Start a direct record push from the actions menu.'],
      [46, 'This workflow sends directly to PostgreSQL. It bypasses the local outbox.'],
      [53, 'Enter SKU-1001 with a starting quantity of 120.'],
      [59, 'Submit once. Wait for the server outcome.'],
      [66, 'The response is retryable. A commit remains unconfirmed.'],
      [72, 'Refresh the receipt ledger before considering another submission.'],
    ],
    'Warehouse Inventory /warehouse-inventory reopened active at v1 with Manual policy. The direct create for SKU-1001 returned retryable. Refresh showed Receipts (0), Operations (0), Change Log (0). No duplicate submission.',
  ],
};
if (fs.existsSync(root + 'raw/accounts.json'))
  Object.assign(takes, JSON.parse(fs.readFileSync(root + 'raw/accounts.json')));
(async () => {
  const b = await launch();
  try {
    for (const id of process.argv.slice(2)) await cards(b, id);
  } finally {
    await b.close();
  }
  for (const id of process.argv.slice(2)) {
    const [ts, start, events, evidence, extra = ''] = takes[id],
      src = 'raw/tab-' + ts + '.webm',
      file = 'final/' + base(id) + '.mp4';
    const input = probe(src);
    const pts = execFileSync(
      path.resolve(
        'test-results/capture-tools/node_modules/@ffprobe-installer/win32-x64/ffprobe.exe',
      ),
      [
        '-v',
        'error',
        '-select_streams',
        'v',
        '-show_entries',
        'packet=pts_time',
        '-of',
        'csv=p=0',
        root + src,
      ],
      { encoding: 'utf8', windowsHide: true },
    )
      .trim()
      .split(/\s+/)
      .map(Number);
    const end = pts.at(-1);
    assert(input.streams[0].width === 1920 && input.streams[0].height <= 1080);
    const png = (s) => [
      '-loop',
      '1',
      '-framerate',
      '30',
      '-t',
      '4',
      '-i',
      'raw/' + id + s + '.png',
    ];
    const norm = 'fps=30,setsar=1,format=yuv420p,setpts=PTS-STARTPTS';
    ff(
      ...png('-in'),
      '-i',
      src,
      ...png('-out'),
      '-filter_complex_threads',
      '2',
      '-filter_complex',
      '[0:v]' +
        norm +
        '[a];[1:v]trim=start=' +
        start +
        ',drawbox=x=1810:y=0:w=110:h=51:color=0x09090b:t=fill,' +
        extra +
        'pad=1920:1080:0:(oh-ih)/2:color=0x09090b,' +
        norm +
        '[b];[2:v]' +
        norm +
        '[c];[a][b][c]concat=n=3:v=1:a=0[v]',
      '-map',
      '[v]',
      ...codec,
      file,
    );
    const out = probe(file),
      d = +out.format.duration;
    const cues = [
      { time: 0, caption: meta[id][2] },
      ...events.filter(([t]) => t < d - 9).map(([t, c]) => ({ time: t + 4, caption: c })),
      { time: d - 4, caption: meta[id][4] },
    ];
    captions(id, cues, d);
    ff(
      '-ss',
      String(id === '01' ? d - 7 : id === '03' ? 34 : d * 0.6),
      '-i',
      file,
      '-frames:v',
      '1',
      '-vf',
      'scale=1280:720:flags=lanczos',
      'thumbnails/' + base(id) + '.png',
    );
    fs.writeFileSync(
      root + 'raw/' + id + '.json',
      JSON.stringify({
        date: new Date(+ts - end * 1000),
        browser: 'In-app Chromium',
        events: cues,
      }),
    );
    fs.writeFileSync(root + 'evidence/' + id + '-end.txt', evidence);
    fs.writeFileSync(
      root + 'evidence/' + id + '-media.json',
      JSON.stringify(
        { input, out, start, end, sourceFrames: pts.length, averageFps: pts.length / end },
        null,
        2,
      ),
    );
    log(id, d);
  }
})();
