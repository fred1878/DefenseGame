#!/usr/bin/env python3
"""Cut the player's four-direction clip sheets from Calciumtrice's warrior.

The defense scene animates one sheet per clip (`player_idle`, `player_walk`,
`player_attack`, `player_cast`), whose rows are `n, e, s, w`; see
`src/content/playerSpriteSheets.ts`. This script builds those PNGs from
"4 Direction Animated Warrior" by Calciumtrice (CC-BY 4.0):

    <src>/warrior.png   896x1600, 14 columns x 25 rows of 64 px cells

The pack stacks one animation row per clip and facing: idle, movement, attack
and death, each in four facings, with and without a sword. Rows are taken from
the pack's labelled reference, so the art stays 64 px and needs no scaling:

    idle    back 19, right 1, front 7,  left 13
    walk    back 21, right 3, front 9,  left 15
    attack  back 23, right 5, front 11, left 17

The pack draws its directions back, right, front, left. The rows here are
north-first, so `n` takes the pack's back row, `e` its right, `s` its front and
`w` its left. Frame counts come from the sheet itself and are checked against
the counts below, so a wrong row index fails instead of shipping a short clip.

The warrior has no cast, so `cast.png` repeats the attack rows: a ranged strike
swings the sword too. Frame rates and loop flags live in `PLAYER_ANIM_SPEC`.

Every frame is centred in its cell with one shift for all clips, the same way
`scripts/assets/pack-enemy-placeholder-sheets.py` packs `ward` from this same
sheet, so the hero stands on the same foot line as the field's other sprites.

    python3 scripts/assets/pack-player-sheets.py --src <dir with warrior.png>

The packs themselves are not in the repository; the cut sheets are committed
(CC-BY 4.0 allows that with the credit in CREDITS.md).
"""

from __future__ import annotations

import argparse
import struct
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "public/assets/sprites/player"

CELL = 64
FRAME_LIMIT = 14
CARDINALS = ("n", "e", "s", "w")
# Output clip → the pack animation it is cut from (no cast art in the pack).
CLIP_SOURCE = {
    "idle": "idle",
    "walk": "walk",
    "attack": "attack",
    "cast": "attack",
}
# Pack row per clip and facing (the pack's labelled reference).
SOURCE_ROWS = {
    "idle": {"n": 19, "e": 1, "s": 7, "w": 13},
    "walk": {"n": 21, "e": 3, "s": 9, "w": 15},
    "attack": {"n": 23, "e": 5, "s": 11, "w": 17},
}
# Frames in each pack row; a mismatch means the row index is wrong.
EXPECTED_FRAMES = {"idle": 12, "walk": 8, "attack": 6}


# --- minimal PNG read/write (no third-party deps) -------------------------


def read_png(path: Path) -> tuple[int, int, int, list[bytes]]:
    """RGBA rows from an 8-bit PNG: truecolour, truecolour+alpha or indexed."""
    data = path.read_bytes()
    pos, idat = 8, b""
    width = height = 0
    color_type = 6
    palette = b""
    trns = b""
    while pos < len(data):
        length = struct.unpack(">I", data[pos : pos + 4])[0]
        kind = data[pos + 4 : pos + 8]
        chunk = data[pos + 8 : pos + 8 + length]
        if kind == b"IHDR":
            width, height, _depth, color_type = struct.unpack(">IIBB", chunk[:10])
        elif kind == b"PLTE":
            palette = chunk
        elif kind == b"tRNS":
            trns = chunk
        elif kind == b"IDAT":
            idat += chunk
        pos += 12 + length
    bpp = {6: 4, 2: 3, 3: 1}[color_type]
    raw = zlib.decompress(idat)
    stride = width * bpp + 1
    prev = bytearray(width * bpp)
    rows: list[bytes] = []
    for y in range(height):
        filt = raw[y * stride]
        line = bytearray(raw[y * stride + 1 : (y + 1) * stride])
        if filt == 1:
            for i in range(bpp, len(line)):
                line[i] = (line[i] + line[i - bpp]) & 255
        elif filt == 2:
            for i in range(len(line)):
                line[i] = (line[i] + prev[i]) & 255
        elif filt == 3:
            for i in range(len(line)):
                left = line[i - bpp] if i >= bpp else 0
                line[i] = (line[i] + ((left + prev[i]) >> 1)) & 255
        elif filt == 4:
            for i in range(len(line)):
                left = line[i - bpp] if i >= bpp else 0
                up = prev[i]
                up_left = prev[i - bpp] if i >= bpp else 0
                est = left + up - up_left
                pa, pb, pc = abs(est - left), abs(est - up), abs(est - up_left)
                pred = left if (pa <= pb and pa <= pc) else (up if pb <= pc else up_left)
                line[i] = (line[i] + pred) & 255
        rows.append(bytes(line))
        prev = line
    if color_type != 3:
        return width, height, bpp, rows
    expanded: list[bytes] = []
    for line in rows:
        out = bytearray()
        for index in line:
            out += palette[index * 3 : index * 3 + 3]
            out.append(trns[index] if index < len(trns) else 255)
        expanded.append(bytes(out))
    return width, height, 4, expanded


