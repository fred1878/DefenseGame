#!/usr/bin/env python3
"""
Deterministic local composer for Cinderford pass-5 rooftops.
Zero external/API calls: uses only the roof bands of existing terrace facade sprites.

For every building block on the three Cinderford maps this writes ONE roof image
(split into <=400px pieces only when a block is larger than the landmark size limit),
so each block gets a single continuous ridge along its long axis instead of bays.

Outputs: public/assets/adventure/landmarks/roofblk_<map>_<n>[_p<k>].webp
"""
import json
import math
from pathlib import Path
from PIL import Image, ImageFilter, ImageEnhance

REPO = Path(__file__).resolve().parent.parent
LANDMARKS = REPO / "public" / "assets" / "adventure" / "landmarks"
MAPS = REPO / "public" / "data" / "adventure-maps.json"
T = 32
MAX_PIECE = 400

MAP_KEYS = {
    "adv-hamlet-gate": "gate",
    "adv-lost-hamlet": "forum",
    "adv-hamlet-reliquary": "reliquary",
}

# Whole-block warm accent, used sparingly (block index per map).
ACCENT_BLOCKS = {
    "gate": set(),
    "forum": set(),
    "reliquary": set(),
}


def roof_band(name: str, box) -> Image.Image:
    im = Image.open(LANDMARKS / name).convert("RGB")
    return im.crop(box)


