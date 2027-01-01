#!/usr/bin/env node
/**
 * SyncLab Automated Video Voiceover, Synchronized Captions & Media Validation Pipeline.
 *
 * Preserves original silent recordings in `test-results/case-studies/final/` untouched.
 * Writes narrated MP4s, 48 kHz PCM voiceover WAVs, SRT, WebVTT, JSON transcripts,
 * plain-text narration, chapters, WebP thumbnails, and QA reports under:
 *   test-results/case-studies/production/<slug>/
 *
 * Usage:
 *   node scripts/media/produce-case-studies.mjs --case offline-first-recovery
 *   node scripts/media/produce-case-studies.mjs --all [--burn-captions] [--preview]
 *   node scripts/media/produce-case-studies.mjs --validate-only
 *   node scripts/media/produce-case-studies.mjs --narrate-only --case offline-first-recovery
 *   node scripts/media/produce-case-studies.mjs --captions-only --case offline-first-recovery
 */

import { execFileSync, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SOURCE_ROOT = path.join(ROOT, 'test-results', 'case-studies');
const MANIFEST_PATH = path.join(SOURCE_ROOT, 'manifest.json');
const PRODUCTION_ROOT = path.join(SOURCE_ROOT, 'production');
const PRODUCTION_MANIFEST_PATH = path.join(PRODUCTION_ROOT, 'manifest.json');
const MODEL_DIR = path.join(ROOT, 'test-results', 'tts-models');
const TTS_WORKER = path.join(ROOT, 'scripts', 'media', 'tts_worker.py');
const PRONUNCIATION_PATH = path.join(
  ROOT,
  '.agents',
  'skills',
  'video-audio-transcript',
  'references',
  'pronunciation.json',
);

const DEFAULT_SAMPLE_RATE = 48000;
const TARGET_LUFS = -16.0;
const TARGET_TP = -1.5;
const TARGET_LRA = 11.0;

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

function runBin(bin, args, opts = {}) {
  return execFileSync(bin, args, {
    cwd: ROOT,
    encoding: 'utf8',
    windowsHide: true,
    maxBuffer: 32 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
    ...opts,
  });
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

function probeMedia(filePath) {
  const raw = runBin(FFPROBE, [
    '-v',
    'error',
    '-show_format',
    '-show_streams',
    '-of',
    'json',
    filePath,
  ]);
  return JSON.parse(raw);
}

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
      .replace(/\s+/g, ' ')
      .trim();
    if (startSec === null || endSec === null || !text) continue;
    cues.push({
      id: `segment-${String(cues.length + 1).padStart(2, '0')}`,
      startMs: Math.round(startSec * 1000),
      endMs: Math.round(endSec * 1000),
      text,
    });
  }
  return cues;
}

function formatVttTime(ms) {
  const clamped = Math.max(0, Math.round(ms));
  const hh = String(Math.floor(clamped / 3600000)).padStart(2, '0');
  const mm = String(Math.floor((clamped % 3600000) / 60000)).padStart(2, '0');
  const ss = String(Math.floor((clamped % 60000) / 1000)).padStart(2, '0');
  const mmm = String(clamped % 1000).padStart(3, '0');
  return `${hh}:${mm}:${ss}.${mmm}`;
}

function formatSrtTime(ms) {
  return formatVttTime(ms).replace('.', ',');
}

function formatChapterLabel(ms) {
  const sec = Math.max(0, Math.floor(ms / 1000));
  const mm = String(Math.floor(sec / 60)).padStart(2, '0');
  const ss = String(sec % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

function loadPronunciationTerms() {
  if (!fs.existsSync(PRONUNCIATION_PATH)) return [];
  const data = JSON.parse(fs.readFileSync(PRONUNCIATION_PATH, 'utf8'));
  return Object.entries(data.terms ?? {}).sort((a, b) => b[0].length - a[0].length);
}

function applyPronunciation(text, terms) {
  let out = text
    .replace(/\u2014/g, ', ')
    .replace(/\u2013/g, ' to ')
    .replace(/\u2019/g, "'");
  out = out.replace(/\b(\d+)x(\d+)\b/gi, '$1 by $2');
  for (const [term, spoken] of terms) {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`\\b${escaped}\\b`, 'g');
    out = out.replace(re, spoken);
  }
  return out.replace(/\s+/g, ' ').trim();
}

/**
 * Splits a caption line cleanly into readable <= 2-line subtitle text (~42 chars/line).
 */
function wrapSubtitle(text, maxLine = 48) {
  const words = text.trim().split(/\s+/);
  if (words.join(' ').length <= maxLine) return words.join(' ');
  const mid = Math.ceil(words.join(' ').length / 2);
  let bestIdx = 1;
  let bestDiff = Infinity;
  let running = 0;
  for (let i = 0; i < words.length - 1; i += 1) {
    running += words[i].length + (i > 0 ? 1 : 0);
    const diff = Math.abs(running - mid);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestIdx = i + 1;
    }
  }
  return `${words.slice(0, bestIdx).join(' ')}\n${words.slice(bestIdx).join(' ')}`;
}

