#!/usr/bin/env python3
"""Rebuild the south dash lunge frame in hero-dash_8dir.png.

The generated south row has a sideways lunge on frame 1 (stored frame 2):
the body and leg point to the right of the screen instead of forward toward
the viewer. The south-east and south-west stored dash frames lean toward the
viewer and down. Mirror the south-west frame, then join the left half of the
south-east lunge with the right half of the mirrored south-west lunge. The
result is a symmetric front-facing lunge: both shoulders and the helmet face
the viewer, the trailing arm sweeps back, and the leading knee drives
forward.

Frame 1 is scaled 1.04 around its feet with nearest-neighbour sampling so it
reads slightly closer to the camera than the surrounding frames. Frames 0, 2
and 3 of the south row and every other row are copied byte for byte.

Run from the repository root: python3 scripts/assets/hero/fix_dash_rows.py
"""
from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageOps

from hero_paths import ARTIFACT_ROOT as ROOT, SHEETS_DIR

SHEET = SHEETS_DIR / "hero-dash_8dir.png"
SOURCE = ROOT / "archive/tests/dash-burst/stored"
CELL = 92
CENTER_X = 46
FOOT_Y = 80
LUNGE_SCALE = 1.04


def center_frame(im: Image.Image) -> Image.Image:
    """Put the opaque content centre on CENTER_X and the bottom on FOOT_Y."""
    l, _, r, b = im.getbbox()
    dx = round(CENTER_X - (l + r) / 2)
    dy = FOOT_Y - b
    out = Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))
    out.alpha_composite(im, (dx, dy))
    return out


def load_stored(direction: str, index: int) -> Image.Image:
    raw = Image.open(SOURCE / direction / f"frame_{index:03d}.png").convert("RGBA")
    if raw.size != (CELL, CELL):
        raw = raw.resize((CELL, CELL), Image.LANCZOS)
    return center_frame(raw)


def build_lunge() -> Image.Image:
    east_side = load_stored("south-east", 2)
    west_side = ImageOps.mirror(load_stored("south-west", 2))
    lunge = Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))
    ep = east_side.load()
    wp = west_side.load()
    lp = lunge.load()
    for y in range(CELL):
        for x in range(CELL):
            lp[x, y] = ep[x, y] if x < CENTER_X else wp[x, y]

    # Scale around the foot line so the lunge grows toward the viewer.
    size = round(CELL * LUNGE_SCALE)
    scaled = lunge.resize((size, size), Image.NEAREST)
    return center_frame(scaled)


def core_measure(im: Image.Image) -> tuple[int, int]:
    """Validator measure: erode 2 px, dilate 3 px inside alpha > 128."""
    w, h = im.size
    px = im.load()
    mask = [[1 if px[x, y][3] > 128 else 0 for x in range(w)] for y in range(h)]

    def morph(src: list[list[int]], radius: int, grow: bool) -> list[list[int]]:
        tmp = [[0] * w for _ in range(h)]
        for y in range(h):
            for x in range(w):
                v = 0 if grow else 1
                for d in range(-radius, radius + 1):
                    xx = x + d
                    if 0 <= xx < w:
                        bit = src[y][xx]
                    elif not grow:
                        v = 0
                        break
                    else:
                        continue
                    v = (v | bit) if grow else (v & bit)
                tmp[y][x] = v
        out = [[0] * w for _ in range(h)]
        for y in range(h):
            for x in range(w):
                v = 0 if grow else 1
                for d in range(-radius, radius + 1):
                    yy = y + d
                    if 0 <= yy < h:
                        bit = tmp[yy][x]
                    elif not grow:
                        v = 0
                        break
                    else:
                        continue
                    v = (v | bit) if grow else (v & bit)
                out[y][x] = v
        return out

    eroded = morph(mask, 2, False)
    grew = morph(eroded, 3, True)
    ys = [y for y in range(h) if any(grew[y][x] and mask[y][x] for x in range(w))]
    if not ys:
        raise SystemExit("empty frame")
    return max(ys) + 1, max(ys) - min(ys) + 1


def main() -> None:
    sheet = Image.open(SHEET).convert("RGBA")
    if sheet.size != (CELL * 4, CELL * 8):
        raise SystemExit(f"unexpected sheet size {sheet.size}")
    lunge = build_lunge()
    sheet.paste(lunge, (CELL, 0))
    sheet.save(SHEET)

    frames = [
        sheet.crop((col * CELL, 0, (col + 1) * CELL, CELL)) for col in range(4)
    ]
    measures = [core_measure(frame) for frame in frames]
    print("south dash (foot, height) per frame:", measures)
    feet = sorted(m[0] for m in measures)
    heights = sorted(m[1] for m in measures)
    median = lambda v: (v[1] + v[2]) / 2
    print(f"south dash median foot {median(feet)}/{CELL}")
    print(f"south dash median body height {median(heights)}/{CELL}")


if __name__ == "__main__":
    main()
