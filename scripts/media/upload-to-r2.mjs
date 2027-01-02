#!/usr/bin/env node
/**
 * Uploads validated SyncLab Case Studies media to a Cloudflare R2 bucket via the
 * official `cf` CLI (`cf r2 objects put`). Preserves the exact relative paths
 * referenced by `case-studies-manifest.generated.ts`.
 *
 * Only uploads web-served deliverables:
 *   - production/<slug>/output/final.mp4
 *   - production/<slug>/output/thumbnail.webp
 *   - production/<slug>/transcript/captions.vtt
 *   - production/<slug>/transcript/captions.srt
 *   - production/<slug>/transcript/narration.txt
 *   - production/<slug>/metadata/validation.json
 *   - evidence/*
 *
 * Usage:
 *   node scripts/media/upload-to-r2.mjs --bucket synclab-case-studies --dry-run
 *   node scripts/media/upload-to-r2.mjs --bucket synclab-case-studies --setup --origin https://your-app.vercel.app
 *   node scripts/media/upload-to-r2.mjs --bucket synclab-case-studies
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SOURCE_ROOT = path.join(ROOT, 'test-results', 'case-studies');
const PROD_MANIFEST_PATH = path.join(SOURCE_ROOT, 'production', 'manifest.json');
const SOURCE_MANIFEST_PATH = path.join(SOURCE_ROOT, 'manifest.json');

const CONTENT_TYPES = {
  '.mp4': 'video/mp4',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.vtt': 'text/vtt; charset=utf-8',
  '.srt': 'application/x-subrip; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

function parseArgs(argv) {
  const opts = {
    bucket: 'synclab-case-studies',
    dryRun: false,
    setup: false,
    origins: ['*'],
    profile: '',
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--bucket' && argv[i + 1]) opts.bucket = argv[++i];
    else if (arg === '--profile' && argv[i + 1]) opts.profile = argv[++i];
    else if (arg === '--dry-run') opts.dryRun = true;
    else if (arg === '--setup') opts.setup = true;
    else if (arg === '--origin' && argv[i + 1]) {
      if (opts.origins.length === 1 && opts.origins[0] === '*') opts.origins = [];
      opts.origins.push(argv[++i]);
    }
  }
  return opts;
}

function runCf(args, profile = '') {
  const fullArgs = profile ? [...args, '--profile', profile] : args;
  if (process.platform === 'win32') {
    const cfJs = path.join(process.env.APPDATA ?? '', 'npm', 'node_modules', 'cf', 'bin', 'cf');
    const cfJsAlt = path.join(
      process.env.APPDATA ?? '',
      'npm',
      'node_modules',
      'cf',
      'dist',
      'cli.js',
    );
    const entry = fs.existsSync(cfJs) ? cfJs : fs.existsSync(cfJsAlt) ? cfJsAlt : null;
    if (entry) {
      const res = spawnSync(process.execPath, [entry, ...fullArgs], {
        cwd: ROOT,
        encoding: 'utf8',
        windowsHide: true,
        maxBuffer: 16 * 1024 * 1024,
      });
      return { status: res.status ?? 1, stdout: res.stdout ?? '', stderr: res.stderr ?? '' };
    }
  }
  const res = spawnSync(process.platform === 'win32' ? 'cf.cmd' : 'cf', fullArgs, {
    cwd: ROOT,
    encoding: 'utf8',
    windowsHide: true,
    shell: process.platform === 'win32',
    maxBuffer: 16 * 1024 * 1024,
  });
  return {
    status: res.status ?? 1,
    stdout: res.stdout ?? '',
    stderr: res.stderr ?? '',
  };
}

function collectFiles() {
  if (!fs.existsSync(PROD_MANIFEST_PATH)) {
    throw new Error(`Missing production manifest: ${PROD_MANIFEST_PATH}`);
  }
  const prod = JSON.parse(fs.readFileSync(PROD_MANIFEST_PATH, 'utf8'));
  const src = fs.existsSync(SOURCE_MANIFEST_PATH)
    ? JSON.parse(fs.readFileSync(SOURCE_MANIFEST_PATH, 'utf8'))
    : { items: [] };

  const relPaths = new Set();
  for (const item of Object.values(prod.items ?? {})) {
    if (item.automatedStatus !== 'PASS') continue;
    for (const key of [
      'finalVideo',
      'enhancedVideo',
      'enhancedValidationJson',
      'thumbnail',
      'captionsVtt',
      'captionsSrt',
      'narrationTxt',
      'validationJson',
    ]) {
      if (typeof item[key] === 'string' && item[key].length > 0) {
        relPaths.add(item[key].replace(/\\/g, '/'));
      }
    }
  }
  for (const item of src.items ?? []) {
    for (const ev of item.evidence ?? []) {
      if (typeof ev === 'string' && ev.length > 0) {
        relPaths.add(ev.replace(/\\/g, '/'));
      }
    }
  }

  const files = [];
  for (const rel of Array.from(relPaths).sort()) {
    const abs = path.join(SOURCE_ROOT, rel);
    if (!fs.existsSync(abs)) {
      console.warn(`[skip missing] ${rel}`);
      continue;
    }
    const stat = fs.statSync(abs);
    if (!stat.isFile()) continue;
    const ext = path.extname(abs).toLowerCase();
    files.push({
      key: rel,
      absPath: abs,
      bytes: stat.size,
      contentType: CONTENT_TYPES[ext] ?? 'application/octet-stream',
    });
  }
  return files;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const files = collectFiles();
  const totalBytes = files.reduce((sum, f) => sum + f.bytes, 0);
  console.log(
    `Prepared ${files.length} files (${(totalBytes / (1024 * 1024)).toFixed(2)} MiB) for R2 bucket "${opts.bucket}".`,
  );

  if (opts.setup) {
    console.log(`[setup] Creating bucket "${opts.bucket}" (idempotent if it already exists)...`);
    if (opts.dryRun) {
      console.log(`  DRY RUN: cf r2 buckets create --name ${opts.bucket}`);
      console.log(`  DRY RUN: cf r2 buckets domains managed replace ${opts.bucket} --enabled true`);
      console.log(`  DRY RUN: cf r2 buckets cors replace ${opts.bucket} --rules ...`);
    } else {
      const createRes = runCf(['r2', 'buckets', 'create', '--name', opts.bucket], opts.profile);
      if (createRes.status !== 0 && !createRes.stderr.toLowerCase().includes('already exists')) {
        throw new Error(`Bucket creation failed: ${createRes.stderr || createRes.stdout}`);
      }
      const managedRes = runCf(
        [
          'r2',
          'buckets',
          'domains',
          'managed',
          'replace',
          opts.bucket,
          '--enabled',
          'true',
          '--force',
        ],
        opts.profile,
      );
      if (managedRes.status !== 0) {
        throw new Error(`Enabling r2.dev domain failed: ${managedRes.stderr || managedRes.stdout}`);
      }
      const rules = JSON.stringify([
        {
          id: 'synclab-case-studies-playback',
          allowed: {
            origins: opts.origins,
            methods: ['GET', 'HEAD'],
            headers: ['Range', 'If-Range'],
          },
          exposeHeaders: ['Accept-Ranges', 'Content-Length', 'Content-Range', 'ETag'],
          maxAgeSeconds: 86400,
        },
      ]);
      const corsRes = runCf(
        ['r2', 'buckets', 'cors', 'replace', opts.bucket, '--rules', rules, '--force'],
        opts.profile,
      );
      if (corsRes.status !== 0) {
        throw new Error(`CORS policy setup failed: ${corsRes.stderr || corsRes.stdout}`);
      }
      const domainInfo = runCf(
        ['r2', 'buckets', 'domains', 'managed', 'get', opts.bucket],
        opts.profile,
      );
      if (domainInfo.status === 0) {
        console.log(`[setup] Managed public domain response:\n${domainInfo.stdout.trim()}`);
      }
    }
  }

  let uploaded = 0;
  let failed = 0;
  for (const file of files) {
    if (opts.dryRun) {
      console.log(
        `  DRY RUN: ${file.key} (${(file.bytes / (1024 * 1024)).toFixed(2)} MiB, ${file.contentType})`,
      );
      uploaded += 1;
      continue;
    }
    process.stdout.write(
      `[upload ${uploaded + failed + 1}/${files.length}] ${file.key} (${(file.bytes / (1024 * 1024)).toFixed(2)} MiB)... `,
    );
    const res = runCf(
      [
        'r2',
        'objects',
        'put',
        file.key,
        '--bucket-name',
        opts.bucket,
        '--file',
        file.absPath,
        '--content-type',
        file.contentType,
      ],
      opts.profile,
    );
    if (res.status === 0) {
      uploaded += 1;
      console.log('OK');
    } else {
      failed += 1;
      console.log('FAIL');
      console.error(`  ${res.stderr || res.stdout}`.trim());
    }
  }

  console.log(`\nDone: ${uploaded} ${opts.dryRun ? 'planned' : 'uploaded'}, ${failed} failed.`);
  if (failed > 0) process.exit(1);
}

main();
