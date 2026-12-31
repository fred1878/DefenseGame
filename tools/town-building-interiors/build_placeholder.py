#!/usr/bin/env python3
"""Pixel placeholders for town shop interiors when PixelLab is unavailable."""

from __future__ import annotations

import json
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "outputs" / "town-building-interiors"
W, H = 540, 520


def _rect(draw: ImageDraw.ImageDraw, box, fill) -> None:
    draw.rectangle(box, fill=fill)


def blacksmith() -> Image.Image:
    im = Image.new("RGBA", (W, H), (12, 14, 22, 255))
    d = ImageDraw.Draw(im)
    for y in range(H):
        t = y / H
        c = (
            int(18 + 40 * t),
            int(16 + 28 * t),
            int(28 + 35 * t),
            255,
        )
        d.line([(0, y), (W, y)], fill=c)
    _rect(d, (0, H - 90, W, H), (8, 8, 12, 255))
    _rect(d, (40, 60, 500, 400), (42, 44, 58, 255))
    _rect(d, (60, 80, 480, 120), (30, 32, 44, 255))
    _rect(d, (200, 260, 340, 380), (58, 58, 66, 255))
    _rect(d, (215, 275, 325, 300), (90, 92, 100, 255))
    for x in range(220, 330, 12):
        _rect(d, (x, 240, x + 6, 270), (255, 140, 50, 200))
    _rect(d, (260, 200, 280, 240), (255, 90, 30, 255))
    _rect(d, (100, 150, 130, 170), (70, 72, 82, 255))
    _rect(d, (380, 140, 420, 180), (70, 72, 82, 255))
    d.ellipse((90, 130, 160, 200), fill=(40, 50, 80, 200))
    return im


def trader() -> Image.Image:
    im = Image.new("RGBA", (W, H), (14, 18, 28, 255))
    d = ImageDraw.Draw(im)
    colors = [(180, 60, 70), (60, 90, 140), (70, 120, 90)]
    for i, col in enumerate(colors):
        _rect(d, (20 + i * 160, 20, 160 + i * 160, 100), col + (255,))
    _rect(d, (30, 100, 510, 160), (50, 42, 36, 255))
    _rect(d, (40, 200, 500, 280), (72, 58, 46, 255))
    for i, x in enumerate(range(60, 460, 55)):
        h = 40 + (i % 3) * 12
        _rect(d, (x, 280 - h, x + 30, 280), (90 + i * 8, 100, 130, 255))
    d.ellipse((400, 60, 460, 120), fill=(255, 210, 120, 220))
    _rect(d, (0, H - 100, W, H), (10, 12, 18, 255))
    return im


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for name, fn in (("blacksmith", blacksmith), ("trader", trader)):
        dest = OUT / name
        dest.mkdir(parents=True, exist_ok=True)
        img = fn()
        img.save(dest / "source.png")
        (dest / "meta.json").write_text(
            json.dumps({"id": name, "generatedBy": "build_placeholder.py"}, indent=2),
            encoding="utf-8",
        )
        print(f"Wrote {dest / 'source.png'}")


if __name__ == "__main__":
    main()