/**
 * Author-faithful narration plan grounded strictly in verified WebVTT cues and
 * manifest evidence (problem, workflow, honest PASS/FAIL result, limitations).
 */
function buildNarrationScript(item, videoDurationMs, sourceCues, terms) {
  const segments = [];
  const total = sourceCues.length;

  for (let i = 0; i < total; i += 1) {
    const cue = sourceCues[i];
    const nextStartMs = i < total - 1 ? sourceCues[i + 1].startMs : videoDurationMs;
    const windowStartMs = Math.max(0, cue.startMs);
    // Keep a small breathing gap before the next cue whenever room permits.
    const availableEndMs = Math.max(windowStartMs + 1500, Math.min(videoDurationMs, nextStartMs));
    const slotEndMs = availableEndMs - windowStartMs > 2800 ? availableEndMs - 180 : availableEndMs;

    let text = cue.text;
    // Enrich opening and closing segments cleanly when the timeline window gives ample room.
    const windowSec = (slotEndMs - windowStartMs) / 1000;
    if (
      i === 0 &&
      windowSec >= 5.2 &&
      !cue.text.toLowerCase().includes(item.engineeringProblem.toLowerCase().slice(0, 18))
    ) {
      text = `${item.title}. ${item.engineeringProblem}`;
    } else if (i === total - 1 && windowSec >= 7.0) {
      const outcomeLine =
        item.verificationStatus === 'FAIL'
          ? `Verification result failed. ${item.verifiedOutcome}`
          : item.verifiedOutcome;
      text = outcomeLine;
    }

    segments.push({
      id: `segment-${String(i + 1).padStart(2, '0')}`,
      startMs: windowStartMs,
      endMs: Math.max(windowStartMs + 800, slotEndMs),
      sourceCueEndMs: cue.endMs,
      text,
      spokenText: applyPronunciation(text, terms),
    });
  }

  return {
    caseStudyId: item.slug,
    id: item.id,
    title: item.title,
    language: 'en',
    verificationStatus: item.verificationStatus,
    videoDurationMs,
    segments,
  };
}

function parseLoudnormJson(stderrText) {
  const start = stderrText.lastIndexOf('{');
  const end = stderrText.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(stderrText.slice(start, end + 1));
  } catch {
    return null;
  }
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

function getVolumeStats(mediaPath) {
  const res = runFfmpegCapture(['-i', mediaPath, '-af', 'volumedetect', '-f', 'null', '-']);
  const meanMatch = /mean_volume:\s*([-\d.]+)\s*dB/.exec(res.stderr);
  const maxMatch = /max_volume:\s*([-\d.]+)\s*dB/.exec(res.stderr);
  return {
    meanDb: meanMatch ? Number(meanMatch[1]) : null,
    maxDb: maxMatch ? Number(maxMatch[1]) : null,
  };
}

function getLoudnessStats(mediaPath) {
  const res = runFfmpegCapture([
    '-i',
    mediaPath,
    '-af',
    `loudnorm=I=${TARGET_LUFS}:TP=${TARGET_TP}:LRA=${TARGET_LRA}:print_format=json`,
    '-f',
    'null',
    '-',
  ]);
  const parsed = parseLoudnormJson(res.stderr);
  if (!parsed) return null;
  return {
    inputI: Number(parsed.input_i),
    inputTp: Number(parsed.input_tp),
    inputLra: Number(parsed.input_lra),
    inputThresh: Number(parsed.input_thresh),
    targetOffset: Number(parsed.target_offset),
  };
}

/**
 * Assemble all synthesized segments into one exact-duration 48 kHz mono PCM WAV
 * using FFmpeg `adelay` + `amix` + `apad` + two-pass EBU R128 normalization.
 * If a segment is slightly longer than its slot, apply gentle bounded `atempo`
 * (capped at 1.22x) — never truncate spoken words or overlap adjacent segments.
 */
