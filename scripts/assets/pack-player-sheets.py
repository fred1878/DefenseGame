#!/usr/bin/env python3
"""Cut the legacy four-direction player clip sheets from wulax's LPC character.

The game now loads the 8-direction hero sheets under
`public/assets/sprites/hero/`; see `src/content/playerSpriteSheets.ts`. This
script only rebuilds the old LPC sheets (`idle`, `walk`, `attack`, `cast`) whose
rows are `n, e, s, w`. It builds those PNGs from
"[LPC] Medieval fantasy character sprites" (entry pack) plus expansion pack
0.04 by wulax (OGA-BY 3.0), over the LPC base assets by Stephen Challener:

    <src>/lpc/entry/lpc_entry/png/{walkcycle,slash,spellcast}/*.png
    <src>/lpc/expansion/expansion_pack-0.04/png/192x192/slash/WEAPON_longsword.png

LPC ships one transparent layer per body part and clip on the same 64 px grid,
so the hero is composited from a stack of layers: the male base body, then the
plate-armour gear. `idle` holds the stand pose that opens the walk sheet (the
pack has no idle), `walk` is the 9-frame walkcycle, `attack` the 6-frame slash
with the expansion's longsword in hand and `cast` the 7-frame spellcast.

The longsword only ships at 192 px cells, so it is scaled 192 -> 64 with an
alpha-weighted box average before compositing; every other layer is already
64 px. LPC's sheet order is up, left, down, right, and the rows here are
north-first, so `n` takes the up row, `e` the right, `s` the down and `w` the
left. Every clip is cut from the same pack, so its four rows have the same
frame count; the lengths the FSM plays are checked here before anything is
written.

All frames are centred in their cell with one shift, taken from the stand pose,
so feet do not jump between clips and the hero stands on the same foot line as
the field's other sprites (the enemy packer centres its art the same way).

    python3 scripts/assets/pack-player-sheets.py --src <dir with lpc/>

The packs themselves are not in the repository; the cut sheets are committed
(OGA-BY 3.0 allows that with the credit in CREDITS.md).
"""

from __future__ import annotations

import argparse
import struct
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "public/assets/sprites/player"

CELL = 64
# LPC's universal sheet order, top row first: up, left, down, right. The dict's
# order is also this game's row order, north first.
LPC_ROWS = {"n": 0, "e": 3, "s": 2, "w": 1}
# Gear layers bottom to top, in the order the pack's README stacks its sheets
# (body, feet, legs, torso, head, hands, weapon). Gloves sit over the plate at
# the hips and in a swing, so they must come after the torso and legs.
GEAR = (
    "FEET_plate_armor_shoes",
    "LEGS_plate_armor_pants",
    "TORSO_plate_armor_torso",
    "TORSO_plate_armor_arms_shoulders",
    "HEAD_plate_armor_helmet",
    "HANDS_plate_armor_gloves",
)
# Frames each clip draws, as the FSM plays them; a mismatch means a bad pack.
CLIP_FRAMES = {"idle": 1, "walk": 9, "attack": 6, "cast": 7}
SWORD_CELL = 192  # the expansion's weapon layers are 3x this grid


# --- minimal PNG read/write (no third-party deps) -------------------------


def read_png(path: Path) -> tuple[int, int, list[bytes]]:
    """RGBA rows from an 8-bit PNG, the only shape these packs ship."""
    data = path.read_bytes()
    pos, idat = 8, b""
    width = height = 0
    while pos < len(data):
        length = struct.unpack(">I", data[pos : pos + 4])[0]
        kind = data[pos + 4 : pos + 8]
        chunk = data[pos + 8 : pos + 8 + length]
        if kind == b"IHDR":
            width, height = struct.unpack(">II", chunk[:8])
            depth, colour = chunk[8], chunk[9]
            if (depth, colour) != (8, 6):
                raise SystemExit(
                    f"{path}: bit depth {depth}, colour type {colour}; need 8-bit RGBA"
                )
        elif kind == b"IDAT":
            idat += chunk
        pos += 12 + length
    raw = zlib.decompress(idat)
    stride = width * 4 + 1
    prev = bytearray(width * 4)
    rows: list[bytes] = []
    for y in range(height):
        filt = raw[y * stride]
        line = bytearray(raw[y * stride + 1 : (y + 1) * stride])
        if filt == 1:
            for i in range(4, len(line)):
                line[i] = (line[i] + line[i - 4]) & 255
        elif filt == 2:
            for i in range(len(line)):
                line[i] = (line[i] + prev[i]) & 255
        elif filt == 3:
            for i in range(len(line)):
                left = line[i - 4] if i >= 4 else 0
                line[i] = (line[i] + ((left + prev[i]) >> 1)) & 255
        elif filt == 4:
            for i in range(len(line)):
                left = line[i - 4] if i >= 4 else 0
                up = prev[i]
                up_left = prev[i - 4] if i >= 4 else 0
                est = left + up - up_left
                pa, pb, pc = abs(est - left), abs(est - up), abs(est - up_left)
                pred = left if (pa <= pb and pa <= pc) else (up if pb <= pc else up_left)
                line[i] = (line[i] + pred) & 255
        rows.append(bytes(line))
        prev = line
    return width, height, rows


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


