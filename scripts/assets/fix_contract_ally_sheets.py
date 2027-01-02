#!/usr/bin/env python3
"""Hand-fix contract-ally 8-direction sprite sheets (Pillow only)."""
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
TIP_ROW = 3  # first opaque row for raised weapons / lantern caps (≥2px clear above)
BACKUP_ROOT = Path(
    sys.argv[1] if len(sys.argv) > 1 else "/opt/cursor/artifacts/ally-sheets-before"
)


def opaque(px: tuple[int, ...]) -> bool:
    return px[3] >= ALPHA if len(px) > 3 else True


def bbox(crop: Image.Image) -> tuple[int, int, int, int] | None:
    return crop.split()[3].getbbox()


def shift_down(crop: Image.Image, dy: int) -> Image.Image:
    out = Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))
    out.paste(crop, (0, dy))
    return out


def is_heal_fx_rgb(r: int, g: int, b: int) -> bool:
    """Gold/yellow/cream heal sparkle and lantern glow on Sister Hale."""
    if g >= 180 and r >= 200 and b <= 230:
        return True
    if g >= 140 and r >= 180 and b < 180:
        return True
    if r >= 230 and g >= 200 and b >= 160:
        return True
    if g >= 200 and r >= 240 and b <= 150:
        return True
    return False


def restore_heal_fx_layer(
    work: Image.Image,
    backup: Image.Image,
    dy: int = 0,
) -> None:
    """Overlay heal sparkle pixels from backup, optionally shifted down by dy."""
    wp, bp = work.load(), backup.load()
    for y in range(CELL):
        for x in range(CELL):
            by = y - dy
            if by < 0 or by >= CELL:
                continue
            br, bg, bb, ba = bp[x, by]
            if ba < ALPHA or not is_heal_fx_rgb(br, bg, bb):
                continue
            if y < TOP_MARGIN:
                continue
            wp[x, y] = bp[x, by]


def remove_hale_w_attack_strays(crop: Image.Image, col: int) -> int:
    """Drop tiny brown islands left of Hale's staff (attack west f1)."""
    if col != 1:
        return 0
    px = crop.load()
    seen = [[False] * CELL for _ in range(CELL)]
    removed = 0

    def bfs(sx: int, sy: int) -> list[tuple[int, int]]:
        stack = [(sx, sy)]
        comp: list[tuple[int, int]] = []
        has_gold = False
        touches_staff = False
        while stack:
            x, y = stack.pop()
            if seen[y][x]:
                continue
            r, g, b, a = px[x, y]
            if a < ALPHA:
                continue
            seen[y][x] = True
            comp.append((x, y))
            if is_heal_fx_rgb(r, g, b):
                has_gold = True
            if x >= 33:
                touches_staff = True
            for dx, dy in ((0, 1), (0, -1), (1, 0), (-1, 0)):
                nx, ny = x + dx, y + dy
                if 0 <= nx < CELL and 0 <= ny < CELL and not seen[ny][nx]:
                    stack.append((nx, ny))
        return comp if not has_gold and not touches_staff and len(comp) <= 40 else []

    for y in range(15, 45):
        for x in range(8, 34):
            if seen[y][x] or px[x, y][3] < ALPHA:
                continue
            for cx, cy in bfs(x, y):
                px[cx, cy] = (0, 0, 0, 0)
                removed += 1
    return removed


def remove_west_outline_floaters(crop: Image.Image) -> int:
    px = crop.load()
    removed = 0
    for y in range(CELL):
        for x in range(1, 46):
            r, g, b, a = px[x, y]
            if a < ALPHA or is_heal_fx_rgb(r, g, b):
                continue
            if not (r < 120 and g < 95):
                continue
            left = px[x - 1, y][3] < ALPHA
            diag = sum(
                1
                for dx, dy in ((-1, -1), (-1, 1), (1, -1), (1, 1))
                if 0 <= x + dx < CELL
                and 0 <= y + dy < CELL
                and px[x + dx, y + dy][3] < ALPHA
            )
            if left and diag >= 2:
                px[x, y] = (0, 0, 0, 0)
                removed += 1
    return removed


