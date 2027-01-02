#!/usr/bin/env python3
"""
SyncLab Automated Screen Studio-Style Video Enhancement Engine.

Uses:
  - OpenCV (`cv2`) to detect REAL active UI change regions per narration cue
    (never invents fake cursor coordinates or fabricated interactions).
  - Pillow (`PIL`) to composite crisp, restrained SyncLab-branded overlays:
      * Smooth `easeInOutCubic` camera zoom & pan (strictly clamped — zero black borders)
      * Rounded focus rectangles & subtle change ripples
      * Selective soft spotlight dimming on verified check moments
      * Concise technical callout pills clear of the bottom caption safe zone
      * Minimal top progress rail & subtle chapter context chip
  - FFmpeg pipe to encode `libx264` yuv420p (`-crf 19`, `-preset fast`, `+faststart`)
    while stream-copying the exact existing AAC 48 kHz narration & `mov_text` subtitles
    so audio, captions, transcript, and chapters remain 100% synchronized.
"""

from __future__ import annotations

import argparse
import json
import math
import os
import subprocess
import sys
import time
from pathlib import Path
from typing import Any

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

# Design-system tokens aligned with SyncLab DESIGN.md (dark zinc + functional blue).
COLOR_BLUE = (59, 130, 246)      # #3b82f6 interactive outline
COLOR_BLUE_SOFT = (147, 197, 253) # #93c5fd interactive foreground
COLOR_GREEN = (48, 164, 108)     # #30a46c verified PASS
COLOR_RED = (229, 72, 77)        # #e5484d honest FAIL
COLOR_CARD = (24, 24, 27)        # #18181b dark card surface
COLOR_BORDER = (63, 63, 70)      # #3f3f46 strong border
COLOR_TEXT = (250, 250, 250)     # #fafafa primary ink
COLOR_MUTED = (161, 161, 170)    # #a1a1aa secondary ink

FONT_SANS_CANDIDATES = [
    r"C:\Windows\Fonts\segoeuib.ttf",
    r"C:\Windows\Fonts\arialbd.ttf",
    r"C:\Windows\Fonts\segoeui.ttf",
    r"C:\Windows\Fonts\arial.ttf",
]
FONT_REG_CANDIDATES = [
    r"C:\Windows\Fonts\segoeui.ttf",
    r"C:\Windows\Fonts\arial.ttf",
]
FONT_MONO_CANDIDATES = [
    r"C:\Windows\Fonts\consolab.ttf",
    r"C:\Windows\Fonts\consola.ttf",
    r"C:\Windows\Fonts\courbd.ttf",
]


def load_font(candidates: list[str], size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    for path in candidates:
        if Path(path).exists():
            try:
                return ImageFont.truetype(path, size=size)
            except Exception:
                continue
    return ImageFont.load_default()


def ease_in_out_cubic(t: float) -> float:
    t = max(0.0, min(1.0, t))
    if t < 0.5:
        return 4.0 * t * t * t
    return 1.0 - math.pow(-2.0 * t + 2.0, 3) / 2.0


def ease_out_cubic(t: float) -> float:
    t = max(0.0, min(1.0, t))
    return 1.0 - math.pow(1.0 - t, 3)


def clamp(v: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, v))


def shorten_callout(text: str, max_len: int = 68) -> str:
    clean = " ".join(text.replace("—", "·").split())
    if clean.endswith("."):
        clean = clean[:-1]
    if len(clean) <= max_len:
        return clean
    clipped = clean[:max_len].rsplit(" ", 1)[0].rstrip(" ,;:-.")
    return f"{clipped}…" if clipped else clean[: max_len - 1] + "…"


