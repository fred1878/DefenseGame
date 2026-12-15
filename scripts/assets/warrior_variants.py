"""Grunt, fast sapper and (parked) ghoul art, derived from Calciumtrice's warrior.

Based on "4 Direction Animated Warrior" by Calciumtrice, CC-BY 4.0, modified.
https://opengameart.org/content/4-direction-animated-warrior

The pack is one 896x1600 sheet of 64 px cells (14 columns, 25 rows) with 13
colours and no outline. Every variant is a palette remap plus rule-based head
edits, applied to every frame the same way, so a variant stays consistent across
all four facings and every clip:

- `orc` (the grunt): green skin, ivory tusks, amber eyes, blackened-iron armour.
- `bandit` (the fast sapper): rust-eaten armour and blade, olive rags, charcoal
  hood with a cream face mask.
- `ghoul` (kept for later, not loaded by the game): grey-green flesh, glowing
  eyes, verdigris metal, rotted violet rags.

All three get a 1 px black outline (the colour the tier recolour in
`pack-enemy-placeholder-sheets.py` leaves alone), because the unoutlined art sinks
into the dirt ground. The sword shares its four steel tones with the armour, so a
variant's weapon takes its armour's tint.

Rows used (sword versions): idle 19/1/7/13, walk 21/3/9/15, attack 23/5/11/17 for
n/e/s/w (back, right, front, left); death is row 24. Attack frame 0 is the
wind-up, frame 1 the strike (the longest reach in all four facings), frames 2-5
follow through.

`pack-enemy-placeholder-sheets.py` imports `variant_clips` for the grunt and the
sapper. Run this file directly to write the parked ghoul sheets:

    python3 scripts/assets/warrior_variants.py --src <dir holding warrior/warrior_6.png>
"""

from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
GHOUL_OUT = HERE / "enemy-art-src" / "ghoul"
SOURCE_NAME = Path("warrior") / "warrior_6.png"


CELL = 64
DIRS = ("n", "e", "s", "w")
# source rows (sword versions): back, right, front, left
ROWS = {
    "idle": {"n": 19, "e": 1, "s": 7, "w": 13},
    "walk": {"n": 21, "e": 3, "s": 9, "w": 15},
    "attack": {"n": 23, "e": 5, "s": 11, "w": 17},
}
FRAMES = {"idle": 12, "walk": 8, "attack": 6}
DEATH_ROW, DEATH_FRAMES = 24, 14


def C(r, g, b):
    return (r, g, b)


K1, K2 = C(62, 53, 66), C(80, 64, 74)            # hair / dark cloth
S1, S2, S3, S4 = C(95, 92, 115), C(126, 123, 149), C(162, 164, 185), C(192, 201, 217)  # steel (armour AND sword)
L1, L2, L3 = C(115, 92, 106), C(153, 118, 106), C(193, 159, 145)  # leather tabard
R1, R2 = C(135, 52, 85), C(179, 69, 100)         # scarf
F1, F2 = C(230, 198, 174), C(255, 231, 212)      # skin
HAIR, SKIN = {K1, K2}, {F1, F2}
SCARF = {R1, R2}


