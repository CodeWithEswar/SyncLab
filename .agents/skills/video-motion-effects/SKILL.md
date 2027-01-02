---
name: video-motion-effects
description: Transform recorded software workflows into professional product demonstration videos using intelligent zoom, camera movement, cursor effects, motion graphics, synchronized annotations and validated media rendering.
---

# Video Motion Effects Skill

Reusable post-production enhancement workflow integrated with [`video-audio-transcript`](../video-audio-transcript/SKILL.md) for SyncLab Case Studies Studio.

**Principle:** Every motion effect guides viewer attention toward real application interactions, state transitions, and verified results. Never fabricate cursor coordinates, fake metrics, or misleading success indicators. Always preserve both the original silent recording and the original narrated export.

## Integration with `video-audio-transcript`

This skill operates directly on validated outputs produced by `video-audio-transcript`:

- Input video: `test-results/case-studies/production/<slug>/output/final.mp4` (lossless narrated H.264 + AAC 48 kHz + `mov_text`)
- Input timing: `transcript/transcript.json`, `metadata/chapters.json`, `metadata/validation.json`
- Optional event metadata: `test-results/case-studies/raw/<id>-cues.json` (real Playwright action timestamps & `check` assertions)
- Output video: `output/final-enhanced.mp4` (never overwrites `final.mp4` or silent source)
- Preview clip: `previews/effects-preview.mp4` (`20s` representative narrated excerpt)

## Tools Used

- **OpenCV (`cv2`) + NumPy:** Downscaled (`320×180`) frame-difference heatmap analysis (`cv2.absdiff`) to detect real UI change regions per narration cue — zero invented coordinates.
- **Pillow (`PIL`):** Crisp anti-aliased overlays (rounded focus rectangles, subtle spotlights, technical callout pills, chapter progress rail, branded intro/chapter labels) using system sans-serif and monospace TTF fonts.
- **FFmpeg + FFprobe:** Pipe-based `libx264` (`yuv420p`, `-crf 19`, `-preset fast`, `+faststart`) encoding with lossless audio (`-c:a copy`) and subtitle (`-c:s copy`) stream preservation, plus full decode validation.

## Editing & Restraint Policy

- **Camera Zoom:** `1.00×` full interface by default; smooth `easeInOutCubic` (`550 ms` in / `600 ms` out) contextual zoom `1.22×–1.38×` strictly toward OpenCV-detected active regions. Clamped cleanly to frame boundaries — zero black borders.
- **Cursor Integrity:** Only render cursor movement/ripples from real recorded pointer coordinates. When Playwright did not log raw pointer coordinates, record `"source": "not-captured-by-playwright"` in `editing/cursor-events.json` and use **focus rectangles + subtle change ripples** anchored to verified pixel-diff regions instead.
- **Spotlight:** Subtle surrounding dimming (`<= 28%` alpha) reserved for key verified moments (`check` assertions or primary state transitions).
- **Technical Callouts:** Concise labels positioned clear of the bottom caption safe zone, with honest semantic colors (`#3b82f6` focus, `#30a46c` verified `PASS`, `#e5484d` honest `FAIL`).
- **Timeline Integrity:** Identity `1:1` time mapping (`editing/time-mapping.json`) keeps existing Kokoro voiceover, WebVTT captions, SRT subtitles, JSON transcripts, and chapter timestamps **bit-for-bit synchronized** with zero drift.
- **Accessibility:** Restrained motion, zero rapid flashing, zero background music by default, selectable captions preserved. Reduced-motion settings inside the app cannot disable effects baked into an MP4 — keep `output/final.mp4` (unenhanced narrated version) alongside `output/final-enhanced.mp4`.

## Output Structure

```text
test-results/case-studies/production/<slug>/
  editing/
    source-timeline.json      # Source video metrics & cue intervals
    effects-timeline.json     # Planned zoom, focus, spotlight & callout effects
    camera-keyframes.json     # Smoothly interpolated camera keyframes
    cursor-events.json        # Honest cursor availability record
    time-mapping.json         # Identity 1:1 source-to-output timestamp mapping
  previews/
    effects-preview.mp4       # Representative 20s narrated preview
  output/
    final.mp4                 # Original narrated export (preserved untouched)
    final-enhanced.mp4        # Enhanced product-demo export (H.264 + AAC + mov_text)
    thumbnail.webp            # Real workflow thumbnail
  metadata/
    enhanced-validation.json  # FFprobe, full decode, duration & humanVisualReview: PENDING
```

## SyncLab CLI Commands

```bash
# Enhance one case study (edits + preview + final-enhanced.mp4 + validation)
pnpm media:effects --case offline-first-recovery

# Generate effects timeline & 20s preview only
pnpm media:preview --case offline-first-recovery

# Batch enhance all 21 narrated recordings (resumable, failure-isolated)
pnpm media:effects --all
pnpm media:render --all
```

## Quality Assurance Checklist

- Full decode check: `ffmpeg -v error -i final-enhanced.mp4 -f null -`
- Verify exact duration delta (`<= 0.15s`), `1920×1080` `yuv420p` H.264, `aac` `48 kHz`, `mov_text` subtitle stream
- Inspect extracted frames (`read_file` on PNGs) confirming zero black borders, legible UI text, accurate focus targets, and clear caption safe zones
- Mark `humanVisualReview: "PENDING"` until reviewed directly by a human
