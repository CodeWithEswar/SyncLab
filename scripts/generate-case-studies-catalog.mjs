import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourceDir = path.join(root, 'test-results', 'case-studies');
const manifestPath = path.join(sourceDir, 'manifest.json');
const productionManifestPath = path.join(sourceDir, 'production', 'manifest.json');
const outPath = path.join(
  root,
  'apps',
  'web',
  'src',
  'features',
  'case-studies',
  'case-studies-manifest.generated.ts',
);

if (!fs.existsSync(manifestPath)) {
  console.error(`Missing recording manifest: ${manifestPath}`);
  process.exit(1);
}

const rawManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const prodManifest = fs.existsSync(productionManifestPath)
  ? JSON.parse(fs.readFileSync(productionManifestPath, 'utf8'))
  : { items: {} };

function parseVttTime(stamp) {
  const m = /^(\d{2}):(\d{2}):(\d{2})\.(\d{3})$/.exec(stamp.trim());
  if (!m) return null;
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4]) / 1000;
}

function parseVttCues(vttText) {
  const normalized = vttText.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const blocks = normalized.split(/\n{2,}/);
  const cues = [];
  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0 || lines[0].startsWith('WEBVTT')) continue;
    const timingIndex = lines.findIndex((l) => l.includes('-->'));
    if (timingIndex === -1) continue;
    const [startRaw, endRaw] = lines[timingIndex].split('-->').map((s) => s.trim().split(' ')[0]);
    const startSec = parseVttTime(startRaw ?? '');
    const endSec = parseVttTime(endRaw ?? '');
    const text = lines
      .slice(timingIndex + 1)
      .join(' ')
      .trim();
    if (startSec === null || endSec === null || !text) continue;
    cues.push({
      id: `cue-${cues.length + 1}`,
      startSec: Number(startSec.toFixed(3)),
      endSec: Number(endSec.toFixed(3)),
      text,
    });
  }
  return cues;
}

function formatStamp(sec) {
  const clamped = Math.max(0, Math.floor(sec));
  const mm = String(Math.floor(clamped / 60)).padStart(2, '0');
  const ss = String(clamped % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

const items = rawManifest.items
  .filter((item) => item.mediaStatus === 'PASS')
  .map((item) => {
    const prod = prodManifest.items?.[item.slug];
    const hasValidatedProd =
      prod &&
      prod.automatedStatus === 'PASS' &&
      prod.hasAudio === true &&
      fs.existsSync(path.join(sourceDir, prod.finalVideo)) &&
      fs.existsSync(path.join(sourceDir, prod.captionsVtt));

    const captionsRelPath = hasValidatedProd ? prod.captionsVtt : item.captions;
    const vttFullPath = path.join(sourceDir, captionsRelPath);
    const cues = fs.existsSync(vttFullPath)
      ? parseVttCues(fs.readFileSync(vttFullPath, 'utf8'))
      : [];

    // Derive chapters strictly from actual WebVTT cue start timestamps — zero fabricated timings.
    const chapters = cues.map((cue, idx) => ({
      id: `${item.id}-ch-${idx + 1}`,
      title: cue.text.length > 72 ? `${cue.text.slice(0, 69).trimEnd()}…` : cue.text,
      startSec: cue.startSec,
      endSec: cue.endSec,
      timeLabel: formatStamp(cue.startSec),
    }));

    const thumbRelPath =
      hasValidatedProd && prod.thumbnail && fs.existsSync(path.join(sourceDir, prod.thumbnail))
        ? prod.thumbnail
        : item.thumbnail;

    const hasEnhancedProd =
      hasValidatedProd &&
      prod.enhancedStatus === 'PASS' &&
      typeof prod.enhancedVideo === 'string' &&
      fs.existsSync(path.join(sourceDir, prod.enhancedVideo));

    const videoRelPath = hasEnhancedProd
      ? prod.enhancedVideo
      : hasValidatedProd
        ? prod.finalVideo
        : item.video;
    const outputBytes = hasEnhancedProd
      ? prod.enhancedBytes
      : hasValidatedProd
        ? prod.bytes
        : item.bytes;
    const outputSha = hasEnhancedProd
      ? prod.enhancedSha256
      : hasValidatedProd
        ? prod.outputSha256
        : item.sha256;

    return {
      id: item.id,
      slug: item.slug,
      title: item.title,
      category: item.category,
      kind: item.kind,
      description: item.description,
      engineeringProblem: item.engineeringProblem,
      demonstratedSolution: item.demonstratedSolution,
      verifiedOutcome: item.verifiedOutcome,
      limitations: item.limitations,
      modules: item.modules,
      algorithms: item.algorithms,
      durationSec: hasValidatedProd ? prod.durationSec : item.duration,
      durationLabel: item.durationLabel,
      bytes: outputBytes,
      sha256: outputSha,
      resolution: hasValidatedProd ? prod.resolution : item.resolution,
      codec: hasValidatedProd ? `${prod.videoCodec} / ${prod.audioCodec}` : item.codec,
      fps: item.fps,
      videoPath: videoRelPath,
      thumbnailPath: thumbRelPath,
      captionsPath: captionsRelPath,
      ...(hasValidatedProd
        ? {
            captionsSrtPath: prod.captionsSrt,
            narrationTxtPath: prod.narrationTxt,
            transcriptJsonPath: prod.transcriptJson,
            hasAudio: true,
            ttsProvider: prod.ttsProvider,
            voice: prod.voice,
            loudnessLufs: prod.loudnessLufs ?? null,
            humanListeningReview: prod.humanListeningReview ?? 'PENDING',
          }
        : { hasAudio: false }),
      subtitleCuesCount: cues.length,
      recordingDate: item.recordingDate,
      applicationCommit: item.applicationCommit,
      executionScope: item.executionScope,
      verificationStatus: item.verificationStatus,
      mediaStatus: item.mediaStatus,
      evidencePaths: hasValidatedProd
        ? [
            ...(item.evidence ?? []),
            prod.validationJson,
            ...(hasEnhancedProd && prod.enhancedValidationJson
              ? [prod.enhancedValidationJson]
              : []),
          ]
        : (item.evidence ?? []),
      chapters,
      cues,
    };
  });

const payload = {
  applicationCommit: rawManifest.applicationCommit,
  recordingDate: rawManifest.recordingDate,
  environment: rawManifest.environment,
  blocked: rawManifest.blocked ?? [],
  items,
};

const banner = `// AUTO-GENERATED by scripts/generate-case-studies-catalog.mjs
// Source: test-results/case-studies/manifest.json + captions/*.vtt
// Do not fabricate durations, timestamps, or verification statuses.

import type { CaseStudiesManifestData } from './types';

export const CASE_STUDIES_MANIFEST: CaseStudiesManifestData = ${JSON.stringify(payload, null, 2)};
`;

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, banner, 'utf8');
console.log(
  `Generated ${path.relative(root, outPath)} (${items.length} validated items, ${payload.blocked.length} blocked entries).`,
);
