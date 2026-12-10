#!/usr/bin/env python3
"""Pack the herald, splitter and shaman sheets from their drawn source art.

`support-enemy-src.png` holds three rows of three views (front, side facing
right, back), one row per line, all on white. This script keys the white out,
crops each figure, scales it into a 32 px cell, mirrors the side view for `w`,
derives the idle / walk / attack frames, and writes the packed sheets plus the
`t2`-`t5` palette swaps in the layout `src/content/enemySpriteSheets.ts` slices:

    one PNG per clip (idle, walk, attack), rows top to bottom = n, e, s, w,
    columns = frames. PNG width = 32 * frames, height = 128.

The frames are the drawn pose with a small, deliberate move: a breath, a step,
a lunge. Replace `support-enemy-src.png` and re-run to change the art.

    python3 scripts/assets/import-support-enemy-art.py --preview
"""

from __future__ import annotations

import argparse
import sys
from collections import deque
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from sheet_pack import CELL, CLEAR, Color, pack_line, read_png, write_preview  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "scripts/assets/support-enemy-src.png"
OUT = ROOT / "public/assets/sprites/enemies"

FRAMES = {"idle": 5, "walk": 6, "attack": 4}
LINES = ("herald", "splitter", "shaman")
VIEWS = ("s", "e", "n")  # source columns: front, side facing right, back
GROUND = 30  # bottom row of the boots
FIT = 30  # art is scaled into this box, then centred


# --- source cleaning --------------------------------------------------------


def is_white(px: Color) -> bool:
    return px[0] >= 232 and px[1] >= 232 and px[2] >= 232 and px[3] > 0


def key_background(cell: list[list[Color]]) -> list[list[Color]]:
    """Flood the white border out to transparent, so white inside the art stays."""
    h, w = len(cell), len(cell[0])
    bg = bytearray(w * h)
    queue: deque[tuple[int, int]] = deque()

    def push(x: int, y: int) -> None:
        if 0 <= x < w and 0 <= y < h and not bg[y * w + x] and is_white(cell[y][x]):
            bg[y * w + x] = 1
            queue.append((x, y))

    for x in range(w):
        push(x, 0)
        push(x, h - 1)
    for y in range(h):
        push(0, y)
        push(w - 1, y)
    while queue:
        x, y = queue.popleft()
        push(x + 1, y)
        push(x - 1, y)
        push(x, y + 1)
        push(x, y - 1)

    # Light fringe from the JPEG edge: two passes clear the halo the white
    # background leaves around the outline.
    for _ in range(2):
        for y in range(h):
            for x in range(w):
                if bg[y * w + x]:
                    continue
                px = cell[y][x]
                if px[0] < 196 or px[1] < 196 or px[2] < 196:
                    continue
                if any(
                    0 <= x + dx < w
                    and 0 <= y + dy < h
                    and bg[(y + dy) * w + x + dx]
                    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))
                ):
                    bg[y * w + x] = 1

    out: list[list[Color]] = []
    for y in range(h):
        row: list[Color] = []
        for x in range(w):
            px = cell[y][x]
            row.append(
                (px[0], px[1], px[2], 255) if not bg[y * w + x] else CLEAR
            )
        out.append(row)
    return out


def crop_to_art(cell: list[list[Color]]) -> list[list[Color]]:
    xs: list[int] = []
    ys: list[int] = []
    for y, row in enumerate(cell):
        for x, px in enumerate(row):
            if px[3] > 0:
                xs.append(x)
                ys.append(y)
    if not xs:
        raise SystemExit("empty sprite cell in the source sheet")
    x0, x1, y0, y1 = min(xs), max(xs), min(ys), max(ys)
    return [row[x0 : x1 + 1] for row in cell[y0 : y1 + 1]]


