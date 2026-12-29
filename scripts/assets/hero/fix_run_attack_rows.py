#!/usr/bin/env python3
"""Rebuild the four broken `runAttack` rows in hero-run-attack_8dir.png.

  south-west : every frame back to the original right-hand `run-attack` SW row
               (API group d51dd8a4, frames 0..7, 92 -> 108 px BICUBIC).
  north-east : frame 5 only (left-hand windup) -> approved NE standing swing
               frame 1 (sword raised in the right hand), scaled to the row.
  north      : frames 5..7 (blade across the back) -> approved N standing swing
               frames 4..6 (blade cut down in front, hidden by the body).
  north-west : frames 3..7 (punch / blade behind the hip) -> approved NW standing
               swing frames 2..6 (blade cuts down-left in front, then recovers).

The standing-swing frames come from the approved clips in archive/clips (the
same frames packed into hero-sword-swing_8dir.png). Each group is centred,
scaled so its solid-body height matches the target row (N 1.0, NW 1.17,
NE 0.92), and shifted so its foot line and hip centre match the target row.
Other rows are copied byte for byte.

Run from the repository root: python3 scripts/assets/hero/fix_run_attack_rows.py
"""
from __future__ import annotations

from collections import deque
from pathlib import Path

from PIL import Image

from hero_paths import ARTIFACT_ROOT as ROOT, SHEETS_DIR

SHEET = SHEETS_DIR / "hero-run-attack_8dir.png"
CELL = 108
ORDER = ["s", "se", "e", "ne", "n", "nw", "w", "sw"]

SW_RUN_ATTACK = ROOT / "archive/tests/run-attack-api/run-attack/south-west"
CLIPS = ROOT / "archive/clips"
ALPHA_THR = 128


def mask_rows(im: Image.Image) -> list[int]:
    im = im.convert("RGBA")
    px = im.load()
    w, h = im.size
    rows = []
    for y in range(h):
        m = 0
        for x in range(w):
            if px[x, y][3] > ALPHA_THR:
                m |= 1 << x
        rows.append(m)
    return rows


def core_rows(rows: list[int], w: int) -> list[int]:
    """Validator mask: erode 2 px, dilate 3 px, keep only opaque pixels."""
    full = (1 << w) - 1

    def vpass(rs, r, grow):
        out = []
        for y in range(len(rs)):
            v = 0 if grow else full
            for dy in range(-r, r + 1):
                yy = y + dy
                s = (rs[yy] & full) if 0 <= yy < len(rs) else 0
                if grow:
                    v |= s
                else:
                    v &= s
            out.append(v)
        return out

    def hpass(rs, r, grow):
        out = []
        for row in rs:
            v = 0 if grow else full
            for dx in range(-r, r + 1):
                s = ((row << dx) & full) if dx >= 0 else (row >> (-dx))
                if grow:
                    v |= s
                else:
                    v &= s
            out.append(v)
        return out

    e = hpass(vpass(rows, 2, False), 2, False)
    d = hpass(vpass(e, 3, True), 3, True)
    return [d[y] & rows[y] for y in range(len(rows))]


def band_centroid_x(core: list[int], top: int, bot: int, f0: float, f1: float) -> float:
    h = bot - top + 1
    n = 0
    sx = 0
    for y in range(top, bot + 1):
        t = (y - top) / h
        if f0 <= t < f1:
            row = core[y]
            while row:
                low = row & -row
                sx += low.bit_length() - 1
                n += 1
                row ^= low
    return sx / n


def measure(im: Image.Image) -> dict:
    rows = mask_rows(im)
    core = core_rows(rows, im.width)
    ys = [y for y in range(im.height) if core[y]]
    if not ys:
        raise SystemExit("empty frame")
    top, bot = min(ys), max(ys)
    return {
        "rows": rows,
        "core": core,
        "top": top,
        "bot": bot,
        "foot": bot + 1,
        "height": bot - top + 1,
        "hip_x": band_centroid_x(core, top, bot, 0.5, 0.72),
        "leg_x": band_centroid_x(core, top, bot, 0.72, 1.0),
    }