function assembleVoiceover(alignedSegments, videoDurationSec, audioDir, caseDir) {
  const rawTrack = path.join(audioDir, 'voiceover-raw.wav');
  const normTrack = path.join(audioDir, 'voiceover.wav');
  const fittedDir = path.join(audioDir, 'fitted');
  fs.mkdirSync(fittedDir, { recursive: true });

  const finalSegments = [];
  let cursorEndMs = 0;

  for (let i = 0; i < alignedSegments.length; i += 1) {
    const seg = alignedSegments[i];
    const nextOrigStartMs =
      i < alignedSegments.length - 1
        ? alignedSegments[i + 1].plannedStartMs
        : Math.round(videoDurationSec * 1000);
    const startMs = Math.max(seg.plannedStartMs, cursorEndMs === 0 ? 0 : cursorEndMs + 120);
    const maxAvailMs = Math.max(400, Math.round(videoDurationSec * 1000) - startMs);
    const preferredSlotMs = Math.max(
      400,
      Math.min(maxAvailMs, Math.max(seg.plannedEndMs, nextOrigStartMs - 100) - startMs),
    );
    let wavToUse = seg.wav;
    let actualMs = Math.round(seg.measuredDurationSec * 1000);
    let tempoApplied = 1.0;

    if (actualMs > preferredSlotMs && actualMs > 0) {
      const ratio = actualMs / preferredSlotMs;
      // Bounded gentle speedup capped at 1.22x so voice stays natural and words are never cut.
      tempoApplied = Math.min(1.22, Number(ratio.toFixed(3)));
      const fittedWav = path.join(fittedDir, `${seg.id}.wav`);
      const res = runFfmpegCapture([
        '-y',
        '-loglevel',
        'error',
        '-i',
        seg.wav,
        '-af',
        `atempo=${tempoApplied}`,
        '-ar',
        String(DEFAULT_SAMPLE_RATE),
        '-ac',
        '1',
        '-c:a',
        'pcm_s16le',
        fittedWav,
      ]);
      if (res.status === 0 && fs.existsSync(fittedWav)) {
        const fittedProbe = probeMedia(fittedWav);
        const fittedDur = Number(
          fittedProbe.format?.duration ?? seg.measuredDurationSec / tempoApplied,
        );
        wavToUse = fittedWav;
        actualMs = Math.round(fittedDur * 1000);
      }
    }

    const endMs = Math.min(Math.round(videoDurationSec * 1000), startMs + actualMs);
    cursorEndMs = endMs;
    finalSegments.push({
      id: seg.id,
      cueId: `cue-${i + 1}`,
      startMs,
      endMs,
      plannedStartMs: seg.plannedStartMs,
      measuredDurationSec: Number((actualMs / 1000).toFixed(3)),
      tempoApplied,
      wav: wavToUse,
      text: seg.text,
    });
  }

  // Sample-accurate 48 kHz mono 16-bit PCM timeline assembly (no amix version drift or CLI limits).
  const totalSamples = Math.max(1, Math.round(videoDurationSec * DEFAULT_SAMPLE_RATE));
  const mix = new Int32Array(totalSamples);

  for (const s of finalSegments) {
    const wavBuf = fs.readFileSync(s.wav);
    // Find the RIFF 'data' chunk safely regardless of extra metadata chunks.
    let offset = 12;
    let dataOffset = -1;
    let dataSize = 0;
    while (offset + 8 <= wavBuf.length) {
      const chunkId = wavBuf.toString('ascii', offset, offset + 4);
      const chunkSize = wavBuf.readUInt32LE(offset + 4);
      if (chunkId === 'data') {
        dataOffset = offset + 8;
        dataSize = Math.min(chunkSize, wavBuf.length - dataOffset);
        break;
      }
      offset += 8 + chunkSize + (chunkSize % 2);
    }
    if (dataOffset === -1) {
      throw new Error(`Invalid PCM WAV (missing data chunk): ${s.wav}`);
    }
    const sampleCount = Math.floor(dataSize / 2);
    const startSample = Math.max(0, Math.round((s.startMs / 1000) * DEFAULT_SAMPLE_RATE));
    const endSample = Math.min(totalSamples, startSample + sampleCount);
    for (let i = startSample; i < endSample; i += 1) {
      const sample = wavBuf.readInt16LE(dataOffset + (i - startSample) * 2);
      mix[i] += sample;
    }
  }

  const header = Buffer.alloc(44);
  const dataBytes = totalSamples * 2;
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + dataBytes, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(DEFAULT_SAMPLE_RATE, 24);
  header.writeUInt32LE(DEFAULT_SAMPLE_RATE * 2, 28);
  header.writeUInt16LE(2, 32); // block align
  header.writeUInt16LE(16, 34); // bits per sample
  header.write('data', 36);
  header.writeUInt32LE(dataBytes, 40);

  const pcmBuf = Buffer.allocUnsafe(dataBytes);
  for (let i = 0; i < totalSamples; i += 1) {
    const clamped = Math.max(-32768, Math.min(32767, mix[i]));
    pcmBuf.writeInt16LE(clamped, i * 2);
  }
  fs.writeFileSync(rawTrack, Buffer.concat([header, pcmBuf]));

  // Two-pass EBU R128 loudness normalization to -16 LUFS / -1.5 dBTP at 48 kHz.
  const firstPass = getLoudnessStats(rawTrack);
  const loudnormFilter =
    firstPass && Number.isFinite(firstPass.inputI) && Number.isFinite(firstPass.inputTp)
      ? `loudnorm=I=${TARGET_LUFS}:TP=${TARGET_TP}:LRA=${TARGET_LRA}:measured_I=${firstPass.inputI}:measured_TP=${firstPass.inputTp}:measured_LRA=${firstPass.inputLra}:measured_thresh=${firstPass.inputThresh}:offset=${firstPass.targetOffset}:linear=true:print_format=summary`
      : `loudnorm=I=${TARGET_LUFS}:TP=${TARGET_TP}:LRA=${TARGET_LRA}`;

  const normRes = runFfmpegCapture([
    '-y',
    '-loglevel',
    'error',
    '-i',
    rawTrack,
    '-af',
    `${loudnormFilter},apad,atrim=0:${videoDurationSec.toFixed(3)},asetpts=PTS-STARTPTS`,
    '-t',
    videoDurationSec.toFixed(3),
    '-ar',
    String(DEFAULT_SAMPLE_RATE),
    '-ac',
    '1',
    '-c:a',
    'pcm_s16le',
    normTrack,
  ]);
  if (normRes.status !== 0) {
    throw new Error(`Loudness normalization failed: ${normRes.stderr}`);
  }

  const finalLoudness = getLoudnessStats(normTrack);
  const volumeStats = getVolumeStats(normTrack);
  return {
    voiceoverWav: normTrack,
    finalSegments,
    loudness: finalLoudness,
    volume: volumeStats,
  };
}

