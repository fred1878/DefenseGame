#!/usr/bin/env python3
"""Hand-fix glitches in contract-ally 8-direction sprite sheets (Pillow only)."""
from __future__ import annotations

import json
import shutil
import sys
from dataclasses import dataclass
from pathlib import Path

from PIL import Image

REPO = Path(__file__).resolve().parents[2]
ALLY_ROOT = REPO / "public/assets/sprites/allies"
CELL = 96
DIRS = ["s", "se", "e", "ne", "n", "nw", "w", "sw"]
CLIPS = {"idle": 4, "walk": 8, "attack": 8}
ALPHA = 128
TOP_MARGIN = 2


def opaque(px: tuple[int, ...]) -> bool:
    return px[3] >= ALPHA if len(px) > 3 else True


def frame_bbox(crop: Image.Image) -> tuple[int, int, int, int] | None:
    return crop.split()[3].getbbox()


def bottom_pad(bbox: tuple[int, int, int, int]) -> int:
    return CELL - 1 - bbox[3]


def shift_crop_down(crop: Image.Image, dy: int) -> Image.Image:
    out = Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))
    out.paste(crop, (0, dy))
    return out


def remove_isolated_pixels(crop: Image.Image) -> int:
    px = crop.load()
    removed = 0
    for y in range(CELL):
        doomed: list[tuple[int, int]] = []
        for x in range(CELL):
            if not opaque(px[x, y]):
                continue
            n = sum(
                1
                for dx, dy in ((0, 1), (0, -1), (1, 0), (-1, 0))
                if 0 <= x + dx < CELL
                and 0 <= y + dy < CELL
                and opaque(px[x + dx, y + dy])
            )
            if n == 0:
                doomed.append((x, y))
        for x, y in doomed:
            px[x, y] = (0, 0, 0, 0)
            removed += 1
    return removed


def is_brown_stray(r: int, g: int, b: int) -> bool:
    return r > 70 and g < r - 20 and b < r and r - g > 20


def remove_chapel_medic_brown_strays(crop: Image.Image) -> int:
    px = crop.load()
    removed = 0
    for y in range(CELL):
        for x in range(CELL):
            r, g, b, a = px[x, y]
            if a < ALPHA or not is_brown_stray(r, g, b):
                continue
            n = sum(
                1
                for dx, dy in ((0, 1), (0, -1), (1, 0), (-1, 0))
                if 0 <= x + dx < CELL
                and 0 <= y + dy < CELL
                and px[x + dx, y + dy][3] >= ALPHA
            )
            if n <= 2:
                px[x, y] = (0, 0, 0, 0)
                removed += 1
    return removed


def hand_paint_captain_n_sword_tip(crop: Image.Image, ref: Image.Image) -> None:
    """Extend the north attack sword tip on frame 1 using frame 0 as reference."""
    cpx, rpx = crop.load(), ref.load()
    if frame_bbox(crop) is None or frame_bbox(crop)[1] > 0:
        return
    for x in range(58, CELL):
        for y in range(TOP_MARGIN):
            if cpx[x, y][3] >= ALPHA:
                continue
            for ry in range(y, min(12, CELL)):
                if rpx[x, ry][3] >= ALPHA:
                    cpx[x, y] = rpx[x, ry]
                    break


def shift_row(
    img: Image.Image,
    row: int,
    ncol: int,
    dy: int,
    only_cols: set[int] | None = None,
) -> Image.Image:
    out = img.copy()
    for col in range(ncol):
        if only_cols is not None and col not in only_cols:
            continue
        x0, y0 = col * CELL, row * CELL
        crop = out.crop((x0, y0, x0 + CELL, y0 + CELL))
        b = frame_bbox(crop)
        if not b or bottom_pad(b) < dy:
            continue
        out.paste(shift_crop_down(crop, dy), (x0, y0))
    return out


def patch_cell(img: Image.Image, row: int, col: int, crop: Image.Image) -> Image.Image:
    out = img.copy()
    out.paste(crop, (col * CELL, row * CELL))
    return out


@dataclass
class FixLog:
    ally: str
    clip: str
    direction: str
    frame: str
    action: str


