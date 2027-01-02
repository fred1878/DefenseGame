#!/usr/bin/env python3
"""Analyze contract-ally 8dir sheets for glitches (read-only probe)."""
from __future__ import annotations

import json
import os
from collections import defaultdict
from dataclasses import asdict, dataclass
from pathlib import Path

from PIL import Image

REPO = Path(__file__).resolve().parents[2]
ALLY_ROOT = REPO / "public/assets/sprites/allies"
CELL = 96
DIRS = ["s", "se", "e", "ne", "n", "nw", "w", "sw"]
ALLIES = ["militia-captain", "chapel-medic", "snare-setter", "squire"]
CLIPS = {"idle": 4, "walk": 8, "attack": 8}
ALPHA_THRESH = 128


def opaque(px: tuple[int, ...]) -> bool:
    return px[3] >= ALPHA_THRESH if len(px) > 3 else True


@dataclass
class FrameMetrics:
    ally: str
    clip: str
    direction: str
    frame: int
    top_y: int
    bottom_y: int
    left_x: int
    right_x: int
    touches_top: bool
    touches_left: bool
    touches_right: bool
    stray_count: int
    foot_y: int  # bottom opaque row in cell coords


def frame_bbox(img: Image.Image, col: int, row: int) -> FrameMetrics | None:
    x0, y0 = col * CELL, row * CELL
    crop = img.crop((x0, y0, x0 + CELL, y0 + CELL))
    pixels = crop.load()
    top, bottom, left, right = CELL, -1, CELL, -1
    opaque_coords: list[tuple[int, int]] = []
    for y in range(CELL):
        for x in range(CELL):
            if opaque(pixels[x, y]):
                opaque_coords.append((x, y))
                top = min(top, y)
                bottom = max(bottom, y)
                left = min(left, x)
                right = max(right, x)
    if bottom < 0:
        return None
    return FrameMetrics(
        ally="",
        clip="",
        direction="",
        frame=col,
        top_y=top,
        bottom_y=bottom,
        left_x=left,
        right_x=right,
        touches_top=top == 0,
        touches_left=left == 0,
        touches_right=right == CELL - 1,
        stray_count=0,
        foot_y=bottom,
    )


def count_strays(crop: Image.Image) -> int:
    """Isolated opaque pixels with no 4-neighbor opaque pixel."""
    pixels = crop.load()
    w, h = crop.size
    strays = 0
    for y in range(h):
        for x in range(w):
            if not opaque(pixels[x, y]):
                continue
            neighbors = 0
            for dx, dy in ((0, 1), (0, -1), (1, 0), (-1, 0)):
                nx, ny = x + dx, y + dy
                if 0 <= nx < w and 0 <= ny < h and opaque(pixels[nx, ny]):
                    neighbors += 1
            if neighbors == 0:
                strays += 1
    return strays


def brown_strays_west_frame1(img: Image.Image, col: int, row: int) -> list[tuple[int, int, tuple]]:
    """Brown-ish stray pixels in west frame 1 (user report for chapel-medic)."""
    x0, y0 = col * CELL, row * CELL
    crop = img.crop((x0, y0, x0 + CELL, y0 + CELL))
    pixels = crop.load()
    hits = []
    for y in range(CELL):
        for x in range(CELL):
            r, g, b, a = pixels[x, y]
            if a < ALPHA_THRESH:
                continue
            # brown / dirt stray heuristic
            if r > 80 and g < min(r, b) + 30 and b < r and r - g > 25:
                neighbors = sum(
                    1
                    for dx, dy in ((0, 1), (0, -1), (1, 0), (-1, 0))
                    if 0 <= x + dx < CELL
                    and 0 <= y + dy < CELL
                    and pixels[x + dx, y + dy][3] >= ALPHA_THRESH
                )
                if neighbors <= 1:
                    hits.append((x, y, (r, g, b, a)))
    return hits


def analyze() -> dict:
    report: dict = {"frames": [], "issues": []}
    for ally in ALLIES:
        for clip, ncol in CLIPS.items():
            path = ALLY_ROOT / ally / f"{ally}-{clip}_8dir.png"
            if not path.is_file():
                continue
            img = Image.open(path).convert("RGBA")
            if img.width % CELL or img.height % CELL:
                report["issues"].append(f"{path.name}: bad dimensions {img.size}")
            for row, direction in enumerate(DIRS):
                feet: list[int] = []
                for col in range(ncol):
                    m = frame_bbox(img, col, row)
                    if not m:
                        continue
                    m.ally = ally
                    m.clip = clip
                    m.direction = direction
                    m.frame = col
                    x0, y0 = col * CELL, row * CELL
                    crop = img.crop((x0, y0, x0 + CELL, y0 + CELL))
                    m.stray_count = count_strays(crop)
                    feet.append(m.foot_y)
                    report["frames"].append(asdict(m))
                    if m.touches_top:
                        report["issues"].append(
                            f"{ally}/{clip} {direction} f{col}: touches top (bbox top={m.top_y})"
                        )
                    if m.stray_count > 0:
                        report["issues"].append(
                            f"{ally}/{clip} {direction} f{col}: {m.stray_count} isolated pixel(s)"
                        )
                    if direction == "w" and col == 1 and ally == "chapel-medic":
                        browns = brown_strays_west_frame1(img, col, row)
                        if browns:
                            report["issues"].append(
                                f"chapel-medic/{clip} w f1: {len(browns)} brown stray(s) {browns[:5]}"
                            )
                if feet:
                    med = sorted(feet)[len(feet) // 2]
                    outliers = [
                        (i, f) for i, f in enumerate(feet) if abs(f - med) > 2
                    ]
                    for i, f in outliers:
                        report["issues"].append(
                            f"{ally}/{clip} {direction} f{i}: foot baseline {f} vs row median {med}"
                        )
    return report


if __name__ == "__main__":
    r = analyze()
    print(json.dumps(r["issues"], indent=2))
    print(f"--- {len(r['issues'])} issues, {len(r['frames'])} frames")