function writeTranscriptAndCaptions(
  finalSegments,
  item,
  transcriptDir,
  metadataDir,
  videoDurationMs,
) {
  fs.mkdirSync(transcriptDir, { recursive: true });
  fs.mkdirSync(metadataDir, { recursive: true });

  const cleanCues = finalSegments.map((seg, idx) => {
    const startMs = Math.max(0, Math.min(videoDurationMs - 100, seg.startMs));
    const nextStartMs =
      idx < finalSegments.length - 1
        ? Math.max(startMs + 250, finalSegments[idx + 1].startMs - 40)
        : videoDurationMs;
    const endMs = Math.max(startMs + 250, Math.min(videoDurationMs, nextStartMs, seg.endMs + 150));
    return {
      id: `cue-${idx + 1}`,
      startMs,
      endMs,
      text: seg.text,
    };
  });

  // Plain text narration transcript
  const narrationTxt = `${item.id} — ${item.title}\n${'='.repeat(Math.max(20, item.title.length + 6))}\n\n${cleanCues
    .map((c) => `[${formatChapterLabel(c.startMs)}] ${c.text}`)
    .join('\n\n')}\n`;
  fs.writeFileSync(path.join(transcriptDir, 'narration.txt'), narrationTxt, 'utf8');

  // Interactive timestamped JSON transcript
  const transcriptJson = {
    caseStudyId: item.slug,
    id: item.id,
    title: item.title,
    language: 'en',
    segments: cleanCues,
  };
  fs.writeFileSync(
    path.join(transcriptDir, 'transcript.json'),
    `${JSON.stringify(transcriptJson, null, 2)}\n`,
    'utf8',
  );

  // Valid SRT subtitles
  const srt = `${cleanCues
    .map(
      (c, i) =>
        `${i + 1}\n${formatSrtTime(c.startMs)} --> ${formatSrtTime(c.endMs)}\n${wrapSubtitle(c.text)}`,
    )
    .join('\n\n')}\n`;
  fs.writeFileSync(path.join(transcriptDir, 'captions.srt'), srt, 'utf8');

  // Valid browser WebVTT captions (UTF-8)
  const vtt = `WEBVTT\n\n${cleanCues
    .map(
      (c) => `${formatVttTime(c.startMs)} --> ${formatVttTime(c.endMs)}\n${wrapSubtitle(c.text)}`,
    )
    .join('\n\n')}\n`;
  fs.writeFileSync(path.join(transcriptDir, 'captions.vtt'), vtt, 'utf8');

  // Synchronized chapters derived from actual assembled narration timestamps
  const chapters = cleanCues.map((c, idx) => ({
    id: `${item.id}-ch-${idx + 1}`,
    title: c.text.length > 72 ? `${c.text.slice(0, 69).trimEnd()}…` : c.text,
    fullText: c.text,
    startSec: Number((c.startMs / 1000).toFixed(3)),
    endSec: Number((c.endMs / 1000).toFixed(3)),
    timeLabel: formatChapterLabel(c.startMs),
  }));
  fs.writeFileSync(
    path.join(metadataDir, 'chapters.json'),
    `${JSON.stringify({ caseStudyId: item.slug, id: item.id, chapters }, null, 2)}\n`,
    'utf8',
  );

  return { cues: cleanCues, chapters };
}

function escapeSubtitlesPath(winPath) {
  return winPath.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'");
}

