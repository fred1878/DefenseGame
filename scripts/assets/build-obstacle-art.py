#!/usr/bin/env python3
"""Rebuild the night-road obstacle art in public/assets/sprites/obstacles/.

The three Pixor CC0 sheets in `scripts/assets/obstacles/original/` are cut to
their front (South) view, trimmed and graded to the field palette with the same
OKLab material grade as the Fortify structure art.

  python3 scripts/assets/build-obstacle-art.py          # rewrite the PNGs
  python3 scripts/assets/build-obstacle-art.py --check  # fail if one differs

Needs numpy and Pillow (scripts/requirements.txt). Source, licence and the
rebuild notes are in `scripts/assets/obstacles/README.md`.
"""
import json
import os
import sys

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "obstacles")
OUT = os.path.abspath(
    os.path.join(HERE, "..", "..", "public", "assets", "sprites", "obstacles")
)
sys.path.insert(0, HERE)
from structure_oklab import lab2rgb, rgb2lab  # noqa: E402

CELL = 64
PARAMS = dict(
    l_gain=0.90,
    l_floor=0.10,
    chroma_warm=0.70,
    chroma_cool=0.85,
    cool_pull=0.15,
    cool_hue=235.0,
)


def load_palette():
    path = os.path.join(HERE, "structures", "structure-palette.json")
    with open(path, encoding="utf-8") as handle:
        hexes = json.load(handle)
    return rgb2lab(
        np.array(
            [[int(h[i : i + 2], 16) for i in (1, 3, 5)] for h in hexes], float
        )
    )


def hue_pull(h, target, amt):
    d = ((target - h + 180) % 360) - 180
    return h + d * amt


def grade_material(lab, p):
    L, a, b = lab[:, 0], lab[:, 1], lab[:, 2]
    C = np.hypot(a, b)
    h = np.degrees(np.arctan2(b, a)) % 360
    warm = np.clip(1 - np.abs(((h - 45 + 180) % 360) - 180) / 70, 0, 1)
    C = C * (p["chroma_cool"] * (1 - warm) + p["chroma_warm"] * warm)
    shadow = np.clip(1 - L / 0.55, 0, 1)
    h = hue_pull(
        h,
        p["cool_hue"],
        p["cool_pull"] * (0.4 + 0.6 * shadow) * (1 - 0.6 * warm),
    )
    L = np.maximum(L * p["l_gain"], 0) * (1 - p["l_floor"]) + p["l_floor"] * 0.35
    return np.stack(
        [L, C * np.cos(np.radians(h)), C * np.sin(np.radians(h))], 1
    )


def snap(lab, pal):
    d = (
        ((lab[:, None, 0] - pal[None, :, 0]) * 1.0) ** 2
        + ((lab[:, None, 1] - pal[None, :, 1]) * 2.2) ** 2
        + ((lab[:, None, 2] - pal[None, :, 2]) * 2.2) ** 2
    )
    return pal[d.argmin(1)]


def front_view(sheet):
    """Front (South) cell, trimmed to its opaque bounds."""
    frame = sheet.convert("RGBA").crop((0, 0, CELL, CELL))
    alpha = np.array(frame)[..., 3]
    ys, xs = np.nonzero(alpha >= 128)
    if len(xs) == 0:
        raise SystemExit("source frame is empty")
    return frame.crop(
        (int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1)
    )


def grade(img):
    a = np.array(img.convert("RGBA"))
    m = a[..., 3] >= 128  # binary alpha, like the structure pipeline
    out = np.zeros_like(a)
    lab = rgb2lab(a[m][:, :3])
    rgb = lab2rgb(snap(grade_material(lab, PARAMS), load_palette()))
    out[m, :3] = np.clip(np.round(rgb), 0, 255).astype(np.uint8)
    out[m, 3] = 255
    return Image.fromarray(out)


def main():
    check = "--check" in sys.argv[1:]
    manifest = json.load(
        open(os.path.join(SRC, "manifest.json"), encoding="utf-8")
    )
    bad = []
    for row in manifest:
        sheet = Image.open(os.path.join(SRC, "original", row["source"]))
        img = grade(front_view(sheet))
        dest = os.path.join(OUT, row["file"])
        if check:
            have = Image.open(dest).convert("RGBA") if os.path.exists(dest) else None
            if have is None or have.size != img.size or have.tobytes() != img.tobytes():
                bad.append(row["file"])
        else:
            os.makedirs(OUT, exist_ok=True)
            img.save(dest)
            print(f"{row['file']}: {img.width}x{img.height}")
    if check:
        if bad:
            print("Out of date:", ", ".join(bad))
            sys.exit(1)
        print(f"{len(manifest)} obstacle sprites match their sheets")
    else:
        print(f"wrote {len(manifest)} sprites to {OUT}")


if __name__ == "__main__":
    main()