def apply_sheet(
    ally: str,
    clip: str,
    img: Image.Image,
    log: list[FixLog],
) -> Image.Image:
    ncol = CLIPS[clip]
    out = img.copy()

    if ally == "militia-captain" and clip == "attack":
        row = DIRS.index("n")
        dy = TOP_MARGIN
        out = shift_row(out, row, ncol, dy)
        x0, y0 = 1 * CELL, row * CELL
        f1 = out.crop((x0, y0, x0 + CELL, y0 + CELL))
        f0 = out.crop((0, y0, CELL, y0 + CELL))
        hand_paint_captain_n_sword_tip(f1, f0)
        out = patch_cell(out, row, 1, f1)
        log.append(FixLog(ally, clip, "n", "row", f"shift row down {dy}px + frame 1 sword tip"))

    if ally == "chapel-medic" and clip == "attack":
        row = DIRS.index("nw")
        dy = TOP_MARGIN
        out = shift_row(out, row, ncol, dy)
        for col in (2, 3, 4):
            log.append(FixLog(ally, clip, "nw", str(col), f"shift down {dy}px (row)"))

    if ally == "squire" and clip == "attack":
        for direction in ("nw", "w"):
            row = DIRS.index(direction)
            dy = TOP_MARGIN
            out = shift_row(out, row, ncol, dy, only_cols={1, 2})
            for col in (1, 2):
                log.append(
                    FixLog(ally, clip, direction, str(col), f"shift down {dy}px")
                )

    if ally == "chapel-medic":
        row = DIRS.index("w")
        for col in range(ncol):
            x0, y0 = col * CELL, row * CELL
            crop = out.crop((x0, y0, x0 + CELL, y0 + CELL))
            if col == 1 or clip in ("idle", "walk"):
                n = remove_chapel_medic_brown_strays(crop)
                if clip in ("idle", "walk"):
                    n += remove_isolated_pixels(crop)
                if n:
                    out = patch_cell(out, row, col, crop)
                    log.append(
                        FixLog(ally, clip, "w", str(col), f"removed {n} stray pixel(s)")
                    )

    if clip in ("idle", "walk"):
        for row, direction in enumerate(DIRS):
            if ally == "chapel-medic" and direction == "w":
                continue
            for col in range(ncol):
                x0, y0 = col * CELL, row * CELL
                crop = out.crop((x0, y0, x0 + CELL, y0 + CELL))
                n = remove_isolated_pixels(crop)
                if n:
                    out = patch_cell(out, row, col, crop)
                    log.append(
                        FixLog(ally, clip, direction, str(col), f"removed {n} stray(s)")
                    )

    if ally == "militia-captain" and clip == "attack":
        for row, direction in enumerate(DIRS):
            if direction == "n":
                continue
            for col in range(ncol):
                x0, y0 = col * CELL, row * CELL
                crop = out.crop((x0, y0, x0 + CELL, y0 + CELL))
                n = remove_isolated_pixels(crop)
                if n:
                    out = patch_cell(out, row, col, crop)
                    log.append(
                        FixLog(ally, clip, direction, str(col), f"removed {n} stray(s)")
                    )

    if ally in ("snare-setter", "squire") and clip == "attack":
        for row, direction in enumerate(DIRS):
            for col in range(ncol):
                x0, y0 = col * CELL, row * CELL
                crop = out.crop((x0, y0, x0 + CELL, y0 + CELL))
                n = remove_isolated_pixels(crop)
                if n:
                    out = patch_cell(out, row, col, crop)
                    log.append(
                        FixLog(ally, clip, direction, str(col), f"removed {n} stray(s)")
                    )

    for row, direction in enumerate(DIRS):
        for col in range(ncol):
            x0, y0 = col * CELL, row * CELL
            crop = out.crop((x0, y0, x0 + CELL, y0 + CELL))
            b = frame_bbox(crop)
            if not b or b[1] >= TOP_MARGIN:
                continue
            dy = TOP_MARGIN - b[1]
            if bottom_pad(b) < dy:
                continue
            out = patch_cell(out, row, col, shift_crop_down(crop, dy))
            log.append(
                FixLog(ally, clip, direction, str(col), f"auto shift down {dy}px")
            )

    return out


def main() -> int:
    backup_root = Path(
        sys.argv[1] if len(sys.argv) > 1 else "/opt/cursor/artifacts/ally-sheets-before"
    )
    backup_root.mkdir(parents=True, exist_ok=True)
    all_logs: list[dict] = []

    for ally in ["militia-captain", "chapel-medic", "snare-setter", "squire"]:
        for clip in CLIPS:
            path = ALLY_ROOT / ally / f"{ally}-{clip}_8dir.png"
            shutil.copy2(path, backup_root / f"{ally}-{clip}_8dir.png")
            img = Image.open(path).convert("RGBA")
            log: list[FixLog] = []
            fixed = apply_sheet(ally, clip, img, log)
            if fixed.tobytes() != img.tobytes():
                fixed.save(path)
            all_logs.extend(
                {
                    "ally": e.ally,
                    "clip": e.clip,
                    "dir": e.direction,
                    "frame": e.frame,
                    "action": e.action,
                }
                for e in log
            )

    report = backup_root / "fix-log.json"
    report.write_text(json.dumps(all_logs, indent=2) + "\n")
    print(f"Applied {len(all_logs)} logged fixes; log at {report}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())