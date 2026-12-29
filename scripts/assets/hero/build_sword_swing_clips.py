#!/usr/bin/env python3
"""Build the approved sword-swing clips, update the preview GIFs, and join the
non-skeleton-v3 keepers into zip/.

Pure PIL (system python3 has no numpy). Run from artifacts/hero-8dir.

1. Clips -> archive/clips/sword-swing-<label>/frame_000..NNN.png
   - Preview sources (per direction):
       south, south-east : old custom skeleton-v3 clip (zip frames, unchanged)
       east              : east-skel-v3-retouched (8 frames)
       north-east        : north-east-skel-v3 stored (8 frames)
       north             : north-skel-v3-swapped (8 frames)
       north-west        : north-west-pm with f1 cut (8 frames)
       west              : west-skel-v3-cut1 (7 frames)
       south-west        : south-west-skel-v3-clean (8 frames)
   - pm keepers for the zip (frame numbers refer to source frame_NNN.png):
       east-pm3: 0,1,2,3,4,5,7,8
       north-east-pm, north-pm, west-pm, south-west-pm: 0..7 (f8 dropped)
       north-west-pm cut1: 0,2,3,4,5,6,7,8
2. Zip join -> zip/Sword/animations/sword-swing/<dir>/ for the 6 pm directions.
   south and south-east stay the old custom skeleton-v3 clips already in zip.
   The new skeleton-v3 clips are NOT copied into zip.
3. Previews -> previews/sword-swing/<dir>.gif from the preview clips.
   Same settings as buildHeroSheets.py: cell 132, 2x nearest, dark background
   (24,26,38), stray pixels cleaned (min area 6), 100 ms per frame, loop 0,
   scale per direction from hero_8dir_layout.json previewScales.sword-swing.
4. Sheet -> hero-sword-swing_8dir.png from the preview clips (approved clips).
   Rows follow ORDER, cell size, columns, row frame counts and the stray-pixel
   flag come from hero_8dir_layout.json. West has 7 frames, so the 8th cell of
   row 6 stays transparent.
"""
from __future__ import annotations

import json
import re
import shutil
from collections import deque
from pathlib import Path

from PIL import Image

from hero_paths import ARTIFACT_ROOT as ROOT, SHEETS_DIR

ORDER = [
    "south",
    "south-east",
    "east",
    "north-east",
    "north",
    "north-west",
    "west",
    "south-west",
]
FRAME_RE = re.compile(r"^frame_(\d+)\.png$")

# label -> (source dir, kept source frame numbers; None = all frames in order)
CLIP_SOURCES = {
    # preview sources
    "south-custom": ("zip/Sword/animations/sword-swing/south", None),
    "south-east-custom": ("zip/Sword/animations/sword-swing/south-east", None),
    "east-skel-v3-retouched": ("archive/tests/east-skel-v3-retouched/east", None),
    "north-east-skel-v3": ("archive/tests/north-east-skel-v3/stored/north-east", None),
    "north-skel-v3-swapped": ("archive/tests/north-skel-v3-swapped/north", None),
    "north-west-pm-cut1": ("archive/tests/north-west-pm/stored/north-west", [0, 2, 3, 4, 5, 6, 7, 8]),
    "west-skel-v3-cut1": ("archive/tests/west-skel-v3-cut1/west", None),
    "south-west-skel-v3-clean": ("archive/tests/south-west-skel-v3-clean/south-west", None),
    # pm keepers for the zip (not new skeleton-v3 sources)
    "east-pm3": ("archive/tests/east-pm3/stored/east", [0, 1, 2, 3, 4, 5, 7, 8]),
    "north-east-pm": ("archive/tests/north-east-pm/stored/north-east", [0, 1, 2, 3, 4, 5, 6, 7]),
    "north-pm": ("archive/tests/north-pm/stored/north", [0, 1, 2, 3, 4, 5, 6, 7]),
    "west-pm": ("archive/tests/west-pm/stored/west", [0, 1, 2, 3, 4, 5, 6, 7]),
    "south-west-pm": ("archive/tests/south-west-pm/stored/south-west", [0, 1, 2, 3, 4, 5, 6, 7]),
}

# direction -> clip label used for the preview GIF
PREVIEW_CLIP = {
    "south": "south-custom",
    "south-east": "south-east-custom",
    "east": "east-skel-v3-retouched",
    "north-east": "north-east-skel-v3",
    "north": "north-skel-v3-swapped",
    "north-west": "north-west-pm-cut1",
    "west": "west-skel-v3-cut1",
    "south-west": "south-west-skel-v3-clean",
}

# direction -> clip label joined into zip/ (non-skeleton-v3 keepers only)
ZIP_CLIP = {
    "east": "east-pm3",
    "north-east": "north-east-pm",
    "north": "north-pm",
    "north-west": "north-west-pm-cut1",
    "west": "west-pm",
    "south-west": "south-west-pm",
}