VARIANTS = {
    "orc": dict(
        title="Orc Brute",
        # green hide, blackened iron, dark hide tabard, war-paint red scarf
        pal={K1: C(28, 24, 26), K2: C(46, 38, 38),
             S1: C(50, 44, 48), S2: C(82, 72, 70), S3: C(120, 106, 96), S4: C(164, 148, 126),
             L1: C(66, 58, 56), L2: C(96, 82, 72), L3: C(130, 112, 92),
             R1: C(122, 28, 24), R2: C(178, 50, 32),
             F1: C(70, 108, 50), F2: C(112, 156, 74)},
        tusks=True,
        eyes=C(255, 176, 24),
        mouth=C(40, 22, 20),
    ),
    "bandit": dict(
        title="Rusty Bandit",
        # rust-eaten armour, olive rags, ochre neckerchief, dark hood + face mask
        pal={K1: C(48, 34, 28), K2: C(72, 52, 40),
             S1: C(72, 44, 34), S2: C(112, 66, 40), S3: C(150, 92, 50), S4: C(190, 132, 74),
             L1: C(62, 68, 42), L2: C(96, 104, 58), L3: C(132, 138, 82),
             R1: C(128, 96, 34), R2: C(180, 142, 52),
             F1: C(196, 146, 108), F2: C(232, 188, 148)},
        hood=(C(40, 44, 48), C(66, 72, 76), C(98, 104, 104)),   # replaces hair on the head
        mask=C(158, 150, 124),
    ),
    "ghoul": dict(
        title="Ghoul Footsoldier",
        # grey-green flesh, verdigris-tarnished metal, rotted violet rags, burial-wrap scarf
        pal={K1: C(40, 40, 46), K2: C(66, 66, 74),
             S1: C(38, 54, 56), S2: C(64, 88, 86), S3: C(100, 130, 118), S4: C(146, 176, 152),
             L1: C(56, 40, 58), L2: C(86, 62, 80), L3: C(120, 90, 106),
             R1: C(128, 120, 98), R2: C(180, 172, 142),
             F1: C(112, 134, 108), F2: C(158, 180, 144)},
        eyes=C(236, 255, 70),
        mouth=C(24, 22, 28),
    ),
}

OUTLINE = (0, 0, 0)


def load_source(path):
    return np.array(Image.open(path).convert("RGBA"))


def cell(a, row, col):
    return a[row * CELL:(row + 1) * CELL, col * CELL:(col + 1) * CELL].copy()


def colour_mask(f, colours):
    m = np.zeros(f.shape[:2], bool)
    for c in colours:
        m |= (f[..., 0] == c[0]) & (f[..., 1] == c[1]) & (f[..., 2] == c[2]) & (f[..., 3] > 0)
    return m


def head_rows(f):
    """Row range [top, bottom) of the head: from the first hair/skin pixel down to
    the scarf. Same rule for every frame, so edits follow the head as it bobs."""
    hs = colour_mask(f, HAIR | SKIN | {L1})
    ys = np.nonzero(hs)[0]
    if not len(ys):
        return None
    top = ys.min()
    sy = np.nonzero(colour_mask(f, SCARF))[0]
    bottom = min(sy.min() if len(sy) else top + 10, top + 10)
    return top, bottom


def neighbours(m):
    p = np.pad(m, 1)
    return p[:-2, 1:-1].astype(int) + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:]


def apply_variant(f, d, v):
    """Palette remap + head details for one frame facing d (n/e/s/w)."""
    src = f.copy()
    out = src.copy()
    hr = head_rows(src)
    inhead = np.zeros(src.shape[:2], bool)
    if hr:
        inhead[hr[0]:hr[1]] = True
    skin = colour_mask(src, SKIN) & inhead
    hair = colour_mask(src, HAIR | {L1}) & inhead
    # the eyes are single S1 pixels and the mouth is L3 pixels, both boxed in by skin
    eyes = colour_mask(src, [S1]) & inhead & (neighbours(skin) >= 1)
    mouth = colour_mask(src, [L3, L2]) & inhead & (neighbours(skin) >= 1)
    # 1. global palette remap
    for old, new in v["pal"].items():
        out[colour_mask(src, [old]), :3] = new
    # 2. head rules
    if "hood" in v:                      # hair becomes a hood
        dark, light, hi = v["hood"]
        for old, new in ((K1, dark), (K2, light), (L1, hi)):
            out[colour_mask(src, [old]) & inhead, :3] = new
    eye_col = v.get("eyes", v["pal"][K1])
    out[eyes, :3] = eye_col
    out[mouth, :3] = v.get("mouth", v["pal"][K1])
    faceF = colour_mask(src, [F2]) & inhead
    if "mask" in v and d in "sew" and skin.any():     # cloth over mouth and chin
        # mouth row when the frame shows one; else (head tipped down) the 2 lowest skin rows
        my = np.nonzero(mouth)[0].min() if mouth.any() else np.nonzero(skin)[0].max() - 1
        rows = np.arange(CELL)[:, None] >= my
        out[(skin | mouth) & rows, :3] = v["mask"]
    if v.get("tusks") and d in "sew" and faceF.any():
        ys, xs = np.nonzero(faceF)
        chin = ys.max()
        row = xs[ys == chin]
        pick = {"s": [row.min(), row.max()], "e": [row.max()], "w": [row.min()]}[d]
        for x in pick:
            out[chin, x, :3] = (240, 234, 200)
            out[chin - 1, x, :3] = (240, 234, 200)
    return out


