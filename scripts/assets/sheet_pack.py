"""Shared PNG, tier-swap and packing helpers for the enemy art scripts."""

from __future__ import annotations

import colorsys
import struct
import zlib
from dataclasses import dataclass
from pathlib import Path

CELL = 32
CARDINALS = ("n", "e", "s", "w")
TIERS = ("", "_t2", "_t3", "_t4", "_t5")
Color = tuple[int, int, int, int]
CLEAR: Color = (0, 0, 0, 0)


# --- PNG read/write (no third-party deps) ----------------------------------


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


# --- tier palette swaps -----------------------------------------------------

# One table for every enemy line: a tier must look like the same tier across the
# roster. `enemies.json` points `<id>_t2` at its own texture key, so each tier
# needs its own sheet set. A swap keeps the art's own light and shade and only
# moves its hue, so every pose and silhouette reads exactly like the base line
# while the tier is obvious at a glance. The hue keeps 15% of each pixel's own
# offset, which leaves wood, steel and bone distinguishable instead of flattening
# the sprite to one colour.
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
    "t4": TierSwap(42.0, 1.30, 1.02, 0.34, 0.26),  # old gold, the warlord line
    "t5": TierSwap(176.0, 1.25, 1.00, 0.34, 0.26),  # jade, the overlord line
}

# Keeps plate from turning neon on already-saturated art.
TIER_MAX_SATURATION = 0.78


def recolor(pixel: Color, swap: TierSwap) -> Color:
    """Shift one pixel's hue and saturation, keeping its light, shade and alpha.

    Very dark art (the lobber's robe is nearly black) would otherwise move by a
    colour difference nobody can see, so its darks are lifted to `dark_floor`
    first and the tint lands on them. Pure black is left alone: that is the
    outline, and greying it would soften the silhouette.
    """
    r, g, b, a = pixel
    if a == 0:
        return pixel
    h, l, s = colorsys.rgb_to_hls(r / 255, g / 255, b / 255)
    hue = swap.hue / 360.0
    # Shortest arc to the tier hue: a plain subtraction would send warm art
    # (bone, skin, leather) across the wheel into magenta.
    offset = ((h - hue + 0.5) % 1.0) - 0.5
    h = (hue + offset * 0.15) % 1.0
    s = min(TIER_MAX_SATURATION, max(s * swap.saturation_gain, swap.saturation_floor))
    if 0.0 < l < swap.dark_floor:
        l = swap.dark_floor
    l = min(1.0, max(0.0, l * swap.lightness_gain))
    r2, g2, b2 = colorsys.hls_to_rgb(h, l, s)
    return (round(r2 * 255), round(g2 * 255), round(b2 * 255), a)


def recolor_rows(rows: list[bytes], swap: TierSwap) -> list[bytes]:
    """A whole RGBA sheet: `recolor` per pixel, keeping the row layout."""
    out: list[bytes] = []
    for line in rows:
        buf = bytearray(line)
        for i in range(0, len(buf), 4):
            if buf[i + 3] == 0:
                continue
            r, g, b, _a = recolor((buf[i], buf[i + 1], buf[i + 2], buf[i + 3]), swap)
            buf[i], buf[i + 1], buf[i + 2] = r, g, b
        out.append(bytes(buf))
    return out


# --- packing ----------------------------------------------------------------


def pack_line(
    name: str,
    frames: dict[str, dict[str, list[list[list[Color]]]]],
    out_root: Path,
) -> list[Path]:
    """Write one line's 15 sheets.

    `frames[clip][cardinal]` is the list of `CELL` x `CELL` RGBA cells for that
    clip. Rows of the sheet are `n, e, s, w`.
    """
    written: list[Path] = []
    for suffix in TIERS:
        swap = TIER_SWAPS.get(suffix.lstrip("_"))
        for clip, by_cardinal in frames.items():
            cells = by_cardinal
            width = CELL * len(cells[CARDINALS[0]])
            rows: list[bytes] = []
            for card in CARDINALS:
                card_rows = []
                for cell in cells[card]:
                    card_rows.append(
                        [
                            b"".join(
                                bytes(recolor(px, swap) if swap else px) for px in line
                            )
                            for line in cell
                        ]
                    )
                for y in range(CELL):
                    rows.append(b"".join(row[y] for row in card_rows))
            path = out_root / f"{name}{suffix}" / f"{clip}.png"
            write_png(path, width, CELL * len(CARDINALS), rows)
            written.append(path)
    return written


def write_preview(out_root: Path, name: str, scale: int = 8) -> Path:
    """Upscaled look at every clip and the five tiers, for a quick check."""
    panels: list[tuple[int, int, list[bytes]]] = []
    for clip in ("idle", "walk", "attack"):
        width, height, _bpp, rows = read_png(out_root / name / f"{clip}.png")
        panels.append((width, height, rows))
    tier_cells: list[list[bytes]] = []
    for suffix in TIERS:
        _w, _h, _bpp, rows = read_png(out_root / f"{name}{suffix}" / "idle.png")
        tier_cells.append([rows[CELL * 2 + y] for y in range(CELL)])

    width = max(max(p[0] for p in panels), CELL * len(TIERS))
    height = sum(p[1] for p in panels) + CELL
    canvas = [[CLEAR for _ in range(width)] for _ in range(height)]
    y_off = 0
    for panel_w, panel_h, rows in panels:
        for y in range(panel_h):
            for x in range(panel_w):
                i = x * 4
                canvas[y_off + y][x] = (
                    rows[y][i],
                    rows[y][i + 1],
                    rows[y][i + 2],
                    rows[y][i + 3],
                )
        y_off += panel_h
    for index, cell in enumerate(tier_cells):
        for y in range(CELL):
            for x in range(CELL):
                i = x * 4
                canvas[y_off + y][index * CELL + x] = (
                    cell[y][i],
                    cell[y][i + 1],
                    cell[y][i + 2],
                    cell[y][i + 3],
                )

    flat: list[bytes] = []
    for row in canvas:
        line = bytearray()
        for pixel in row:
            line += bytes(pixel) * scale
        for _ in range(scale):
            flat.append(bytes(line))
    out = Path("/tmp") / f"preview_{name}.png"
    write_png(out, width * scale, height * scale, flat)
    return out
