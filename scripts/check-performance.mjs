import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const DIST_ASSETS = path.resolve('apps/web/dist/assets');
const ENTRY_GZ_BUDGET_BYTES = 220 * 1024; // 220 kB gzipped initial entry chunk target.

if (!fs.existsSync(DIST_ASSETS)) {
  console.error('Performance check FAILED: apps/web/dist/assets missing. Run build first.');
  process.exit(1);
}

const files = fs
  .readdirSync(DIST_ASSETS)
  .filter((f) => /\.(js|css|wasm)$/.test(f))
  .sort();

let totalRaw = 0;
let totalGz = 0;
const entries = [];

for (const file of files) {
  const buf = fs.readFileSync(path.join(DIST_ASSETS, file));
  const gz = zlib.gzipSync(buf).length;
  totalRaw += buf.length;
  totalGz += gz;
  entries.push({ file, raw: buf.length, gz });
}

entries.sort((a, b) => b.raw - a.raw);
const mainEntry = entries.find((e) => /^index-.*\.js$/.test(e.file));

if (!mainEntry) {
  console.error('Performance check FAILED: initial index-*.js chunk not found.');
  process.exit(1);
}

const errors = [];
if (mainEntry.gz > ENTRY_GZ_BUDGET_BYTES) {
  errors.push(
    `Initial entry chunk ${mainEntry.file} (${(mainEntry.gz / 1024).toFixed(2)} kB gz) exceeds budget (${(ENTRY_GZ_BUDGET_BYTES / 1024).toFixed(0)} kB gz).`,
  );
}

console.log(
  `Bundle manifest: ${files.length} assets, total raw ${(totalRaw / 1024).toFixed(2)} kB, total gz ${(totalGz / 1024).toFixed(2)} kB.`,
);
console.log(
  `Initial entry: ${mainEntry.file} raw ${(mainEntry.raw / 1024).toFixed(2)} kB, gz ${(mainEntry.gz / 1024).toFixed(2)} kB.`,
);
console.log('Top 6 chunks:');
for (const e of entries.slice(0, 6)) {
  console.log(
    `  - ${e.file}: raw ${(e.raw / 1024).toFixed(2)} kB | gz ${(e.gz / 1024).toFixed(2)} kB`,
  );
}

if (errors.length > 0) {
  console.error(`Performance check FAILED (${errors.length} error(s)):`);
  for (const err of errors) console.error(`  - ${err}`);
  process.exit(1);
}

console.log('Performance check PASSED (0 errors).');