def outline(f):
    a = f[..., 3] > 0
    pad = np.pad(a, 1)
    n = pad[:-2, 1:-1] | pad[2:, 1:-1] | pad[1:-1, :-2] | pad[1:-1, 2:]
    ring = n & ~a
    out = f.copy()
    out[ring] = (*OUTLINE, 255)
    return out


def body_dy(src):
    """One vertical shift that centres idle+walk art (weapon swings excluded)."""
    tops, bots = [], []
    for clip in ("idle", "walk"):
        for d in DIRS:
            for i in range(FRAMES[clip]):
                ys = np.nonzero(cell(src, ROWS[clip][d], i)[..., 3])[0]
                tops.append(ys.min()); bots.append(ys.max())
    return round(CELL / 2 - (min(tops) + max(bots) + 1) / 2)


def shift(f, dy):
    if not dy:
        return f
    o = np.zeros_like(f)
    if dy > 0:
        o[dy:] = f[:-dy]
    else:
        o[:dy] = f[-dy:]
    return o


def variant_clips(
    src_png: Path, variant: str, outline_art: bool = True
) -> dict[str, list[list[list[bytes]]]]:
    """`idle`/`walk`/`attack` -> blocks for n, e, s, w -> frames as RGBA row bytes.

    The shape `pack()` in `pack-enemy-placeholder-sheets.py` takes.
    """
    source = load_source(src_png)
    clips: dict[str, list[list[list[bytes]]]] = {}
    for clip in ("idle", "walk", "attack"):
        per_cardinal = []
        for d in DIRS:
            frames = []
            for i in range(FRAMES[clip]):
                f = apply_variant(cell(source, ROWS[clip][d], i), d, VARIANTS[variant])
                if outline_art:
                    f = outline(f)
                frames.append([bytes(row) for row in f.reshape(CELL, CELL * 4)])
            per_cardinal.append(frames)
        clips[clip] = per_cardinal
    return clips


def write_ghoul(src_png: Path, out: Path = GHOUL_OUT) -> None:
    """Parked ghoul sheets in the same layout as the packed enemy sheets."""
    source = load_source(src_png)
    out.mkdir(parents=True, exist_ok=True)
    v = VARIANTS["ghoul"]
    for clip in ("idle", "walk", "attack"):
        frames = FRAMES[clip]
        img = Image.new("RGBA", (CELL * frames, CELL * 4))
        for r, d in enumerate(DIRS):
            for i in range(frames):
                f = outline(apply_variant(cell(source, ROWS[clip][d], i), d, v))
                img.paste(Image.fromarray(f), (i * CELL, r * CELL))
        img.save(out / f"{clip}.png")
    death = Image.new("RGBA", (CELL * DEATH_FRAMES, CELL))
    for i in range(DEATH_FRAMES):
        f = outline(apply_variant(cell(source, DEATH_ROW, i), "x", v))
        death.paste(Image.fromarray(f), (i * CELL, 0))
    death.save(out / "death.png")
    print(f"ghoul -> {out}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--src", type=Path, required=True, help="dir holding warrior/warrior_6.png")
    args = parser.parse_args()
    write_ghoul(args.src / SOURCE_NAME)


if __name__ == "__main__":
    main()