def remove_disconnected_specks(crop: Image.Image) -> int:
    """Drop tiny opaque islands that are not heal FX (dirt/antialias floaters)."""
    px = crop.load()
    seen = [[False] * CELL for _ in range(CELL)]

    def bfs(sx: int, sy: int) -> list[tuple[int, int]]:
        stack = [(sx, sy)]
        comp: list[tuple[int, int]] = []
        has_gold = False
        touches_ground = False
        while stack:
            x, y = stack.pop()
            if seen[y][x]:
                continue
            r, g, b, a = px[x, y]
            if a < ALPHA:
                continue
            seen[y][x] = True
            comp.append((x, y))
            if is_heal_fx_rgb(r, g, b):
                has_gold = True
            if y >= 70:
                touches_ground = True
            for dx, dy in ((0, 1), (0, -1), (1, 0), (-1, 0)):
                nx, ny = x + dx, y + dy
                if 0 <= nx < CELL and 0 <= ny < CELL and not seen[ny][nx]:
                    stack.append((nx, ny))
        if has_gold or touches_ground or len(comp) > 80:
            return []
        return comp

    removed = 0
    for y in range(CELL):
        for x in range(CELL):
            if seen[y][x] or px[x, y][3] < ALPHA:
                continue
            for cx, cy in bfs(x, y):
                px[cx, cy] = (0, 0, 0, 0)
                removed += 1
    return removed


def remove_isolated_neutral(crop: Image.Image) -> int:
    px = crop.load()
    n = 0
    for y in range(CELL):
        doomed = []
        for x in range(CELL):
            if not opaque(px[x, y]):
                continue
            r, g, b, _ = px[x, y]
            if is_heal_fx_rgb(r, g, b):
                continue
            nb = sum(
                1
                for dx, dy in ((0, 1), (0, -1), (1, 0), (-1, 0))
                if 0 <= x + dx < CELL
                and 0 <= y + dy < CELL
                and opaque(px[x + dx, y + dy])
            )
            if nb == 0:
                doomed.append((x, y))
        for x, y in doomed:
            px[x, y] = (0, 0, 0, 0)
            n += 1
    return n


def blade_column_range(crop: Image.Image, y: int) -> tuple[int, int] | None:
    px = crop.load()
    xs = [x for x in range(CELL) if px[x, y][3] >= ALPHA]
    if not xs:
        return None
    return min(xs), max(xs)


def stamp_blade_tip(
    target: Image.Image,
    ref: Image.Image,
    ref_y0: int,
    ref_y1: int,
    dest_y: int,
) -> None:
    rpx, tpx = ref.load(), target.load()
    anchor = min(ref_y1 + 3, CELL - 1)
    rcols = blade_column_range(ref, anchor)
    tcols = blade_column_range(target, min(dest_y + (ref_y1 - ref_y0) + 3, CELL - 1))
    if not rcols or not tcols:
        return
    rx0, rx1 = rcols
    tx0, _tx1 = tcols
    rw = rx1 - rx0 + 1
    for ty in range(dest_y, min(dest_y + (ref_y1 - ref_y0) + 2, CELL)):
        for x in range(tx0, tx0 + rw + 2):
            if 0 <= x < CELL:
                tpx[x, ty] = (0, 0, 0, 0)
    for ry in range(ref_y0, ref_y1 + 1):
        ty = dest_y + (ry - ref_y0)
        if ty < 0 or ty >= CELL:
            continue
        for x in range(rx0, rx1 + 1):
            if rpx[x, ry][3] < ALPHA:
                continue
            frac = (x - rx0) / max(rw - 1, 1)
            tx = tx0 + round(frac * max(rw - 1, 1))
            tpx[tx, ty] = rpx[x, ry]


def clear_flat_blade_cap(crop: Image.Image, x0: int, x1: int, y0: int, y1: int) -> None:
    """Erase only wide flat rows (clipped weapon tops), not the blade body."""
    px = crop.load()
    for y in range(y0, min(y1 + 1, CELL)):
        xs = [x for x in range(x0, min(x1 + 1, CELL)) if px[x, y][3] >= ALPHA]
        if len(xs) >= 4:
            for x in xs:
                px[x, y] = (0, 0, 0, 0)


