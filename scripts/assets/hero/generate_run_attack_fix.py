#!/usr/bin/env python3
"""Regenerate the broken run-attack rows (SW, NE, N, NW) on the Sword state.

The `run-attack` group (d51dd8a4) swapped the sword to the left hand on SW
f4-f7 and NE f5, and drew the cut across the hero's back on N and NW.
Prompt pattern: the approved sword-swing pm prompts, with "right hand" pinned
and the cut kept in front of the body.

Run from the repository root:
    python3 scripts/assets/hero/generate_run_attack_fix.py
Writes archive/tests/run-attack-fix2/<name>/raw + stored and review sheets.
"""
from __future__ import annotations

import base64
import io
import json
import shutil
import urllib.request
import zipfile
from pathlib import Path

from make_contact_sheets import sheet
import pixellab_api as pl

from hero_paths import ARTIFACT_ROOT as ROOT

TESTS = ROOT / "archive/tests/run-attack-fix2"

PROMPTS = {
    "run-attack-fix-sw": (
        "south-west",
        "running sword attack: run forward while raising the sword in the right hand and "
        "chopping down and forward in the direction he faces, the blade cutting down in "
        "front of him toward the south-west, standing at an angle facing left and toward "
        "the viewer, the sword stays in the right hand for the whole clip and the left "
        "arm stays relaxed at the side, then keep running",
    ),
    "run-attack-fix-ne": (
        "north-east",
        "running sword attack: run forward while raising the sword in the right hand and "
        "chopping down and forward in the direction he faces, the blade cutting down in "
        "front of him toward the north-east, standing at an angle facing right and away "
        "from the viewer, the sword stays in the right hand for the whole clip and the "
        "left arm stays relaxed at the side, then keep running",
    ),
    "run-attack-fix-n": (
        "north",
        "running sword attack: run forward while raising the sword in the right hand and "
        "chopping down and forward in the direction he faces, the blade cutting down in "
        "front of him toward the north, standing with his back to the viewer, the sword "
        "stays in the right hand for the whole clip and the left arm stays relaxed at the "
        "side, the blade stays on the far side of his body and is hidden by his torso, "
        "then keep running",
    ),
    "run-attack-fix-nw": (
        "north-west",
        "running sword attack: run forward while raising the sword in the right hand and "
        "chopping down and forward in the direction he faces, the blade cutting down in "
        "front of him toward the north-west, standing at an angle away from the viewer, "
        "the sword stays in the right hand for the whole clip and the left arm stays "
        "relaxed at the side, the blade stays on the far side of his body and is hidden "
        "by his torso, then keep running",
    ),
}


def export_zip(group_id: str, out_dir: Path) -> None:
    anim = pl.find_animation(pl.SWORD_ID, group_id)
    if not anim:
        raise SystemExit(f"animation group {group_id} not found on {pl.SWORD_ID}")
    label = anim.get("display_name") or anim.get("name") or anim.get("animation_name")
    req = urllib.request.Request(
        f"{pl.API}/characters/{pl.SWORD_ID}/zip",
        headers={"Authorization": f"Bearer {pl.token()}", "Accept": "*/*"},
    )
    z = zipfile.ZipFile(io.BytesIO(urllib.request.urlopen(req, timeout=180).read()))
    for d in pl.DIRECTIONS:
        names = sorted(
            n for n in z.namelist() if n.endswith(".png") and f"/animations/{label}/{d}/" in n
        )
        if not names:
            continue
        dst = out_dir / d
        if dst.exists():
            shutil.rmtree(dst)
        dst.mkdir(parents=True)
        for i, n in enumerate(names):
            (dst / f"frame_{i:03d}.png").write_bytes(z.read(n))
        print(f"  {label}/{d}: {len(names)} stored frames", flush=True)


def main() -> None:
    TESTS.mkdir(parents=True, exist_ok=True)
    before = pl.balance()
    print(f"balance before: {before}", flush=True)
    results = {}
    for name, (direction, action) in PROMPTS.items():
        print(f"--- {name} ({direction})", flush=True)
        r = pl.create_animation(
            {
                "character_id": pl.SWORD_ID,
                "mode": "pixminimax",
                "action_description": action,
                "animation_name": name,
                "frame_count": 8,
                "directions": [direction],
            }
        )
        print("queued:", json.dumps(r), flush=True)
        jobs = pl.wait_jobs(r["background_job_ids"], name)
        job = jobs[0]
        print(
            f"group={r.get('animation_group_id')} usage={json.dumps(job.get('usage'))}",
            flush=True,
        )
        out_dir = TESTS / name
        raw_dir = out_dir / "raw" / direction
        raw_dir.mkdir(parents=True, exist_ok=True)
        imgs = (job.get("last_response") or {}).get("images") or []
        for i, im in enumerate(imgs):
            (raw_dir / f"frame_{i:03d}.png").write_bytes(base64.b64decode(im["base64"]))
        print(f"raw frames: {len(imgs)}", flush=True)
        export_zip(r["animation_group_id"], out_dir / "stored")
        sheet(out_dir / "stored", ROOT / "archive/review" / f"{name}-stored.png", 136, 3, dirs=[direction])
        results[name] = {
            "group": r.get("animation_group_id"),
            "direction": direction,
            "action": action,
            "job": job,
        }
    after = pl.balance()
    print(f"balance after: {after} (spent {before - after:.2f})", flush=True)
    (TESTS / "result.json").write_text(
        json.dumps({"balanceBefore": before, "balanceAfter": after, "results": results}, indent=2)
    )


if __name__ == "__main__":
    main()
