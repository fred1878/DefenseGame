#!/usr/bin/env python3
"""Cut 1 frame from the 4-frame idle clip, per direction, without new generations.

Keeps the 3 frames with the calmest loop (smallest total pixel change around the
3-frame cycle), i.e. drops the frame with the most movement. The remaining frames
are renamed frame_000.png .. frame_002.png. The untouched 4-frame source stays in
archive/raw-v1/idle/.
"""
from __future__ import annotations

import itertools
import shutil
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from buildHeroSheets import ORDER, change_pct, load_native  # noqa: E402

from hero_paths import ARTIFACT_ROOT as ROOT

IDLE = ROOT / "zip" / "Idle" / "animations" / "idle"
ARCHIVE = ROOT / "archive" / "raw-v1" / "idle"
KEEP = 3


def main() -> None:
    if len(list((ARCHIVE / ORDER[0]).glob("frame_*.png"))) != 4:
        # First run: keep a copy of the 4-frame source before cutting.
        if ARCHIVE.exists():
            shutil.rmtree(ARCHIVE)
        shutil.copytree(IDLE, ARCHIVE)
    for d in ORDER:
        src = ARCHIVE / d
        frames = sorted(src.glob("frame_*.png"))
        if len(frames) != 4:
            raise SystemExit(f"{d}: expected 4 source frames in {src}, got {len(frames)}")
        arrays = load_native([str(f) for f in frames])
        scores = {}
        for keep in itertools.combinations(range(4), KEEP):
            changes = [
                change_pct(arrays[keep[i]], arrays[keep[(i + 1) % KEEP]]) for i in range(KEEP)
            ]
            scores[keep] = (sum(changes), max(changes))
        best = min(scores, key=scores.get)
        drop = [i for i in range(4) if i not in best]
        out = IDLE / d
        if out.exists():
            shutil.rmtree(out)
        out.mkdir(parents=True)
        for new_i, old_i in enumerate(best):
            shutil.copyfile(frames[old_i], out / f"frame_{new_i:03d}.png")
        total, worst = scores[best]
        print(f"{d}: keep {best} (total change {total:.1f}%, max {worst:.1f}%), drop {drop}")


if __name__ == "__main__":
    main()
