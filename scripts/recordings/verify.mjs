import { log, error } from 'node:console';
import { root } from './capture.mjs';
import { base, ff, probe, meta } from './export.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
const read = (f) => fs.readFileSync(root + f, 'utf8');
function verify(id) {
  const slug = base(id),
    file = 'final/' + slug + '.mp4';
  const stats = probe(file),
    s = stats.streams[0],
    d = Number(stats.format.duration);
  assert(
    s.width === 1920 &&
      s.height === 1080 &&
      s.pix_fmt === 'yuv420p' &&
      s.r_frame_rate === '30/1' &&
      s.codec_name === 'h264',
  );
  assert(d > 55 && +stats.format.size > 100000);
  if (id === '00') assert(d >= 300 && d <= 480);
  const data = fs.readFileSync(root + file);
  assert(data.indexOf('moov') > 0 && data.indexOf('moov') < data.indexOf('mdat'));
  const png = probe('thumbnails/' + slug + '.png').streams[0];
  assert(png.width === 1280 && png.height === 720);
  const cues = JSON.parse(read('raw/' + id + '-cues.json')),
    vtt = read('captions/' + slug + '.vtt');
  assert(vtt.startsWith('WEBVTT') && cues.length > 5);
  for (const [i, c] of cues.entries()) {
    assert(
      c.time >= 0 && c.time < d && (!i || c.time > cues[i - 1].time) && vtt.includes(c.caption),
    );
  }
  const evidence = fs
    .readdirSync(root + 'evidence')
    .filter((n) => n.startsWith(id + '-') && n.endsWith('.txt'));
  for (const n of evidence)
    assert(
      !/eyJ[A-Za-z0-9_-]{20}|postgres(?:ql)?:\/\/|[\w.+-]+@[\w.-]+\.[a-z]{2,}|sb_secret_/i.test(
        read('evidence/' + n),
      ),
    );
  // Decode every frame, fail on bitstream errors and flag sustained black output.
  const decodeLog = execFileSync(
    path.resolve('test-results/capture-tools/node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe'),
    [
      '-hide_banner',
      '-v',
      'error',
      '-xerror',
      '-threads',
      '3',
      '-i',
      file,
      '-vf',
      'blackdetect=d=0.6:pic_th=0.999:pix_th=0.01,metadata=mode=print:file=-',
      '-an',
      '-f',
      'null',
      '-',
    ],
    { cwd: root, windowsHide: true, encoding: 'utf8' },
  );
  assert(!decodeLog.includes('black_start'), decodeLog.slice(0, 100));
  ff(
    '-threads',
    '2',
    '-i',
    file,
    '-vf',
    'fps=' + (6 / d).toFixed(8) + ',scale=480:270,tile=2x3',
    '-frames:v',
    '1',
    '-q:v',
    '2',
    'review/' + id + '.jpg',
  );
  const record = {
    ...stats,
    faststart: true,
    decoded: true,
    blackSegments: 0,
    subtitleCues: cues.length,
    thumbnail: [png.width, png.height],
    evidence,
  };
  fs.writeFileSync(root + 'evidence/' + id + '-validation.json', JSON.stringify(record, null, 2));
  log(id, d);
}
(async () => {
  const todo = new Set(process.argv.length > 2 ? process.argv.slice(2) : Object.keys(meta));
  const until = Date.now() + 20 * 60 * 1000;
  while (todo.size && Date.now() < until) {
    let found = false;
    for (const id of todo) {
      if (!fs.existsSync(root + 'evidence/' + id + '-media.json')) continue;
      found = true;
      todo.delete(id);
      try {
        verify(id);
      } catch (e) {
        error(id, e.message.slice(0, 250));
        process.exitCode = 1;
      }
    }
    if (!found) await new Promise((r) => setTimeout(r, 4000));
  }
  if (todo.size) throw Error('Missing exports: ' + [...todo].join(','));
})();
