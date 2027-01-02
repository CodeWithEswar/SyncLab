# Case Studies Studio, Detail Page & Automated Voiceover Pipeline Report

> Routes: **`/case-studies`** (listing) and **`/case-studies/:slug`** (detail page inside existing `ApplicationShell`).
> Reusable skills: [`.agents/skills/video-audio-transcript/SKILL.md`](../../.agents/skills/video-audio-transcript/SKILL.md) and [`.agents/skills/video-motion-effects/SKILL.md`](../../.agents/skills/video-motion-effects/SKILL.md).

## Media Enhancement Pipeline (`video-motion-effects`)

- **Engine:** [scripts/media/enhance_video.py](../../scripts/media/enhance_video.py) (OpenCV `cv2` + NumPy + Pillow + FFmpeg pipe) orchestrated by [scripts/media/enhance-case-studies.mjs](../../scripts/media/enhance-case-studies.mjs).
- **Real motion targeting (zero fake cursor coordinates):** Compares settled start vs. end frames per cue using downscaled (`320×180`) `cv2.absdiff` heatmaps, rejecting empty dark regions and transient menus. Because Playwright did not export raw pointer coordinate logs, `editing/cursor-events.json` honestly records `"source": "not-captured-by-playwright"` and no fake moving cursor is rendered.
- **Effects applied (`137` planned across `21` videos):** Calm `easeInOutCubic` camera zoom (`1.14×–1.26×`, center-blended & clamped with zero black borders), rounded `2px` focus borders (`#3b82f6` focus, `#30a46c` verified `PASS`, `#e5484d` honest `FAIL`), selective soft spotlight dimming on verified `check` assertions, whole-word top-zone technical callout pills clear of bottom captions, and a crisp `3px` top playback progress rail.
- **Synchronization preserved:** Identity `1:1` time mapping (`editing/time-mapping.json`) keeps existing Kokoro voiceover (`-c:a copy`), selectable `mov_text` English subtitle track (`-c:s copy`), WebVTT captions, SRT subtitles, JSON transcripts, and chapters **bit-for-bit synchronized**.
- **Output & savings:** **21 / 21 `PASS` (`0` failed)**, total size reduced from `548.51 MiB` (`final.mp4`) to **`181.86 MiB`** (`final-enhanced.mp4`, H.264 `CRF 19`, `yuv420p`, `+faststart`). Original silent `final/*.mp4` and unenhanced narrated `output/final.mp4` remain untouched. `humanVisualReview` is honestly marked **`PENDING`** on all 21 exports (pilot `09` frames were visually inspected).
- **Commands:** `pnpm media:effects --case <slug>`, `pnpm media:preview --case <slug>`, `pnpm media:effects --all`, `pnpm media:render --all`.
- **Production CDN:** Hosted on Cloudflare R2 bucket `synclab-case-studies` behind custom domain **`https://media.vaahansafe.com`** (rate-limited `*.r2.dev` URL disabled; HTTP `206` byte-range seeking and CORS enabled). Set `VITE_CASE_STUDIES_MEDIA_BASE_URL=https://media.vaahansafe.com` in Vercel and redeploy.

## Media Production Pipeline (`video-audio-transcript`)

- **TTS provider:** `kokoro-onnx` `0.7.0` (**Apache-2.0**, 100% local/offline inference once model weights are cached in gitignored `test-results/tts-models/`: `kokoro-v1.0.int8.onnx` 88.1 MiB + `voices-v1.0.bin` 26.9 MiB). Consistent English narrator voice: **`am_michael`**.
- **Pronunciation dictionary:** [pronunciation.json](../../.agents/skills/video-audio-transcript/references/pronunciation.json) maps SyncLab, SQLite, PostgreSQL, Supabase, OPFS, SAH Pool, CRDT, Merkle, Idempotency, WebVTT, FFprobe, LUFS, and related technical terms for TTS while preserving canonical spelling in captions and transcripts.
- **Pipeline scripts:**
  - [scripts/media/tts_worker.py](../../scripts/media/tts_worker.py) — content-hash cached segment synthesis (`48 kHz` mono 16-bit PCM WAV), supporting `kokoro`, `edge`, and `sapi`.
  - [scripts/media/produce-case-studies.mjs](../../scripts/media/produce-case-studies.mjs) — sample-accurate `48 kHz` PCM timeline assembly, bounded `atempo` (`<= 1.22x`) alignment with zero word truncation, two-pass EBU R128 loudness normalization (`-16 LUFS`, `-1.5 dBTP`), lossless H.264 stream-copy MP4 export (`aac` `192 kbps` `48 kHz`, selectable `mov_text` English subtitle track, `+faststart`), SRT/WebVTT/JSON/TXT generation, WebP thumbnail extraction, optional `--burn-captions` MP4 (`final-captioned.mp4`), optional `--preview` 20s clip, and full FFmpeg decode + FFprobe validation.
- **Original footage preserved:** Silent originals remain untouched under `test-results/case-studies/final/*.mp4`. Processed exports live under `test-results/case-studies/production/<slug>/`.

### Package Commands

```bash
# Produce one case study end-to-end
pnpm media:produce --case offline-first-recovery

# Produce all validated recordings (resumable, failure-isolated)
pnpm media:produce --all --preview

# Produce with optional burned-in captions variant
pnpm media:produce --case offline-first-recovery --burn-captions

# Validate all completed exports
pnpm media:validate

# Regenerate narration WAVs only / captions & transcripts only
pnpm media:narrate --case offline-first-recovery
pnpm media:captions --case offline-first-recovery
```

