#!/usr/bin/env python3
"""Rebuild the Fortify structure art in public/assets/structures/.

The sprites are Pixor CC0 pieces (https://pixor.art/library/), cut to per-state
PNGs under scripts/assets/structures/original/ and recoloured to the game's
field palette (OKLab nearest-colour snap; flame sprites also snap to a four-tone
ember ramp, effects only get a light grade). The manifest lists each output:
Pixor slug, recolour mode and per-sprite tweaks.

  python3 scripts/assets/build-structure-art.py          # rewrite public/assets/structures/
  python3 scripts/assets/build-structure-art.py --check  # fail if a shipped PNG differs

Needs numpy and Pillow. Docs: docs/STRUCTURES.md ("Art pipeline").
"""
import json
import os
import sys

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "structures")
OUT = os.path.abspath(os.path.join(HERE, "..", "..", "public", "assets", "structures"))
sys.path.insert(0, HERE)
from structure_oklab import lab2rgb, rgb2lab  # noqa: E402

PARAMS = dict(
    material=dict(l_gain=0.90, l_floor=0.10, chroma_warm=0.70, chroma_cool=0.85, cool_pull=0.15, cool_hue=235.0),
    fx=dict(l_gain=0.92, chroma=0.85),
)

# The field palette is rock, wood and cloth, with no warm bright tone, so a
# glowing flame snapped to it alone turns brown (and its lightest tones even snap
# to the field's green). Sprites drawn in `ember` mode snap to the field palette
# plus this four-tone ember ramp.
EMBER = ["#5c2a22", "#8f4526", "#c07a3a", "#e0b06a"]


def load_palette(extra=()):
    hexes = list(json.load(open(os.path.join(SRC, "structure-palette.json")))) + list(extra)
    return rgb2lab(np.array([[int(h[i:i + 2], 16) for i in (1, 3, 5)] for h in hexes], float))


def hue_pull(h, target, amt):
    d = ((target - h + 180) % 360) - 180
    return h + d * amt


def grade_material(lab, p):
    L, a, b = lab[:, 0], lab[:, 1], lab[:, 2]
    C = np.hypot(a, b)
    h = np.degrees(np.arctan2(b, a)) % 360
    warm = np.clip(1 - np.abs(((h - 45 + 180) % 360) - 180) / 70, 0, 1)  # brown / orange / red
    C = C * (p["chroma_cool"] * (1 - warm) + p["chroma_warm"] * warm)
    shadow = np.clip(1 - L / 0.55, 0, 1)  # shadows lean cooler, like the field
    h = hue_pull(h, p["cool_hue"], p["cool_pull"] * (0.4 + 0.6 * shadow) * (1 - 0.6 * warm))
    L = np.maximum(L * p["l_gain"], 0) * (1 - p["l_floor"]) + p["l_floor"] * 0.35
    return np.stack([L, C * np.cos(np.radians(h)), C * np.sin(np.radians(h))], 1)


def snap(lab, pal):
    d = (
        ((lab[:, None, 0] - pal[None, :, 0]) * 1.0) ** 2
        + ((lab[:, None, 1] - pal[None, :, 1]) * 2.2) ** 2
        + ((lab[:, None, 2] - pal[None, :, 2]) * 2.2) ** 2
    )
    return pal[d.argmin(1)]


def process(img, mode, **over):
    a = np.array(img.convert("RGBA"))
    m = a[..., 3] >= 128  # binary alpha: hard-edged pixel art
    out = np.zeros_like(a)
    px = a[m][:, :3]
    lab = rgb2lab(px)
    if mode == "fx":
        # Pixor bakes a dark contact-shadow disc under effects; drop it (shadows are drawn in code).
        drop = lab[:, 0] < 0.28
        keep = m.copy()
        keep[m] = ~drop
        m = keep
        px = a[m][:, :3]
        lab = rgb2lab(px)
        out = np.zeros_like(a)
        p = PARAMS["fx"]
        lab = np.stack([lab[:, 0] * p["l_gain"], lab[:, 1] * p["chroma"], lab[:, 2] * p["chroma"]], 1)
        rgb = lab2rgb(lab)
    else:
        pal = load_palette(EMBER if mode == "ember" else ())
        if mode == "tar":
            Ln = (lab[:, 0] - lab[:, 0].min()) / max(np.ptp(lab[:, 0]), 1e-6)
            L = 0.14 + 0.30 * Ln ** 1.4
            C = 0.02 + 0.03 * Ln
            h = np.radians(250)
            lab = np.stack([L, C * np.cos(h) * np.ones_like(L), C * np.sin(h) * np.ones_like(L)], 1)
        else:
            lab = grade_material(lab, {**PARAMS["material"], **over})
        rgb = lab2rgb(snap(lab, pal))
    out[m, :3] = np.clip(np.round(rgb), 0, 255).astype(np.uint8)
    out[m, 3] = 255
    return Image.fromarray(out)


def main():
    check = "--check" in sys.argv[1:]
    manifest = json.load(open(os.path.join(SRC, "manifest.json")))
    bad = []
    for row in manifest:
        img = process(Image.open(os.path.join(SRC, "original", row["file"])), row["mode"], **row.get("over", {}))
        dest = os.path.join(OUT, row["file"])
        if check:
            have = Image.open(dest).convert("RGBA") if os.path.exists(dest) else None
            if have is None or have.size != img.size or have.tobytes() != img.tobytes():
                bad.append(row["file"])
        else:
            os.makedirs(OUT, exist_ok=True)
            img.save(dest)
    if check:
        if bad:
            print("Out of date:", ", ".join(bad))
            sys.exit(1)
        print(f"{len(manifest)} structure sprites match their originals")
    else:
        print(f"wrote {len(manifest)} sprites to {OUT}")


if __name__ == "__main__":
    main()