def analyze_cue_regions(
    video_path: Path,
    cues: list[dict[str, Any]],
    check_times_sec: set[float],
    width: int,
    height: int,
    duration_sec: float,
) -> list[dict[str, Any]]:
    """
    Samples each narration cue window via OpenCV on a downscaled 320x180 buffer
    to find the REAL pixel-difference centroid and bounding box inside the app area.
    """
    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        raise RuntimeError(f"OpenCV failed to open video: {video_path}")

    sw, sh = 320, 180
    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or duration_sec * fps)

    # Exclude top browser chrome strip (~5%) and bottom caption safe zone (~14%).
    roi_y0, roi_y1 = int(sh * 0.06), int(sh * 0.85)
    roi_x0, roi_x1 = int(sw * 0.03), int(sw * 0.97)

    analyzed: list[dict[str, Any]] = []
    for idx, cue in enumerate(cues):
        start_s = float(cue["startMs"]) / 1000.0
        end_s = float(cue["endMs"]) / 1000.0
        # Skip intro card (first 4.0s) and closing card (last 4.0s) so title cards stay 1.0x.
        if start_s < 4.0 or start_s > max(4.5, duration_sec - 4.5):
            continue
        if end_s - start_s < 1.2:
            continue

        # Compare settled start vs settled end frame first so transient dialogs/toasts cancel out.
        start_fidx = max(0, min(total_frames - 1, int(round((start_s + 0.15) * fps))))
        mid_fidx = max(0, min(total_frames - 1, int(round((start_s + (end_s - start_s) * 0.55) * fps))))
        end_fidx = max(0, min(total_frames - 1, int(round((end_s - 0.15) * fps))))

        frames_gray: list[np.ndarray] = []
        for fidx in (start_fidx, mid_fidx, end_fidx):
            cap.set(cv2.CAP_PROP_POS_FRAMES, fidx)
            ok, frame = cap.read()
            if not ok or frame is None:
                continue
            small = cv2.resize(frame, (sw, sh), interpolation=cv2.INTER_AREA)
            frames_gray.append(cv2.cvtColor(small, cv2.COLOR_BGR2GRAY))

        if len(frames_gray) < 2:
            continue

        # Persistent change map (end vs start) weighted with mid-to-end state.
        diff_persist = cv2.absdiff(frames_gray[-1], frames_gray[0]).astype(np.float32)
        if len(frames_gray) == 3:
            diff_mid = cv2.absdiff(frames_gray[2], frames_gray[1]).astype(np.float32)
            accum = diff_persist * 0.8 + diff_mid * 0.2
        else:
            accum = diff_persist

        # Mask strictly to app viewport.
        mask = np.zeros_like(accum)
        mask[roi_y0:roi_y1, roi_x0:roi_x1] = 1.0
        accum *= mask

        # Ignore tiny noise / full-page flashes.
        thresh = (accum > 20.0).astype(np.uint8)
        changed_ratio = float(np.sum(thresh)) / float((roi_y1 - roi_y0) * (roi_x1 - roi_x0))
        if changed_ratio < 0.002 or changed_ratio > 0.72:
            continue

        # Smooth heatmap to merge adjacent UI changes into one meaningful region.
        kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (9, 7))
        dilated = cv2.dilate(thresh, kernel, iterations=2)
        num_labels, labels, stats, centroids = cv2.connectedComponentsWithStats(dilated)

        # Also measure actual visible UI brightness on the final settled frame so we never box empty black space.
        settled_gray = frames_gray[-1]
        best_label = -1
        best_score = 0.0
        for lbl in range(1, num_labels):
            area = int(stats[lbl, cv2.CC_STAT_AREA])
            if area < 20:
                continue
            x = int(stats[lbl, cv2.CC_STAT_LEFT])
            y = int(stats[lbl, cv2.CC_STAT_TOP])
            w = int(stats[lbl, cv2.CC_STAT_WIDTH])
            h = int(stats[lbl, cv2.CC_STAT_HEIGHT])
            sub_settled = settled_gray[y : y + h, x : x + w]
            # Require real visible UI pixels in the settled frame (reject empty background disappearance).
            visible_ratio = float(np.mean(sub_settled > 18))
            if visible_ratio < 0.22:
                continue
            energy = float(np.sum(accum[labels == lbl]))
            compactness = 1.0 / (1.0 + max(0.0, (w * h) / (sw * sh * 0.20)))
            score = energy * compactness * (0.5 + visible_ratio)
            if score > best_score:
                best_score = score
                best_label = lbl

        if best_label == -1:
            continue

        bx = int(stats[best_label, cv2.CC_STAT_LEFT])
        by = int(stats[best_label, cv2.CC_STAT_TOP])
        bw = int(stats[best_label, cv2.CC_STAT_WIDTH])
        bh = int(stats[best_label, cv2.CC_STAT_HEIGHT])
        # Center strictly on the settled bounding box (never drifted toward transient debris).
        pad_x = 0.018
        pad_y = 0.022
        nx1 = clamp(bx / sw - pad_x, 0.02, 0.90)
        ny1 = clamp(by / sh - pad_y, 0.05, 0.80)
        nx2 = clamp((bx + bw) / sw + pad_x, nx1 + 0.08, 0.98)
        ny2 = clamp((by + bh) / sh + pad_y, ny1 + 0.07, 0.85)
        cx_norm = (nx1 + nx2) * 0.5
        cy_norm = (ny1 + ny2) * 0.5

        is_check = any(abs(start_s - ct) <= 1.6 for ct in check_times_sec)
        analyzed.append(
            {
                "cueIndex": idx,
                "cueId": cue["id"],
                "startMs": int(cue["startMs"]),
                "endMs": int(cue["endMs"]),
                "text": cue["text"],
                "isVerifiedCheck": is_check,
                "changedRatio": round(changed_ratio, 4),
                "target": {"x": round(cx_norm, 4), "y": round(cy_norm, 4)},
                "bbox": {
                    "x1": round(nx1, 4),
                    "y1": round(ny1, 4),
                    "x2": round(nx2, 4),
                    "y2": round(ny2, 4),
                },
            }
        )

    cap.release()
    return analyzed


