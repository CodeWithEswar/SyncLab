---
name: video-audio-transcript
description: Analyze recorded software workflows, generate technical narration, synchronize voiceover and transcripts, and export validated videos using FFmpeg.
---

# Video Audio & Transcript Production Skill

Reusable media production workflow for SyncLab Case Studies Studio and future recorded engineering walkthroughs.

**Principle:** Preserve original recordings, narrate only what is actually visible and verified in the recording, keep audio and captions tightly synchronized to the recorded timeline, and report honest automated vs. human listening validation statuses.

## Prerequisites

1. **FFmpeg & FFprobe** (full build with `libx264`, `aac`, `pcm_s16le`, `mov_text`, `loudnorm`, `apad`, `adelay`, `amix`, `subtitles`).
   - Verify with `ffmpeg -version` and `ffprobe -version`.
2. **Node.js `>= 22`** (matches repository root `package.json`).
3. **Python 3** with an approved free/local TTS provider (evaluated in priority order):
   - **Preferred local neural TTS:** `kokoro-onnx` (Apache-2.0, fully offline once model weights are cached locally, natural human-like voices such as `am_michael` / `af_heart`).
   - **Alternative local TTS:** `piper-tts` or OS speech synthesis (`System.Speech` on Windows) only when neural weights cannot be installed.
   - **Alternative cloud neural TTS:** `edge-tts` (no API key, requires outbound network; sends script text externally — document provider honestly in manifest).
   - Never introduce paid cloud APIs or clone/impersonate real people without explicit authorization.
   - Never commit API keys or secrets.

## Pipeline Architecture

Every recording follows the same 9 deterministic stages:

1. **Discovery & Metadata Probe** — Scan source recordings (`manifest.json`, `final/*.mp4`, `captions/*.vtt`, `evidence/*.json`). Probe streams, codecs, duration, resolution, FPS, and existing audio tracks with `ffprobe -v error -show_format -show_streams -of json`.
2. **Timeline & Evidence Analysis** — Build a real event timeline from recording logs, WebVTT cues, `evidence/*-media.json`, and `manifest.json`. Never invent timestamps or describe unrecorded behavior.
3. **Technical Narration Script** — Author concise, educator-tone English narration (target `130–155` WPM) covering: problem → initial state → visible action → internal mechanism → observed result → honest verification outcome → technical takeaway.
   - Apply the **pronunciation dictionary** (`references/pronunciation.json`) when sending text to TTS while keeping exact technical spelling in transcripts and captions.
4. **Segmented Voiceover Synthesis** — Generate each segment independently as lossless `48 kHz` mono PCM WAV (`audio/segments/<id>.wav`) cached by SHA-256 hash of `(provider, voice, speed, spokenText)`. Unchanged segments are never regenerated.
5. **Timeline Alignment & Assembly** — Measure actual WAV duration of each segment against its allocated video interval. If a segment overflows its slot, shorten/rewrite the script or trim pause headroom instead of unnaturally accelerating speech or truncating words. Assemble into a single duration-matched `audio/voiceover.wav` padded with silence to match exact video duration (`VIDEO_DURATION_SECONDS`).
6. **Loudness Normalization & Audio Mixing** — Apply two-pass EBU R128 loudness normalization (`loudnorm=I=-16:TP=-1.5:LRA=11`) at `48 kHz`.
   - Silent source → add narration track.
   - Unwanted system noise → replace with narration track.
   - Meaningful original audio → mix with `sidechaincompress` / `amix` ducking.
   - No background music by default.
7. **Synchronized Transcript & Captions** — Generate directly from the **actual assembled segment start/end times**:
   - `transcript/narration.txt` (plain text)
   - `transcript/transcript.json` (interactive clickable cues with `id`, `startMs`, `endMs`, `text`)
   - `transcript/captions.srt` (sequential SubRip, comma decimal, validated non-overlapping)
   - `transcript/captions.vtt` (UTF-8 WebVTT, primary browser caption format)
   - `metadata/chapters.json` (real workflow transition markers)