function exportMedia(item, srcVideo, voiceoverWav, srtPath, outputDir, videoDurationSec, options) {
  fs.mkdirSync(outputDir, { recursive: true });
  const finalMp4 = path.join(outputDir, 'final.mp4');
  const captionedMp4 = path.join(outputDir, 'final-captioned.mp4');
  const previewMp4 = path.join(outputDir, 'preview.mp4');
  const thumbWebp = path.join(outputDir, 'thumbnail.webp');

  // Preserve original video stream without re-encoding when H.264 yuv420p.
  const srcProbe = probeMedia(srcVideo);
  const vStream = (srcProbe.streams ?? []).find((s) => s.codec_type === 'video');
  const browserCompatibleH264 = vStream?.codec_name === 'h264' && vStream?.pix_fmt === 'yuv420p';

  const exportArgs = [
    '-y',
    '-loglevel',
    'error',
    '-i',
    srcVideo,
    '-i',
    voiceoverWav,
    '-i',
    srtPath,
    '-map',
    '0:v:0',
    '-map',
    '1:a:0',
    '-map',
    '2:s:0',
    ...(browserCompatibleH264
      ? ['-c:v', 'copy']
      : ['-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p']),
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-ar',
    String(DEFAULT_SAMPLE_RATE),
    '-af',
    'apad',
    '-c:s',
    'mov_text',
    '-metadata:s:a:0',
    'language=eng',
    '-metadata:s:s:0',
    'language=eng',
    '-t',
    videoDurationSec.toFixed(3),
    '-movflags',
    '+faststart',
    finalMp4,
  ];
  const res = runFfmpegCapture(exportArgs);
  if (res.status !== 0) {
    throw new Error(`MP4 export failed: ${res.stderr}`);
  }

  // Extract a real workflow thumbnail at ~35% of video duration (avoiding intro/outro cards).
  const thumbTs = Math.max(4, Math.min(videoDurationSec - 4, videoDurationSec * 0.35));
  const thumbRes = runFfmpegCapture([
    '-y',
    '-loglevel',
    'error',
    '-ss',
    thumbTs.toFixed(2),
    '-i',
    finalMp4,
    '-frames:v',
    '1',
    '-c:v',
    'libwebp',
    '-quality',
    '86',
    thumbWebp,
  ]);
  if (thumbRes.status !== 0) {
    // Keep going cleanly; original PNG thumbnail still exists.
    console.warn(`[media] thumbnail.webp skipped for ${item.slug}: ${thumbRes.stderr.trim()}`);
  }

  if (options.burnCaptions) {
    const escapedSrt = escapeSubtitlesPath(srtPath);
    const burnRes = runFfmpegCapture([
      '-y',
      '-loglevel',
      'error',
      '-i',
      finalMp4,
      '-vf',
      `subtitles='${escapedSrt}':force_style='FontName=Inter,FontSize=20,PrimaryColour=&H00FFFFFF,OutlineColour=&H80000000,BorderStyle=3,Outline=1,MarginV=28'`,
      '-map',
      '0:v:0',
      '-map',
      '0:a:0',
      '-c:v',
      'libx264',
      '-crf',
      '18',
      '-preset',
      'medium',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'copy',
      '-movflags',
      '+faststart',
      captionedMp4,
    ]);
    if (burnRes.status !== 0) {
      throw new Error(`Burned-in caption export failed: ${burnRes.stderr}`);
    }
  }

  if (options.preview) {
    const previewStart = Math.max(0, Math.min(Math.max(0, videoDurationSec - 22), 10));
    const previewRes = runFfmpegCapture([
      '-y',
      '-loglevel',
      'error',
      '-ss',
      previewStart.toFixed(2),
      '-i',
      finalMp4,
      '-t',
      '20',
      '-c:v',
      'copy',
      '-c:a',
      'copy',
      '-movflags',
      '+faststart',
      previewMp4,
    ]);
    if (previewRes.status !== 0) {
      console.warn(`[media] preview.mp4 skipped for ${item.slug}: ${previewRes.stderr.trim()}`);
    }
  }

  return {
    finalMp4,
    captionedMp4: options.burnCaptions && fs.existsSync(captionedMp4) ? captionedMp4 : null,
    previewMp4: options.preview && fs.existsSync(previewMp4) ? previewMp4 : null,
    thumbWebp: fs.existsSync(thumbWebp) ? thumbWebp : null,
    videoStreamMode: browserCompatibleH264 ? 'copy' : 'transcode-libx264',
  };
}

