#!/usr/bin/env python3
"""Pack the free placeholder enemy sheets the defense scene animates.

The source packs are third-party (no redistribution), so only the packed,
game-sized sheets are committed under `public/assets/sprites/enemies/`. Point
`--src` at a directory holding the unpacked packs:

    <src>/knight.png                                   # Calciumtrice, CC-BY 3.0
    <src>/skeleton/Skeleton_Idle.png                   # Zerie, CC-BY 4.0
    <src>/skeleton/Skeleton_Move.png
    <src>/goblin/Enemy_Goblin_{Idle,Walk,Attack}_NN.png  # CC0/CC-BY (see CREDITS)
    <src>/vampires1/{Idle,Walk,Attack}/Vampires1_<clip>_full.png  # CraftPix, OGA-BY 3.0
    <src>/golem/Golem_{IdleA,Run,AttackA}.png                     # Admurin, CC-BY 4.0
    <src>/bovine/Monster Pack 21 (Bovine)/Spritesheets/Updated Boar/Boar_{Idle,Move,Attack}.png
    <src>/skeleton/Monster Pack 40 (Skeletons)/Spritesheets/Witch Doctor/Witch_Doctor_{Idle,Move,Skill}.png
    <src>/gollux/Gollux/gollux_{idle,move,attack_A}.png            # Admurin, CC-BY 4.0
    <src>/vampire2/{Idle,Walk,Attack}/Vampires2_<clip>_full.png   # CraftPix, OGA-BY 3.0
    <src>/lpc/entry/lpc_entry/png/{walkcycle,thrust,bow}/*.png     # wulax, OGA-BY 3.0
    <src>/lpc/expansion/expansion_pack-0.04/png/64x64/bow/*.png
    <src>/caster/{walk,attack}.png                              # Redshrike, CC-BY 3.0 / OGA-BY 3.0
    <src>/siege/{cannon_4,cannon-with-ball,cannon-wheels-fg}.png  # bluecarrot16, CC-BY 4.0

Every output sheet is rows `n, e, s, w` (top to bottom) of `--cell` px squares,
one file per clip, so `src/content/enemySpriteSheets.ts` can slice it without
per-pack special cases. Art is re-centred inside its cell, because the static
`enemy_<id>_<cardinal>.png` art it replaces is centred: sprites are placed and
nameplated by their cell centre, so art sitting low in the cell would make the
enemy stand below its collision circle and shove its nameplate up.

Every pack also writes the `t2`/`t3` palette swaps of what it just packed, so
`enemies.json` can point each higher tier at its own texture key. `--tiers`
re-derives those swaps from the packed sheets alone, which is the only path that
works without the third-party sources to hand.

See CREDITS.md for the sources and licences.
"""

from __future__ import annotations

import argparse
import colorsys
import struct
import zlib
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "public/assets/sprites/enemies"
CARDINALS = ("n", "e", "s", "w")
SHEET_CLIPS = ("idle", "walk", "attack")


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

    def crop(self, x0: int, y0: int, w: int, h: int) -> list[bytes]:
        """`w` x `h` RGBA block at pixel (x0, y0); off-sheet pixels are blank."""
        out: list[bytes] = []
        for y in range(y0, y0 + h):
            line = bytearray()
            for x in range(x0, x0 + w):
                if x >= self.w or y >= self.h:
                    line += b"\x00\x00\x00\x00"
                    continue
                i = x * self.bpp
                alpha = self.rows[y][i + 3] if self.bpp == 4 else 255
                line += self.rows[y][i : i + 3] + bytes((alpha,))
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


