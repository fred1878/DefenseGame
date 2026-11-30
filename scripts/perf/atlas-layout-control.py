#!/usr/bin/env python3
"""Build the control sheets for the boot A/B: pre-repack layout, shipped pixels.

`pack-town-atlas.py` repacks the two town atlases, which changes two things at
once: the sheet area (main-thread upload) and the codec. To measure the repack on
its own, the control has to be the *same frames* in the *old geometry*, encoded
exactly like the shipped sheets (WebP q90). This tool crops every frame out of
the current sheets with the current rects, pastes it at the rect recorded in the
baseline JSON, and re-encodes. Nothing is regenerated, so the only difference
between the two builds is the layout.

Usage:
  python3 scripts/perf/atlas-layout-control.py \
      --baseline 53e052df --out /tmp/dist-baseline/assets/town/iso

Writes `<atlas>.json` + `<atlas>.webp` into --out (which must exist); point a
copy of `dist/` at it. Without --baseline it reports the baseline geometry from
git only.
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


def git_show(ref, path):
    return subprocess.run(
        ["git", "show", f"{ref}:{path}"],
        check=True,
        capture_output=True,
    ).stdout


def read_baseline(ref, name):
    return json.loads(git_show(ref, f"{ATLAS_DIR}/{name}.json"))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--baseline", required=True, help="git ref with the pre-repack JSON")
    ap.add_argument("--out", default=None, help="directory to write the control atlases into")
    ap.add_argument("--dir", default=ATLAS_DIR, help="current atlas directory")
    args = ap.parse_args()

    total_old = total_new = 0.0
    for name in ATLASES:
        with open(os.path.join(args.dir, f"{name}.json")) as f:
            cur = json.load(f)
        base = read_baseline(args.baseline, name)
        if len(cur["textures"]) != 1 or len(base["textures"]) != 1:
            sys.exit(f"{name}: expected one texture page")

        cpage = cur["textures"][0]
        bpage = base["textures"][0]
        sheet = Image.open(os.path.join(args.dir, cpage["image"])).convert("RGBA")
        cur_rects = {f["filename"]: f["frame"] for f in cpage["frames"]}
        base_rects = {f["filename"]: f["frame"] for f in bpage["frames"]}
        if set(cur_rects) != set(base_rects):
            sys.exit(f"{name}: frame set differs from {args.baseline}")

        bw, bh = bpage["size"]["w"], bpage["size"]["h"]
        out = Image.new("RGBA", (bw, bh), (0, 0, 0, 0))
        for fname, r in base_rects.items():
            c = cur_rects[fname]
            crop = sheet.crop((c["x"], c["y"], c["x"] + c["w"], c["y"] + c["h"]))
            if crop.size != (r["w"], r["h"]):
                sys.exit(f"{name}/{fname}: frame size changed ({crop.size} vs {r['w']}x{r['h']})")
            out.paste(crop, (r["x"], r["y"]))
            if out.crop((r["x"], r["y"], r["x"] + r["w"], r["y"] + r["h"])).tobytes() != crop.tobytes():
                sys.exit(f"{name}/{fname}: pixels changed in the control")

        old_mp = bw * bh / 1e6
        new_mp = cpage["size"]["w"] * cpage["size"]["h"] / 1e6
        total_old += old_mp
        total_new += new_mp
        print(f"{name}: control {bw}x{bh} {old_mp:.2f}Mp vs packed {new_mp:.2f}Mp "
              f"({100 * (new_mp - old_mp) / old_mp:+.0f}%)")
        if not args.out:
            continue

        image = f"{name}.webp"
        out.save(os.path.join(args.out, image), format="WEBP", quality=QUALITY, method=6)
        for f in bpage["frames"]:
            r = base_rects[f["filename"]]
            f["frame"] = {"x": r["x"], "y": r["y"], "w": r["w"], "h": r["h"]}
        bpage["image"] = image
        bpage["size"] = {"w": bw, "h": bh}
        bpage.setdefault("meta", {})["app"] = "scripts/perf/atlas-layout-control.py"
        with open(os.path.join(args.out, f"{name}.json"), "w") as f:
            json.dump(base, f, separators=(",", ":"))
        print(f"  wrote {image} ({os.path.getsize(os.path.join(args.out, image)) / 1024:.0f} KB)")

    print(f"total: control {total_old:.2f}Mp vs packed {total_new:.2f}Mp "
          f"({100 * (total_new - total_old) / total_old:+.0f}%)")


if __name__ == "__main__":
    main()