def plan_effects(
    case_id: str,
    slug: str,
    verification_status: str,
    duration_sec: float,
    regions: list[dict[str, Any]],
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """
    Plans restrained, non-overlapping Screen Studio-style camera & overlay effects.
    Never crowds every cue — picks meaningful spaced interactions so pacing feels calm.
    """
    effects: list[dict[str, Any]] = []
    camera_keyframes: list[dict[str, Any]] = []

    duration_ms = int(round(duration_sec * 1000))
    last_zoom_end_ms = 0
    selected_count = 0
    max_zooms = 12 if duration_sec > 240 else 6

    for reg in regions:
        start_ms = reg["startMs"]
        end_ms = min(duration_ms - 4200, reg["endMs"])
        if end_ms - start_ms < 2200:
            continue
        # Leave comfortable breathing room (at least 3.2s) between separate camera sequences.
        if start_ms < last_zoom_end_ms + 3200 and not reg["isVerifiedCheck"]:
            continue
        if selected_count >= max_zooms and not reg["isVerifiedCheck"]:
            continue
        if start_ms < last_zoom_end_ms + 1200:
            continue

        bw = reg["bbox"]["x2"] - reg["bbox"]["x1"]
        bh = reg["bbox"]["y2"] - reg["bbox"]["y1"]
        # Calm Screen Studio zoom scale keeping surrounding context & KPIs comfortably visible.
        area = bw * bh
        if area < 0.05:
            scale = 1.26
        elif area < 0.14:
            scale = 1.20
        else:
            scale = 1.14

        hold_end_ms = min(end_ms + 800, duration_ms - 4200)
        if hold_end_ms - start_ms < 2600:
            continue

        effect_idx = len(effects) + 1
        # Blend bbox center softly with frame center so adjacent metrics stay readable.
        cx = reg["target"]["x"] * 0.65 + 0.5 * 0.35
        cy = reg["target"]["y"] * 0.70 + 0.5 * 0.30

        # Clamp zoom center cleanly inside viewport margins.
        half_w = 0.5 / scale
        half_h = 0.5 / scale
        cam_cx = clamp(cx, half_w, 1.0 - half_w)
        cam_cy = clamp(cy, half_h, 1.0 - half_h)

        # Callout semantic tone honors actual PASS/FAIL outcome.
        tone = "info"
        if reg["isVerifiedCheck"]:
            tone = "danger" if verification_status == "FAIL" else "success"

        # Place callout opposite the vertical target side and strictly clear of bottom captions.
        callout_pos = "top-right" if cy > 0.42 else "top-left"

        cam_effect = {
            "id": f"cam-{effect_idx:02d}",
            "type": "camera-zoom",
            "startMs": start_ms,
            "endMs": hold_end_ms,
            "transitionInMs": 550,
            "transitionOutMs": 600,
            "target": {"x": round(cam_cx, 4), "y": round(cam_cy, 4)},
            "scale": round(scale, 3),
            "easing": "easeInOutCubic",
            "bbox": reg["bbox"],
            "tone": tone,
            "spotlight": bool(reg["isVerifiedCheck"]),
            "ripple": False,
            "callout": {
                "text": shorten_callout(reg["text"], 64),
                "position": callout_pos,
                "tone": tone,
            },
        }
        effects.append(cam_effect)
        camera_keyframes.extend(
            [
                {"timeMs": start_ms, "scale": 1.0, "x": 0.5, "y": 0.5, "easing": "easeInOutCubic"},
                {
                    "timeMs": min(hold_end_ms - 600, start_ms + 550),
                    "scale": round(scale, 3),
                    "x": round(cam_cx, 4),
                    "y": round(cam_cy, 4),
                    "easing": "hold",
                },
                {
                    "timeMs": max(start_ms + 700, hold_end_ms - 600),
                    "scale": round(scale, 3),
                    "x": round(cam_cx, 4),
                    "y": round(cam_cy, 4),
                    "easing": "easeInOutCubic",
                },
                {"timeMs": hold_end_ms, "scale": 1.0, "x": 0.5, "y": 0.5, "easing": "hold"},
            ]
        )
        last_zoom_end_ms = hold_end_ms
        selected_count += 1

    return effects, camera_keyframes


def evaluate_camera(
    t_ms: float, effects: list[dict[str, Any]]
) -> tuple[float, float, float, dict[str, Any] | None, float]:
    """
    Returns (scale, cx, cy, active_effect, effect_alpha) for deterministic frame `t_ms`.
    """
    for eff in effects:
        s = eff["startMs"]
        e = eff["endMs"]
        if s <= t_ms <= e:
            tin = eff["transitionInMs"]
            tout = eff["transitionOutMs"]
            if t_ms < s + tin:
                p = ease_in_out_cubic((t_ms - s) / float(tin))
            elif t_ms > e - tout:
                p = ease_in_out_cubic((e - t_ms) / float(tout))
            else:
                p = 1.0
            scale = 1.0 + (eff["scale"] - 1.0) * p
            cx = 0.5 + (eff["target"]["x"] - 0.5) * p
            cy = 0.5 + (eff["target"]["y"] - 0.5) * p
            return scale, cx, cy, eff, p
    return 1.0, 0.5, 0.5, None, 0.0


def tone_rgb(tone: str) -> tuple[int, int, int]:
    if tone == "success":
        return COLOR_GREEN
    if tone == "danger":
        return COLOR_RED
    return COLOR_BLUE


def render_callout_bitmap(
    text: str,
    tone: str,
    font_sans: ImageFont.FreeTypeFont | ImageFont.ImageFont,
    font_mono: ImageFont.FreeTypeFont | ImageFont.ImageFont,
    badge_label: str | None = None,
) -> np.ndarray:
    """Renders a crisp RGBA pill callout via Pillow (cached per effect for high FPS)."""
    accent = tone_rgb(tone)
    dummy = Image.new("RGBA", (10, 10))
    dd = ImageDraw.Draw(dummy)
    tb = dd.textbbox((0, 0), text, font=font_sans)
    tw, th = tb[2] - tb[0], tb[3] - tb[1]

    bw = 0
    if badge_label:
        bb = dd.textbbox((0, 0), badge_label, font=font_mono)
        bw = (bb[2] - bb[0]) + 18

    pad_x = 18
    pad_y = 11
    dot_space = 18
    gap = 10 if badge_label else 0
    total_w = pad_x * 2 + dot_space + tw + gap + bw
    total_h = max(44, th + pad_y * 2)

    img = Image.new("RGBA", (total_w + 4, total_h + 4), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    rect = (2, 2, total_w + 2, total_h + 2)
    draw.rounded_rectangle(rect, radius=total_h // 2, fill=(*COLOR_CARD, 232), outline=(*accent, 210), width=2)

    cy = 2 + total_h // 2
    dot_x = 2 + pad_x + 4
    draw.ellipse((dot_x - 4, cy - 4, dot_x + 4, cy + 4), fill=(*accent, 255))

    tx = dot_x + 14
    draw.text((tx, cy - th // 2 - tb[1]), text, font=font_sans, fill=(*COLOR_TEXT, 255))

    if badge_label:
        bx1 = tx + tw + gap
        bh = 24
        by1 = cy - bh // 2
        draw.rounded_rectangle((bx1, by1, bx1 + bw, by1 + bh), radius=12, fill=(*accent, 44), outline=(*accent, 180), width=1)
        bb = draw.textbbox((0, 0), badge_label, font=font_mono)
        draw.text((bx1 + 9, cy - (bb[3] - bb[1]) // 2 - bb[1]), badge_label, font=font_mono, fill=(*accent, 255))

    return np.array(img, dtype=np.uint8)


def render_brand_chip(
    case_id: str,
    font_mono: ImageFont.FreeTypeFont | ImageFont.ImageFont,
) -> np.ndarray:
    label = f"SYNCLAB  ·  {case_id}"
    dummy = Image.new("RGBA", (10, 10))
    dd = ImageDraw.Draw(dummy)
    tb = dd.textbbox((0, 0), label, font=font_mono)
    tw, th = tb[2] - tb[0], tb[3] - tb[1]
    w, h = tw + 28, 34
    img = Image.new("RGBA", (w + 4, h + 4), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    draw.rounded_rectangle((2, 2, w + 2, h + 2), radius=17, fill=(*COLOR_CARD, 210), outline=(*COLOR_BORDER, 210), width=1)
    draw.text((16, 2 + (h - th) // 2 - tb[1]), label, font=font_mono, fill=(*COLOR_MUTED, 255))
    return np.array(img, dtype=np.uint8)


def alpha_blend_rgba(frame_bgr: np.ndarray, overlay_rgba: np.ndarray, x: int, y: int, opacity: float = 1.0) -> None:
    if opacity <= 0.005:
        return
    fh, fw = frame_bgr.shape[:2]
    oh, ow = overlay_rgba.shape[:2]
    x1, y1 = max(0, x), max(0, y)
    x2, y2 = min(fw, x + ow), min(fh, y + oh)
    if x1 >= x2 or y1 >= y2:
        return
    sub_ov = overlay_rgba[y1 - y : y2 - y, x1 - x : x2 - x]
    alpha = (sub_ov[:, :, 3:4].astype(np.float32) / 255.0) * float(opacity)
    ov_bgr = sub_ov[:, :, [2, 1, 0]].astype(np.float32)
    roi = frame_bgr[y1:y2, x1:x2].astype(np.float32)
    frame_bgr[y1:y2, x1:x2] = np.clip(roi * (1.0 - alpha) + ov_bgr * alpha, 0, 255).astype(np.uint8)


def draw_rounded_rect_border(
    frame_bgr: np.ndarray,
    x1: int,
    y1: int,
    x2: int,
    y2: int,
    color_rgb: tuple[int, int, int],
    thickness: int,
    radius: int,
    alpha: float,
) -> None:
    if alpha <= 0.01 or x2 <= x1 + 4 or y2 <= y1 + 4:
        return
    overlay = frame_bgr.copy()
    bgr = (color_rgb[2], color_rgb[1], color_rgb[0])
    r = max(2, min(radius, (x2 - x1) // 4, (y2 - y1) // 4))
    cv2.line(overlay, (x1 + r, y1), (x2 - r, y1), bgr, thickness, cv2.LINE_AA)
    cv2.line(overlay, (x1 + r, y2), (x2 - r, y2), bgr, thickness, cv2.LINE_AA)
    cv2.line(overlay, (x1, y1 + r), (x1, y2 - r), bgr, thickness, cv2.LINE_AA)
    cv2.line(overlay, (x2, y1 + r), (x2, y2 - r), bgr, thickness, cv2.LINE_AA)
    cv2.ellipse(overlay, (x1 + r, y1 + r), (r, r), 180, 0, 90, bgr, thickness, cv2.LINE_AA)
    cv2.ellipse(overlay, (x2 - r, y1 + r), (r, r), 270, 0, 90, bgr, thickness, cv2.LINE_AA)
    cv2.ellipse(overlay, (x2 - r, y2 - r), (r, r), 0, 0, 90, bgr, thickness, cv2.LINE_AA)
    cv2.ellipse(overlay, (x1 + r, y2 - r), (r, r), 90, 0, 90, bgr, thickness, cv2.LINE_AA)
    cv2.addWeighted(overlay, alpha, frame_bgr, 1.0 - alpha, 0, frame_bgr)


def render_enhanced_video(
    input_mp4: Path,
    output_mp4: Path,
    ffmpeg_bin: str,
    effects: list[dict[str, Any]],
    case_id: str,
    verification_status: str,
    width: int,
    height: int,
    fps: float,
    duration_sec: float,
    max_frames: int | None = None,
    start_sec: float = 0.0,
) -> dict[str, Any]:
    t0 = time.time()
    cap = cv2.VideoCapture(str(input_mp4))
    if not cap.isOpened():
        raise RuntimeError(f"Failed to open input MP4: {input_mp4}")

    start_frame = max(0, int(round(start_sec * fps)))
    if start_frame > 0:
        cap.set(cv2.CAP_PROP_POS_FRAMES, start_frame)

    font_sans = load_font(FONT_SANS_CANDIDATES, 22)
    font_mono = load_font(FONT_MONO_CANDIDATES, 15)
    brand_chip = render_brand_chip(case_id, font_mono)

    callout_cache: dict[str, np.ndarray] = {}
    for eff in effects:
        badge = None
        if eff.get("spotlight"):
            badge = "FAIL" if verification_status == "FAIL" else "CHECK"
        callout_cache[eff["id"]] = render_callout_bitmap(
            eff["callout"]["text"], eff["callout"]["tone"], font_sans, font_mono, badge
        )

    output_mp4.parent.mkdir(parents=True, exist_ok=True)
    is_preview = start_sec > 0.0 or max_frames is not None

    ffmpeg_cmd = [
        ffmpeg_bin,
        "-hide_banner",
        "-loglevel",
        "error",
        "-y",
        "-f",
        "rawvideo",
        "-vcodec",
        "rawvideo",
        "-pix_fmt",
        "bgr24",
        "-s",
        f"{width}x{height}",
        "-r",
        f"{fps:.6f}",
        "-i",
        "-",
    ]
    if is_preview:
        preview_dur = (max_frames / fps) if max_frames else max(1.0, duration_sec - start_sec)
        ffmpeg_cmd += [
            "-ss",
            f"{start_sec:.3f}",
            "-t",
            f"{preview_dur:.3f}",
            "-i",
            str(input_mp4),
            "-map",
            "0:v:0",
            "-map",
            "1:a:0?",
            "-c:v",
            "libx264",
            "-preset",
            "fast",
            "-crf",
            "20",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            "-ar",
            "48000",
            "-movflags",
            "+faststart",
            str(output_mp4),
        ]
    else:
        ffmpeg_cmd += [
            "-i",
            str(input_mp4),
            "-map",
            "0:v:0",
            "-map",
            "1:a:0?",
            "-map",
            "1:s:0?",
            "-c:v",
            "libx264",
            "-preset",
            "fast",
            "-crf",
            "19",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "copy",
            "-c:s",
            "copy",
            "-t",
            f"{duration_sec:.3f}",
            "-movflags",
            "+faststart",
            str(output_mp4),
        ]

    proc = subprocess.Popen(
        ffmpeg_cmd,
        stdin=subprocess.PIPE,
        stderr=subprocess.PIPE,
        stdout=subprocess.DEVNULL,
    )
    assert proc.stdin is not None

    frame_idx = start_frame
    rendered_frames = 0
    total_ms = max(1.0, duration_sec * 1000.0)

    try:
        while True:
            if max_frames is not None and rendered_frames >= max_frames:
                break
            ok, frame = cap.read()
            if not ok or frame is None:
                break

            t_ms = (frame_idx / fps) * 1000.0
            scale, cx, cy, active_eff, p = evaluate_camera(t_ms, effects)

            # 1. Smooth clamped camera zoom & pan (zero black borders guaranteed).
            if scale > 1.002:
                crop_w = max(64.0, width / scale)
                crop_h = max(36.0, height / scale)
                x1f = clamp(cx * width - crop_w * 0.5, 0.0, width - crop_w)
                y1f = clamp(cy * height - crop_h * 0.5, 0.0, height - crop_h)
                x1i = int(round(x1f))
                y1i = int(round(y1f))
                x2i = min(width, x1i + int(round(crop_w)))
                y2i = min(height, y1i + int(round(crop_h)))
                crop_buf = frame[y1i:y2i, x1i:x2i]
                out = cv2.resize(crop_buf, (width, height), interpolation=cv2.INTER_CUBIC)
                map_x = lambda nx: int(round((nx * width - x1i) * (width / max(1, x2i - x1i))))
                map_y = lambda ny: int(round((ny * height - y1i) * (height / max(1, y2i - y1i))))
            else:
                out = frame.copy()
                map_x = lambda nx: int(round(nx * width))
                map_y = lambda ny: int(round(ny * height))

            # 2. Selective soft spotlight + rounded focus rectangle + subtle change ripple.
            if active_eff is not None and p > 0.02:
                bbox = active_eff["bbox"]
                rx1 = max(8, map_x(bbox["x1"]))
                ry1 = max(8, map_y(bbox["y1"]))
                rx2 = min(width - 8, map_x(bbox["x2"]))
                ry2 = min(height - 8, map_y(bbox["y2"]))
                rgb = tone_rgb(active_eff["tone"])

                if active_eff.get("spotlight") and rx2 > rx1 + 16 and ry2 > ry1 + 16:
                    dim_alpha = 0.22 * p
                    dimmed = (out.astype(np.float32) * (1.0 - dim_alpha)).astype(np.uint8)
                    dimmed[ry1:ry2, rx1:rx2] = out[ry1:ry2, rx1:rx2]
                    out = dimmed

                draw_rounded_rect_border(out, rx1, ry1, rx2, ry2, rgb, 2, 12, 0.78 * p)

                # Single restrained ripple on entry (250–400 ms window, never looping).
                elapsed_ms = t_ms - active_eff["startMs"]
                if active_eff.get("ripple") and 0.0 <= elapsed_ms <= 420.0:
                    rp = ease_out_cubic(elapsed_ms / 420.0)
                    r_cx = (rx1 + rx2) // 2
                    r_cy = (ry1 + ry2) // 2
                    rad = int(10 + 26 * rp)
                    rop = (1.0 - rp) * 0.65
                    ov = out.copy()
                    cv2.circle(ov, (r_cx, r_cy), rad, (rgb[2], rgb[1], rgb[0]), 2, cv2.LINE_AA)
                    cv2.addWeighted(ov, rop, out, 1.0 - rop, 0, out)

                # 3. Technical callout pill (strictly top zone — never touches bottom captions).
                cbmp = callout_cache[active_eff["id"]]
                ch, cw = cbmp.shape[:2]
                slide = int(round((1.0 - p) * -10.0))
                cx_pos = 28 if active_eff["callout"]["position"] == "top-left" else width - cw - 28
                cy_pos = 56 + slide
                alpha_blend_rgba(out, cbmp, cx_pos, cy_pos, opacity=p)

            # 4. Crisp 3px top playback progress rail (app's own top-left SyncLab logo remains unobstructed).
            if 4000.0 <= t_ms <= total_ms - 4000.0:
                prog_w = int(round(clamp(t_ms / total_ms, 0.0, 1.0) * width))
                if prog_w > 0:
                    out[0:3, 0:prog_w] = (COLOR_BLUE[2], COLOR_BLUE[1], COLOR_BLUE[0])

            proc.stdin.write(out.tobytes())
            frame_idx += 1
            rendered_frames += 1
    finally:
        cap.release()
        proc.stdin.close()
        stderr_bytes = proc.stderr.read() if proc.stderr else b""
        ret = proc.wait()

    if ret != 0:
        raise RuntimeError(
            f"FFmpeg encode failed (exit {ret}): {stderr_bytes.decode('utf-8', errors='replace')}"
        )

    elapsed = time.time() - t0
    return {
        "output": str(output_mp4),
        "renderedFrames": rendered_frames,
        "elapsedSec": round(elapsed, 2),
        "bytes": output_mp4.stat().st_size,
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True, help="Narrated source MP4 path")
    parser.add_argument("--transcript", required=True, help="transcript.json path")
    parser.add_argument("--raw-cues", default="", help="Optional raw/<id>-cues.json path")
    parser.add_argument("--ffmpeg", required=True, help="Path to ffmpeg executable")
    parser.add_argument("--case-id", required=True)
    parser.add_argument("--slug", required=True)
    parser.add_argument("--verification-status", default="PASS")
    parser.add_argument("--duration", type=float, required=True)
    parser.add_argument("--width", type=int, default=1920)
    parser.add_argument("--height", type=int, default=1080)
    parser.add_argument("--fps", type=float, default=30.0)
    parser.add_argument("--editing-dir", required=True)
    parser.add_argument("--output", default="")
    parser.add_argument("--preview", default="")
    parser.add_argument("--plan-only", action="store_true")
    args = parser.parse_args()

    input_mp4 = Path(args.input)
    editing_dir = Path(args.editing_dir)
    editing_dir.mkdir(parents=True, exist_ok=True)

    transcript = json.loads(Path(args.transcript).read_text(encoding="utf-8"))
    cues = transcript.get("segments", [])

    check_times: set[float] = set()
    if args.raw_cues and Path(args.raw_cues).exists():
        raw_cues = json.loads(Path(args.raw_cues).read_text(encoding="utf-8"))
        for rc in raw_cues:
            if rc.get("check"):
                check_times.add(float(rc.get("time", -999)))

    regions = analyze_cue_regions(
        input_mp4, cues, check_times, args.width, args.height, args.duration
    )
    effects, camera_keyframes = plan_effects(
        args.case_id, args.slug, args.verification_status, args.duration, regions
    )

    # Save complete transparent editing artifacts.
    (editing_dir / "source-timeline.json").write_text(
        json.dumps(
            {
                "caseStudyId": args.slug,
                "id": args.case_id,
                "durationSec": args.duration,
                "resolution": f"{args.width}x{args.height}",
                "fps": args.fps,
                "detectedRegions": regions,
            },
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )
    (editing_dir / "effects-timeline.json").write_text(
        json.dumps(
            {
                "caseStudyId": args.slug,
                "id": args.case_id,
                "sourceVideo": str(input_mp4),
                "analysisMethod": "opencv-absdiff-heatmap",
                "effects": effects,
            },
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )
    (editing_dir / "camera-keyframes.json").write_text(
        json.dumps(
            {"caseStudyId": args.slug, "id": args.case_id, "keyframes": camera_keyframes},
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )
    (editing_dir / "cursor-events.json").write_text(
        json.dumps(
            {
                "caseStudyId": args.slug,
                "id": args.case_id,
                "source": "not-captured-by-playwright",
                "fabricatedCursorRendered": False,
                "note": "No pointer coordinate log exists in source capture; focus rectangles and change ripples use OpenCV-detected UI change regions instead.",
                "events": [],
            },
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )
    (editing_dir / "time-mapping.json").write_text(
        json.dumps(
            {
                "caseStudyId": args.slug,
                "id": args.case_id,
                "mode": "identity-1to1",
                "sourceDurationSec": args.duration,
                "outputDurationSec": args.duration,
                "audioResyncRequired": False,
                "captionsResyncRequired": False,
            },
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )

    summary: dict[str, Any] = {
        "caseStudyId": args.slug,
        "id": args.case_id,
        "regionsDetected": len(regions),
        "effectsPlanned": len(effects),
    }

    if args.plan_only:
        print(json.dumps(summary))
        return 0

    if args.preview:
        first_eff = effects[0] if effects else None
        p_start = max(0.0, (first_eff["startMs"] / 1000.0 - 2.0) if first_eff else 4.0)
        p_start = min(p_start, max(0.0, args.duration - 20.0))
        p_frames = int(round(min(20.0, args.duration - p_start) * args.fps))
        summary["preview"] = render_enhanced_video(
            input_mp4,
            Path(args.preview),
            args.ffmpeg,
            effects,
            args.case_id,
            args.verification_status,
            args.width,
            args.height,
            args.fps,
            args.duration,
            max_frames=p_frames,
            start_sec=p_start,
        )

    if args.output:
        summary["enhanced"] = render_enhanced_video(
            input_mp4,
            Path(args.output),
            args.ffmpeg,
            effects,
            args.case_id,
            args.verification_status,
            args.width,
            args.height,
            args.fps,
            args.duration,
        )

    print(json.dumps(summary))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
