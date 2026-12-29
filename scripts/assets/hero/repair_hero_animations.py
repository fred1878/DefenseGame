#!/usr/bin/env python3
"""Repair pass for the hero 8-direction batch (record of the API calls used).

What this does (run once; the earlier session's state is already cleaned up):
1. Walk: delete the old 8-frame v3 walk group, then generate PixelLab's
   `walking-6-frames` template on the hero (all 8 directions) in a new group
   and rename that group to `walk`.
2. Sword swing: keep the `skeleton-v3` custom south + south-east directions in
   group `00d98ff9-...`, delete the other 6 directions from it, and generate
   those 6 with `pixminimax` + action text in group `75d68c35-...`.
   Rename the groups to `sword-swing-custom` and `sword-swing-pm`.
3. Export the character zip + spritesheets and build the merged `zip/`:
   Idle/animations/walk (template 6 frames), Idle/animations/idle,
   Sword/animations/sword-swing = custom south + south-east (8 frames) and
   pixminimax frames 1..8 for the other 6 directions (frame 0 is the reference
   stance, dropped so the clip starts on the first motion frame).
4. Run buildHeroSheets.py afterwards to rebuild sheets, previews and layout.
"""
from __future__ import annotations

import shutil
import urllib.request
import zipfile
from pathlib import Path

import pixellab_api as pl

from hero_paths import ARTIFACT_ROOT as ROOT

CUSTOM_GROUP = "00d98ff9-784e-40ff-ab95-fff80bea5fd5"
PM_GROUP = "75d68c35-41c0-4772-a9cd-6153eca06da3"
CUSTOM_DIRS = ["south", "south-east"]
PM_DIRS = ["east", "north-east", "north", "north-west", "west", "south-west"]
PM_TEXT = (
    "sword swing across the body: raise the sword in the right hand and slash down "
    "across the front of the body, standing upright with feet planted, left arm "
    "relaxed at the side, then return to the ready stance"
)


def download(path: str, dest: Path) -> None:
    req = urllib.request.Request(
        f"{pl.API}{path}", headers={"Authorization": f"Bearer {pl.token()}", "Accept": "*/*"}
    )
    with urllib.request.urlopen(req, timeout=180) as r:
        dest.write_bytes(r.read())


def repair_walk() -> str:
    # Old v3 walk group (8 frames) is replaced.
    pl.request("DELETE", f"/characters/{pl.HERO_ID}/animations/{pl.WALK_GROUP}")
    r = pl.create_animation(
        {
            "character_id": pl.HERO_ID,
            "mode": "template",
            "template_animation_id": "walking-6-frames",
            "animation_name": "walk",
            "directions": pl.DIRECTIONS,
        }
    )
    pl.wait_jobs(r["background_job_ids"], "walk")
    pl.request("PATCH", f"/characters/{pl.HERO_ID}/animations/{r['animation_group_id']}", {"display_name": "walk"})
    return r["animation_group_id"]


def repair_sword_swing() -> None:
    for d in PM_DIRS:
        pl.delete_direction(pl.SWORD_ID, CUSTOM_GROUP, d)
    pl.request(
        "PATCH",
        f"/characters/{pl.SWORD_ID}/animations/{CUSTOM_GROUP}",
        {"display_name": "sword-swing-custom"},
    )
    r = pl.create_animation(
        {
            "character_id": pl.SWORD_ID,
            "mode": "pixminimax",
            "action_description": PM_TEXT,
            "animation_name": "sword-swing-pm",
            "frame_count": 8,
            "directions": PM_DIRS,
        }
    )
    pl.wait_jobs(r["background_job_ids"], "sword-swing-pm")
    pl.request(
        "PATCH",
        f"/characters/{pl.SWORD_ID}/animations/{r['animation_group_id']}",
        {"display_name": "sword-swing-pm"},
    )


def export_and_merge(custom_backup: Path) -> None:
    download(f"/characters/{pl.HERO_ID}/zip", ROOT / "character.zip")
    download(f"/characters/{pl.HERO_ID}/spritesheet", ROOT / "spritesheet.zip")
    download(f"/characters/{pl.SWORD_ID}/spritesheet", ROOT / "sword-spritesheet.zip")

    api = ROOT / "zip-api"
    if api.exists():
        shutil.rmtree(api)
    api.mkdir()
    with zipfile.ZipFile(ROOT / "character.zip") as zf:
        zf.extractall(api)

    final = ROOT / "zip"
    if final.exists():
        shutil.rmtree(final)
    final.mkdir()
    shutil.copytree(api / "Idle/rotations", final / "Idle/rotations")
    shutil.copytree(api / "Sword/rotations", final / "Sword/rotations")
    shutil.copytree(api / "Idle/animations/walk", final / "Idle/animations/walk")
    shutil.copytree(api / "Idle/animations/idle", final / "Idle/animations/idle")
    for d in pl.DIRECTIONS:
        dst = final / "Sword/animations/sword-swing" / d
        if d in CUSTOM_DIRS:
            shutil.copytree(custom_backup / d, dst)
        else:
            src = sorted((api / "Sword/animations/sword-swing-pm" / d).glob("frame_*.png"))[1:]
            dst.mkdir(parents=True, exist_ok=True)
            for i, f in enumerate(src):
                shutil.copyfile(f, dst / f"frame_{i:03d}.png")

    for zname, dest in (("spritesheet.zip", "spritesheet"), ("sword-spritesheet.zip", "spritesheet-sword")):
        if (ROOT / dest).exists():
            shutil.rmtree(ROOT / dest)
        (ROOT / dest).mkdir()
        with zipfile.ZipFile(ROOT / zname) as zf:
            zf.extractall(ROOT / dest)


if __name__ == "__main__":
    repair_walk()
    repair_sword_swing()
    export_and_merge(ROOT / "archive/raw-v1/sword-swing")