def scale_to_fit(art: list[list[Color]], box: int) -> list[list[Color]]:
    """Area-average downscale into a box x box region, then harden the alpha."""
    sh, sw = len(art), len(art[0])
    factor = min(box / sw, box / sh)
    dw, dh = max(1, round(sw * factor)), max(1, round(sh * factor))
    out: list[list[Color]] = []
    for dy in range(dh):
        y0 = dy * sh // dh
        y1 = max(y0 + 1, (dy + 1) * sh // dh)
        row: list[Color] = []
        for dx in range(dw):
            x0 = dx * sw // dw
            x1 = max(x0 + 1, (dx + 1) * sw // dw)
            r = g = b = 0
            covered = total = 0
            for y in range(y0, y1):
                for x in range(x0, x1):
                    total += 1
                    px = art[y][x]
                    if px[3] == 0:
                        continue
                    covered += 1
                    r += px[0]
                    g += px[1]
                    b += px[2]
            if covered * 2 < total:
                row.append(CLEAR)
            else:
                row.append((r // covered, g // covered, b // covered, 255))
        out.append(row)
    return out


def place(art: list[list[Color]]) -> list[list[Color]]:
    """Centre the art in a 32 px cell with its boots on `GROUND`."""
    h, w = len(art), len(art[0])
    cell = [[CLEAR for _ in range(CELL)] for _ in range(CELL)]
    left = (CELL - w) // 2
    top = GROUND - h + 1
    for y in range(h):
        for x in range(w):
            if art[y][x][3] > 0 and 0 <= top + y < CELL and 0 <= left + x < CELL:
                cell[top + y][left + x] = art[y][x]
    return cell


def mirror(cell: list[list[Color]]) -> list[list[Color]]:
    return [list(reversed(row)) for row in cell]


# --- frames -----------------------------------------------------------------


def move(
    cell: list[list[Color]], y0: int, y1: int, dx: int = 0, dy: int = 0
) -> list[list[Color]]:
    """Copy the cell, shifting rows y0..y1 (inclusive) by dx/dy.

    The shifted region is drawn over the original, so the vacated row or column
    keeps its pixels: a 1 px move stretches a limb instead of cutting a hole
    through the body.
    """
    out = [[px for px in row] for row in cell]
    for y in range(y0, y1 + 1):
        for x in range(CELL):
            px = cell[y][x]
            if px[3] == 0:
                continue
            ty, tx = y + dy, x + dx
            if 0 <= ty < CELL and 0 <= tx < CELL:
                out[ty][tx] = px
    return out


def boot_runs(cell: list[list[Color]]) -> list[tuple[int, int]]:
    """Alpha runs on the row just above the ground: one per boot."""
    y = GROUND - 1
    runs: list[tuple[int, int]] = []
    x = 0
    while x < CELL:
        if cell[y][x][3] > 0:
            x0 = x
            while x < CELL and cell[y][x][3] > 0:
                x += 1
            runs.append((x0, x - 1))
        else:
            x += 1
    return runs


def feet(runs: list[tuple[int, int]], count: int = 2) -> list[tuple[int, int]]:
    """The runs nearest the cell centre: the boots, in left-to-right order.

    A pole or staff held to the ground also crosses the boot row, so the
    outermost run is not always a foot.
    """
    nearest = sorted(runs, key=lambda r: abs((r[0] + r[1]) / 2 - CELL / 2))
    return sorted(nearest[:count])


def step(cell: list[list[Color]], run: tuple[int, int], dx: int = 1) -> list[list[Color]]:
    """Slide one boot `dx` px forward, clearing where it was.

    The boot stays on its row, so the leg above it stays joined. The old
    pixels are cleared over both the source and the destination column, so the
    boot cannot double up. The other boot stays planted.
    """
    x0, x1 = run
    top = GROUND - 3
    out = [[px for px in row] for row in cell]
    for y in range(top, GROUND + 1):
        for x in range(
            max(0, min(x0, x0 + dx)), min(CELL - 1, max(x1, x1 + dx)) + 1
        ):
            out[y][x] = CLEAR
    for y in range(top, GROUND + 1):
        for x in range(x0, x1 + 1):
            px = cell[y][x]
            tx = x + dx
            if px[3] > 0 and 0 <= tx < CELL:
                out[y][tx] = px
    return out


def lean(cell: list[list[Color]], amount: int) -> list[list[Color]]:
    """Shear the body by `amount` px at the head, 0 at the boots.

    Rows keep their own pixels at the trailing edge, so the lean stretches the
    silhouette instead of cutting a hole through it.
    """
    out = [[px for px in row] for row in cell]
    for y in range(CELL):
        dx = round(amount * max(0, GROUND - y) / GROUND)
        if dx == 0:
            continue
        row = cell[y]
        new = list(row)
        for x in range(CELL):
            sx = x - dx
            if 0 <= sx < CELL:
                new[x] = row[sx]
        out[y] = new
    return out


def clip_frames(base: list[list[Color]]) -> dict[str, list[list[list[Color]]]]:
    """The four clips' frame lists for one facing, from its drawn pose."""
    breath = move(base, 0, 23, dy=-1)  # chest up: the frame that opens the idle
    settle = move(base, 0, 23, dy=1)  # weight down onto the boots
    runs = feet(boot_runs(base))

    # Walk: each step swings a boot forward, the body drops onto it, then the
    # boot comes back under the hips. Two boots alternate; a side view shows one
    # merged foot run, so it steps forward and then back. The torso moves, never
    # the boots, so the feet stay planted on the ground row.
    walk = [base] * 6
    if runs:
        # A merged side-view run is 8 px or wider: a 1 px stride keeps that
        # slide small, while separate boots take the full 2 px step.
        stride = 1 if runs[0][1] - runs[0][0] + 1 > 8 else 2
        lead = runs[0]
        trail = runs[-1]
        back = -stride if len(runs) == 1 else stride
        # The torso rises on the swing and settles onto the boot, so the body
        # travels -1, +1, 0 every step instead of jumping 2 px and back.
        walk = [
            step(breath, lead, stride),
            step(settle, lead, stride),
            base,
            step(breath, trail, back),
            step(settle, trail, back),
            base,
        ]
    # Idle: rise, lean into the breath, drop back, and settle with a counter
    # sway, so the stand pose is never a still image.
    idle = [
        base,
        breath,
        lean(breath, 2),
        base,
        lean(settle, -1),
    ]
    # Strike: pull back and crouch, then lean into the hit and stretch up,
    # hold the reach, and settle back to the stand pose.
    windup = move(lean(base, -2), 0, 23, dy=1)
    strike = move(lean(base, 3), 0, 23, dy=-1)
    hold = lean(base, 2)
    return {
        "idle": idle,
        "walk": walk,
        "attack": [windup, strike, hold, base],
    }


# --- pack -------------------------------------------------------------------


def line_frames(row_cells: list[list[list[Color]]]) -> dict[str, dict[str, list[list[list[Color]]]]]:
    by_view = {view: cell for view, cell in zip(VIEWS, row_cells, strict=True)}
    east = clip_frames(by_view["e"])
    west = {clip: [mirror(cell) for cell in frames] for clip, frames in east.items()}
    south = clip_frames(by_view["s"])
    north = clip_frames(by_view["n"])
    return {
        clip: {"n": north[clip], "e": east[clip], "s": south[clip], "w": west[clip]}
        for clip in FRAMES
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--preview", action="store_true", help="also write /tmp previews"
    )
    args = parser.parse_args()

    width, height, bpp, rows = read_png(SRC)
    if height % len(LINES) != 0:
        raise SystemExit(f"source must split into {len(LINES)} equal rows")
    row_h = height // len(LINES)
    bounds = [round(i * width / len(VIEWS)) for i in range(len(VIEWS) + 1)]

    def pixel(x: int, y: int) -> Color:
        i = x * bpp
        line = rows[y]
        if bpp == 4:
            return (line[i], line[i + 1], line[i + 2], line[i + 3])
        return (line[i], line[i + 1], line[i + 2], 255)

    for index, name in enumerate(LINES):
        cells = []
        for col in range(len(VIEWS)):
            x0, x1 = bounds[col], bounds[col + 1]
            cell = [
                [pixel(x, index * row_h + y) for x in range(x0, x1)]
                for y in range(row_h)
            ]
            cells.append(place(scale_to_fit(crop_to_art(key_background(cell)), FIT)))
        written = pack_line(name, line_frames(cells), OUT)
        print(f"{name}: {len(written)} sheets")
        if args.preview:
            print(f"  preview: {write_preview(OUT, name)}")


if __name__ == "__main__":
    main()