def upscale(block: list[bytes], factor: int) -> list[bytes]:
    """Nearest-neighbour scale, so 32 px art can stand in for a 64 px texture."""
    wide: list[bytes] = []
    for line in block:
        scaled = bytearray()
        for x in range(len(line) // 4):
            scaled += line[x * 4 : x * 4 + 4] * factor
        wide.append(bytes(scaled))
    out: list[bytes] = []
    for line in wide:
        out.extend([line] * factor)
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


# --- tier palette swaps ---------------------------------------------------

# Higher-tier defs carry their own texture key, so each tier needs its own sheet
# set: `enemies.json` points `<id>_t2` at `enemy_<id>_t2`. A swap keeps the art's
# own light and shade and only moves its hue, so every pose and silhouette reads
# exactly like the base line while the tier is obvious at a glance. The hue
# keeps 18% of each pixel's own offset, which leaves wood, steel and bone
# distinguishable instead of flattening the sprite to one colour.
@dataclass(frozen=True)
class TierSwap:
    """One tier's repaint of the base line."""

    hue: float  # degrees on the wheel
    saturation_gain: float
    lightness_gain: float
    saturation_floor: float  # lifts metal to the tier colour instead of grey
    dark_floor: float  # lifts near-black cloth so the tint has something to land on


TIER_SWAPS = {
    "t2": TierSwap(354.0, 1.35, 0.88, 0.30, 0.20),  # ember red, the veteran line
    "t3": TierSwap(288.0, 1.20, 0.96, 0.30, 0.24),  # arcane violet, the champion line
}

# Keeps plate from turning neon on already-saturated art.
TIER_MAX_SATURATION = 0.78


def recolor(rows: list[bytes], swap: TierSwap) -> list[bytes]:
    """Shift a sheet's hue and saturation, keeping its light, shade and alpha.

    Very dark art (the lobber's robe is nearly black) would otherwise move by a
    colour difference nobody can see, so its darks are lifted to `dark_floor`
    first and the tint lands on them. Pure black is left alone: that is the
    outline, and greying it would soften the silhouette.
    """
    hue = swap.hue / 360.0
    out: list[bytes] = []
    for line in rows:
        buf = bytearray(line)
        for i in range(0, len(buf), 4):
            if buf[i + 3] == 0:
                continue
            h, l, s = colorsys.rgb_to_hls(buf[i] / 255, buf[i + 1] / 255, buf[i + 2] / 255)
            # Shortest arc back to the tier hue: a plain subtraction would send
            # warm art (bone, skin, leather) across the wheel into magenta.
            offset = ((h - hue + 0.5) % 1.0) - 0.5
            h = (hue + offset * 0.15) % 1.0
            s = min(
                TIER_MAX_SATURATION, max(s * swap.saturation_gain, swap.saturation_floor)
            )
            if 0.0 < l < swap.dark_floor:
                l = swap.dark_floor
            l = min(1.0, max(0.0, l * swap.lightness_gain))
            r, g, b = colorsys.hls_to_rgb(h, l, s)
            buf[i] = round(r * 255)
            buf[i + 1] = round(g * 255)
            buf[i + 2] = round(b * 255)
        out.append(bytes(buf))
    return out


def write_tiers(enemy_id: str) -> None:
    """Derive `<id>_t2` / `<id>_t3` sheet sets from the packed base sheets."""
    base = OUT / enemy_id
    for clip in SHEET_CLIPS:
        source = base / f"{clip}.png"
        if not source.exists():
            continue
        width, height, _bpp, rows = read_png(source)
        for tier, swap in TIER_SWAPS.items():
            write_png(OUT / f"{enemy_id}_{tier}" / f"{clip}.png", width, height, recolor(rows, swap))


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
    """Calciumtrice Simple Knight, 32 px cells, four directions.

    The pack draws front, back, right, left (the profile rows are exact mirrors,
    the visor sits on the facing side) over two clips, and has no idle, so the
    stand pose that opens the walk row is held as the idle.
    """
    sheet = Image(src / "knight.png")
    cell = 32
    rows = {
        "walk": {"s": 0, "n": 1, "e": 2, "w": 3},
        "attack": {"s": 4, "n": 5, "e": 6, "w": 7},
    }
    clips: dict[str, list[list[bytes]]] = {}
    for clip, by_cardinal in rows.items():
        clips[clip] = []
        for cardinal in CARDINALS:
            row = by_cardinal[cardinal]
            frames = sheet.row_frames(row, cell, sheet.w // cell)
            clips[clip].append([sheet.cell(col, row, cell) for col in range(frames)])
    clips["idle"] = [[block[0]] for block in clips["walk"]]
    pack(clips, cell, OUT / "ward")
    # The static `enemy_ward_<cardinal>.png` art is never drawn once the sheets
    # exist, but keep it the same knight: its 64 px cell is 2x this pack's 32 px one.
    for cardinal, block in zip(CARDINALS, clips["idle"], strict=True):
        write_png(
            OUT / "ward" / f"{cardinal}.png",
            cell * 2,
            cell * 2,
            upscale(block[0], 2),
        )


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


# --- Admurin top-down monster packs ---------------------------------------

# Newer Admurin top-down sheets draw four rows, top to bottom: front (`s`),
# left profile (`w`), right profile (`e`) and back (`n`). The older skeleton
# sheet orders them differently, hence `pack_grunt`'s own row map.
ADMURIN_ROWS = {"s": 0, "w": 1, "e": 2, "n": 3}


def admurin_clip(sheet: Image, cell: int) -> list[list[bytes]]:
    """`n, e, s, w` frame blocks from an Admurin top-down sheet."""
    limit = sheet.w // cell
    frames = min(sheet.row_frames(row, cell, limit) for row in ADMURIN_ROWS.values())
    return [
        [sheet.cell(col, ADMURIN_ROWS[cardinal], cell) for col in range(frames)]
        for cardinal in CARDINALS
    ]


def pack_charger(src: Path) -> None:
    """Admurin bovine boar (Monster Pack 21): the beast that lowers its head."""
    cell = 128
    boar = src / "bovine" / "Monster Pack 21 (Bovine)" / "Spritesheets" / "Updated Boar"
    clips = {
        clip: admurin_clip(Image(boar / f"Boar_{name}.png"), cell)
        for clip, name in (("idle", "Idle"), ("walk", "Move"), ("attack", "Attack"))
    }
    pack(clips, cell, OUT / "charger")


def pack_lobber(src: Path) -> None:
    """Admurin witch doctor (Monster Pack 40): its skill tosses the flask."""
    cell = 128
    folder = src / "skeleton" / "Monster Pack 40 (Skeletons)" / "Spritesheets" / "Witch Doctor"
    clips = {
        clip: admurin_clip(Image(folder / f"Witch_Doctor_{name}.png"), cell)
        for clip, name in (("idle", "Idle"), ("walk", "Move"), ("attack", "Skill"))
    }
    pack(clips, cell, OUT / "lobber")


def drawn_columns(sheet: Image, cell: int) -> list[int]:
    """Grid columns holding art, in order (exports pad frames unevenly)."""
    return [
        col
        for col in range(sheet.w // cell)
        if not sheet.cell_is_empty(col, 0, cell)
    ]


def pack_slow_siege(src: Path) -> None:
    """Admurin Gollux (Pixel Art Bosses): 64 px of rock, drawn facing right.

    Gollux is single-direction like the golem, so the drawn profile serves `e`,
    the mirrored one `w`, and `n`/`s` reuse the drawn profile. Its move and
    attack strips pad every frame to three 128 px columns (art in the middle
    one), where the idle strip packs them side by side, so those two clips are
    cut from the drawn columns instead of a leading run of cells.
    """
    cell = 128
    folder = src / "gollux" / "Gollux"
    clips: dict[str, list[list[bytes]]] = {}
    for clip, name in (
        ("idle", "gollux_idle.png"),
        ("walk", "gollux_move.png"),
        ("attack", "gollux_attack_A.png"),
    ):
        sheet = Image(folder / name)
        drawn = [sheet.cell(col, 0, cell) for col in drawn_columns(sheet, cell)]
        clips[clip] = [drawn, drawn, drawn, [mirror(frame, cell) for frame in drawn]]
    pack(clips, cell, OUT / "slow_siege")


# --- wulax LPC modular character sheets -----------------------------------

# LPC's universal sheet order, top row first: up, left, down, right. Its art is
# shipped as one transparent layer per body part and clip, all on the same
# 64 px grid, so a character is a list of layers composited bottom to top.
LPC_ROWS = {"n": 0, "w": 1, "s": 2, "e": 3}


def composite(layers: list[list[bytes]], cell: int) -> list[bytes]:
    """Straight alpha-over of same-size cell blocks, first layer at the bottom."""
    out = bytearray(cell * 4 * cell)
    for block in layers:
        for y in range(cell):
            source = block[y]
            base = y * cell * 4
            for x in range(cell):
                i = x * 4
                alpha = source[i + 3]
                if alpha == 0:
                    continue
                o = base + i
                if alpha == 255:
                    out[o : o + 4] = source[i : i + 4]
                    continue
                under = out[o + 3]
                keep = under * (255 - alpha) // 255
                out_alpha = alpha + keep
                if out_alpha == 0:
                    continue
                for channel in range(3):
                    out[o + channel] = (
                        source[i + channel] * alpha + out[o + channel] * keep
                    ) // out_alpha
                out[o + 3] = out_alpha
    return [bytes(out[y * cell * 4 : (y + 1) * cell * 4]) for y in range(cell)]


def lpc_clip(
    folder: Path, layers: tuple[str, ...], cell: int
) -> list[list[bytes]]:
    """`n, e, s, w` frames from an LPC folder, layers composited per frame."""
    images = [Image(folder / f"{name}.png") for name in layers]
    columns = images[0].w // cell
    return [
        [
            composite(
                [image.cell(col, LPC_ROWS[cardinal], cell) for image in images], cell
            )
            for col in range(columns)
        ]
        for cardinal in CARDINALS
    ]


def lpc_actor(name: str, clips: dict[str, list[list[bytes]]], cell: int) -> None:
    """LPC has no idle clip: hold the stand pose that opens its walk sheet.

    The pack's README calls walk frame 1 "Stand/idle"; frames of the attack
    clips are all mid-move and read as a facing of their own at game size.
    """
    clips["idle"] = [frames[:1] for frames in clips["walk"]]
    pack(clips, cell, OUT / name)


def pack_javelineer(src: Path) -> None:
    """wulax LPC leather raider with the spear thrust: 64 px cells, 4 directions."""
    cell = 64
    entry = src / "lpc" / "entry" / "lpc_entry" / "png"
    gear = (
        "LEGS_pants_greenish",
        "FEET_shoes_brown",
        "TORSO_leather_armor_torso",
        "TORSO_leather_armor_bracers",
        "HEAD_leather_armor_hat",
    )
    clips = {
        "walk": lpc_clip(entry / "walkcycle", ("BODY_male", *gear), cell),
        "attack": lpc_clip(
            entry / "thrust", ("BODY_animation", *gear, "WEAPON_spear"), cell
        ),
    }
    lpc_actor("javelineer", clips, cell)


def pack_sentry_archer(src: Path) -> None:
    """wulax LPC plate-armoured archer, the bow draw: 64 px cells, 4 directions."""
    cell = 64
    entry = src / "lpc" / "entry" / "lpc_entry" / "png"
    gear = (
        "LEGS_plate_armor_pants",
        "FEET_plate_armor_shoes",
        "TORSO_plate_armor_torso",
        "TORSO_plate_armor_arms_shoulders",
        "HANDS_plate_armor_gloves",
        "HEAD_plate_armor_helmet",
    )
    clips = {
        "walk": lpc_clip(entry / "walkcycle", ("BODY_male", *gear), cell),
        "attack": lpc_clip(
            entry / "bow", ("BODY_animation", *gear, "WEAPON_bow", "WEAPON_arrow"), cell
        ),
    }
    lpc_actor("sentry_archer", clips, cell)


def pack_arrow_rain_archer(src: Path) -> None:
    """wulax LPC skeleton archer (the expansion pack's bow), 64 px cells.

    The expansion only ships the skeleton body and its quiver, so the bow and
    arrow layers come from the base pack's bow folder: same sheet grid, so they
    line up on the skeleton's draw.
    """
    cell = 64
    lpc = src / "lpc"
    entry = lpc / "entry" / "lpc_entry" / "png"
    expansion = lpc / "expansion" / "expansion_pack-0.04" / "png" / "64x64"
    clips = {
        "walk": lpc_clip(
            entry / "walkcycle", ("BEHIND_quiver", "BODY_skeleton"), cell
        ),
    }
    # The skeleton's bow draw needs its body under the weapons, but the weapons
    # live in the base pack's folder, so composite both folders.
    bow_layers = [
        Image(expansion / "bow" / "BEHIND_quiver.png"),
        Image(expansion / "bow" / "BODY_skeleton.png"),
        Image(entry / "bow" / "WEAPON_bow.png"),
        Image(entry / "bow" / "WEAPON_arrow.png"),
    ]
    clips["attack"] = [
        [
            composite(
                [image.cell(col, LPC_ROWS[cardinal], cell) for image in bow_layers],
                cell,
            )
            for col in range(bow_layers[0].w // cell)
        ]
        for cardinal in CARDINALS
    ]
    lpc_actor("arrow_rain_archer", clips, cell)


def lpc_frames(image: Image, cell: int) -> list[list[bytes]]:
    """`n, e, s, w` frames from one already-flattened LPC-layout sheet."""
    return [
        [
            image.cell(col, LPC_ROWS[cardinal], cell)
            for col in range(image.w // cell)
        ]
        for cardinal in CARDINALS
    ]


def row_frame_count(sheet: Image, row: int, cell: int) -> int:
    """Leading non-empty `cell`-wide columns in a `cell` x 2`cell` row band."""
    count = 0
    while count < sheet.w // cell and any(
        sheet.rows[y][x * sheet.bpp + 3] > 8
        for y in range(row * cell * 2, (row + 1) * cell * 2)
        for x in range(count * cell, (count + 1) * cell)
    ):
        count += 1
    return count


def pack_artillery(src: Path) -> None:
    """bluecarrot16 LPC siege cannon: 128 px cells, 4 directions.

    The pack draws each cannon on a 128x256 cell and keeps the wheels on their
    own foreground sheet so the roll animates independently. Both sheets share
    that grid, and the whole frame sits in the top 128 rows, so each cell's top
    square is cropped and the wheels layered over the gun. The pack's rows run
    down (`s`), right (`e`), up (`n`), left (`w`).

    The cannon sheet's later frames are the shot (recoil, muzzle flash), so the
    walk holds frame 0 under the six-frame wheel roll: a rolling gun must not
    fire as it walks. The attack uses the loaded sheet's recoil frames, and the
    wheel sheet's extra frame is held under the gun's fifth pose.
    """
    cell = 128
    folder = src / "siege"
    wheels = Image(folder / "cannon-wheels-fg.png")
    siege_rows = {"s": 0, "e": 1, "n": 2, "w": 3}

    def cannon_clip(name: str, roll_only: bool) -> list[list[bytes]]:
        gun = Image(folder / name)
        per_cardinal: list[list[bytes]] = []
        for cardinal in CARDINALS:
            row = siege_rows[cardinal]
            gun_frames = row_frame_count(gun, row, cell)
            frames = row_frame_count(wheels, row, cell)
            blocks = []
            for col in range(frames):
                gun_col = 0 if roll_only else min(col, gun_frames - 1)
                blocks.append(
                    composite(
                        [
                            gun.crop(gun_col * cell, row * cell * 2, cell, cell),
                            wheels.crop(col * cell, row * cell * 2, cell, cell),
                        ],
                        cell,
                    )
                )
            per_cardinal.append(blocks)
        return per_cardinal

    clips = {
        "walk": cannon_clip("cannon_4.png", True),
        "attack": cannon_clip("cannon-with-ball.png", False),
    }
    lpc_actor("artillery", clips, cell)
    for cardinal, block in zip(CARDINALS, clips["idle"], strict=True):
        write_png(OUT / "artillery" / f"{cardinal}.png", cell, cell, block[0])


def pack_caster(src: Path) -> None:
    """Redshrike LPC mage (Suzerain): the caster, 64 px cells, 4 directions.

    The two sheets are one character each, already flattened on the LPC grid,
    so they are sliced straight into LPC rows like the layered packs above.
    """
    cell = 64
    clips = {
        "walk": lpc_frames(Image(src / "caster" / "walk.png"), cell),
        "attack": lpc_frames(Image(src / "caster" / "attack.png"), cell),
    }
    lpc_actor("caster", clips, cell)
    # The static card art is loaded for every sprite id, but never drawn once
    # the sheets exist: keep it the same stand pose.
    for cardinal, block in zip(CARDINALS, clips["idle"], strict=True):
        write_png(OUT / "caster" / f"{cardinal}.png", cell, cell, block[0])


def pack_reaver(src: Path) -> None:
    """CraftPix vampire pack 2, the reaver: 64 px cells, rows per facing."""
    cell = 64
    clips = {
        clip: craftpix_clip(
            Image(src / "vampire2" / folder / f"Vampires2_{name}_full.png"), cell
        )
        for clip, folder, name in (
            ("idle", "Idle", "Idle"),
            ("walk", "Walk", "Walk"),
            ("attack", "Attack", "Attack"),
        )
    }
    pack(clips, cell, OUT / "reaver")


PACKERS = {
    "grunt": pack_grunt,
    "ward": pack_ward,
    "fast_sapper": pack_fast_sapper,
    "skirmisher": pack_skirmisher,
    "bruiser": pack_bruiser,
    "charger": pack_charger,
    "lobber": pack_lobber,
    "slow_siege": pack_slow_siege,
    "reaver": pack_reaver,
    "javelineer": pack_javelineer,
    "sentry_archer": pack_sentry_archer,
    "arrow_rain_archer": pack_arrow_rain_archer,
    "caster": pack_caster,
    "artillery": pack_artillery,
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
    parser.add_argument(
        "--tiers",
        action="store_true",
        help="derive the t2/t3 palette-swapped sheets from the packed sheets (no --src needed)",
    )
    args = parser.parse_args()
    chosen = args.only or list(PACKERS)
    if args.tiers:
        print(f"tier swaps for {', '.join(chosen)}")
        for name in chosen:
            write_tiers(name)
        return
    if not args.src:
        parser.error("--src is required (or --tiers to re-derive the palette swaps)")
    print(f"packing {', '.join(chosen)} from {args.src}")
    for name in chosen:
        PACKERS[name](args.src)
        write_tiers(name)


if __name__ == "__main__":
    main()
