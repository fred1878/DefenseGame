#!/usr/bin/env python3
"""Repack the committed town atlases tighter and (re-)encode them.

`build-town-iso-assets.py` needs the source art packs, which are not committed.
This tool needs nothing but the sheets themselves: it walks the frames the atlas
JSON describes, repacks them and rewrites the frame rects. Frame pixels are
copied, never resampled or re-graded, and every frame is verified byte-identical
before anything is written.

Why: the boot path decodes and uploads every atlas pixel (`_processTexture`,
docs/PERF_LOAD_AUDIT.md). The generator's shelf packer left a tall shelf around
the tallest building, so 1.38 of the 4.21 Mpix in the three town atlases was
empty sheet — 33 % of the upload for nothing. Repacking drops that to a few
percent.

Packing: the boot cost is sheet *area*, not shape, so the packer maximises
density for a fixed frame set. It tries MaxRects (best-short-side-fit) and the
skyline packer at a range of sheet widths, and keeps the smallest area. The
lit atlas is the one this matters for: its height is pinned by a single
569 px tower, so the sheet must be narrow enough that the other frames tile
that band instead of trailing off to one side (its first repack was 61 % dense
because it kept the 2048 px width).

Usage: python3 scripts/build/pack-town-atlas.py [--dir public/assets/town/iso] [--write]
  Without --write it only reports the saving.
"""
import argparse
import json
import os

from PIL import Image

PAD = 2
MAX_W = 2048
# WebGL1 guarantees 2048; cards below that are not worth trading density for.
MAX_H = 2048
COARSE_WIDTHS = tuple(range(768, MAX_W + 1, 128))
FINE_STEP = 16
FINE_SPAN = 96
# Big atlases ship as WebP q90 (they are the cold-start download); the ground
# atlas is smaller as PNG, exactly like the generator writes them.
# The ground tileset is already 81% dense and stays PNG — repacking it saves
# nothing, so only the two building/scenery atlases are touched.
ENCODE = {
    "town-iso-lit": ("webp", 90),
    "town-iso-dim": ("webp", 90),
}


def sort_items(items):
    """Tallest first, then widest, then name — deterministic across runs."""
    return sorted(items, key=lambda it: (-it[2], -it[1], it[0]))


def pack_skyline(items, max_w=MAX_W, pad=PAD):
    """Skyline bottom-left packer -> (sheet_w, sheet_h, [(name, x, y, w, h)])."""
    placed = []
    skyline = [(0, max_w, 0)]  # (x, width, y)
    for name, w, h in sort_items(items):
        w2, h2 = w + pad * 2, h + pad * 2
        if w2 > max_w:
            return None
        best_i, best_y = None, None
        for i, (sx, sw, sy) in enumerate(skyline):
            # A wide item may span several skyline segments, so only the summed
            # width from i matters here, not the width of segment i alone.
            y, need, j = sy, w2, i
            while need > 0 and j < len(skyline):
                y = max(y, skyline[j][2])
                need -= skyline[j][1]
                j += 1
            if need > 0:
                continue
            if best_y is None or y < best_y:
                best_i, best_y = i, y
        if best_i is None:
            return None
        x = skyline[best_i][0]
        placed.append((name, x + pad, best_y + pad, w, h))
        new_seg = (x, w2, best_y + h2)
        out = []
        for sx, sw, sy in skyline:
            if sx + sw <= x or sx >= x + w2:
                out.append((sx, sw, sy))
                continue
            if sx < x:
                out.append((sx, x - sx, sy))
            if sx + sw > x + w2:
                out.append((x + w2, sx + sw - (x + w2), sy))
        out.append(new_seg)
        out.sort()
        merged = []
        for seg in out:
            if merged and merged[-1][2] == seg[2] and merged[-1][0] + merged[-1][1] == seg[0]:
                merged[-1] = (merged[-1][0], merged[-1][1] + seg[1], seg[2])
            else:
                merged.append(seg)
        skyline = merged
    sheet_w = max(x + w for _, x, _, w, _ in placed)
    sheet_h = max(y + h for _, _, y, _, h in placed)
    return sheet_w, sheet_h, placed


def prune_free(rects):
    """Drop free rects wholly contained in another one (keep one of a pair)."""
    out = []
    for i, (rx, ry, rw, rh) in enumerate(rects):
        keep = True
        for j, (ox, oy, ow, oh) in enumerate(rects):
            if i == j:
                continue
            if ox <= rx and oy <= ry and ox + ow >= rx + rw and oy + oh >= ry + rh:
                # Identical duplicates: keep the lower index only.
                if (ox, oy, ow, oh) != (rx, ry, rw, rh) or j < i:
                    keep = False
                    break
        if keep:
            out.append((rx, ry, rw, rh))
    return out


def maxrects_at(items, width, height, pad):
    """Best-short-side-fit MaxRects into a width x height box, or None."""
    free = [(0, 0, width, height)]
    placed = []
    for name, w, h in items:
        bw, bh = w + pad * 2, h + pad * 2
        best = None
        for fx, fy, fw, fh in free:
            if bw <= fw and bh <= fh:
                score = (min(fw - bw, fh - bh), max(fw - bw, fh - bh))
                if best is None or score < best[0]:
                    best = (score, fx, fy)
        if best is None:
            return None
        _, fx, fy = best
        placed.append((name, fx + pad, fy + pad, w, h))
        grown = []
        for rx, ry, rw, rh in free:
            if rx >= fx + bw or rx + rw <= fx or ry >= fy + bh or ry + rh <= fy:
                grown.append((rx, ry, rw, rh))
                continue
            if fx > rx:
                grown.append((rx, ry, fx - rx, rh))
            if fx + bw < rx + rw:
                grown.append((fx + bw, ry, rx + rw - fx - bw, rh))
            if fy > ry:
                grown.append((rx, ry, rw, fy - ry))
            if fy + bh < ry + rh:
                grown.append((rx, fy + bh, rw, ry + rh - fy - bh))
        free = prune_free(grown) if len(grown) > 40 else grown
    return (
        max(x + w for _, x, _, w, _ in placed),
        max(y + h for _, _, y, _, h in placed),
        placed,
    )