def write_png(path: Path, width: int, height: int, rows: list[bytes]) -> None:
    raw = bytearray()
    for row in rows:
        raw.append(0)
        raw += row

    def chunk(kind: bytes, payload: bytes) -> bytes:
        body = struct.pack(">I", len(payload)) + kind + payload
        return body + struct.pack(">I", zlib.crc32(kind + payload) & 0xFFFFFFFF)

    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(bytes(raw), 9))
        + chunk(b"IEND", b"")
    )


# --- sheet cutting --------------------------------------------------------


class Sheet:
    def __init__(self, path: Path) -> None:
        self.w, self.h, self.bpp, self.rows = read_png(path)

    def pixel(self, x: int, y: int) -> bytes:
        line = self.rows[y]
        start = x * self.bpp
        if self.bpp == 4:
            return line[start : start + 4]
        return line[start : start + 3] + b"\xff"

    def cell(self, col: int, row: int) -> list[bytes]:
        """One `CELL` x `CELL` RGBA block at grid (col, row)."""
        out: list[bytes] = []
        for y in range(CELL):
            sy = row * CELL + y
            line = bytearray()
            for x in range(CELL):
                sx = col * CELL + x
                if sx >= self.w or sy >= self.h:
                    line += b"\x00\x00\x00\x00"
                else:
                    line += self.pixel(sx, sy)
            out.append(bytes(line))
        return out

    def cell_is_empty(self, col: int, row: int) -> bool:
        for line in self.cell(col, row):
            if any(line[x * 4 + 3] > 8 for x in range(CELL)):
                return False
        return True

    def row_frames(self, row: int) -> int:
        """Number of leading non-empty cells in a row."""
        count = 0
        while count < FRAME_LIMIT and not self.cell_is_empty(count, row):
            count += 1
        return count


def art_rows(block: list[bytes]) -> tuple[int, int] | None:
    """First and last rows holding a pixel (alpha > 8), or None when empty."""
    top = bottom = None
    for y, line in enumerate(block):
        if any(line[x * 4 + 3] > 8 for x in range(CELL)):
            if top is None:
                top = y
            bottom = y
    return None if top is None else (top, bottom)


def shift_block(block: list[bytes], dy: int) -> list[bytes]:
    """Move a cell's art `dy` px down (negative: up), padding with blank rows."""
    if dy == 0:
        return block
    blank_row = b"\x00" * (CELL * 4)
    if dy > 0:
        return [blank_row] * dy + block[: CELL - dy]
    return block[-dy:] + [blank_row] * (-dy)


def center_clips(clips: dict[str, list[list[bytes]]]) -> int:
    """Centre art in its cell using one shift for every frame of every clip.

    A single union bbox keeps feet from jumping between clips, and matches how
    `ward` is packed from the same sheet.
    """
    tops: list[int] = []
    bottoms: list[int] = []
    for per_cardinal in clips.values():
        for block in per_cardinal:
            for frame in block:
                bounds = art_rows(frame)
                if bounds:
                    tops.append(bounds[0])
                    bottoms.append(bounds[1])
    if not tops:
        return 0
    center = (min(tops) + max(bottoms) + 1) / 2
    dy = round(CELL / 2 - center)
    if dy:
        for clip, per_cardinal in clips.items():
            clips[clip] = [
                [shift_block(frame, dy) for frame in block] for block in per_cardinal
            ]
    return dy


def pack(clips: dict[str, list[list[bytes]]]) -> None:
    """One file per clip: rows n,e,s,w, padded to the clip's widest row."""
    dy = center_clips(clips)
    for clip, per_cardinal in clips.items():
        frames = max(len(block) for block in per_cardinal)
        out_rows: list[bytes] = []
        for block in per_cardinal:
            # Short rows repeat their last frame: a blank cell would pop the sprite out.
            tail = [block[-1]] * (frames - len(block))
            for y in range(CELL):
                out_rows.append(b"".join(frame[y] for frame in block + tail))
        write_png(OUT / f"{clip}.png", CELL * frames, CELL * 4, out_rows)
        print(
            f"  player/{clip}.png  {CELL * frames}x{CELL * 4}  "
            f"({frames} frames, centred {dy:+d}px)"
        )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--src",
        type=Path,
        default=ROOT / "artifacts/warrior",
        help="directory holding Calciumtrice's warrior.png",
    )
    args = parser.parse_args()

    sheet_png = args.src / "warrior.png"
    if not sheet_png.exists():
        raise SystemExit(
            f"missing {sheet_png}: download the pack and pass --src <dir with warrior.png>"
        )
    sheet = Sheet(sheet_png)

    clips: dict[str, list[list[bytes]]] = {}
    for clip in CLIP_SOURCE:
        source = CLIP_SOURCE[clip]
        per_cardinal: list[list[bytes]] = []
        for cardinal in CARDINALS:
            row = SOURCE_ROWS[source][cardinal]
            frames = sheet.row_frames(row)
            expected = EXPECTED_FRAMES[source]
            if frames != expected:
                raise SystemExit(
                    f"{source} row {row} ({cardinal}) has {frames} frames, expected {expected}"
                )
            per_cardinal.append([sheet.cell(col, row) for col in range(frames)])
        clips[clip] = per_cardinal

    pack(clips)


if __name__ == "__main__":
    main()
