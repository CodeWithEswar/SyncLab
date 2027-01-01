#!/usr/bin/env python3
"""
Reusable local TTS worker for SyncLab Case Studies Studio.
Supports:
  - kokoro: Apache-2.0 local neural TTS via kokoro-onnx (default, fully offline once cached)
  - edge:   Microsoft Edge neural TTS via edge-tts (requires outbound network, no API key)
  - sapi:   Windows built-in System.Speech offline fallback

Input: JSON manifest via --input <path> with:
  {
    "provider": "kokoro" | "edge" | "sapi" | "auto",
    "voice": "am_michael",
    "speed": 1.0,
    "modelDir": "test-results/tts-models",
    "segments": [{ "id": "seg-01", "spokenText": "...", "outWav": "..." }]
  }

Writes lossless 48 kHz mono 16-bit PCM WAV files (skipping cached files when up to date)
and emits JSON summary with measured durations to stdout.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import subprocess
import sys
import urllib.request
import wave
from pathlib import Path
from typing import Any

KOKORO_RELEASE_BASE = (
    "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0"
)
KOKORO_MODEL_FILES = (
    ("kokoro-v1.0.int8.onnx", f"{KOKORO_RELEASE_BASE}/kokoro-v1.0.int8.onnx"),
    ("voices-v1.0.bin", f"{KOKORO_RELEASE_BASE}/voices-v1.0.bin"),
)
TARGET_SAMPLE_RATE = 48000


def ensure_kokoro_models(model_dir: Path) -> tuple[Path, Path]:
    model_dir.mkdir(parents=True, exist_ok=True)
    paths: list[Path] = []
    for filename, url in KOKORO_MODEL_FILES:
        dest = model_dir / filename
        if not dest.exists() or dest.stat().st_size < 1_000_000:
            tmp = dest.with_suffix(dest.suffix + ".part")
            print(f"[tts] downloading {filename} -> {dest}", file=sys.stderr, flush=True)
            urllib.request.urlretrieve(url, tmp)
            tmp.replace(dest)
            print(
                f"[tts] downloaded {filename} ({dest.stat().st_size / (1024*1024):.1f} MiB)",
                file=sys.stderr,
                flush=True,
            )
        paths.append(dest)
    return paths[0], paths[1]


def write_pcm16_wav_resampled(
    samples: Any,
    src_rate: int,
    out_wav: Path,
    ffmpeg_bin: str | None,
) -> float:
    import numpy as np

    arr = np.asarray(samples, dtype=np.float32)
    if arr.ndim > 1:
        arr = arr.mean(axis=1)
    peak = float(np.max(np.abs(arr))) if arr.size else 0.0
    if peak > 0.99:
        arr = arr * (0.99 / peak)
    pcm = np.clip(arr * 32767.0, -32768.0, 32767.0).astype(np.int16)

    out_wav.parent.mkdir(parents=True, exist_ok=True)
    if src_rate == TARGET_SAMPLE_RATE:
        with wave.open(str(out_wav), "wb") as wf:
            wf.setnchannels(1)
            wf.setsampwidth(2)
            wf.setframerate(TARGET_SAMPLE_RATE)
            wf.writeframes(pcm.tobytes())
        return pcm.size / float(TARGET_SAMPLE_RATE)

    tmp_wav = out_wav.with_suffix(".src.wav")
    with wave.open(str(tmp_wav), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(src_rate)
        wf.writeframes(pcm.tobytes())

    if ffmpeg_bin:
        subprocess.run(
            [
                ffmpeg_bin,
                "-hide_banner",
                "-loglevel",
                "error",
                "-y",
                "-i",
                str(tmp_wav),
                "-ar",
                str(TARGET_SAMPLE_RATE),
                "-ac",
                "1",
                "-c:a",
                "pcm_s16le",
                str(out_wav),
            ],
            check=True,
        )
        tmp_wav.unlink(missing_ok=True)
        return wav_duration(out_wav)

    # Pure numpy linear resample fallback if ffmpeg unavailable.
    duration = pcm.size / float(src_rate)
    out_len = max(1, int(round(duration * TARGET_SAMPLE_RATE)))
    x_old = np.linspace(0.0, 1.0, num=pcm.size, endpoint=False)
    x_new = np.linspace(0.0, 1.0, num=out_len, endpoint=False)
    resampled = np.interp(x_new, x_old, arr)
    pcm_out = np.clip(resampled * 32767.0, -32768.0, 32767.0).astype(np.int16)
    with wave.open(str(out_wav), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(TARGET_SAMPLE_RATE)
        wf.writeframes(pcm_out.tobytes())
    tmp_wav.unlink(missing_ok=True)
    return out_len / float(TARGET_SAMPLE_RATE)


def wav_duration(wav_path: Path) -> float:
    with wave.open(str(wav_path), "rb") as wf:
        frames = wf.getnframes()
        rate = wf.getframerate()
        return frames / float(rate) if rate > 0 else 0.0


def synthesize_sapi(text: str, voice: str, speed: float, out_wav: Path, ffmpeg_bin: str | None) -> float:
    out_wav.parent.mkdir(parents=True, exist_ok=True)
    tmp_wav = out_wav.with_suffix(".sapi.wav")
    rate_int = max(-5, min(5, int(round((speed - 1.0) * 6))))
    escaped_text = text.replace("'", "''")
    escaped_wav = str(tmp_wav).replace("'", "''")
    voice_clause = ""
    if voice:
        escaped_voice = voice.replace("'", "''")
        voice_clause = f"try {{ $s.SelectVoice('{escaped_voice}') }} catch {{}}"
    ps = (
        "Add-Type -AssemblyName System.Speech; "
        "$s = New-Object System.Speech.Synthesis.SpeechSynthesizer; "
        f"{voice_clause}; "
        f"$s.Rate = {rate_int}; "
        f"$s.SetOutputToWaveFile('{escaped_wav}'); "
        f"$s.Speak('{escaped_text}'); "
        "$s.Dispose()"
    )
    subprocess.run(["powershell", "-NoProfile", "-Command", ps], check=True)
    if ffmpeg_bin:
        subprocess.run(
            [
                ffmpeg_bin,
                "-hide_banner",
                "-loglevel",
                "error",
                "-y",
                "-i",
                str(tmp_wav),
                "-ar",
                str(TARGET_SAMPLE_RATE),
                "-ac",
                "1",
                "-c:a",
                "pcm_s16le",
                str(out_wav),
            ],
            check=True,
        )
        tmp_wav.unlink(missing_ok=True)
    else:
        tmp_wav.replace(out_wav)
    return wav_duration(out_wav)


def synthesize_edge(text: str, voice: str, speed: float, out_wav: Path, ffmpeg_bin: str | None) -> float:
    import asyncio
    import edge_tts

    out_wav.parent.mkdir(parents=True, exist_ok=True)
    tmp_mp3 = out_wav.with_suffix(".edge.mp3")
    pct = int(round((speed - 1.0) * 100))
    rate = f"+{pct}%" if pct >= 0 else f"{pct}%"

    async def run() -> None:
        comm = edge_tts.Communicate(text=text, voice=voice or "en-US-AndrewNeural", rate=rate)
        await comm.save(str(tmp_mp3))

    asyncio.run(run())
    if not ffmpeg_bin:
        raise RuntimeError("FFmpeg is required to convert edge-tts MP3 output to 48 kHz PCM WAV.")
    subprocess.run(
        [
            ffmpeg_bin,
            "-hide_banner",
            "-loglevel",
            "error",
            "-y",
            "-i",
            str(tmp_mp3),
            "-ar",
            str(TARGET_SAMPLE_RATE),
            "-ac",
            "1",
            "-c:a",
            "pcm_s16le",
            str(out_wav),
        ],
        check=True,
    )
    tmp_mp3.unlink(missing_ok=True)
    return wav_duration(out_wav)


def resolve_provider(requested: str) -> str:
    if requested != "auto":
        return requested
    try:
        import kokoro_onnx  # noqa: F401
        return "kokoro"
    except ImportError:
        pass
    try:
        import edge_tts  # noqa: F401
        return "edge"
    except ImportError:
        pass
    if os.name == "nt":
        return "sapi"
    raise RuntimeError("No supported TTS provider installed (tried kokoro-onnx, edge-tts, sapi).")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True, help="Path to JSON synthesis request")
    args = parser.parse_args()

    payload = json.loads(Path(args.input).read_text(encoding="utf-8"))
    provider = resolve_provider(payload.get("provider", "auto"))
    voice = payload.get("voice") or (
        "am_michael"
        if provider == "kokoro"
        else "en-US-AndrewNeural"
        if provider == "edge"
        else "Microsoft David Desktop"
    )
    speed = float(payload.get("speed", 1.0))
    model_dir = Path(payload.get("modelDir", "test-results/tts-models"))
    ffmpeg_bin = payload.get("ffmpegBin") or None
    force = bool(payload.get("force", False))
    segments = payload.get("segments", [])

    kokoro = None
    if provider == "kokoro":
        from kokoro_onnx import Kokoro

        model_path, voices_path = ensure_kokoro_models(model_dir)
        kokoro = Kokoro(str(model_path), str(voices_path))

    results: list[dict[str, Any]] = []
    for seg in segments:
        seg_id = seg["id"]
        spoken_text = seg["spokenText"].strip()
        seg_speed = float(seg.get("speed", speed))
        out_wav = Path(seg["outWav"])
        hash_file = out_wav.with_suffix(".sha256")
        cache_key = hashlib.sha256(
            f"{provider}|{voice}|{seg_speed:.3f}|{spoken_text}".encode("utf-8")
        ).hexdigest()

        if (
            not force
            and out_wav.exists()
            and out_wav.stat().st_size > 1000
            and hash_file.exists()
            and hash_file.read_text(encoding="utf-8").strip() == cache_key
        ):
            dur = wav_duration(out_wav)
            results.append({"id": seg_id, "wav": str(out_wav), "durationSec": round(dur, 4), "cached": True})
            continue

        if provider == "kokoro":
            assert kokoro is not None
            samples, sample_rate = kokoro.create(
                spoken_text,
                voice=voice,
                speed=seg_speed,
                lang="en-us",
            )
            dur = write_pcm16_wav_resampled(samples, int(sample_rate), out_wav, ffmpeg_bin)
        elif provider == "edge":
            dur = synthesize_edge(spoken_text, voice, seg_speed, out_wav, ffmpeg_bin)
        elif provider == "sapi":
            dur = synthesize_sapi(spoken_text, voice, seg_speed, out_wav, ffmpeg_bin)
        else:
            raise RuntimeError(f"Unsupported provider: {provider}")

        hash_file.write_text(cache_key, encoding="utf-8")
        results.append(
            {"id": seg_id, "wav": str(out_wav), "durationSec": round(dur, 4), "cached": False}
        )

    print(
        json.dumps(
            {
                "provider": provider,
                "voice": voice,
                "modelLicense": "Apache-2.0" if provider == "kokoro" else "provider-terms",
                "segments": results,
            }
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