### Output Structure (per slug)

```text
test-results/case-studies/production/<slug>/
  source/manifest-entry.json
  audio/voiceover.wav               # 48 kHz mono PCM, two-pass -16 LUFS
  audio/segments/<seg>.wav          # Content-hash cached segment WAVs
  transcript/narration.txt          # Plain text transcript
  transcript/transcript.json        # Interactive timestamped transcript
  transcript/captions.srt           # Sequential SubRip subtitles
  transcript/captions.vtt           # UTF-8 WebVTT captions (primary browser track)
  metadata/narration-script.json
  metadata/chapters.json
  metadata/validation.json          # Automated QA + humanListeningReview: PENDING
  output/final.mp4                  # Video copied, AAC 192k + mov_text subtitles
  output/final-captioned.mp4        # Generated when --burn-captions is passed
  output/preview.mp4                # Generated when --preview is passed
  output/thumbnail.webp             # Real workflow frame extracted via libwebp
```

## Validation Summary

- **Processed & automated QA `PASS`:** **21 / 21** recordings (`00`, `01`, `03`–`16`, `20`, `M1`, `S1`, `S2`, `S3`), **`0` failed**.
  - All 21 exports passed H.264/AAC/mov_text stream checks, duration preservation, full FFmpeg decode (`-f null -`), non-empty audio, zero clipping, and non-overlapping captions inside video duration.
  - Integrated loudness across all 21 exports: **`-16.35` to `-16.59 LUFS`**.
  - `humanListeningReview` is honestly marked **`PENDING`** on all 21 exports (automated QA does not replace human subjective listening review).
- **Workflow verification checks preserved honestly:** `03` (Data Foundation) and `07` (Persistent Operation Queues) remain marked **`FAIL`** matching their recorded footage.
- **Blocked topics excluded from playback (`4`):** `02` (Team collaboration), `17` (Realtime collaboration), `18` (Notifications, audit & activity), `19` (Project settings & lifecycle). No recordings exist for these topics.

## Media Hosting & Delivery

- **Zero bundled MP4s:** `apps/web/vite.config.ts` serves `/case-studies-media/*` during dev/preview with HTTP `206 Partial Content` byte-range support, strict prefix allowlisting (`final/`, `production/`, `thumbnails/`, `captions/`, `evidence/`, `manifest.json`), and path-traversal guards.
- For production deployment, upload `final.mp4`, `captions.vtt`, `captions.srt`, `narration.txt`, and `thumbnail.webp` to Cloudflare R2, Supabase Storage, or a CDN and set `VITE_CASE_STUDIES_MEDIA_BASE_URL`.
- **Security & privacy:** `test-results/` is gitignored so large binaries and model weights are never committed. All demonstration recordings use isolated lab fixtures; no real credentials or personal emails are included in generated narration scripts or transcripts.

## Studio Integration & Components

- `apps/web/src/features/case-studies/types.ts` (extended with `hasAudio`, `ttsProvider`, `voice`, `loudnessLufs`, `captionsSrtPath`, `narrationTxtPath`, `transcriptJsonPath`, `humanListeningReview`)
- `apps/web/src/features/case-studies/case-studies-api.ts`
- `apps/web/src/features/case-studies/case-studies-manifest.generated.ts` (regenerated by `scripts/generate-case-studies-catalog.mjs`)
- `apps/web/src/features/case-studies/CaseStudyVideoPlayer.tsx` (16:9 player, `Narrated` / `Silent capture` indicator, unmuted on manual play when narrated, volume/mute icons, speed, CC toggle, PiP, Fullscreen, retry preserving position)
- `apps/web/src/features/case-studies/CaseStudyChapters.tsx` (curved Docs sidebar tree branch, equal-height desktop scroll panel, collapsible mobile/tablet accordion, single-line clamp + hover tooltips)
- `apps/web/src/features/case-studies/CaseStudyDetailPage.tsx` (`Overview`, `Implementation`, `Results` with Voiceover QA row, grouped `Resources`, searchable `Transcript` with `VTT`/`SRT`/`TXT` downloads, compact YouTube-style related cards, neutral Previous/Next nav)
- `apps/web/src/features/case-studies/CaseStudiesStudioPage.tsx` (search, filter popover, Grid/Row YouTube-style toggle persisted in `localStorage`)

## Troubleshooting

- **Missing FFmpeg/FFprobe:** Place pinned `@ffmpeg-installer/win32-x64` / `@ffprobe-installer/win32-x64` under `test-results/capture-tools/` or install FFmpeg globally on `PATH`.
- **Kokoro model download fails:** Verify outbound HTTPS to GitHub releases, or pass `--provider sapi` for built-in Windows offline speech synthesis (lower voice naturalness).
- **Re-recording or script edits:** Update `test-results/case-studies/captions/<id>-*.vtt` or `narration-script.json`, re-run `pnpm media:produce --case <slug>`, then `node scripts/generate-case-studies-catalog.mjs`.

## Playback Progress Boundary

Playback progress persists strictly in browser `localStorage` (`synclab.case-studies.progress.v1`) and is explicitly labeled as local-only — cross-device progress sync is not claimed.