def pack_maxrects(items, width, pad=PAD):
    """Grow the height from the area lower bound until the frames fit."""
    ordered = sort_items(items)
    tallest = max(h + pad * 2 for _, _, h in ordered)
    area = sum((w + pad * 2) * (h + pad * 2) for _, w, h in ordered)
    height = max(tallest, -(-area // width))
    while True:
        res = maxrects_at(ordered, width, min(height, MAX_H), pad)
        if res:
            return res
        if height >= MAX_H:
            return None
        height = min(MAX_H, height + max(8, height // 20))


def pack_best(items):
    """Smallest-area layout over both packers and a width sweep."""
    best = None  # (area, width, strategy, sheet_w, sheet_h, placed)
    for width in COARSE_WIDTHS:
        for strategy, packer in (("maxrects", pack_maxrects), ("skyline", pack_skyline)):
            res = packer(items, width)
            if res is None:
                continue
            sw, sh, placed = res
            cand = (sw * sh, sw, strategy, sw, sh, placed)
            if best is None or cand[:2] < best[:2]:
                best = cand
    if best is None:
        raise SystemExit("no layout fits inside 2048x2048")
    # Refine around the coarse winner: the width/height trade-off is sawtooth.
    for width in range(
        max(64, best[1] - FINE_SPAN), min(MAX_W, best[1] + FINE_SPAN) + 1, FINE_STEP
    ):
        for strategy, packer in (("maxrects", pack_maxrects), ("skyline", pack_skyline)):
            res = packer(items, width)
            if res is None:
                continue
            sw, sh, placed = res
            cand = (sw * sh, sw, strategy, sw, sh, placed)
            if cand[:2] < best[:2]:
                best = cand
    return best[2], best[3], best[4], best[5]


def repack(name, atlas_dir, write):
    path_json = os.path.join(atlas_dir, f"{name}.json")
    with open(path_json) as f:
        atlas = json.load(f)
    if len(atlas["textures"]) != 1:
        raise SystemExit(f"{name}: {len(atlas['textures'])} pages, expected 1")

    page = atlas["textures"][0]
    sheet_path = os.path.join(atlas_dir, page["image"])
    sheet = Image.open(sheet_path).convert("RGBA")

    frames = page["frames"]
    old_w, old_h = page["size"]["w"], page["size"]["h"]
    old_mp = old_w * old_h / 1e6

    crops = {}
    for f in frames:
        r = f["frame"]
        crops[f["filename"]] = sheet.crop((r["x"], r["y"], r["x"] + r["w"], r["y"] + r["h"]))
        if crops[f["filename"]].size != (r["w"], r["h"]):
            raise SystemExit(f"{name}/{f['filename']}: bad source rect in the JSON")

    strategy, new_w, new_h, placed = pack_best(
        [(f["filename"], f["frame"]["w"], f["frame"]["h"]) for f in frames]
    )
    new_mp = new_w * new_h / 1e6
    used = sum(f["frame"]["w"] * f["frame"]["h"] for f in frames) / 1e6

    out = Image.new("RGBA", (new_w, new_h), (0, 0, 0, 0))
    rects = {}
    for fname, x, y, w, h in placed:
        crop = crops[fname]
        out.paste(crop, (x, y))
        rects[fname] = (x, y, w, h)
        if out.crop((x, y, x + w, y + h)).tobytes() != crop.tobytes():
            raise SystemExit(f"{name}/{fname}: pixels changed during repack")

    print(
        f"{name}: {old_w}x{old_h} {old_mp:.2f}Mp -> {new_w}x{new_h} {new_mp:.2f}Mp "
        f"({100 * used / new_mp:.0f}% frames, {100 * (new_mp - old_mp) / old_mp:+.0f}%, "
        f"{strategy})"
    )
    if not write:
        return

    fmt, quality = ENCODE[name]
    old_image = page["image"]
    new_image = f"{name}.{'webp' if fmt == 'webp' else 'png'}"
    target = os.path.join(atlas_dir, new_image)
    if fmt == "webp":
        out.save(target, format="WEBP", quality=quality, method=6)
    else:
        out.save(target, optimize=True)

    for f in frames:
        x, y, w, h = rects[f["filename"]]
        f["frame"] = {"x": x, "y": y, "w": w, "h": h}
    page["image"] = new_image
    page["size"] = {"w": new_w, "h": new_h}
    atlas.setdefault("meta", {})["app"] = "scripts/build/pack-town-atlas.py"
    with open(path_json, "w") as f:
        json.dump(atlas, f, separators=(",", ":"))
    if old_image != new_image and os.path.exists(os.path.join(atlas_dir, old_image)):
        os.remove(os.path.join(atlas_dir, old_image))
    kb = os.path.getsize(target) / 1024
    print(f"  wrote {new_image} ({kb:.0f} KB)")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir", default="public/assets/town/iso")
    ap.add_argument("--write", action="store_true")
    args = ap.parse_args()
    for name in ENCODE:
        repack(name, args.dir, args.write)


if __name__ == "__main__":
    main()