function validateOutput(
  item,
  srcVideo,
  finalMp4,
  cues,
  expectedDurationSec,
  ttsMeta,
  loudness,
  volume,
) {
  const probe = probeMedia(finalMp4);
  const vStream = (probe.streams ?? []).find((s) => s.codec_type === 'video');
  const aStream = (probe.streams ?? []).find((s) => s.codec_type === 'audio');
  const sStream = (probe.streams ?? []).find((s) => s.codec_type === 'subtitle');
  const outDurationSec = Number(probe.format?.duration ?? 0);
  const durationDelta = Math.abs(outDurationSec - expectedDurationSec);

  const decodeRes = runFfmpegCapture(['-v', 'error', '-i', finalMp4, '-f', 'null', '-']);
  const decodeOk = decodeRes.status === 0 && decodeRes.stderr.trim() === '';

  const maxCueEndMs = cues.reduce((max, c) => Math.max(max, c.endMs), 0);
  const videoMs = Math.round(outDurationSec * 1000);
  let overlappingCues = 0;
  for (let i = 1; i < cues.length; i += 1) {
    if (cues[i].startMs < cues[i - 1].endMs - 20) overlappingCues += 1;
  }

  const audioNonEmpty = volume?.meanDb !== null && volume.meanDb > -70;
  const noClipping = volume?.maxDb !== null && volume.maxDb <= -0.1;

  const checks = {
    validVideoStream: Boolean(vStream && vStream.codec_name === 'h264'),
    validAudioStream: Boolean(aStream && aStream.codec_name === 'aac'),
    validSubtitleStream: Boolean(sStream),
    durationPreserved: durationDelta <= 0.35,
    fullDecodePass: decodeOk,
    audioNonEmpty,
    noClipping,
    captionsWithinDuration: maxCueEndMs <= videoMs + 250,
    captionsNonOverlapping: overlappingCues === 0,
  };
  const allPassed = Object.values(checks).every(Boolean);

  return {
    caseStudyId: item.slug,
    id: item.id,
    automatedStatus: allPassed ? 'PASS' : 'FAIL',
    humanListeningReview: 'PENDING',
    recordingCheckStatus: item.verificationStatus,
    checks,
    metrics: {
      sourceBytes: fs.statSync(srcVideo).size,
      outputBytes: fs.statSync(finalMp4).size,
      expectedDurationSec: Number(expectedDurationSec.toFixed(3)),
      actualDurationSec: Number(outDurationSec.toFixed(3)),
      durationDeltaSec: Number(durationDelta.toFixed(3)),
      resolution: vStream ? `${vStream.width}x${vStream.height}` : 'unknown',
      videoCodec: vStream?.codec_name ?? 'missing',
      audioCodec: aStream?.codec_name ?? 'missing',
      audioSampleRate: Number(aStream?.sample_rate ?? 0),
      subtitleCodec: sStream?.codec_name ?? 'missing',
      cuesCount: cues.length,
      overlappingCues,
      integratedLoudnessLufs: loudness?.inputI ?? null,
      truePeakDb: loudness?.inputTp ?? null,
      meanVolumeDb: volume?.meanDb ?? null,
      maxVolumeDb: volume?.maxDb ?? null,
    },
    tts: ttsMeta,
    decodeStderr: decodeRes.stderr.trim() || null,
    validatedAt: new Date().toISOString(),
  };
}

function parseArgs(argv) {
  const opts = {
    all: false,
    cases: [],
    validateOnly: false,
    narrateOnly: false,
    captionsOnly: false,
    burnCaptions: false,
    preview: false,
    force: false,
    provider: 'auto',
    voice: '',
    speed: 1.0,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--all') opts.all = true;
    else if (arg === '--case' && argv[i + 1]) opts.cases.push(argv[++i]);
    else if (arg === '--validate-only') opts.validateOnly = true;
    else if (arg === '--narrate-only') opts.narrateOnly = true;
    else if (arg === '--captions-only') opts.captionsOnly = true;
    else if (arg === '--burn-captions') opts.burnCaptions = true;
    else if (arg === '--preview') opts.preview = true;
    else if (arg === '--force') opts.force = true;
    else if (arg === '--provider' && argv[i + 1]) opts.provider = argv[++i];
    else if (arg === '--voice' && argv[i + 1]) opts.voice = argv[++i];
    else if (arg === '--speed' && argv[i + 1]) opts.speed = Number(argv[++i]);
  }
  return opts;
}

function relFromSource(absPath) {
  return path.relative(SOURCE_ROOT, absPath).replace(/\\/g, '/');
}

function loadExistingProdManifest() {
  if (!fs.existsSync(PRODUCTION_MANIFEST_PATH)) {
    return { updatedAt: new Date().toISOString(), items: {} };
  }
  try {
    return JSON.parse(fs.readFileSync(PRODUCTION_MANIFEST_PATH, 'utf8'));
  } catch {
    return { updatedAt: new Date().toISOString(), items: {} };
  }
}

