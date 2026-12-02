#!/usr/bin/env python3
"""Pack the free placeholder enemy sheets the defense scene animates.

The source packs are third-party (no redistribution), so only the packed,
game-sized sheets are committed under `public/assets/sprites/enemies/`. Point
`--src` at a directory holding the unpacked packs:

    <src>/warrior.png                                  # Calciumtrice, CC-BY 4.0
    <src>/skeleton/Skeleton_Idle.png                   # Zerie, CC-BY 4.0
    <src>/skeleton/Skeleton_Move.png
    <src>/goblin/Enemy_Goblin_{Idle,Walk,Attack}_NN.png  # CC0/CC-BY (see CREDITS)
    <src>/vampires1/{Idle,Walk,Attack}/Vampires1_<clip>_full.png  # CraftPix, OGA-BY 3.0
    <src>/golem/Golem_{IdleA,Run,AttackA}.png                     # Admurin, CC-BY 4.0

Every output sheet is rows `n, e, s, w` (top to bottom) of `--cell` px squares,
one file per clip, so `src/content/enemySpriteSheets.ts` can slice it without
per-pack special cases. Art is re-centred inside its cell, because the static
`enemy_<id>_<cardinal>.png` art it replaces is centred: sprites are placed and
nameplated by their cell centre, so art sitting low in the cell would make the
enemy stand below its collision circle and shove its nameplate up.

See CREDITS.md for the sources and licences.
"""

from __future__ import annotations

import argparse
import struct
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "public/assets/sprites/enemies"
CARDINALS = ("n", "e", "s", "w")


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
    # Indexed colour: one byte per pixel, expanded through PLTE and tRNS.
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


class Image:
    def __init__(self, path: Path) -> None:
        self.w, self.h, self.bpp, self.rows = read_png(path)

    def cell(self, col: int, row: int, cell: int) -> list[bytes]:
        """`cell` x `cell` RGBA block at grid (col, row)."""
        out: list[bytes] = []
        for y in range(cell):
            sy = row * cell + y
            line = bytearray()
            for x in range(cell):
                sx = col * cell + x
                if sx >= self.w or sy >= self.h:
                    line += b"\x00\x00\x00\x00"
                    continue
                i = sx * self.bpp
                alpha = self.rows[sy][i + 3] if self.bpp == 4 else 255
                line += self.rows[sy][i : i + 3] + bytes((alpha,))
            out.append(bytes(line))
        return out

    def cell_is_empty(self, col: int, row: int, cell: int) -> bool:
        for block_row in self.cell(col, row, cell):
            for x in range(cell):
                if block_row[x * 4 + 3] > 8:
                    return False
        return True

    def row_frames(self, row: int, cell: int, limit: int) -> int:
        """Number of leading non-empty cells in `row`."""
        count = 0
        while count < limit and not self.cell_is_empty(count, row, cell):
            count += 1
        return count


def mirror(block: list[bytes], cell: int) -> list[bytes]:
    out: list[bytes] = []
    for line in block:
        flipped = bytearray()
        for x in range(cell - 1, -1, -1):
            flipped += line[x * 4 : x * 4 + 4]
        out.append(bytes(flipped))
    return out


def blank(cell: int) -> list[bytes]:
    return [b"\x00" * (cell * 4) for _ in range(cell)]


