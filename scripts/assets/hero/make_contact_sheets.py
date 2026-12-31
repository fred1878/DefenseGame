#!/usr/bin/env python3
"""Make labeled frame contact sheets for visual review."""
from __future__ import annotations

import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

from hero_paths import ARTIFACT_ROOT as ROOT

ORDER = ["south", "south-east", "east", "north-east", "north", "north-west", "west", "south-west"]


def sheet(
    clip_dir: Path,
    out: Path,
    cell: int,
    scale: int,
    bg=(40, 44, 60),
    dirs: list[str] | None = None,
) -> None:
    dirs = dirs or ORDER
    dirs = [d for d in dirs if (clip_dir / d).exists()]
    frames = {d: sorted((clip_dir / d).glob("frame_*.png")) for d in dirs}
    cols = max(len(v) for v in frames.values())
    label_w = 110
    top = 24
    s = cell * scale
    im = Image.new("RGB", (label_w + cols * s, top + len(dirs) * s), bg)
    draw = ImageDraw.Draw(im)
    try:
        font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 14)
    except Exception:
        font = ImageFont.load_default(size=14)
    for c in range(cols):
        draw.text((label_w + c * s + 6, 4), f"f{c}", fill=(255, 255, 255), font=font)
    for r, d in enumerate(dirs):
        y = top + r * s
        draw.line([(0, y), (im.width, y)], fill=(90, 96, 120))
        draw.text((6, y + 6), d, fill=(255, 255, 255), font=font)
        for c, f in enumerate(frames[d]):
            fr = Image.open(f).convert("RGBA")
            canvas = Image.new("RGBA", (cell, cell), bg + (255,))
            canvas.alpha_composite(fr, ((cell - fr.width) // 2, (cell - fr.height) // 2))
            canvas = canvas.resize((s, s), Image.NEAREST)
            im.paste(canvas.convert("RGB"), (label_w + c * s, y))
    out.parent.mkdir(parents=True, exist_ok=True)
    im.save(out)
    print(out, im.size)


if __name__ == "__main__":
    out_root = ROOT / "archive" / "review"
    sheet(ROOT / "zip/Idle/animations/walk", out_root / "walk-frames.png", 92, 2)
    sheet(ROOT / "zip/Sword/animations/sword-swing", out_root / "sword-frames.png", 128, 2)