function saveProdManifest(prodManifest) {
  fs.mkdirSync(PRODUCTION_ROOT, { recursive: true });
  prodManifest.updatedAt = new Date().toISOString();
  fs.writeFileSync(PRODUCTION_MANIFEST_PATH, `${JSON.stringify(prodManifest, null, 2)}\n`, 'utf8');
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!fs.existsSync(MANIFEST_PATH)) {
    console.error(`Missing manifest: ${MANIFEST_PATH}`);
    process.exit(1);
  }
  const sourceManifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  const terms = loadPronunciationTerms();
  const prodManifest = loadExistingProdManifest();

  if (opts.validateOnly) {
    let pass = 0;
    let fail = 0;
    for (const item of sourceManifest.items) {
      const valPath = path.join(PRODUCTION_ROOT, item.slug, 'metadata', 'validation.json');
      if (!fs.existsSync(valPath)) {
        console.log(`[MISSING] ${item.id} ${item.slug}`);
        fail += 1;
        continue;
      }
      const val = JSON.parse(fs.readFileSync(valPath, 'utf8'));
      console.log(
        `[${val.automatedStatus}] ${item.id} ${item.slug} | ${val.metrics.actualDurationSec}s | ${val.metrics.audioCodec} ${val.metrics.audioSampleRate}Hz | ${val.metrics.integratedLoudnessLufs} LUFS`,
      );
      if (val.automatedStatus === 'PASS') pass += 1;
      else fail += 1;
    }
    console.log(`\nValidation summary: ${pass} PASS, ${fail} FAIL/MISSING`);
    process.exit(fail > 0 ? 1 : 0);
  }

  const targets = opts.all
    ? sourceManifest.items.filter((it) => it.mediaStatus === 'PASS')
    : sourceManifest.items.filter(
        (it) => opts.cases.includes(it.slug) || opts.cases.includes(it.id),
      );

  if (targets.length === 0) {
    console.error('No matching case studies found. Use --case <slug|id> or --all.');
    process.exit(1);
  }

  let succeeded = 0;
  let failed = 0;

  for (const item of targets) {
    const startClock = Date.now();
    const srcVideo = path.join(SOURCE_ROOT, item.video);
    const srcCaptions = path.join(SOURCE_ROOT, item.captions);
    const caseDir = path.join(PRODUCTION_ROOT, item.slug);
    const sourceDir = path.join(caseDir, 'source');
    const audioDir = path.join(caseDir, 'audio');
    const segDir = path.join(audioDir, 'segments');
    const transcriptDir = path.join(caseDir, 'transcript');
    const metadataDir = path.join(caseDir, 'metadata');
    const outputDir = path.join(caseDir, 'output');

    for (const dir of [sourceDir, segDir, transcriptDir, metadataDir, outputDir]) {
      fs.mkdirSync(dir, { recursive: true });
    }

    try {
      console.log(`\n[media] Processing ${item.id} — ${item.slug} ...`);
      const srcProbe = probeMedia(srcVideo);
      const srcDurationSec = Number(srcProbe.format?.duration ?? item.duration);
      const srcDurationMs = Math.round(srcDurationSec * 1000);
      const srcSha = sha256File(srcVideo);
      const existingAudioStreams = (srcProbe.streams ?? []).filter((s) => s.codec_type === 'audio');

      fs.writeFileSync(
        path.join(sourceDir, 'manifest-entry.json'),
        `${JSON.stringify(
          {
            id: item.id,
            slug: item.slug,
            title: item.title,
            originalVideo: item.video,
            originalCaptions: item.captions,
            originalSha256: srcSha,
            originalDurationSec: srcDurationSec,
            hadOriginalAudio: existingAudioStreams.length > 0,
            originalStreams: srcProbe.streams ?? [],
          },
          null,
          2,
        )}\n`,
        'utf8',
      );

      const sourceCues = parseVttCues(fs.readFileSync(srcCaptions, 'utf8'));
      const scriptPlan = buildNarrationScript(item, srcDurationMs, sourceCues, terms);
      fs.writeFileSync(
        path.join(metadataDir, 'narration-script.json'),
        `${JSON.stringify(scriptPlan, null, 2)}\n`,
        'utf8',
      );

      const ttsReqPath = path.join(metadataDir, 'tts-request.json');
      fs.writeFileSync(
        ttsReqPath,
        `${JSON.stringify(
          {
            provider: opts.provider,
            voice: opts.voice,
            speed: opts.speed,
            modelDir: MODEL_DIR,
            ffmpegBin: FFMPEG,
            force: opts.force,
            segments: scriptPlan.segments.map((s) => ({
              id: s.id,
              spokenText: s.spokenText,
              outWav: path.join(segDir, `${s.id}.wav`),
            })),
          },
          null,
          2,
        )}\n`,
        'utf8',
      );

      if (opts.captionsOnly) {
        const alignedPath = path.join(metadataDir, 'aligned-segments.json');
        if (!fs.existsSync(alignedPath)) {
          throw new Error(`Missing aligned-segments.json for ${item.slug}; run --case first.`);
        }
        const aligned = JSON.parse(fs.readFileSync(alignedPath, 'utf8'));
        writeTranscriptAndCaptions(aligned, item, transcriptDir, metadataDir, srcDurationMs);
        console.log(`[media] Regenerated captions/transcripts for ${item.slug}`);
        succeeded += 1;
        continue;
      }

      const ttsStdout = runBin('python', [TTS_WORKER, '--input', ttsReqPath]);
      const ttsResult = JSON.parse(ttsStdout);
      const durById = new Map(ttsResult.segments.map((s) => [s.id, s]));
      const alignedInput = scriptPlan.segments.map((s) => {
        const r = durById.get(s.id);
        if (!r) throw new Error(`Missing synthesized WAV for ${s.id}`);
        return {
          id: s.id,
          plannedStartMs: s.startMs,
          plannedEndMs: s.endMs,
          measuredDurationSec: r.durationSec,
          wav: r.wav,
          text: s.text,
        };
      });

      const assembled = assembleVoiceover(alignedInput, srcDurationSec, audioDir, caseDir);
      fs.writeFileSync(
        path.join(metadataDir, 'aligned-segments.json'),
        `${JSON.stringify(assembled.finalSegments, null, 2)}\n`,
        'utf8',
      );

      const { cues, chapters } = writeTranscriptAndCaptions(
        assembled.finalSegments,
        item,
        transcriptDir,
        metadataDir,
        srcDurationMs,
      );

      if (opts.narrateOnly) {
        console.log(
          `[media] Voiceover generated for ${item.slug} (${ttsResult.provider}/${ttsResult.voice}, ${assembled.loudness?.inputI ?? '?'} LUFS)`,
        );
        succeeded += 1;
        continue;
      }

      const exported = exportMedia(
        item,
        srcVideo,
        assembled.voiceoverWav,
        path.join(transcriptDir, 'captions.srt'),
        outputDir,
        srcDurationSec,
        opts,
      );

      const validation = validateOutput(
        item,
        srcVideo,
        exported.finalMp4,
        cues,
        srcDurationSec,
        {
          provider: ttsResult.provider,
          voice: ttsResult.voice,
          modelLicense: ttsResult.modelLicense,
          speed: opts.speed,
        },
        assembled.loudness,
        assembled.volume,
      );
      fs.writeFileSync(
        path.join(metadataDir, 'validation.json'),
        `${JSON.stringify(validation, null, 2)}\n`,
        'utf8',
      );

      const outSha = sha256File(exported.finalMp4);
      prodManifest.items[item.slug] = {
        id: item.id,
        slug: item.slug,
        title: item.title,
        sourceVideo: item.video,
        finalVideo: relFromSource(exported.finalMp4),
        captionedVideo: exported.captionedMp4 ? relFromSource(exported.captionedMp4) : null,
        previewVideo: exported.previewMp4 ? relFromSource(exported.previewMp4) : null,
        thumbnail: exported.thumbWebp ? relFromSource(exported.thumbWebp) : item.thumbnail,
        voiceoverWav: relFromSource(assembled.voiceoverWav),
        captionsVtt: relFromSource(path.join(transcriptDir, 'captions.vtt')),
        captionsSrt: relFromSource(path.join(transcriptDir, 'captions.srt')),
        transcriptJson: relFromSource(path.join(transcriptDir, 'transcript.json')),
        narrationTxt: relFromSource(path.join(transcriptDir, 'narration.txt')),
        chaptersJson: relFromSource(path.join(metadataDir, 'chapters.json')),
        validationJson: relFromSource(path.join(metadataDir, 'validation.json')),
        durationSec: validation.metrics.actualDurationSec,
        bytes: validation.metrics.outputBytes,
        sourceSha256: srcSha,
        outputSha256: outSha,
        videoCodec: validation.metrics.videoCodec,
        audioCodec: validation.metrics.audioCodec,
        audioSampleRate: validation.metrics.audioSampleRate,
        resolution: validation.metrics.resolution,
        loudnessLufs: validation.metrics.integratedLoudnessLufs,
        cuesCount: cues.length,
        chaptersCount: chapters.length,
        ttsProvider: ttsResult.provider,
        voice: ttsResult.voice,
        modelLicense: ttsResult.modelLicense,
        hasAudio: true,
        videoStreamMode: exported.videoStreamMode,
        automatedStatus: validation.automatedStatus,
        humanListeningReview: 'PENDING',
        recordingCheckStatus: item.verificationStatus,
      };
      saveProdManifest(prodManifest);

      const elapsed = ((Date.now() - startClock) / 1000).toFixed(1);
      console.log(
        `[${validation.automatedStatus}] ${item.id} ${item.slug} in ${elapsed}s | ${ttsResult.provider}/${ttsResult.voice} | ${validation.metrics.actualDurationSec}s | ${(validation.metrics.outputBytes / (1024 * 1024)).toFixed(2)} MiB | ${validation.metrics.integratedLoudnessLufs} LUFS`,
      );
      if (validation.automatedStatus === 'PASS') succeeded += 1;
      else failed += 1;
    } catch (err) {
      failed += 1;
      console.error(
        `[FAIL] ${item.id} ${item.slug}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  console.log(`\nBatch complete: ${succeeded} succeeded, ${failed} failed.`);
  process.exit(failed > 0 ? 1 : 0);
}

main();