class Sheet:
    """An RGBA image whose pixels can be cut into square cells, or scaled."""

    def __init__(self, width: int, height: int, rows: list[bytes]) -> None:
        self.w = width
        self.h = height
        self.rows = rows

    @classmethod
    def load(cls, path: Path) -> "Sheet":
        width, height, rows = read_png(path)
        return cls(width, height, rows)

    def cell(self, col: int, row: int, cell: int) -> list[bytes]:
        """`cell` x `cell` RGBA block at grid (col, row)."""
        x0 = col * cell * 4
        return [self.rows[row * cell + y][x0 : x0 + cell * 4] for y in range(cell)]

    def scaled(self, factor: int) -> "Sheet":
        """Downscale by an integer `factor`, averaging each block by alpha.

        The expansion's weapon layers are drawn at 3x this grid; a plain
        nearest sample would drop most of their shading, so each block is
        alpha-weighted instead and keeps the layer's edges clean.
        """
        width, height = self.w // factor, self.h // factor
        rows: list[bytes] = []
        for y in range(height):
            line = bytearray()
            for x in range(width):
                red = green = blue = alpha = 0
                for dy in range(factor):
                    block = self.rows[y * factor + dy]
                    for dx in range(factor):
                        i = (x * factor + dx) * 4
                        r, g, b, a = block[i : i + 4]
                        red += r * a
                        green += g * a
                        blue += b * a
                        alpha += a
                if alpha:
                    line += bytes(
                        (
                            round(red / alpha),
                            round(green / alpha),
                            round(blue / alpha),
                            round(alpha / (factor * factor)),
                        )
                    )
                else:
                    line += b"\x00\x00\x00\x00"
            rows.append(bytes(line))
        return Sheet(width, height, rows)


def layers(folder: Path, names: tuple[str, ...]) -> list[Sheet]:
    return [Sheet.load(folder / f"{name}.png") for name in names]


def composite(blocks: list[list[bytes]], cell: int) -> list[bytes]:
    """Straight alpha-over of same-size cell blocks, first layer at the bottom."""
    out = bytearray(cell * 4 * cell)
    for block in blocks:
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


def clip(images: list[Sheet], cell: int) -> list[list[bytes]]:
    """`n, e, s, w` frames of one clip: every layer composited per cell."""
    widths = {image.w for image in images}
    if len(widths) != 1:
        raise SystemExit(f"layers are {sorted(widths)} px wide, not one grid")
    return [
        [
            composite([image.cell(col, LPC_ROWS[cardinal], cell) for image in images], cell)
            for col in range(images[0].w // cell)
        ]
        for cardinal in LPC_ROWS
    ]


def art_rows(block: list[bytes], cell: int) -> tuple[int, int] | None:
    """First and last rows holding a pixel (alpha > 8), or None when empty."""
    rows = [
        y
        for y, line in enumerate(block)
        if any(line[x * 4 + 3] > 8 for x in range(cell))
    ]
    return (rows[0], rows[-1]) if rows else None


def centre_shift(idle: list[list[bytes]], cell: int) -> int:
    """One shift for every clip, from the stand pose's union bbox.

    The pose that opens the walk sheet sets the foot line, so a raised weapon or
    an outstretched arm in another clip cannot move the hero.
    """
    tops: list[int] = []
    bottoms: list[int] = []
    for frames in idle:
        for frame in frames:
            bounds = art_rows(frame, cell)
            if bounds:
                tops.append(bounds[0])
                bottoms.append(bounds[1])
    if not tops:
        raise SystemExit("the stand pose is empty")
    return round(cell / 2 - (min(tops) + max(bottoms) + 1) / 2)


def shift(block: list[bytes], dy: int, cell: int) -> list[bytes]:
    """Move a cell's art `dy` px down (negative: up), padding with blank rows."""
    if dy == 0:
        return block
    blank_row = b"\x00" * (cell * 4)
    if dy > 0:
        return [blank_row] * dy + block[: cell - dy]
    return block[-dy:] + [blank_row] * (-dy)


def pack(clips: dict[str, list[list[bytes]]], dy: int) -> None:
    """One file per clip: rows `n, e, s, w`, one column per frame."""
    for name, per_cardinal in clips.items():
        moved = [[shift(frame, dy, CELL) for frame in block] for block in per_cardinal]
        frames = len(moved[0])
        rows = [
            b"".join(frame[y] for frame in block)
            for block in moved
            for y in range(CELL)
        ]
        write_png(OUT / f"{name}.png", CELL * frames, CELL * 4, rows)
        print(
            f"  player/{name}.png  {CELL * frames}x{CELL * 4}  "
            f"({frames} frames, centred {dy:+d}px)"
        )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--src",
        type=Path,
        default=ROOT / "artifacts/lpc",
        help="directory holding lpc/entry and lpc/expansion (see the module docstring)",
    )
    args = parser.parse_args()

    entry = args.src / "lpc/entry/lpc_entry/png"
    sword = (
        args.src / "lpc/expansion/expansion_pack-0.04/png/192x192/slash/WEAPON_longsword.png"
    )
    for path in (entry, sword.parent):
        if not path.exists():
            raise SystemExit(
                f"missing {path}: unpack both wulax packs and pass --src <dir with lpc/>"
            )

    body = ("BODY_male", *GEAR)
    walk = clip(layers(entry / "walkcycle", body), CELL)
    cast = clip(layers(entry / "spellcast", body), CELL)
    attack = layers(entry / "slash", ("BODY_human", *GEAR))
    attack.append(Sheet.load(sword).scaled(SWORD_CELL // CELL))

    # LPC has no idle clip: hold the stand pose that opens the walk sheet.
    clips = {
        "idle": [frames[:1] for frames in walk],
        "walk": walk,
        "attack": clip(attack, CELL),
        "cast": cast,
    }
    for name, per_cardinal in clips.items():
        frames = len(per_cardinal[0])
        if frames != CLIP_FRAMES[name]:
            raise SystemExit(f"{name} has {frames} frames, expected {CLIP_FRAMES[name]}")

    pack(clips, centre_shift(clips["idle"], CELL))


if __name__ == "__main__":
    main()