def clean_stray_pixels(im: Image.Image, min_area: int = 6) -> Image.Image:
    rgba = im.convert("RGBA")
    w, h = rgba.size
    px = rgba.load()
    alpha = [[px[x, y][3] > 0 for x in range(w)] for y in range(h)]
    seen = [[False] * w for _ in range(h)]
    keep = [[False] * w for _ in range(h)]
    for y in range(h):
        for x in range(w):
            if not alpha[y][x] or seen[y][x]:
                continue
            q = deque([(y, x)])
            seen[y][x] = True
            comp = []
            while q:
                cy, cx = q.popleft()
                comp.append((cy, cx))
                for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
                    if 0 <= ny < h and 0 <= nx < w and alpha[ny][nx] and not seen[ny][nx]:
                        seen[ny][nx] = True
                        q.append((ny, nx))
            if len(comp) >= min_area:
                for cy, cx in comp:
                    keep[cy][cx] = True
    out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    op = out.load()
    for y in range(h):
        for x in range(w):
            if keep[y][x]:
                op[x, y] = px[x, y]
    return out


def feet_mid_x(im: Image.Image) -> float:
    """Centre x of the opaque pixels in the bottom 8 rows (ground contact)."""
    im = im.convert("RGBA")
    px = im.load()
    w, h = im.size
    ys = [y for y in range(h) if any(px[x, y][3] > ALPHA_THR for x in range(w))]
    bot = max(ys)
    xs = [
        x
        for y in range(bot - 7, bot + 1)
        for x in range(w)
        if px[x, y][3] > ALPHA_THR
    ]
    return (min(xs) + max(xs)) / 2


def place_group(
    src_paths: list[Path],
    scale: float,
    target_foot: int,
    target_x: float,
    anchor: str = "hip",
    clean: bool = True,
) -> tuple[list[Image.Image], list[dict]]:
    """Place a group of standing-swing frames with one scale and one shift.

    Every frame is scaled by `scale` and centred; the first frame's shift makes
    the common foot line and hip centre match the target row, and the same
    shift is applied to the rest so the group keeps its own alignment.
    """
    tiles: list[Image.Image] = []
    infos: list[dict] = []
    shift: tuple[int, int] | None = None
    for src_path in src_paths:
        raw = Image.open(src_path).convert("RGBA")
        size = (max(1, round(raw.width * scale)), max(1, round(raw.height * scale)))
        scaled = raw if size == raw.size else raw.resize(size, Image.LANCZOS)
        ox = (CELL - scaled.width) // 2
        oy = (CELL - scaled.height) // 2
        if shift is None:
            ms = measure(scaled)
            cur_x = ms["hip_x"] if anchor == "hip" else feet_mid_x(scaled)
            shift = (
                round(target_x - (ox + cur_x)),
                target_foot - (oy + ms["foot"]),
            )
        tile = Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))
        tile.alpha_composite(scaled, (ox + shift[0], oy + shift[1]))
        if clean:
            tile = clean_stray_pixels(tile)
        mc = measure(tile)
        tiles.append(tile)
        infos.append(
            {
                "src": str(src_path.relative_to(ROOT)),
                "scale": scale,
                "shift": shift,
                "foot": mc["foot"],
                "height": mc["height"],
                "hip_x": round(mc["hip_x"], 1),
                "feet_x": feet_mid_x(tile),
            }
        )
    return tiles, infos


def row_cells(sheet: Image.Image, row: int) -> list[Image.Image]:
    return [sheet.crop((c * CELL, row * CELL, (c + 1) * CELL, (row + 1) * CELL)) for c in range(8)]


