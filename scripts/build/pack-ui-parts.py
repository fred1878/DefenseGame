#!/usr/bin/env python3
"""Pack the UI part PNGs into one sheet.

The boot requests every shipped UI part as its own file (`public/assets/ui/itch`,
41 files, 27 KB). The audit measured 33 % of the requests before Town as these
parts (docs/PERF_LOAD_AUDIT.md), so this tool packs them into one image and
writes the frame rects as a TS module. `sliceUiPartAtlas` cuts them back into
per-part textures at boot, so every caller keeps its own `uipart_<name>` key and
no draw code changes.

Frames are copied, never resampled: the packer verifies each crop byte-for-byte
before it writes. The source PNGs stay in the tree as this tool's input; the
build copies them, but nothing requests them any more.

Usage: python3 scripts/build/pack-ui-parts.py [--write]
  Without --write it only reports the layout and the encoding sizes.
"""
import argparse
import importlib.util
import json
import os
import re
import sys

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
PARTS_DIR = os.path.join(ROOT, "public/assets/ui/itch")
PARTS_TS = os.path.join(ROOT, "src/content/uiParts.ts")
OUT_IMAGE = "ui-parts.png"
OUT_TS = os.path.join(ROOT, "src/content/uiPartsAtlas.ts")
# The parts are tiny, so the sheet is too: sweep narrow widths and keep the
# smallest area (a wide shelf around a 96 px frame wastes sheet).
WIDTHS = range(96, 512 + 1, 8)