def art_rows(block: list[bytes]) -> tuple[int, int] | None:
    """First and last rows holding a pixel (alpha > 8), or None when empty."""
    top = bottom = None
    for y, line in enumerate(block):
        if any(line[x * 4 + 3] > 8 for x in range(len(line) // 4)):
            if top is None:
                top = y
            bottom = y
    return None if top is None else (top, bottom)


def shift_block(block: list[bytes], dy: int, cell: int) -> list[bytes]:
    """Move a cell's art `dy` px down (negative: up), padding with blank rows."""
    if dy == 0:
        return block
    blank_row = b"\x00" * (cell * 4)
    if dy > 0:
        return [blank_row] * dy + block[: cell - dy]
    return block[-dy:] + [blank_row] * (-dy)


def center_clips(clips: dict[str, list[list[bytes]]], cell: int) -> int:
    """Centre art in its cell using one shift for every frame of every clip.

    A single union bbox keeps feet from jumping between clips (a pose with a
    raised weapon would otherwise pull the whole sprite down).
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
    dy = round(cell / 2 - center)
    if dy:
        for clip, per_cardinal in clips.items():
            clips[clip] = [
                [shift_block(frame, dy, cell) for frame in block]
                for block in per_cardinal
            ]
    return dy


def pack(clips: dict[str, list[list[bytes]]], cell: int, out_dir: Path) -> None:
    """One file per clip: rows n,e,s,w, padded to the clip's widest row."""
    dy = center_clips(clips, cell)
    for clip, per_cardinal in clips.items():
        frames = max(len(block) for block in per_cardinal)
        rows: list[bytes] = []
        for block in per_cardinal:
            # Short rows repeat their last frame: a blank cell would pop the sprite out.
            tail = [block[-1]] * (frames - len(block)) if block else [blank(cell)] * frames
            padded = list(block) + tail
            for y in range(cell):
                rows.append(b"".join(frame[y] for frame in padded))
        write_png(out_dir / f"{clip}.png", cell * frames, cell * 4, rows)
        print(
            f"  {out_dir.name}/{clip}.png  {cell * frames}x{cell * 4}  "
            f"({frames} frames, centred {dy:+d}px)"
        )


# --- per enemy layouts ----------------------------------------------------


# --- CraftPix 4-direction vampire pack ------------------------------------

# CraftPix stacks one row per facing: front, back, then left profile, right.
CRAFTPIX_ROWS = {"s": 0, "n": 1, "w": 2, "e": 3}


def craftpix_clip(sheet: Image, cell: int) -> list[list[bytes]]:
    """`n, e, s, w` frame blocks from a front/back/profile/profile stack."""
    limit = sheet.w // cell
    frames = min(
        sheet.row_frames(row, cell, limit) for row in range(len(CARDINALS))
    )
    return [
        [sheet.cell(col, CRAFTPIX_ROWS[cardinal], cell) for col in range(frames)]
        for cardinal in CARDINALS
    ]


def pack_skirmisher(src: Path) -> None:
    """CraftPix vampire, the fast stalker: 64 px cells, rows per facing."""
    cell = 64
    clips = {
        clip: craftpix_clip(
            Image(src / "vampires1" / folder / f"Vampires1_{clip}_full.png"), cell
        )
        for clip, folder in (("idle", "Idle"), ("walk", "Walk"), ("attack", "Attack"))
    }
    pack(clips, cell, OUT / "skirmisher")


def pack_bruiser(src: Path) -> None:
    """Admurin golem (Enemy Galore I): 64 px cells, one side view per clip.

    The pack is drawn facing right (its rat run has the snout on the right and
    the tail trailing left), so the drawn profile is `e`, the mirrored one is
    `w`, and `n`/`s` reuse the drawn profile.
    """
    cell = 64
    clips: dict[str, list[list[bytes]]] = {}
    for clip, name in (
        ("idle", "Golem_IdleA.png"),
        ("walk", "Golem_Run.png"),
        ("attack", "Golem_AttackA.png"),
    ):
        sheet = Image(src / "golem" / name)
        frames = sheet.row_frames(0, cell, sheet.w // cell)
        drawn = [sheet.cell(col, 0, cell) for col in range(frames)]
        clips[clip] = [drawn, drawn, drawn, [mirror(frame, cell) for frame in drawn]]
    pack(clips, cell, OUT / "bruiser")


def pack_ward(src: Path) -> None:
    """Calciumtrice 4-direction warrior, 64 px cells, sword variants."""
    sheet = Image(src / "warrior.png")
    cell, limit = 64, 14
    # Labelled reference rows: back 19/21/23, right 1/3/5, front 7/9/11, left 13/15/17.
    rows = {"idle": {"n": 19, "e": 1, "s": 7, "w": 13}, "walk": {"n": 21, "e": 3, "s": 9, "w": 15},
            "attack": {"n": 23, "e": 5, "s": 11, "w": 17}}
    clips: dict[str, list[list[bytes]]] = {}
    for clip, by_cardinal in rows.items():
        clips[clip] = []
        for cardinal in CARDINALS:
            row = by_cardinal[cardinal]
            frames = sheet.row_frames(row, cell, limit)
            clips[clip].append([sheet.cell(col, row, cell) for col in range(frames)])
    pack(clips, cell, OUT / "ward")


def pack_grunt(src: Path) -> None:
    """Zerie skeletons, 128 px cells. Source rows: up, left, right, down."""
    cell = 128
    source_row = {"n": 0, "e": 2, "s": 3, "w": 1}
    clips: dict[str, list[list[bytes]]] = {}
    for clip, name, limit in (("idle", "Skeleton_Idle.png", 4), ("walk", "Skeleton_Move.png", 6)):
        sheet = Image(src / "skeleton" / name)
        clips[clip] = []
        for cardinal in CARDINALS:
            row = source_row[cardinal]
            frames = sheet.row_frames(row, cell, limit)
            clips[clip].append([sheet.cell(col, row, cell) for col in range(frames)])
    pack(clips, cell, OUT / "grunt")


def pack_fast_sapper(src: Path) -> None:
    """Goblin frames, 32 px cells. Single-direction art drawn facing left."""
    goblin = src / "goblin"
    cell = 32
    spec = {"idle": ("Idle", 4), "walk": ("Walk", 4), "attack": ("Attack", 6)}
    clips: dict[str, list[list[bytes]]] = {}
    for clip, (prefix, count) in spec.items():
        drawn = [
            Image(goblin / f"Enemy_Goblin_{prefix}_{index:02d}.png").cell(0, 0, cell)
            for index in range(1, count + 1)
        ]
        # Front/back have no dedicated art: reuse the drawn left profile so the
        # placeholder still reads as a walk cycle; e is the mirrored profile.
        clips[clip] = [drawn, [mirror(frame, cell) for frame in drawn], drawn, drawn]
    pack(clips, cell, OUT / "fast_sapper")


PACKERS = {
    "grunt": pack_grunt,
    "ward": pack_ward,
    "fast_sapper": pack_fast_sapper,
    "skirmisher": pack_skirmisher,
    "bruiser": pack_bruiser,
}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--src", type=Path, help="directory with the unpacked packs")
    parser.add_argument(
        "--only",
        nargs="+",
        choices=sorted(PACKERS),
        help="pack only these enemies (default: all of them)",
    )
    args = parser.parse_args()
    if not args.src:
        parser.error("--src is required")
    chosen = args.only or list(PACKERS)
    print(f"packing {', '.join(chosen)} from {args.src}")
    for name in chosen:
        PACKERS[name](args.src)


if __name__ == "__main__":
    main()
