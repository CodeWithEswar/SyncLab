#!/usr/bin/env node
/**
 * SyncLab Automated Video Motion Effects & Product-Demo Rendering Pipeline.
 *
 * Preserves original silent recordings (`final/*.mp4`) and original narrated
 * exports (`production/<slug>/output/final.mp4`) untouched.
 * Writes enhanced exports under:
 *   test-results/case-studies/production/<slug>/output/final-enhanced.mp4
 *   test-results/case-studies/production/<slug>/previews/effects-preview.mp4
 *   test-results/case-studies/production/<slug>/editing/*.json
 *   test-results/case-studies/production/<slug>/metadata/enhanced-validation.json
 *
 * Usage:
 *   node scripts/media/enhance-case-studies.mjs --case offline-first-recovery
 *   node scripts/media/enhance-case-studies.mjs --preview-only --case offline-first-recovery
 *   node scripts/media/enhance-case-studies.mjs --all [--force]
 */

import { execFileSync, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SOURCE_ROOT = path.join(ROOT, 'test-results', 'case-studies');
const RAW_ROOT = path.join(SOURCE_ROOT, 'raw');
const PRODUCTION_ROOT = path.join(SOURCE_ROOT, 'production');
const PROD_MANIFEST_PATH = path.join(PRODUCTION_ROOT, 'manifest.json');
const ENHANCE_SCRIPT = path.join(ROOT, 'scripts', 'media', 'enhance_video.py');

function resolveBinary(name) {
  const localWin = path.join(
    ROOT,
    'test-results',
    'capture-tools',
    'node_modules',
    `@${name}-installer`,
    'win32-x64',
    `${name}.exe`,
  );
  if (fs.existsSync(localWin)) return localWin;
  return name;
}

const FFMPEG = resolveBinary('ffmpeg');
const FFPROBE = resolveBinary('ffprobe');

function runBin(bin, args) {
  return execFileSync(bin, args, {
    cwd: ROOT,
    encoding: 'utf8',
    windowsHide: true,
    maxBuffer: 32 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function runFfmpegCapture(args) {
  const res = spawnSync(FFMPEG, ['-hide_banner', ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    windowsHide: true,
    maxBuffer: 32 * 1024 * 1024,
  });
  return { status: res.status ?? 1, stdout: res.stdout ?? '', stderr: res.stderr ?? '' };
}

function probeMedia(filePath) {
  return JSON.parse(
    runBin(FFPROBE, ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', filePath]),
  );
}

function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  const fd = fs.openSync(filePath, 'r');
  try {
    const buf = Buffer.alloc(1024 * 1024);
    let bytesRead = 0;
    while ((bytesRead = fs.readSync(fd, buf, 0, buf.length, null)) > 0) {
      hash.update(buf.subarray(0, bytesRead));
    }
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest('hex');
}

function relFromSource(absPath) {
  return path.relative(SOURCE_ROOT, absPath).replace(/\\/g, '/');
}

function validateEnhanced(item, sourceMp4, enhancedMp4, expectedDurationSec) {
  const probe = probeMedia(enhancedMp4);
  const vStream = (probe.streams ?? []).find((s) => s.codec_type === 'video');
  const aStream = (probe.streams ?? []).find((s) => s.codec_type === 'audio');
  const sStream = (probe.streams ?? []).find((s) => s.codec_type === 'subtitle');
  const outDurationSec = Number(probe.format?.duration ?? 0);
  const delta = Math.abs(outDurationSec - expectedDurationSec);

  const decodeRes = runFfmpegCapture(['-v', 'error', '-i', enhancedMp4, '-f', 'null', '-']);
  const decodeOk = decodeRes.status === 0 && decodeRes.stderr.trim() === '';

  const checks = {
    validVideoStream: Boolean(vStream && vStream.codec_name === 'h264'),
    validAudioStream: Boolean(aStream && aStream.codec_name === 'aac'),
    validSubtitleStream: Boolean(sStream),
    durationPreserved: delta <= 0.25,
    fullDecodePass: decodeOk,
    resolutionPreserved: Boolean(
      vStream && `${vStream.width}x${vStream.height}` === item.resolution,
    ),
  };
  const allPassed = Object.values(checks).every(Boolean);

  return {
    caseStudyId: item.slug,
    id: item.id,
    automatedStatus: allPassed ? 'PASS' : 'FAIL',
    humanVisualReview: 'PENDING',
    recordingCheckStatus: item.recordingCheckStatus,
    checks,
    metrics: {
      sourceNarratedBytes: fs.statSync(sourceMp4).size,
      enhancedBytes: fs.statSync(enhancedMp4).size,
      expectedDurationSec: Number(expectedDurationSec.toFixed(3)),
      actualDurationSec: Number(outDurationSec.toFixed(3)),
      durationDeltaSec: Number(delta.toFixed(3)),
      resolution: vStream ? `${vStream.width}x${vStream.height}` : 'unknown',
      videoCodec: vStream?.codec_name ?? 'missing',
      audioCodec: aStream?.codec_name ?? 'missing',
      audioSampleRate: Number(aStream?.sample_rate ?? 0),
      subtitleCodec: sStream?.codec_name ?? 'missing',
    },
    decodeStderr: decodeRes.stderr.trim() || null,
    validatedAt: new Date().toISOString(),
  };
}

function parseArgs(argv) {
  const opts = {
    all: false,
    cases: [],
    previewOnly: false,
    force: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--all') opts.all = true;
    else if (arg === '--case' && argv[i + 1]) opts.cases.push(argv[++i]);
    else if (arg === '--preview-only') opts.previewOnly = true;
    else if (arg === '--force') opts.force = true;
  }
  return opts;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!fs.existsSync(PROD_MANIFEST_PATH)) {
    console.error(`Missing production manifest: ${PROD_MANIFEST_PATH}`);
    process.exit(1);
  }
  const prodManifest = JSON.parse(fs.readFileSync(PROD_MANIFEST_PATH, 'utf8'));
  const allItems = Object.values(prodManifest.items ?? {}).filter(
    (it) => it.automatedStatus === 'PASS' && it.hasAudio === true,
  );
  const targets = opts.all
    ? allItems
    : allItems.filter((it) => opts.cases.includes(it.slug) || opts.cases.includes(it.id));

  if (targets.length === 0) {
    console.error('No matching narrated case studies found. Use --case <slug|id> or --all.');
    process.exit(1);
  }

  let succeeded = 0;
  let failed = 0;

  for (const item of targets) {
    const caseDir = path.join(PRODUCTION_ROOT, item.slug);
    const inputMp4 = path.join(SOURCE_ROOT, item.finalVideo);
    const transcriptJson = path.join(SOURCE_ROOT, item.transcriptJson);
    const rawCues = path.join(RAW_ROOT, `${item.id}-cues.json`);
    const editingDir = path.join(caseDir, 'editing');
    const previewsDir = path.join(caseDir, 'previews');
    const outputDir = path.join(caseDir, 'output');
    const metadataDir = path.join(caseDir, 'metadata');
    const previewMp4 = path.join(previewsDir, 'effects-preview.mp4');
    const enhancedMp4 = path.join(outputDir, 'final-enhanced.mp4');
    const valPath = path.join(metadataDir, 'enhanced-validation.json');

    for (const d of [editingDir, previewsDir, outputDir, metadataDir]) {
      fs.mkdirSync(d, { recursive: true });
    }

    if (!opts.force && !opts.previewOnly && fs.existsSync(enhancedMp4) && fs.existsSync(valPath)) {
      const prevVal = JSON.parse(fs.readFileSync(valPath, 'utf8'));
      if (prevVal.automatedStatus === 'PASS') {
        console.log(`[SKIP CACHED] ${item.id} ${item.slug}`);
        succeeded += 1;
        continue;
      }
    }

    try {
      const srcProbe = probeMedia(inputMp4);
      const vStream = (srcProbe.streams ?? []).find((s) => s.codec_type === 'video');
      const width = Number(vStream?.width ?? 1920);
      const height = Number(vStream?.height ?? 1080);
      const durationSec = Number(srcProbe.format?.duration ?? item.durationSec);
      const [num, den] = String(vStream?.r_frame_rate ?? '30/1')
        .split('/')
        .map(Number);
      const fps = den ? num / den : 30;

      console.log(
        `\n[effects] Enhancing ${item.id} — ${item.slug} (${durationSec.toFixed(1)}s)...`,
      );
      const pyArgs = [
        ENHANCE_SCRIPT,
        '--input',
        inputMp4,
        '--transcript',
        transcriptJson,
        '--raw-cues',
        fs.existsSync(rawCues) ? rawCues : '',
        '--ffmpeg',
        FFMPEG,
        '--case-id',
        item.id,
        '--slug',
        item.slug,
        '--verification-status',
        item.recordingCheckStatus ?? 'PASS',
        '--duration',
        String(durationSec),
        '--width',
        String(width),
        '--height',
        String(height),
        '--fps',
        String(fps),
        '--editing-dir',
        editingDir,
        '--preview',
        previewMp4,
        ...(opts.previewOnly ? [] : ['--output', enhancedMp4]),
      ];

      const stdout = runBin('python', pyArgs);
      const summary = JSON.parse(stdout.trim());

      if (opts.previewOnly) {
        console.log(
          `[PREVIEW OK] ${item.id} ${item.slug} | ${summary.regionsDetected} regions | ${summary.effectsPlanned} effects | ${summary.preview?.elapsedSec}s`,
        );
        succeeded += 1;
        continue;
      }

      const val = validateEnhanced(item, inputMp4, enhancedMp4, durationSec);
      fs.writeFileSync(valPath, `${JSON.stringify(val, null, 2)}\n`, 'utf8');

      prodManifest.items[item.slug] = {
        ...prodManifest.items[item.slug],
        enhancedVideo: relFromSource(enhancedMp4),
        enhancedPreview: relFromSource(previewMp4),
        enhancedBytes: val.metrics.enhancedBytes,
        enhancedSha256: sha256File(enhancedMp4),
        enhancedStatus: val.automatedStatus,
        enhancedEffectsCount: summary.effectsPlanned,
        enhancedValidationJson: relFromSource(valPath),
        humanVisualReview: 'PENDING',
      };
      prodManifest.updatedAt = new Date().toISOString();
      fs.writeFileSync(PROD_MANIFEST_PATH, `${JSON.stringify(prodManifest, null, 2)}\n`, 'utf8');

      console.log(
        `[${val.automatedStatus}] ${item.id} ${item.slug} | ${summary.effectsPlanned} effects | ${(val.metrics.enhancedBytes / (1024 * 1024)).toFixed(2)} MiB | ${summary.enhanced?.elapsedSec}s`,
      );
      if (val.automatedStatus === 'PASS') succeeded += 1;
      else failed += 1;
    } catch (err) {
      failed += 1;
      console.error(
        `[FAIL] ${item.id} ${item.slug}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  console.log(`\nEffects batch complete: ${succeeded} succeeded, ${failed} failed.`);
  process.exit(failed > 0 ? 1 : 0);
}

main();