SHEET_NAME = "hero-sword-swing_8dir.png"

NEW_SKEL_V3 = (
    "east-skel-v3-retouched",
    "north-east-skel-v3",
    "north-skel-v3-swapped",
    "west-skel-v3-cut1",
    "south-west-skel-v3-clean",
)


def source_frames(srcdir: Path, keep: list[int] | None, label: str) -> list[Path]:
    """Pick source frames by the number in frame_NNN.png, not by list position."""
    by_number = {}
    for p in srcdir.iterdir():
        m = FRAME_RE.match(p.name)
        if m:
            by_number[int(m.group(1))] = p
    if not by_number:
        raise SystemExit(f"clip {label}: no frame_*.png in {srcdir}")
    numbers = sorted(by_number) if keep is None else keep
    missing = [n for n in numbers if n not in by_number]
    if missing:
        raise SystemExit(f"clip {label}: missing source frames {missing} in {srcdir}")
    return [by_number[n] for n in numbers]


def clean_stray_pixels(im: Image.Image, min_area: int = 6) -> Image.Image:
    """Remove tiny disconnected alpha components (stray dots), same rule as buildHeroSheets."""
    rgba = im.convert("RGBA")
    w, h = rgba.size
    px = rgba.load()
    alpha = [[px[x, y][3] > 0 for x in range(w)] for y in range(h)]
    seen = [[False] * w for _ in range(h)]
    keep = [[False] * w for _ in range(h)]
    for y in range(h):
        for x in range(w):
            if not alpha[y][x] or seen[y][x]:
                continue
            q = deque([(y, x)])
            seen[y][x] = True
            comp = []
            while q:
                cy, cx = q.popleft()
                comp.append((cy, cx))
                for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
                    if 0 <= ny < h and 0 <= nx < w and alpha[ny][nx] and not seen[ny][nx]:
                        seen[ny][nx] = True
                        q.append((ny, nx))
            if len(comp) >= min_area:
                for cy, cx in comp:
                    keep[cy][cx] = True
    out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    op = out.load()
    for y in range(h):
        for x in range(w):
            if keep[y][x]:
                op[x, y] = px[x, y]
    return out


def build_clips() -> dict[str, list[Path]]:
    clips_root = ROOT / "archive/clips"
    clips_root.mkdir(parents=True, exist_ok=True)
    built: dict[str, list[Path]] = {}
    for label, (srcdir, keep) in CLIP_SOURCES.items():
        frames = source_frames(ROOT / srcdir, keep, label)
        dst = clips_root / f"sword-swing-{label}"
        if dst.exists():
            shutil.rmtree(dst)
        dst.mkdir(parents=True)
        out = []
        for i, f in enumerate(frames):
            target = dst / f"frame_{i:03d}.png"
            shutil.copyfile(f, target)
            out.append(target)
        built[label] = out
        sizes = sorted({Image.open(p).size for p in out})
        print(f"clip sword-swing-{label}: {len(out)} frames, sizes {sizes}")
    return built


def check_zip_plan(built: dict[str, list[Path]]) -> None:
    """Check the whole zip plan before any zip folder is touched."""
    bad = sorted({label for label in ZIP_CLIP.values() if label in NEW_SKEL_V3})
    if bad:
        raise SystemExit(f"new skeleton-v3 clip(s) must stay out of the zip: {bad}")
    for d, label in ZIP_CLIP.items():
        if label not in built:
            raise SystemExit(f"zip {d}: clip {label} was not built")
        n = len(built[label])
        if n != 8:
            raise SystemExit(f"zip {d}: clip {label} has {n} frames, expected 8")


def join_zip(built: dict[str, list[Path]]) -> None:
    check_zip_plan(built)
    for d, label in ZIP_CLIP.items():
        dst = ROOT / "zip/Sword/animations/sword-swing" / d
        if dst.exists():
            shutil.rmtree(dst)
        dst.mkdir(parents=True)
        for i, f in enumerate(built[label]):
            shutil.copyfile(f, dst / f"frame_{i:03d}.png")
        print(f"zip {d}: {len(built[label])} frames from sword-swing-{label}")