def subtle_texture(band: Image.Image, w: int, h: int, seed: int) -> Image.Image:
    """Downscale + blur + low contrast + staggered tiling => subtle slate grain."""
    small = band.resize((max(4, band.width // 2), max(2, band.height // 2)), Image.BOX)
    small = small.filter(ImageFilter.GaussianBlur(0.8))
    small = ImageEnhance.Contrast(small).enhance(0.45)
    # normalise mean luminance
    px = small.load()
    sw, sh = small.size
    tot = 0.0
    for y in range(sh):
        for x in range(sw):
            r, g, b = px[x, y]
            tot += 0.299 * r + 0.587 * g + 0.114 * b
    mean = max(1.0, tot / (sw * sh))
    out = Image.new("RGB", (w, h))
    op = out.load()
    course = 7  # px per shingle course
    for y in range(h):
        band_i = y // course
        off = ((band_i * 37 + seed * 11) % sw)
        flip = band_i % 2 == 1
        for x in range(w):
            sx = (x + off) % sw
            if flip:
                sx = sw - 1 - sx
            sy = (y % course) * sh // course
            op[x, y] = px[sx, sy]
    return out, mean


def build_roof(w: int, h: int, orient: str, edges: dict, accent: bool, seed: int,
               seams: list, facade_h: int) -> Image.Image:
    """orient 'ew': ridge horizontal; 'ns': ridge vertical.
    edges: which sides are exterior (draw eave outline): n,s,e,w booleans.
    seams: positions (px) along the ridge axis of faint party-wall lines.
    facade_h: height of the front row below (0 if none) -> south eave drawn at roof bottom.
    """
    src = roof_band("terrace_facade_gable.webp", (20, 9, 76, 25))
    tex, mean = subtle_texture(src, w, h, seed)
    tp = tex.load()

    if accent:
        base = (62, 56, 60)      # slightly warmer slate
        tint = (1.04, 0.98, 0.94)
    else:
        base = (54, 60, 70)      # dark blue-grey slate
        tint = (0.96, 1.0, 1.06)

    img = Image.new("RGBA", (w, h), (0, 0, 0, 255))
    ip = img.load()

    # cross-axis coordinate: distance from ridge
    if orient == "ew":
        cross = h
    else:
        cross = w
    ridge_c = cross * (0.42 if orient == "ew" else 0.5)

    def shade(c):
        # c: position across the roof
        if c < ridge_c:
            t = c / max(1.0, ridge_c)            # 0 at back eave -> 1 at ridge
            return 0.62 + 0.18 * t               # shadowed back slope
        t = (c - ridge_c) / max(1.0, cross - ridge_c)
        return 1.14 - 0.18 * t                   # lit front slope

    for y in range(h):
        for x in range(w):
            c = y if orient == "ew" else x
            f = shade(c + 0.5)
            tr, tg, tb = tp[x, y]
            # grain: deviation from source mean, heavily reduced
            lum = 0.299 * tr + 0.587 * tg + 0.114 * tb
            dev = (lum - mean) * 0.55
            r = (base[0] + dev) * f * tint[0]
            g = (base[1] + dev) * f * tint[1]
            b = (base[2] + dev) * f * tint[2]
            ip[x, y] = (int(max(0, min(255, r))), int(max(0, min(255, g))), int(max(0, min(255, b))), 255)

    def mul(x, y, f, add=0):
        if 0 <= x < w and 0 <= y < h:
            r, g, b, a = ip[x, y]
            ip[x, y] = (int(min(255, r * f + add)), int(min(255, g * f + add)), int(min(255, b * f + add)), 255)

    # ridge line: dark line on the back side, lighter cap, soft highlight
    rc = int(round(ridge_c))
    if orient == "ew":
        for x in range(w):
            mul(x, rc - 2, 0.72)
            mul(x, rc - 1, 1.0, 46)
            mul(x, rc, 1.0, 36)
            mul(x, rc + 1, 0.78)
    else:
        for y in range(h):
            mul(rc - 2, y, 0.72)
            mul(rc - 1, y, 1.0, 44)
            mul(rc, y, 1.0, 34)
            mul(rc + 1, y, 0.80)

    # faint party-wall seams (no tone change)
    for s in seams:
        s = int(round(s))
        if orient == "ew":
            for y in range(h):
                mul(s, y, 0.80)
        else:
            for x in range(w):
                mul(x, s, 0.80)

    # eaves: thin dark outline + shadow where roof meets street, only on exterior sides
    OUT = 0.38
    if edges["n"]:
        for x in range(w):
            mul(x, 0, OUT)
            mul(x, 1, 0.70)
    if edges["s"] and facade_h == 0:
        for x in range(w):
            mul(x, h - 1, OUT)
            mul(x, h - 2, 0.62)
            mul(x, h - 3, 0.82)
    if edges["w"]:
        for y in range(h):
            mul(0, y, OUT)
            mul(1, y, 0.72)
    if edges["e"]:
        for y in range(h):
            mul(w - 1, y, OUT)
            mul(w - 2, y, 0.72)
    return img


def main():
    raw = json.loads(MAPS.read_text())
    manifest = {}
    for stale in LANDMARKS.glob("roofblk_*.webp"):
        stale.unlink()
    for m in raw["maps"]:
        key = MAP_KEYS.get(m["id"])
        if not key:
            continue
        cols, rows = m["size"]["cols"], m["size"]["rows"]
        blocks = m["buildingBlocks"]
        solid = [[False] * cols for _ in range(rows)]
        owner = [[-1] * cols for _ in range(rows)]
        for bi, b in enumerate(blocks):
            for r in range(b["row"], min(rows, b["row"] + b["rows"])):
                for c in range(b["col"], min(cols, b["col"] + b["cols"])):
                    solid[r][c] = True
                    owner[r][c] = bi

        def is_block(c, r):
            if c < 0 or r < 0 or c >= cols or r >= rows:
                return False
            return solid[r][c]

        entries = []
        for bi, b in enumerate(blocks):
            x0, y0 = b["col"] * T, b["row"] * T
            bw, bh = b["cols"] * T, b["rows"] * T
            sr = b["row"] + b["rows"]
            south_street = sr < rows and any(not solid[sr][c] for c in range(b["col"], b["col"] + b["cols"]))
            south_edge_of_map = sr >= rows
            has_front = south_street or south_edge_of_map

            target_bay = 104
            nb = max(1, round(bw / target_bay))
            bay_w = bw / nb
            fdw = round(min(132, max(76, bay_w + 4)))
            fdh = round(min(82, max(66, fdw * 0.72)))
            if has_front:
                wall = min(bh, fdh - 14)
                roof_bottom = max(y0 + 24, y1_ := y0 + bh - wall + 10)
            else:
                fdh = 0
                roof_bottom = y0 + bh
            rh = roof_bottom - y0
            orient = "ns" if bh > bw * 1.15 else "ew"

            # exterior edges
            top_ext = not all(is_block(c, b["row"] - 1) for c in range(b["col"], b["col"] + b["cols"]))
            bot_ext = not has_front and not all(is_block(c, sr) for c in range(b["col"], b["col"] + b["cols"]))
            left_ext = not all(is_block(b["col"] - 1, r) for r in range(b["row"], b["row"] + b["rows"]))
            right_ext = not all(is_block(b["col"] + b["cols"], r) for r in range(b["row"], b["row"] + b["rows"]))
            edges = {"n": top_ext or b["row"] == 0, "s": bot_ext or sr >= rows, "w": left_ext, "e": right_ext}

            seams = []
            if orient == "ew":
                seams = [i * bay_w for i in range(1, nb)]
            else:
                step = 96
                k = 1
                while k * step < rh - 24:
                    seams.append(k * step)
                    k += 1

            accent = bi in ACCENT_BLOCKS[key]
            img = build_roof(bw, rh, orient, edges, accent, bi + len(key), seams, fdh if has_front else 0)

            # split if needed (along the longer dimension)
            pieces = []
            if bw <= MAX_PIECE and rh <= MAX_PIECE:
                pieces.append((0, 0, bw, rh))
            elif bw > rh:
                n = math.ceil(bw / MAX_PIECE)
                for k in range(n):
                    a = round(k * bw / n)
                    z = round((k + 1) * bw / n)
                    pieces.append((a, 0, z, rh))
            else:
                n = math.ceil(rh / MAX_PIECE)
                for k in range(n):
                    a = round(k * rh / n)
                    z = round((k + 1) * rh / n)
                    pieces.append((0, a, bw, z))
            out_pieces = []
            for k, (a, c0, z, d0) in enumerate(pieces):
                name = f"roofblk_{key}_{bi}" + (f"_p{k}" if len(pieces) > 1 else "") + ".webp"
                img.crop((a, c0, z, d0)).save(LANDMARKS / name, "WEBP", lossless=True)
                out_pieces.append({"sprite": "assets/adventure/landmarks/" + name,
                                   "x": x0 + a, "y": y0 + c0, "w": z - a, "h": d0 - c0})
            entries.append({"block": bi, "orient": orient, "hasFront": has_front,
                            "southStreet": south_street, "roofBottom": roof_bottom,
                            "facadeH": fdh if has_front else 0, "bays": nb, "pieces": out_pieces})
            print(key, bi, b, orient, "front" if has_front else "nofront", f"{bw}x{rh}", len(pieces))
        manifest[key] = entries
    (Path(__file__).resolve().parent / "cinderford-roofs-manifest.json").write_text(json.dumps(manifest, indent=1))


if __name__ == "__main__":
    main()
