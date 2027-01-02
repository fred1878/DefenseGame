#!/usr/bin/env python3
"""Write 4x before/after comparison PNGs and a contact sheet from fix-log.json."""
from __future__ import annotations

import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

REPO = Path(__file__).resolve().parents[2]
ALLY_ROOT = REPO / "public/assets/sprites/allies"
BEFORE_ROOT = Path("/opt/cursor/artifacts/ally-sheets-before")
OUT = Path("/opt/cursor/artifacts")
CELL = 96
SCALE = 4
DIRS = ["s", "se", "e", "ne", "n", "nw", "w", "sw"]
CLIPS = {"idle": 4, "walk": 8, "attack": 8}


def upscale(crop: Image.Image) -> Image.Image:
    return crop.resize((CELL * SCALE, CELL * SCALE), Image.NEAREST)


def side_by_side(before: Image.Image, after: Image.Image, label: str) -> Image.Image:
    gap = 8
    w = before.width + gap + after.width
    h = max(before.height, after.height) + 24
    out = Image.new("RGBA", (w, h), (32, 32, 40, 255))
    out.paste(before, (0, 20))
    out.paste(after, (before.width + gap, 20))
    draw = ImageDraw.Draw(out)
    draw.text((4, 2), f"{label}  (L=before R=after)", fill=(220, 220, 230, 255))
    return out


def frame_crop(img: Image.Image, row: int, col: int) -> Image.Image:
    x0, y0 = col * CELL, row * CELL
    return img.crop((x0, y0, x0 + CELL, y0 + CELL))


def main() -> None:
    log_path = BEFORE_ROOT / "fix-log-v2.json"
    if not log_path.is_file():
        log_path = BEFORE_ROOT / "fix-log.json"
    log = json.loads(log_path.read_text())
    keys: set[tuple[str, str, str, str]] = set()
    for entry in log:
        ally, clip, direction, frame = (
            entry["ally"],
            entry["clip"],
            entry["dir"],
            entry["frame"],
        )
        if frame == "row":
            ncol = CLIPS[clip]
            row = DIRS.index(direction)
            for col in range(ncol):
                keys.add((ally, clip, direction, str(col)))
        else:
            keys.add((ally, clip, direction, frame))

    compare_dir = OUT / "ally-sprite-comparisons-v2"
    compare_dir.mkdir(parents=True, exist_ok=True)
    thumbs: list[Image.Image] = []

    for ally, clip, direction, frame_s in sorted(keys):
        row = DIRS.index(direction)
        col = int(frame_s)
        fname = f"{ally}-{clip}_8dir.png"
        before_sheet = Image.open(BEFORE_ROOT / fname).convert("RGBA")
        after_sheet = Image.open(ALLY_ROOT / ally / fname).convert("RGBA")
        b = upscale(frame_crop(before_sheet, row, col))
        a = upscale(frame_crop(after_sheet, row, col))
        label = f"{ally} {clip} {direction} f{frame_s}"
        comp = side_by_side(b, a, label)
        out_name = f"compare_{ally}_{clip}_{direction}_f{frame_s}.png"
        comp.save(compare_dir / out_name)
        thumbs.append(comp.resize((comp.width // 2, comp.height // 2), Image.NEAREST))

    # Contact sheet overview
    cols = 4
    rows = (len(thumbs) + cols - 1) // cols
    if thumbs:
        tw, th = thumbs[0].size
        sheet = Image.new("RGBA", (cols * tw, rows * th), (20, 20, 24, 255))
        for i, t in enumerate(thumbs):
            sheet.paste(t, ((i % cols) * tw, (i // cols) * th))
        sheet.save(OUT / "ally-sprite-contact-sheet-v2.png")

    manifest = compare_dir / "manifest.json"
    manifest.write_text(
        json.dumps(sorted([f"ally-sprite-comparisons/{k}" for k in keys]), indent=2)
        + "\n"
    )
    print(f"Wrote {len(keys)} comparisons to {compare_dir}")


if __name__ == "__main__":
    main()