def build_previews(
    built: dict[str, list[Path]], scales: dict[str, float] | None = None
) -> dict[str, str]:
    if scales is None:
        layout = json.loads((ROOT / "hero_8dir_layout.json").read_text())
        scales = layout["previewScales"]["sword-swing"]
    cell, scale, ms = 132, 2, 100
    out_dir = ROOT / "previews/sword-swing"
    out_dir.mkdir(parents=True, exist_ok=True)
    previews: dict[str, str] = {}
    for d in ORDER:
        k = scales[d]
        gif = []
        for p in built[PREVIEW_CLIP[d]]:
            raw = clean_stray_pixels(Image.open(p))
            size = (max(1, round(raw.width * k)), max(1, round(raw.height * k)))
            if size[0] > cell or size[1] > cell:
                raise SystemExit(f"preview {d}: scaled frame {size} exceeds cell {cell}")
            raw = raw.resize(size, Image.NEAREST)
            canvas = Image.new("RGBA", (cell, cell), (24, 26, 38, 255))
            canvas.alpha_composite(raw, ((cell - raw.width) // 2, (cell - raw.height) // 2))
            gif.append(canvas.resize((cell * scale, cell * scale), Image.NEAREST).convert("P", palette=Image.ADAPTIVE))
        out = out_dir / f"{d}.gif"
        gif[0].save(out, save_all=True, append_images=gif[1:], duration=ms, loop=0, disposal=2)
        g = Image.open(out)
        print(
            f"preview {d}: {g.size} frames={g.n_frames} ms={g.info.get('duration')} "
                        f"scale={k} clip=sword-swing-{PREVIEW_CLIP[d]}"
        )
        previews[d] = f"previews/sword-swing/{d}.gif"
    return previews


def load_clips() -> dict[str, list[Path]]:
    """Read the already-built clips in archive/clips (no rebuild)."""
    clips_root = ROOT / "archive/clips"
    built: dict[str, list[Path]] = {}
    for label in CLIP_SOURCES:
        folder = clips_root / f"sword-swing-{label}"
        frames = sorted(folder.glob("frame_*.png"))
        if not frames:
            raise SystemExit(f"clip {label}: no frames in {folder}; run build_sword_swing_clips.py first")
        built[label] = frames
    return built


def build_sheet(built: dict[str, list[Path]]) -> dict:
    """Pack the approved clips into hero-sword-swing_8dir.png (rows = ORDER)."""
    layout = json.loads((ROOT / "hero_8dir_layout.json").read_text())
    entry = layout["sheets"][SHEET_NAME]
    cell = entry["cellSize"]["width"]
    if entry["cellSize"]["height"] != cell:
        raise SystemExit(f"sheet {SHEET_NAME}: cell must be square, got {entry['cellSize']}")
    counts = {d: len(built[PREVIEW_CLIP[d]]) for d in ORDER}
    cols = max(counts.values())
    if entry["columns"] != cols:
        raise SystemExit(f"sheet {SHEET_NAME}: layout columns {entry['columns']} != {cols} built")
    rows = entry["rows"]
    if [r["direction"] for r in rows] != ORDER or [r["row"] for r in rows] != list(range(len(ORDER))):
        raise SystemExit(f"sheet {SHEET_NAME}: layout rows do not match direction order")
    for r in rows:
        d = r["direction"]
        if r["frames"] != counts[d]:
            raise SystemExit(
                f"sheet {SHEET_NAME}: layout says {d} has {r['frames']} frames, clip has {counts[d]}"
            )
    native = sorted({f"{w}x{h}" for d in ORDER for p in built[PREVIEW_CLIP[d]] for w, h in [Image.open(p).size]})
    if entry.get("nativeSizes") != native:
        raise SystemExit(f"sheet {SHEET_NAME}: layout nativeSizes {entry.get('nativeSizes')} != {native}")
    clean = bool(entry.get("cleanedStrayPixels"))
    sheet = Image.new("RGBA", (cols * cell, len(ORDER) * cell), (0, 0, 0, 0))
    for r, d in enumerate(ORDER):
        for c, p in enumerate(built[PREVIEW_CLIP[d]]):
            im = Image.open(p).convert("RGBA")
            if im.width > cell or im.height > cell:
                raise SystemExit(f"sheet {SHEET_NAME}: {p} {im.size} exceeds cell {cell}")
            tile = Image.new("RGBA", (cell, cell), (0, 0, 0, 0))
            tile.alpha_composite(im, ((cell - im.width) // 2, (cell - im.height) // 2))
            if clean:
                tile = clean_stray_pixels(tile)
            sheet.alpha_composite(tile, (c * cell, r * cell))
    sheet.save(SHEETS_DIR / SHEET_NAME)
    print(
        f"sheet {SHEET_NAME}: {sheet.size[0]}x{sheet.size[1]}, cell {cell}, columns {cols}, "
        f"frames {[counts[d] for d in ORDER]}"
    )
    return {
        "file": SHEET_NAME,
        "cellSize": {"width": cell, "height": cell},
        "columns": cols,
        "rows": [{"row": r, "direction": d, "frames": counts[d]} for r, d in enumerate(ORDER)],
        "nativeSizes": native,
        "cleanedStrayPixels": clean,
    }


def main() -> None:
    built = build_clips()
    join_zip(built)
    build_previews(built)
    build_sheet(built)


if __name__ == "__main__":
    main()