def load_town_packer():
    """The skyline packer the town atlas already uses (same padding)."""
    path = os.path.join(HERE, "pack-town-atlas.py")
    spec = importlib.util.spec_from_file_location("pack_town_atlas", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def part_names():
    """The shipped part list, read from `UI_PART_FILES` (the single source)."""
    with open(PARTS_TS) as f:
        src = f.read()
    block = re.search(r"export const UI_PART_FILES = \[(.*?)\] as const;", src, re.S)
    if not block:
        sys.exit("UI_PART_FILES not found in src/content/uiParts.ts")
    names = re.findall(r'"([^"]+)"', block.group(1))
    if not names:
        sys.exit("UI_PART_FILES is empty")
    return names


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--write", action="store_true")
    args = ap.parse_args()

    town = load_town_packer()
    pad = town.PAD
    names = part_names()

    on_disk = sorted(
        f[:-4] for f in os.listdir(PARTS_DIR) if f.endswith(".png") and f != OUT_IMAGE
    )
    if sorted(names) != on_disk:
        only_src = sorted(set(names) - set(on_disk))
        only_disk = sorted(set(on_disk) - set(names))
        sys.exit(f"UI_PART_FILES and {PARTS_DIR} disagree: {only_src} / {only_disk}")

    images = {}
    for name in names:
        path = os.path.join(PARTS_DIR, f"{name}.png")
        images[name] = Image.open(path).convert("RGBA")
    before = sum(os.path.getsize(os.path.join(PARTS_DIR, f"{n}.png")) for n in names)

    items = [(name, images[name].width, images[name].height) for name in names]
    best = None
    for width in WIDTHS:
        res = town.pack_skyline(items, width)
        if res is None:
            continue
        sheet_w, sheet_h, placed = res
        if best is None or sheet_w * sheet_h < best[0]:
            best = (sheet_w * sheet_h, width, sheet_w, sheet_h, placed)
    if best is None:
        sys.exit("no layout fits")
    _, width, sheet_w, sheet_h, placed = best

    out = Image.new("RGBA", (sheet_w, sheet_h), (0, 0, 0, 0))
    rects = {}
    for name, x, y, w, h in placed:
        crop = images[name]
        out.paste(crop, (x, y))
        rects[name] = (x, y, w, h)
        if out.crop((x, y, x + w, y + h)).tobytes() != crop.tobytes():
            sys.exit(f"{name}: pixels changed during pack")

    used = sum(images[n].width * images[n].height for n in names)
    print(
        f"{len(names)} parts -> {sheet_w}x{sheet_h} ({width} px sweep, "
        f"{100 * used / (sheet_w * sheet_h):.0f}% frames, {len(set(rects))} rects)"
    )

    png_path = os.path.join(PARTS_DIR, OUT_IMAGE)
    webp_path = os.path.join(PARTS_DIR, OUT_IMAGE[:-4] + ".webp")
    out.save(png_path, optimize=True)
    out.save(webp_path, format="WEBP", lossless=True, method=6)
    png_kb = os.path.getsize(png_path) / 1024
    webp_kb = os.path.getsize(webp_path) / 1024
    print(f"  PNG  {png_kb:6.1f} KB")
    print(f"  WebP {webp_kb:6.1f} KB (lossless)")
    print(f"  before: {before / 1024:.1f} KB in {len(names)} files")

    # PNG unless lossless WebP is clearly smaller; a few KB is not worth a
    # second decoder on the boot path.
    use_webp = webp_kb < png_kb - 1
    image = OUT_IMAGE[:-4] + (".webp" if use_webp else ".png")
    chosen = webp_kb if use_webp else png_kb
    print(f"  chosen: {image} ({chosen:.1f} KB, {chosen - before / 1024:+.1f} KB)")
    for path in (png_path, webp_path):
        if os.path.basename(path) != image and os.path.exists(path):
            os.remove(path)

    if not args.write:
        return

    lines = []
    for name in names:
        x, y, w, h = rects[name]
        lines.append(f'  ["{name}", {x}, {y}, {w}, {h}],')
    with open(OUT_TS, "w") as f:
        f.write(
            '/**\n'
            " * Generated by `scripts/build/pack-ui-parts.py` with\n"
            " * `npm run build:ui-atlas` — do not edit by hand.\n"
            " *\n"
            " * One sheet for the UI parts: the image name and each frame's rect in\n"
            " * atlas pixels. `sliceUiPartAtlas` cuts the parts back out at boot, so a\n"
            " * caller keeps its own `uipart_<name>` texture key and draw code does not\n"
            " * change. The rects carry the packer's transparent padding, so NEAREST\n"
            " * sampling cannot pick up the neighbouring part.\n"
            " */\n"
            'import type { UiPartName } from "./uiParts";\n\n'
            f'export const UI_PART_ATLAS_IMAGE = "{image}";\n\n'
            "/** `[part, x, y, width, height]` in atlas pixels. */\n"
            "export type UiPartFrameRect = readonly [\n"
            "  name: UiPartName,\n"
            "  x: number,\n"
            "  y: number,\n"
            "  w: number,\n"
            "  h: number,\n"
            "];\n\n"
            "export const UI_PART_FRAME_LIST: readonly UiPartFrameRect[] = [\n"
            + "\n".join(lines)
            + "\n];\n"
        )
    print(f"  wrote {image} and src/content/uiPartsAtlas.ts")
    meta = {"parts": len(names), "sheet": [sheet_w, sheet_h], "image": image}
    print("  " + json.dumps(meta, separators=(",", ":")))

    # Read the committed file back and check every part still matches its PNG:
    # the sheet is the only copy the browser sees, so a lossy hiccup must fail
    # here and not as a soft edge in the HUD. Colour under alpha 0 is skipped:
    # the WebP encoder zeroes it (invisible, and the parts draw with NEAREST),
    # so only the alpha byte and the visible pixels have to match.
    saved = Image.open(os.path.join(PARTS_DIR, image)).convert("RGBA")
    for name in names:
        x, y, w, h = rects[name]
        want = images[name].tobytes()
        got = saved.crop((x, y, x + w, y + h)).tobytes()
        for px in range(0, len(want), 4):
            if want[px + 3] != got[px + 3] or (
                want[px + 3] and want[px : px + 3] != got[px : px + 3]
            ):
                sys.exit(f"{name}: the encoded sheet changed a visible pixel")
    print(f"  verified: {len(names)} parts unchanged where visible")


if __name__ == "__main__":
    main()
