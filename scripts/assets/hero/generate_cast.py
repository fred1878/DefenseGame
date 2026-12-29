#!/usr/bin/env python3
"""Generate an 8-direction cast animation on the hero character."""
from __future__ import annotations

import io
import json
import shutil
import urllib.request
import zipfile
from pathlib import Path

from make_contact_sheets import sheet
import pixellab_api as pl

from hero_paths import ARTIFACT_ROOT as ROOT

OUT = ROOT / "archive/tests/cast-clean"
GROUP_ID = "dc2a1a72-ef21-4328-84d4-745935d62413"

ACTION = (
    "cast a spell with empty hands: raise both hands together in front of the chest, "
    "then push both hands forward at chest height to release the spell, standing upright "
    "with feet planted, no glowing magic, no light effects, no particles, no weapon, "
    "then return to the ready stance"
)


def export_zip(group_id: str, out_dir: Path) -> dict[str, int]:
    anim = pl.find_animation(pl.HERO_ID, group_id)
    if not anim:
        raise SystemExit(f"animation group {group_id} not found")
    label = anim.get("display_name") or anim.get("name") or anim.get("animation_name")
    req = urllib.request.Request(
        f"{pl.API}/characters/{pl.HERO_ID}/zip",
        headers={"Authorization": f"Bearer {pl.token()}", "Accept": "*/*"},
    )
    z = zipfile.ZipFile(io.BytesIO(urllib.request.urlopen(req, timeout=180).read()))
    counts = {}
    for d in pl.DIRECTIONS:
        names = sorted(
            n for n in z.namelist()
            if n.endswith(".png") and f"/animations/{label}/{d}/" in n
        )
        if not names:
            continue
        dst = out_dir / d
        if dst.exists():
            shutil.rmtree(dst)
        dst.mkdir(parents=True)
        for i, n in enumerate(names):
            (dst / f"frame_{i:03d}.png").write_bytes(z.read(n))
        counts[d] = len(names)
    return counts


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    before = pl.balance()
    print(f"balance before: {before}", flush=True)
    r = pl.create_animation(
        {
            "character_id": pl.HERO_ID,
            "mode": "pixminimax",
            "action_description": ACTION,
            "animation_name": "cast-clean",
            "frame_count": 4,
            "directions": pl.DIRECTIONS,
        }
    )
    print("queued:", json.dumps(r), flush=True)
    jobs = pl.wait_jobs(r["background_job_ids"], "cast-clean")
    after = pl.balance()
    print(f"group={r.get('animation_group_id')} balance after={after} spent={before - after:.2f}", flush=True)
    counts = export_zip(r["animation_group_id"], OUT / "stored")
    print("stored frames:", counts, flush=True)
    (OUT / "result.json").write_text(
        json.dumps(
            {
                "action": ACTION,
                "request": r,
                "jobs": jobs,
                "balanceBefore": before,
                "balanceAfter": after,
            },
            indent=2,
        )
    )
    sheet(OUT / "stored", ROOT / "archive/review/cast-clean-stored.png", 136, 2)


if __name__ == "__main__":
    main()