def paste_blade_tip_from_ref(
    target: Image.Image,
    ref: Image.Image,
    ref_x0: int,
    ref_x1: int,
    ref_y0: int,
    ref_y1: int,
    dest_x0: int,
    dest_x1: int,
    dest_tip_y: int,
) -> None:
    """Stamp a tapered tip from ref onto target (hand placement, no generation)."""
    tpx, rpx = target.load(), ref.load()
    rw = ref_x1 - ref_x0
    tw = dest_x1 - dest_x0
    for ry in range(ref_y0, ref_y1 + 1):
        for rx in range(ref_x0, ref_x1 + 1):
            if rpx[rx, ry][3] < ALPHA:
                continue
            frac_x = (rx - ref_x0) / max(rw, 1)
            tx = dest_x0 + round(frac_x * tw)
            ty = dest_tip_y + (ry - ref_y0)
            if 0 <= tx < CELL and 0 <= ty < CELL:
                tpx[tx, ty] = rpx[rx, ry]


def blade_tone_at(px, x: int, y: int, default: tuple[int, int, int, int]) -> tuple[int, int, int, int]:
    for ny in range(y, min(y + 8, CELL)):
        if px[x, ny][3] >= ALPHA:
            return px[x, ny]
    return default


def sculpt_pointed_tip(crop: Image.Image, x_center: int, y_start: int) -> None:
    """Hand-redraw a tapered sword tip (Pillow paste, no generation)."""
    px = crop.load()
    sample = blade_tone_at(px, x_center, y_start + 3, (177, 201, 212, 255))
    hi = blade_tone_at(px, x_center, y_start + 4, (207, 230, 240, 255))
    outline = (9, 11, 33, 255)
    widths = (1, 1, 2, 2, 3, 3)
    for i, w in enumerate(widths):
        y = y_start + i
        if y >= CELL:
            break
        for x in range(x_center - 4, x_center + 5):
            if 0 <= x < CELL:
                px[x, y] = (0, 0, 0, 0)
        for dx in range(w):
            x = x_center - (w // 2) + dx
            px[x, y] = hi if dx == w // 2 else sample
        if w >= 2:
            left = x_center - (w // 2) - 1
            right = x_center + (w // 2) + (0 if w % 2 else 0)
            if 0 <= left < CELL:
                px[left, y] = outline
            if 0 <= right < CELL:
                px[right, y] = outline


def fix_squire_blade_frame(
    crop: Image.Image,
    _ref_tip: Image.Image,
    direction: str,
) -> None:
    """Shift raised sword below margin and redraw the clipped flat top."""
    b = bbox(crop)
    dy = TIP_ROW - b[1] if b else TIP_ROW
    if dy < 0:
        dy = 0
    shifted = shift_down(crop, dy)
    if direction == "nw":
        blade_x0, blade_x1, x_center = 55, 65, 59
    else:
        blade_x0, blade_x1, x_center = 60, 69, 65
    clear_flat_blade_cap(shifted, blade_x0, blade_x1, TIP_ROW - 1, TIP_ROW + 2)
    px = shifted.load()
    for y in range(TIP_ROW, TIP_ROW + 6):
        for x in range(blade_x0, blade_x1 + 1):
            px[x, y] = (0, 0, 0, 0)
    sculpt_pointed_tip(shifted, x_center, TIP_ROW)
    tpx = shifted.load()
    for y in range(TIP_ROW + 3):
        for x in range(blade_x0 - 4, blade_x1 + 1):
            if 0 <= x < CELL and tpx[x, y][3] >= ALPHA:
                nb = sum(
                    1
                    for dx, dy in ((0, 1), (0, -1), (1, 0), (-1, 0))
                    if 0 <= x + dx < CELL
                    and 0 <= y + dy < CELL
                    and tpx[x + dx, y + dy][3] >= ALPHA
                )
                if nb == 0:
                    tpx[x, y] = (0, 0, 0, 0)
    crop.paste(shifted)


def paste_lantern_cap_from_ref(
    target: Image.Image,
    ref: Image.Image,
    ref_y0: int,
    ref_y1: int,
    dest_y: int,
) -> None:
    """Rebuild Hale NW lantern top from a frame that still has a rounded cap."""
    tpx, rpx = target.load(), ref.load()
    x0, x1 = 35, 52
    for ry in range(ref_y0, ref_y1 + 1):
        for rx in range(x0, x1 + 1):
            if rpx[rx, ry][3] < ALPHA:
                continue
            rr, rg, rb, _ = rpx[rx, ry]
            if is_heal_fx_rgb(rr, rg, rb):
                continue
            ty = dest_y + (ry - ref_y0)
            if ty < TOP_MARGIN or ty >= CELL:
                continue
            tpx[rx, ty] = rpx[rx, ry]


def copy_tip_wedge(target: Image.Image, ref: Image.Image, ref_y0: int, ref_y1: int) -> None:
    """Stamp the reference weapon tip onto the target top margin."""
    tpx, rpx = target.load(), ref.load()
    anchor_y = min(ref_y1 + 4, CELL - 1)
    tcols = blade_column_range(target, anchor_y)
    rcols = blade_column_range(ref, ref_y1)
    if not tcols or not rcols:
        return
    tx0, tx1 = tcols
    rx0, rx1 = rcols
    tw, rw = tx1 - tx0 + 1, rx1 - rx0 + 1
    target_tip_y = TOP_MARGIN
    for ry in range(ref_y0, ref_y1 + 1):
        for rx in range(rx0, rx1 + 1):
            if rpx[rx, ry][3] < ALPHA:
                continue
            frac = (rx - rx0) / max(rw - 1, 1)
            tx = tx0 + round(frac * max(tw - 1, 1))
            ty = target_tip_y + (ry - ref_y0)
            if ty < 0 or ty >= CELL:
                continue
            tpx[tx, ty] = rpx[rx, ry]


def round_lantern_top(target: Image.Image, ref: Image.Image) -> None:
    """Rebuild clipped lantern/staff top on Hale NW using a frame with clearance."""
    tpx, rpx = target.load(), ref.load()
    # Lantern bulk sits ~x 40-60; copy top cap from ref (starts at y>=8) upward.
    x0, x1 = 38, 64
    ref_top = bbox(ref)
    if not ref_top:
        return
    _, rty, _, rby = ref_top
    cap_ref_y0 = rty
    cap_ref_y1 = min(rty + 10, rby)
    tgt_top = bbox(target)
    if not tgt_top:
        return
    tty = tgt_top[1]
    dy = tty - TOP_MARGIN
    if dy <= 0:
        return
    shifted = shift_down(target, dy)
    target.paste(shifted)
    tpx = target.load()
    for ry in range(cap_ref_y0, cap_ref_y1):
        for rx in range(x0, x1 + 1):
            if rpx[rx, ry][3] < ALPHA:
                continue
            ty = ry - cap_ref_y0 + TOP_MARGIN - 2
            if ty < 0 or ty >= CELL:
                continue
            if tpx[rx, ty][3] < ALPHA or ty <= TOP_MARGIN + 1:
                tpx[rx, ty] = rpx[rx, ry]


def paste_cell(sheet: Image.Image, row: int, col: int, crop: Image.Image) -> None:
    sheet.paste(crop, (col * CELL, row * CELL))


def get_cell(sheet: Image.Image, row: int, col: int) -> Image.Image:
    x0, y0 = col * CELL, row * CELL
    return sheet.crop((x0, y0, x0 + CELL, y0 + CELL)).copy()


@dataclass
class FixLog:
    ally: str
    clip: str
    direction: str
    frame: str
    action: str


def remove_listed_isolated(crop: Image.Image, coords: list[tuple[int, int]]) -> int:
    px = crop.load()
    n = 0
    for x, y in coords:
        if px[x, y][3] >= ALPHA:
            px[x, y] = (0, 0, 0, 0)
            n += 1
    return n


def fix_captain_attack_n(sheet: Image.Image, backup: Image.Image, log: list[FixLog]) -> None:
    row = DIRS.index("n")
    ncol = 8
    for col in range(ncol):
        crop = get_cell(sheet, row, col)
        paste_cell(sheet, row, col, shift_down(crop, TOP_MARGIN))
    ref_tip = get_cell(backup, row, 2)
    for col in range(ncol):
        crop = get_cell(sheet, row, col)
        if col == 1:
            stamp_blade_tip(crop, ref_tip, 6, 11, TOP_MARGIN)
        paste_cell(sheet, row, col, crop)
    log.append(
        FixLog("militia-captain", "attack", "n", "row", "shift + redraw f1 sword tip from f2")
    )
    row_e = DIRS.index("e")
    crop_e = get_cell(sheet, row_e, 2)
    n = remove_listed_isolated(crop_e, [(26, 17), (27, 18)])
    if n:
        paste_cell(sheet, row_e, 2, crop_e)
        log.append(
            FixLog("militia-captain", "attack", "e", "2", f"removed {n} stray(s)")
        )


def fix_hale_attack_nw(sheet: Image.Image, backup: Image.Image, log: list[FixLog]) -> None:
    row = DIRS.index("nw")
    ref_frame = get_cell(backup, row, 1)
    for col in (2, 3, 4):
        backup_cell = get_cell(backup, row, col)
        b = bbox(backup_cell)
        dy = TIP_ROW - b[1] if b else TIP_ROW
        if dy < 0:
            dy = 0
        crop = shift_down(backup_cell, dy)
        clear_flat_blade_cap(crop, 35, 52, TIP_ROW, TIP_ROW + 2)
        paste_lantern_cap_from_ref(crop, ref_frame, 9, 12, TIP_ROW)
        restore_heal_fx_layer(crop, backup_cell, dy)
        paste_cell(sheet, row, col, crop)
        log.append(
            FixLog("chapel-medic", "attack", "nw", str(col), "shift + lantern cap redraw")
        )


def fix_squire_attack_tips(
    sheet: Image.Image, backup: Image.Image, direction: str, log: list[FixLog]
) -> None:
    row = DIRS.index(direction)
    ref_tip = get_cell(backup, DIRS.index("nw"), 1)
    for col in (1, 2):
        crop = get_cell(backup, row, col).copy()
        fix_squire_blade_frame(crop, ref_tip, direction)
        paste_cell(sheet, row, col, crop)
        log.append(
            FixLog("squire", "attack", direction, str(col), "shift + redraw sword tip")
        )


def fix_hale_west_strays(
    sheet: Image.Image,
    backup: Image.Image,
    clip: str,
    log: list[FixLog],
) -> None:
    row = DIRS.index("w")
    ncol = CLIPS[clip]
    cols = [1] if clip == "attack" else range(ncol)
    for col in cols:
        work = get_cell(sheet, row, col)
        ref = get_cell(backup, row, col)
        if clip == "attack":
            n = remove_hale_w_attack_strays(work, col)
            if n:
                log.append(
                    FixLog(
                        "chapel-medic",
                        clip,
                        "w",
                        str(col),
                        f"removed {n} staff stray(s)",
                    )
                )
            n = remove_west_outline_floaters(work)
            if n:
                log.append(
                    FixLog(
                        "chapel-medic",
                        clip,
                        "w",
                        str(col),
                        f"removed {n} outline stray(s)",
                    )
                )
            restore_heal_fx_layer(work, ref)
        elif clip in ("idle", "walk"):
            n = remove_isolated_neutral(work)
            if n:
                log.append(
                    FixLog("chapel-medic", clip, "w", str(col), f"removed {n} stray(s)")
                )
        paste_cell(sheet, row, col, work)


def apply_misc_cleanups(sheet: Image.Image, ally: str, clip: str, log: list[FixLog]) -> None:
    if clip == "attack":
        return
    if ally == "chapel-medic" and clip == "attack":
        return
    ncol = CLIPS[clip]
    for row, direction in enumerate(DIRS):
        for col in range(ncol):
            if ally == "chapel-medic" and direction == "w":
                continue
            crop = get_cell(sheet, row, col)
            n = remove_isolated_neutral(crop)
            if n:
                paste_cell(sheet, row, col, crop)
                log.append(FixLog(ally, clip, direction, str(col), f"removed {n} stray(s)"))


def enforce_top_margin(
    sheet: Image.Image,
    backup: Image.Image,
    clip: str,
    ally: str,
    log: list[FixLog],
) -> None:
    ncol = CLIPS[clip]
    for row, direction in enumerate(DIRS):
        for col in range(ncol):
            crop = get_cell(sheet, row, col)
            b = bbox(crop)
            if not b or b[1] >= TOP_MARGIN:
                continue
            dy = TOP_MARGIN - b[1]
            if CELL - 1 - b[3] < dy:
                continue
            crop = shift_down(crop, dy)
            if ally == "chapel-medic" and clip == "attack":
                restore_heal_fx_layer(crop, get_cell(backup, row, col))
            paste_cell(sheet, row, col, crop)
            log.append(
                FixLog(ally, clip, direction, str(col), f"top margin shift {dy}px")
            )


def fix_sheet(ally: str, clip: str, path: Path, log: list[FixLog]) -> None:
    backup_path = BACKUP_ROOT / f"{ally}-{clip}_8dir.png"
    backup = Image.open(backup_path).convert("RGBA")
    sheet = backup.copy()

    if ally == "militia-captain" and clip == "attack":
        fix_captain_attack_n(sheet, backup, log)
    if ally == "snare-setter" and clip == "attack":
        row_s = DIRS.index("s")
        crop_s = get_cell(sheet, row_s, 4)
        n = remove_listed_isolated(crop_s, [(52, 40), (31, 77)])
        if n:
            paste_cell(sheet, row_s, 4, crop_s)
            log.append(
                FixLog("snare-setter", "attack", "s", "4", f"removed {n} stray(s)")
            )
    if ally == "chapel-medic" and clip == "attack":
        fix_hale_attack_nw(sheet, backup, log)
        fix_hale_west_strays(sheet, backup, "attack", log)
        # Re-copy non-w rows from backup then only shift/auto where needed
        for row, direction in enumerate(DIRS):
            if direction == "w":
                continue
            ncol = CLIPS[clip]
            for col in range(ncol):
                if direction == "nw" and col in (2, 3, 4):
                    continue
                crop = get_cell(sheet, row, col)
                b = bbox(crop)
                if b and b[1] < TOP_MARGIN and CELL - 1 - b[3] >= TOP_MARGIN - b[1]:
                    crop = shift_down(crop, TOP_MARGIN - b[1])
                work = get_cell(backup, row, col)
                restore_heal_fx_layer(crop, work)
                paste_cell(sheet, row, col, crop)
    if ally == "squire" and clip == "attack":
        fix_squire_attack_tips(sheet, backup, "nw", log)
        fix_squire_attack_tips(sheet, backup, "w", log)
        row_nw, row_w = DIRS.index("nw"), DIRS.index("w")
        for col in range(8):
            for row in (row_nw, row_w):
                if col in (1, 2):
                    continue
                crop = get_cell(sheet, row, col)
                b = bbox(crop)
                if b and b[1] < TOP_MARGIN and CELL - 1 - b[3] >= TOP_MARGIN - b[1]:
                    paste_cell(sheet, row, col, shift_down(crop, TOP_MARGIN - b[1]))

    apply_misc_cleanups(sheet, ally, clip, log)

    if clip in ("idle", "walk") and ally == "chapel-medic":
        fix_hale_west_strays(sheet, backup, clip, log)

    if ally in ("chapel-medic", "squire"):
        enforce_top_margin(sheet, backup, clip, ally, log)
    sheet.save(path)


def main() -> int:
    out_log: list[dict] = []
    log: list[FixLog] = []
    for ally in ["militia-captain", "chapel-medic", "snare-setter", "squire"]:
        for clip in CLIPS:
            fix_sheet(ally, clip, ALLY_ROOT / ally / f"{ally}-{clip}_8dir.png", log)
    out_log = [
        {
            "ally": e.ally,
            "clip": e.clip,
            "dir": e.direction,
            "frame": e.frame,
            "action": e.action,
        }
        for e in log
    ]
    BACKUP_ROOT.mkdir(parents=True, exist_ok=True)
    (BACKUP_ROOT / "fix-log-v2.json").write_text(json.dumps(out_log, indent=2) + "\n")
    print(f"Applied {len(log)} fixes")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())