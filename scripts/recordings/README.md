# SyncLab capture tools

Run from the repository root on Windows x64 with Node 24, pnpm, a built SyncLab checkout and a Playwright-compatible Chromium headless shell. Use a **fresh working copy** for a new campaign. Filenames are stable and a new take overwrites earlier output for that ID. Keep raw material in the ignored test-results folder and outside any public package.

## Isolated preview

Install the pinned recording tools into their own folder. Use the cached Playwright shell revision 1255 or point CHROMIUM_PATH at the installed shell. Playwright video also needs its FFmpeg helper. If the browser cache is empty, use the local Playwright Core CLI to install Chromium.

```powershell
npm install --prefix test-results/capture-tools --ignore-scripts --no-audit --no-fund playwright-core@1.66.1 @ffmpeg-installer/win32-x64@4.1.0 @ffprobe-installer/win32-x64@5.1.0
$env:VITE_APP_URL='http://127.0.0.1:4179'
$env:VITE_API_BASE_URL='http://127.0.0.1:4199'
$env:VITE_SUPABASE_URL='http://127.0.0.1:4198'
$env:VITE_SUPABASE_PUBLISHABLE_KEY='guest-preview-only'
pnpm --filter @synclab/web exec vite build --outDir ../../test-results/web-preview
pnpm --filter @synclab/web exec vite preview --outDir ../../test-results/web-preview --port 4179
```

Keep the two placeholder backend ports unused. Guest labs use local state. Case 20 separately reads the public status page from the existing app on port 5173. The preview assets supply the existing Inter and JetBrains Mono fonts for the slides.

## Record and review

Use another terminal. First run the pilot, inspect raw/pilot.webm for readability and verify its dimensions. PROBE=1 skips video and shortens reading holds for a trial run. Run real captures with PROBE unset. Each case creates a fresh guest context and closes it before saving its WebM. Failed takes go to failed/ and diagnostic snapshots go to review/.

```powershell
node scripts/recordings/capture.mjs
$cases = '04 05 06 07 08 09 10 11 12 13 14 15 16 20 M1 S1 S2 S3'.Split(' ')
node scripts/recordings/labs.mjs @cases
node scripts/recordings/export.mjs @cases
node scripts/recordings/verify.mjs @cases
```

Inspect evidence and review sheets before approving the captions and title cards. The showcase uses take-specific excerpt offsets in showcase.mjs. Check timing and observed results against any new source before rendering.

```powershell
node scripts/recordings/showcase.mjs
node scripts/recordings/verify.mjs 00
```

## Account takes

Use only the designated signed-in demo session. Start `node scripts/recordings/tab-recorder.mjs` and open http://127.0.0.1:44893 in the same browser. Select only the SyncLab application tab using the browser picker. Check its preview and ensure the account menu is closed and private information is hidden. Record the workflow, click Finish and wait for local save before closing or switching sources. Stop sharing and stop the helper when done.

The recorder accepts only tab video without audio. It stores the local capture after Finish. The in-app browser uses its own Playwright controls for the signed-in actions. No cookies or credentials are exported. The two takes in inapp.mjs refer to the original private WebMs. To use a replacement take, supply a raw/accounts.json object keyed by case ID with an array of the filename timestamp string, trim start in seconds, pairs of relative seconds and caption text, and a reviewed evidence note. Review the mask position and every visible account field before sharing. Do not use captured data as an authentication fixture.

```powershell
node scripts/recordings/inapp.mjs 01 03
node scripts/recordings/verify.mjs 01 03
```

## Package

Run `node scripts/recordings/report.mjs` after reviewing all evidence. This is the January 2027 campaign report. The observations, IDs, seeds, dates, commit, expected outcomes and checks in report.mjs are specific to these takes. Reconcile them and catalog.mjs against new evidence before reusing the report. The script checks identity continuity, receipt counts, caption intervals, media sizes and hashes. Package only final, captions, thumbnails, evidence, manifest.json, recording-report.md and these scripts. Keep raw, failed and review directories private.