def main() -> None:
    sheet = Image.open(SHEET).convert("RGBA")
    if sheet.size != (CELL * 8, CELL * 8):
        raise SystemExit(f"unexpected sheet size {sheet.size}")
    rows = {d: row_cells(sheet, r) for r, d in enumerate(ORDER)}
    report = []

    # --- south-west: original right-hand run-attack SW row, 92 -> 108 BICUBIC.
    for c in range(8):
        raw = Image.open(SW_RUN_ATTACK / f"frame_{c:03d}.png").convert("RGBA")
        if raw.size != (92, 92):
            raise SystemExit(f"SW frame {c}: unexpected size {raw.size}")
        rows["sw"][c] = raw.resize((CELL, CELL), Image.BICUBIC)
    report.append(("sw", "frames 0..7 <- run-attack SW (right hand)", []))

    # --- north-east: frame 5 only <- approved NE standing swing frame 1.
    kept = [rows["ne"][c] for c in (0, 1, 2, 3, 4, 6, 7)]
    hip = sorted(measure(im)["hip_x"] for im in kept)[len(kept) // 2]
    tiles, infos = place_group(
        [CLIPS / "sword-swing-north-east-skel-v3/frame_001.png"],
        scale=0.92,
        target_foot=85,
        target_x=round(hip),
    )
    rows["ne"][5] = tiles[0]
    report.append(("ne", "frame 5 <- sword-swing-north-east-skel-v3 frame 1", infos))

    # --- north: frames 5..7 <- approved N standing swing frames 4..6 (cut).
    kept = [rows["n"][c] for c in (0, 1, 2, 3, 4)]
    hip = sorted(measure(im)["hip_x"] for im in kept)[len(kept) // 2]
    tiles, infos = place_group(
        [CLIPS / f"sword-swing-north-skel-v3-swapped/frame_{src:03d}.png" for src in (4, 5, 6)],
        scale=1.0,
        target_foot=91,
        target_x=round(hip),
    )
    for dst, tile in zip((5, 6, 7), tiles):
        rows["n"][dst] = tile
    report.append(("n", "frames 5..7 <- sword-swing-north-skel-v3-swapped frames 4..6", infos))

    # --- north-west: frames 3..7 <- approved NW standing swing frames 2..6.
    # The NW standing art leans the torso left of the planted feet, so this
    # group is anchored on the feet (ground contact) of the kept run frames.
    kept = [rows["nw"][c] for c in (0, 1, 2)]
    feet = sorted(feet_mid_x(im) for im in kept)[len(kept) // 2]
    tiles, infos = place_group(
        [CLIPS / f"sword-swing-north-west-pm-cut1/frame_{src:03d}.png" for src in (2, 3, 4, 5, 6)],
        scale=1.17,
        target_foot=89,
        target_x=feet,
        anchor="feet",
    )
    for dst, tile in zip((3, 4, 5, 6, 7), tiles):
        rows["nw"][dst] = tile
    report.append(("nw", "frames 3..7 <- sword-swing-north-west-pm-cut1 frames 2..6", infos))

    out = sheet.copy()
    for r, d in enumerate(ORDER):
        for c in range(8):
            out.paste(rows[d][c], (c * CELL, r * CELL))
    out.save(SHEET)

    # Metric summary (same measure as validate-hero-clip-metrics.mjs).
    def med(v):
        s = sorted(v)
        n = len(s)
        return s[n // 2] if n % 2 else (s[n // 2 - 1] + s[n // 2]) / 2

    for d in ("ne", "n", "nw", "sw"):
        ms = [measure(im) for im in rows[d]]
        feet = [m["foot"] for m in ms]
        hs = [m["height"] for m in ms]
        print(f"{d}: feet {feet} median {med(feet)} | height {hs} median {med(hs)}")
        print("   hip_x", [round(m["hip_x"], 1) for m in ms])
        print("   feet_x", [feet_mid_x(im) for im in rows[d]])
    for d, note, infos in report:
        print(f"{d}: {note}")
        for info in infos:
            print("   ", info)


if __name__ == "__main__":
    main()