8. **FFmpeg Export (Preserving Source Quality)**
   - Browser-compatible H.264 source: stream-copy video (`-c:v copy`), encode audio AAC `192 kbps` `48 kHz` (`-c:a aac -b:a 192k -ar 48000`), embed selectable subtitle track (`-c:s mov_text -metadata:s:s:0 language=eng`), align explicitly with `-t VIDEO_DURATION_SECONDS` (never blindly rely on `-shortest`), and enable `-movflags +faststart`.
   - Incompatible container/codec: transcode with `-c:v libx264 -preset medium -crf 18 -pix_fmt yuv420p` preserving original resolution and aspect ratio.
   - Optional burned-in caption variant (`output/final-captioned.mp4`) using the `subtitles` filter with safe margins and Windows path escaping (never replace the clean selectable-caption primary MP4).
   - Extract real thumbnail (`output/thumbnail.webp` or preserve verified frame PNG).
9. **Automated Validation & Honest Reporting**
   - Full decode check: `ffmpeg -v error -i final.mp4 -f null -`
   - Stream/duration/loudness verification via `ffprobe` and `ebur128`/`volumedetect`
   - Validate non-empty audio, exact duration tolerance (`±0.25s`), sequential non-overlapping captions inside video duration, and no sensitive data leaks.
   - Distinguish **automated validation** from **human listening review** in `validation.json` and `manifest.json`.

## Output Directory Structure

Original recordings are **never overwritten**. Intermediate and final assets live outside the JS bundle:

```text
test-results/case-studies/
  final/<id>-<slug>.mp4                # Original silent recording (preserved intact)
  production/
    <slug>/
      source/manifest-entry.json       # Reference to preserved original + checksum
      audio/
        voiceover.wav                  # Full duration-matched 48 kHz PCM narration
        segments/<seg-id>.wav          # Content-hash cached segment WAVs
      transcript/
        narration.txt                  # Plain text transcript
        transcript.json                # Interactive timestamped transcript
        captions.srt                   # SubRip subtitles
        captions.vtt                   # Browser WebVTT captions (actual spoken timing)
      metadata/
        narration-script.json          # Authored segment plan + timeline bounds
        chapters.json                  # Workflow chapters
        validation.json                # FFprobe, decode, loudness, & caption QA
      output/
        final.mp4                      # Narrated MP4 (video copied, AAC + mov_text)
        final-captioned.mp4            # Optional burned-in captions variant
        thumbnail.webp                 # Extracted real workflow thumbnail
```

## SyncLab CLI Commands

```bash
# Process one case study end-to-end
pnpm media:produce --case offline-first-recovery

# Process all available validated recordings (resumable, failure-isolated)
pnpm media:produce --all

# Validate all completed media outputs
pnpm media:validate

# Regenerate narration segments and voiceover track only
pnpm media:narrate --case offline-first-recovery

# Regenerate SRT, WebVTT, JSON transcript, and chapters only
pnpm media:captions --case offline-first-recovery
```

Optional flags: `--burn-captions`, `--preview`, `--force`, `--provider <auto|kokoro|edge|sapi>`, `--voice <name>`.

## Security & Privacy Rules

- Inspect recordings and transcripts before publication for API keys, passwords, JWTs, access tokens, personal emails, or sensitive production data.
- Never silently rewrite `FAIL` verification outcomes as `PASS`.
- Never bundle large MP4 binaries into `apps/web/dist/`; serve via byte-range middleware locally or authorized external media storage (`VITE_CASE_STUDIES_MEDIA_BASE_URL`).

## Reference Files

- [Pronunciation Dictionary](./references/pronunciation.json)
- [Video Motion Effects Skill](../video-motion-effects/SKILL.md)
- [SyncLab Pipeline Script](../../../scripts/media/produce-case-studies.mjs)
- [Case Studies Catalog Generator](../../../scripts/generate-case-studies-catalog.mjs)
- [Case Studies Media Documentation](../../../docs/reports/case-studies-studio-detail-page.md)
