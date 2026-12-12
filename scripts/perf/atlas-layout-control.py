#!/usr/bin/env python3
"""Build the control sheets for the boot A/B: pre-repack layout, shipped pixels.

`pack-town-atlas.py` repacks the two town atlases, which changes two things at
once: the sheet area (main-thread upload) and the codec. To measure the repack on
its own, the control has to be the *same frames* in the *old geometry*, encoded
exactly like the shipped sheets. This tool crops every frame out of the current
sheets with the current rects, pastes it at the rect recorded in the baseline
JSON, and re-encodes. Nothing is regenerated, so the only difference between the
two builds is the layout.

For the pixel-parity check the sheets must be **lossless**: WebP q90 is not
translation-invariant, so the same art encoded at different offsets decodes to
slightly different values (78571 px, max channel delta 16, in the shipped pair),
and an exact diff would only measure the codec. `--codec lossless` builds the
control losslessly and `--lossless-shipped` re-encodes a build's shipped sheets
losslessly in place; any pixel difference between the two is then a real
geometry bug.

Usage:
  python3 scripts/perf/atlas-layout-control.py \\
      --baseline 435622b00 --out /tmp/dist-baseline/assets/town/iso
  python3 scripts/perf/atlas-layout-control.py --lossless-shipped --dir <atlas dir>

Writes `<atlas>.json` + `<atlas>.webp` into --out (which must exist); point a
copy of `dist/` at it. Without --baseline it only reports the baseline geometry.
"""
import argparse
import json
import os
import subprocess
import sys

from PIL import Image

ATLASES = ("town-iso-lit", "town-iso-dim")
ATLAS_DIR = "public/assets/town/iso"
QUALITY = 90
ENCODINGS = {
    "q90": {"quality": QUALITY, "method": 6},
    # `exact` keeps the RGB of fully transparent pixels: without it libwebp is
    # free to rewrite them, so two encodes of the same art differ under alpha 0
    # (invisible when rendered, but it would fail a byte comparison).
    "lossless": {"lossless": True, "exact": True},
}


def load_json(path):
    with open(path) as f:
        return json.load(f)


def baseline_json(ref, name):
    raw = subprocess.run(
        ["git", "show", f"{ref}:{ATLAS_DIR}/{name}.json"],
        check=True,
        capture_output=True,
    ).stdout
    return json.loads(raw)


def save_webp(image, path, codec):
    image.save(path, format="WEBP", **ENCODINGS[codec])


def reencode_lossless(name, atlas_dir):
    """Same geometry and file name, but exactly reversible."""
    page = load_json(os.path.join(atlas_dir, f"{name}.json"))["textures"][0]
    path = os.path.join(atlas_dir, page["image"])
    image = Image.open(path).convert("RGBA")
    save_webp(image, path, "lossless")
    size = page["size"]
    print(
        f"{name}: shipped {size['w']}x{size['h']} re-encoded lossless "
        f"({os.path.getsize(path) / 1024:.0f} KB)"
    )


def build_control(name, atlas_dir, ref, out, codec):
    cur = load_json(os.path.join(atlas_dir, f"{name}.json"))
    base = baseline_json(ref, name)
    if len(cur["textures"]) != 1 or len(base["textures"]) != 1:
        sys.exit(f"{name}: expected one texture page")

    cpage = cur["textures"][0]
    bpage = base["textures"][0]
    sheet = Image.open(os.path.join(atlas_dir, cpage["image"])).convert("RGBA")
    cur_rects = {f["filename"]: f["frame"] for f in cpage["frames"]}
    base_rects = {f["filename"]: f["frame"] for f in bpage["frames"]}
    if set(cur_rects) != set(base_rects):
        sys.exit(f"{name}: frame set differs from {ref}")

    bw, bh = bpage["size"]["w"], bpage["size"]["h"]
    out_img = Image.new("RGBA", (bw, bh), (0, 0, 0, 0))
    for fname, r in base_rects.items():
        c = cur_rects[fname]
        crop = sheet.crop((c["x"], c["y"], c["x"] + c["w"], c["y"] + c["h"]))
        if crop.size != (r["w"], r["h"]):
            sys.exit(f"{name}/{fname}: size changed ({crop.size} vs {r['w']}x{r['h']})")
        out_img.paste(crop, (r["x"], r["y"]))
        box = (r["x"], r["y"], r["x"] + r["w"], r["y"] + r["h"])
        if out_img.crop(box).tobytes() != crop.tobytes():
            sys.exit(f"{name}/{fname}: pixels changed in the control")

    old_mp = bw * bh / 1e6
    new_mp = cpage["size"]["w"] * cpage["size"]["h"] / 1e6
    print(
        f"{name}: control {bw}x{bh} {old_mp:.2f}Mp vs packed {new_mp:.2f}Mp "
        f"({100 * (new_mp - old_mp) / old_mp:+.0f}%)"
    )
    if out is None:
        return old_mp, new_mp

    image = f"{name}.webp"
    save_webp(out_img, os.path.join(out, image), codec)
    for f in bpage["frames"]:
        r = base_rects[f["filename"]]
        f["frame"] = {"x": r["x"], "y": r["y"], "w": r["w"], "h": r["h"]}
    bpage["image"] = image
    bpage["size"] = {"w": bw, "h": bh}
    bpage.setdefault("meta", {})["app"] = "scripts/perf/atlas-layout-control.py"
    with open(os.path.join(out, f"{name}.json"), "w") as f:
        json.dump(base, f, separators=(",", ":"))
    print(
        f"  wrote {image} ({os.path.getsize(os.path.join(out, image)) / 1024:.0f} KB, {codec})"
    )
    return old_mp, new_mp


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--baseline", default=None, help="git ref with the pre-repack JSON")
    ap.add_argument("--out", default=None, help="directory to write the control atlases into")
    ap.add_argument("--dir", default=ATLAS_DIR, help="atlas directory the frames are read from")
    ap.add_argument("--codec", choices=sorted(ENCODINGS), default="q90")
    ap.add_argument(
        "--lossless-shipped",
        action="store_true",
        help="re-encode the shipped sheets in --dir losslessly, in place",
    )
    args = ap.parse_args()
    if not args.baseline and not args.lossless_shipped:
        ap.error("nothing to do: pass --baseline and/or --lossless-shipped")

    if args.lossless_shipped:
        for name in ATLASES:
            reencode_lossless(name, args.dir)
        if not args.baseline:
            return

    if args.out is not None and not os.path.isdir(args.out):
        sys.exit(f"{args.out} does not exist")
    before = after = 0.0
    for name in ATLASES:
        old_mp, new_mp = build_control(name, args.dir, args.baseline, args.out, args.codec)
        before += old_mp
        after += new_mp
    print(f"total: control {before:.2f}Mp vs packed {after:.2f}Mp "
          f"({100 * (after - before) / before:+.0f}%)")


if __name__ == "__main__":
    main()
